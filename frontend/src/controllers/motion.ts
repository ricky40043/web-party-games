/**
 * 手機體感：權限、相容性、校正、濾波、揮動／搖晃偵測。
 * 偵測器（SwingDetector、ShakeDetector、TiltFilter）是純邏輯，單元測試直接餵樣本。
 */

export interface MotionSample {
  /** 線性加速度（m/s²，已去掉重力）；裝置座標：x 右、y 上、z 朝螢幕外 */
  x: number
  y: number
  z: number
  /** 毫秒 */
  t: number
}

export type SwingDir = 'up' | 'down' | 'left' | 'right' | 'forward' | 'back'

export interface SwingEvent {
  dir: SwingDir
  power: number // 0..1
}

export type MotionSupport = 'ok' | 'needs-permission' | 'insecure' | 'unsupported' | 'denied'

/** 一階低通濾波 */
export class LowPass {
  private v: number | null = null
  constructor(private alpha: number) {}
  push(x: number) {
    this.v = this.v === null ? x : this.v + this.alpha * (x - this.v)
    return this.v
  }
  get value() {
    return this.v ?? 0
  }
  reset() {
    this.v = null
  }
}

/**
 * 揮動偵測：線性加速度大小超過門檻時開始一個「揮動」，取峰值決定力道與方向，
 * 回落到門檻一半以下才算結束並發出事件；之後 cooldown 內不再觸發（防止一次揮動的回彈被算成第二下）。
 */
export class SwingDetector {
  private active = false
  private peak = 0
  private peakVec = { x: 0, y: 0, z: 0 }
  private lastFire = -Infinity

  constructor(
    private threshold = 14, // m/s²
    private maxMag = 45, // 視為力道 1 的加速度
    private cooldownMs = 350,
  ) {}

  push(s: MotionSample): SwingEvent | null {
    const mag = Math.hypot(s.x, s.y, s.z)
    if (!this.active) {
      if (mag >= this.threshold && s.t - this.lastFire >= this.cooldownMs) {
        this.active = true
        this.peak = mag
        this.peakVec = { x: s.x, y: s.y, z: s.z }
      }
      return null
    }
    if (mag > this.peak) {
      this.peak = mag
      this.peakVec = { x: s.x, y: s.y, z: s.z }
    }
    if (mag < this.threshold / 2) {
      this.active = false
      this.lastFire = s.t
      return { dir: dominantDir(this.peakVec), power: normalizePower(this.peak, this.threshold, this.maxMag) }
    }
    return null
  }

  reset() {
    this.active = false
    this.peak = 0
    this.lastFire = -Infinity
  }
}

export function normalizePower(mag: number, threshold: number, max: number) {
  return Math.max(0.05, Math.min(1, (mag - threshold) / (max - threshold) + 0.05))
}

export function dominantDir(v: { x: number; y: number; z: number }): SwingDir {
  const ax = Math.abs(v.x)
  const ay = Math.abs(v.y)
  const az = Math.abs(v.z)
  if (ay >= ax && ay >= az) return v.y > 0 ? 'up' : 'down'
  if (ax >= az) return v.x > 0 ? 'right' : 'left'
  return v.z > 0 ? 'back' : 'forward'
}

/**
 * 搖晃偵測：在時間窗內，某軸加速度超過門檻且方向反轉的次數夠多就算一次搖晃。
 * 每次觸發後 cooldown，連續搖晃會以固定節奏發出事件，力道依窗內平均強度。
 */
export class ShakeDetector {
  reset() {
    this.peaks = []
    this.lastFire = -Infinity
  }

  private peaks: { t: number; sign: number; mag: number }[] = []
  private lastFire = -Infinity

  constructor(
    private threshold = 9,
    private windowMs = 400,
    private reversals = 2,
    private cooldownMs = 120,
  ) {}

  push(s: MotionSample): { power: number } | null {
    const axis = Math.abs(s.x) >= Math.abs(s.y) ? (Math.abs(s.x) >= Math.abs(s.z) ? s.x : s.z) : Math.abs(s.y) >= Math.abs(s.z) ? s.y : s.z
    const mag = Math.abs(axis)
    if (mag >= this.threshold) {
      const sign = Math.sign(axis)
      const last = this.peaks[this.peaks.length - 1]
      if (!last || last.sign !== sign) this.peaks.push({ t: s.t, sign, mag })
      else if (mag > last.mag) last.mag = mag
    }
    this.peaks = this.peaks.filter((p) => s.t - p.t <= this.windowMs)
    if (this.peaks.length > this.reversals && s.t - this.lastFire >= this.cooldownMs) {
      this.lastFire = s.t
      const avg = this.peaks.reduce((a, p) => a + p.mag, 0) / this.peaks.length
      this.peaks = this.peaks.slice(-1)
      return { power: Math.max(0.1, Math.min(1, avg / 30)) }
    }
    return null
  }
}

