/**
 * 手機體感：權限、相容性、校正、濾波、揮動／搖晃偵測。
 * 偵測器（SwingDetector、ShakeDetector、TiltFilter）是純邏輯，單元測試直接餵樣本。
 */

export interface MotionSample {
  /** 線性加速度（m/s²，已去掉重力）；裝置座標：x 右、y 上、z 朝螢幕外 */
  x: number
  y: number
  z: number
  /** 陀螺儀角速度大小（deg/s）；沒有資料時可省略。 */
  rotation?: number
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
 * 揮動偵測：較低的起動門檻，短暫取峰值估力道。
 * 首次動作方向與反向煞車分離；回落、反轉或到達最長採樣窗即觸發。
 * 必須回到安靜區才能重新啟動，避免持續震動、回彈多算。
 */
export class SwingDetector {
  private active = false
  private armed = true
  private peak = 0
  private onset = { x: 0, y: 0, z: 0 }
  private startedAt = 0
  private lastFire = -Infinity

  constructor(
    private threshold = 8,
    private maxMag = 30,
    private cooldownMs = 350,
    private captureMs = 90,
  ) {}

  push(s: MotionSample): SwingEvent | null {
    if (![s.x, s.y, s.z, s.t].every(Number.isFinite)) return null
    const linear = Math.hypot(s.x, s.y, s.z)
    const rotation = Number.isFinite(s.rotation) ? Math.abs(s.rotation ?? 0) : 0
    // 快速轉腕在部分手機上線性加速度很小，使用陀螺儀補足；慢速改變姿勢不觸發。
    const mag = Math.max(linear, rotation >= 140 ? rotation / 18 : 0)
    const quiet = mag < this.threshold / 2
    if (!this.active) {
      if (quiet) this.armed = true
      if (!this.armed || mag < this.threshold || s.t - this.lastFire < this.cooldownMs) return null
      this.active = true
      this.armed = false
      this.startedAt = s.t
      this.peak = mag
      this.onset = { x: s.x, y: s.y, z: s.z }
      return null
    }

    const dot = this.onset.x * s.x + this.onset.y * s.y + this.onset.z * s.z
    const onsetMag = Math.hypot(this.onset.x, this.onset.y, this.onset.z)
    const reversed = onsetMag >= this.threshold / 2 && linear >= this.threshold / 2 && dot < -0.35 * onsetMag * linear
    // 煞車不應改寫起始方向，也不應因反向高峰將力道灌大。
    if (!reversed) this.peak = Math.max(this.peak, mag)
    if (!quiet && !reversed && s.t - this.startedAt < this.captureMs) return null
    this.active = false
    this.armed = quiet
    this.lastFire = s.t
    return { dir: dominantDir(this.onset), power: normalizePower(this.peak, this.threshold, this.maxMag) }
  }