/**
 * 傾斜：以校正時的姿勢為零點，gamma（左右）與 beta（前後）各取 ±range 度對應 -1..1，
 * 經低通濾波去抖動，並在中央留一點死區。
 */
export class TiltFilter {
  private baseBeta = 0
  private baseGamma = 0
  private fx = new LowPass(0.35)
  private fy = new LowPass(0.35)
  constructor(private range = 30, private deadzone = 0.06) {}

  calibrate(beta: number, gamma: number) {
    this.baseBeta = beta
    this.baseGamma = gamma
    this.fx.reset()
    this.fy.reset()
  }

  push(beta: number, gamma: number) {
    const shape = (v: number) => {
      const n = Math.max(-1, Math.min(1, v / this.range))
      return Math.abs(n) < this.deadzone ? 0 : n
    }
    const x = this.fx.push(shape(gamma - this.baseGamma))
    const y = this.fy.push(shape(beta - this.baseBeta))
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }
  }
}

// ── 瀏覽器相關 ───────────────────────────────────────────

export function motionSupport(): MotionSupport {
  if (typeof window === 'undefined') return 'unsupported'
  if (!window.isSecureContext) return 'insecure'
  const DM = (window as any).DeviceMotionEvent
  if (!DM) return 'unsupported'
  if (typeof DM.requestPermission === 'function') return 'needs-permission'
  return 'ok'
}

/** iOS：必須在使用者點擊的同一個呼叫堆疊裡呼叫 */
export async function requestMotionPermission(needsOrientation = true): Promise<boolean> {
  try {
    const DM = (window as any).DeviceMotionEvent
    const DO = (window as any).DeviceOrientationEvent
    const requests: Promise<string>[] = []
    // 兩個權限方法都在同一次使用者點擊內呼叫；不要等待第一個對話框關閉才要求第二個。
    if (DM && typeof DM.requestPermission === 'function') requests.push(DM.requestPermission())
    if (needsOrientation && DO && typeof DO.requestPermission === 'function') requests.push(DO.requestPermission())
    return (await Promise.all(requests)).every(r => r === 'granted')
  } catch {
    return false
  }
}

/**
 * 訂閱感測器。回傳取消函式。
 * 有些 Android 瀏覽器 acceleration 是 null，只有 accelerationIncludingGravity，
 * 這時用低通濾波估重力再扣掉。
 */
export function subscribeMotion(
  onSample: (s: MotionSample) => void,
  onOrientation?: (beta: number, gamma: number) => void,
): { stop: () => void; receiving: () => boolean } {
  const gx = new LowPass(0.1)
  const gy = new LowPass(0.1)
  const gz = new LowPass(0.1)
  let got = false
  const motion = (e: DeviceMotionEvent) => {
    const a = e.acceleration
    if (a && a.x !== null && a.y !== null && a.z !== null && [a.x,a.y,a.z].every(Number.isFinite)) {
      got = true
      onSample({ x: a.x, y: a.y, z: a.z, t: e.timeStamp || performance.now() })
      return
    }
    const g = e.accelerationIncludingGravity
    if (!g || g.x === null || g.y === null || g.z === null || ![g.x,g.y,g.z].every(Number.isFinite)) return
    got = true
    onSample({ x: g.x - gx.push(g.x), y: g.y - gy.push(g.y), z: g.z - gz.push(g.z), t: e.timeStamp || performance.now() })
  }
  const orient = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null || !Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return
    got = true
    onOrientation?.(e.beta, e.gamma)
  }
  window.addEventListener('devicemotion', motion)
  if (onOrientation) window.addEventListener('deviceorientation', orient)
  return {
    stop: () => {
      window.removeEventListener('devicemotion', motion)
      window.removeEventListener('deviceorientation', orient)
    },
    receiving: () => got,
  }
}

export function vibrate(ms = 12) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* iOS 沒有 */
  }
}

/**
 * 讓元素持續收到這根手指的事件。手指已經離開、或事件是合成的時候瀏覽器會拋例外，
 * 那不影響後續操作，所以吞掉。
 */
export function capture(e: PointerEvent) {
  try {
    ;(e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
  } catch {
    /* 拿不到 capture 就算了 */
  }
}