  reset() {
    this.active = false
    this.armed = true
    this.peak = 0
    this.startedAt = 0
    this.lastFire = -Infinity
  }
}

/** 目前各遊戲的方向為操作提示，而非獨立計分規則；不因手機握法或座標軸不同丟棄輸入。 */
export function resolveSwingDirection(want: 'up' | 'down' | 'any' | undefined, measured: SwingDir): SwingDir {
  return want === 'up' || want === 'down' ? want : measured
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

let cachedMotionGranted = false

export function isMotionPermissionGranted(): boolean {
  if (cachedMotionGranted) return true
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem('wpg_motion_granted') === '1'
  } catch {
    return false
  }
}

function markMotionGranted() {
  cachedMotionGranted = true
  try {
    sessionStorage.setItem('wpg_motion_granted', '1')
  } catch {
    /* ignore */
  }
}

export function motionSupport(): MotionSupport {
  if (typeof window === 'undefined') return 'unsupported'
  if (!window.isSecureContext) return 'insecure'
  const DM = (window as any).DeviceMotionEvent
  if (!DM) return 'unsupported'
  if (typeof DM.requestPermission === 'function') {
    return isMotionPermissionGranted() ? 'ok' : 'needs-permission'
  }
  return 'ok'
}

/** iOS：權限呼叫需在同一個使用者手勢內發起；只有傾斜操作需要方向感測權限。 */
export async function requestMotionPermission(needOrientation = false): Promise<boolean> {
  if (isMotionPermissionGranted()) return true
  try {
    const DM = (window as any).DeviceMotionEvent
    const DO = (window as any).DeviceOrientationEvent
    const requests: Promise<string>[] = []
    if (!needOrientation && DM && typeof DM.requestPermission === 'function') requests.push(DM.requestPermission())
    if (needOrientation && DO && typeof DO.requestPermission === 'function') requests.push(DO.requestPermission())
    const ok = (await Promise.all(requests)).every(r => r === 'granted')
    if (ok) markMotionGranted()
    return ok
  } catch {
    return false
  }
}

/**
 * 在手機加入房間（點「加入派對」）的同一個點擊事件堆疊中，一次預先請求所有體感權限，
 * 授權成功後整場派對自動啟用體感，不再於每款體感遊戲重複跳出詢問。
 */
export async function requestAllMotionPermissions(): Promise<boolean> {
  if (isMotionPermissionGranted()) return true
  if (motionSupport() !== 'needs-permission') return motionSupport() === 'ok'
  try {
    const DM = (window as any).DeviceMotionEvent
    const DO = (window as any).DeviceOrientationEvent
    const requests: Promise<string>[] = []
    if (DM && typeof DM.requestPermission === 'function') requests.push(DM.requestPermission())
    if (DO && typeof DO.requestPermission === 'function') requests.push(DO.requestPermission())
    if (!requests.length) return true
    const ok = (await Promise.all(requests)).every(r => r === 'granted')
    if (ok) markMotionGranted()
    return ok
  } catch {
    return false
  }
}

type Axes = { x: number | null; y: number | null; z: number | null }
type RotationAxes = { alpha: number | null; beta: number | null; gamma: number | null }
type SensorData = {
  acceleration?: Axes | null
  accelerationIncludingGravity?: Axes | null
  rotationRate?: RotationAxes | null
}

function finiteVector(values: (number | null | undefined)[]) {
  return values.every(v => typeof v === 'number' && Number.isFinite(v))
}

/** 同時維護重力估計：線性加速度缺失或只回傳零時，仍可從重力資料取得有效動作。 */
export class MotionSampler {
  private gx = new LowPass(0.1)
  private gy = new LowPass(0.1)
  private gz = new LowPass(0.1)

  read(e: SensorData, t: number): MotionSample | null {
    const a = e.acceleration
    const g = e.accelerationIncludingGravity
    const rr = e.rotationRate
    let gravityRemoved: { x: number; y: number; z: number } | null = null
    if (g && finiteVector([g.x, g.y, g.z])) {
      const x = g.x!, y = g.y!, z = g.z!
      gravityRemoved = { x: x - this.gx.push(x), y: y - this.gy.push(y), z: z - this.gz.push(z) }
    }
    const direct = a && finiteVector([a.x, a.y, a.z]) ? { x: a.x!, y: a.y!, z: a.z! } : null
    const rotation = rr && finiteVector([rr.alpha, rr.beta, rr.gamma]) ? Math.hypot(rr.alpha!, rr.beta!, rr.gamma!) : undefined
    const chosen = direct && (Math.hypot(direct.x, direct.y, direct.z) > 0.01 || !gravityRemoved) ? direct : gravityRemoved ?? direct
    if (!chosen && rotation === undefined) return null
    return { ...(chosen ?? { x: 0, y: 0, z: 0 }), t, rotation }
  }
}

/** 訂閱感測器，只有收到有效資料才視為已啟用。 */
export function subscribeMotion(
  onSample: (s: MotionSample) => void,
  onOrientation?: (beta: number, gamma: number) => void,
): { stop: () => void; receiving: () => boolean } {
  const sampler = new MotionSampler()
  let got = false
  const motion = (e: DeviceMotionEvent) => {
    const sample = sampler.read(e, e.timeStamp || performance.now())
    if (!sample) return
    if (!onOrientation) got = true
    onSample(sample)
  }
  const orient = (e: DeviceOrientationEvent) => {
    if (!finiteVector([e.beta, e.gamma])) return
    got = true
    onOrientation?.(e.beta!, e.gamma!)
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
