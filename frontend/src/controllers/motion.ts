/**
 * 手機體感：權限、相容性、校正、濾波、揮動／搖晃偵測。
 * 偵測器（SwingDetector、ShakeDetector、TiltFilter）是純邏輯，單元測試直接餵樣本。
 */
import { phonePreferences } from './phone-preferences'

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
  at: number // 時間以最大力道的感測樣本為準
}

export type MotionSupport = 'ok' | 'needs-permission' | 'insecure' | 'unsupported'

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
  // Conductor double swings can be 188 ms apart. Retain quiet re-arming
  // and direction reversal checks while shortening the capture and cooldown.
  static forRhythm() { return new SwingDetector(8, 30, 110, 45) }

  private active = false
  private armed = true
  private peak = 0
  private onset = { x: 0, y: 0, z: 0 }
  private startedAt = 0
  private peakAt = 0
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
      this.peakAt = s.t
      this.onset = { x: s.x, y: s.y, z: s.z }
      return null
    }

    const dot = this.onset.x * s.x + this.onset.y * s.y + this.onset.z * s.z
    const onsetMag = Math.hypot(this.onset.x, this.onset.y, this.onset.z)
    const reversed = onsetMag >= this.threshold / 2 && linear >= this.threshold / 2 && dot < -0.35 * onsetMag * linear
    // 煞車不應改寫起始方向，也不應因反向高峰將力道灌大。
    if (!reversed && mag > this.peak) { this.peak = mag; this.peakAt = s.t }
    if (!quiet && !reversed && s.t - this.startedAt < this.captureMs) return null
    this.active = false
    this.armed = quiet
    this.lastFire = s.t
    return { dir: dominantDir(this.onset), power: normalizePower(this.peak, this.threshold, this.maxMag), at: this.peakAt }
  }

  reset() {
    this.active = false
    this.armed = true
    this.peak = 0
    this.startedAt = 0
    this.lastFire = -Infinity
  }
}

/** A forward poke starts with two axial samples. The return and sideways swings require a new quiet start. */
export class ForwardThrustDetector {
  private candidate?: MotionSample
  private quietSince: number | undefined
  private blocked = false
  private lastFire = -Infinity

  push(sample: MotionSample): SwingEvent | null {
    const { x, y, z, t, rotation = 0 } = sample
    if (![x, y, z, t, rotation].every(Number.isFinite)) return null
    const quiet = Math.hypot(x, y, z) < 2.7 && rotation < 65
    if (quiet) {
      this.candidate = undefined
      this.quietSince ??= t
      if (t - this.quietSince >= 45 && t - this.lastFire >= 175) this.blocked = false
      return null
    }
    this.quietSince = undefined
    if (this.blocked) return null
    const speed = -z
    if (speed < 6.3 || speed < Math.hypot(x, y) * 1.55 || rotation > 110) {
      this.candidate = undefined
      if (Math.hypot(x, y, z) >= 6.3 || rotation > 110) this.blocked = true
      return null
    }
    const previous = this.candidate
    if (!previous || t <= previous.t || t - previous.t > 85) {
      this.candidate = sample
      return null
    }
    const peak = previous.z < z ? previous : sample
    this.candidate = undefined
    this.blocked = true
    this.lastFire = t
    return { dir: 'forward', power: normalizePower(-peak.z, 6.3, 24), at: peak.t }
  }

  reset() {
    this.candidate = undefined
    this.quietSince = undefined
    this.blocked = false
    this.lastFire = -Infinity
  }
}

/** 目前各遊戲的方向為操作提示，而非獨立計分規則；不因手機握法或座標軸不同丟棄輸入。 */
export function resolveSwingDirection(want: 'up' | 'down' | 'forward' | 'any' | undefined, measured: SwingDir): SwingDir {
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

type Sensor = 'motion' | 'orientation'
type PermissionEvent = { requestPermission?: () => Promise<PermissionState> }
const granted = new Set<Sensor>()
const requests = new Map<Sensor, Promise<boolean>>()
const sensorFor = (needOrientation: boolean): Sensor => needOrientation ? 'orientation' : 'motion'
const permissionKey = (sensor: Sensor) => `wpg.sensorGranted.${sensor}`

function sensorEvent(sensor: Sensor): PermissionEvent | undefined {
  return (sensor === 'orientation' ? window.DeviceOrientationEvent : window.DeviceMotionEvent) as PermissionEvent | undefined
}

export function motionSupport(needOrientation = false): MotionSupport {
  if (typeof window === 'undefined') return 'unsupported'
  if (!window.isSecureContext) return 'insecure'
  const sensor = sensorFor(needOrientation)
  const event = sensorEvent(sensor)
  if (!event) return 'unsupported'
  if (!event.requestPermission || granted.has(sensor)) return 'ok'
  try {
    if (sessionStorage.getItem(permissionKey(sensor)) === '1') return 'ok'
  } catch { /* 使用本頁已取得的權限 */ }
  return 'needs-permission'
}

export function pendingMotionPermission(needOrientation = false) {
  return requests.get(sensorFor(needOrientation))
}

/** iOS 的權限請求必須在使用者點擊時立即發起。 */
export async function requestMotionPermission(needOrientation = false, retry = false): Promise<boolean> {
  const support = motionSupport(needOrientation)
  if (support === 'insecure' || support === 'unsupported') return false
  if (support === 'ok' && !retry) return true
  const sensor = sensorFor(needOrientation)
  const pending = requests.get(sensor)
  if (pending) return pending
  const event = sensorEvent(sensor)
  if (!event?.requestPermission) return support === 'ok'
  const clearGrant = () => {
    granted.delete(sensor)
    try { sessionStorage.removeItem(permissionKey(sensor)) } catch { /* 本頁權限已清除 */ }
    return false
  }
  try {
    const request = event.requestPermission().then(result => {
      if (result !== 'granted') return clearGrant()
      granted.add(sensor)
      try { sessionStorage.setItem(permissionKey(sensor), '1') } catch { /* 保留本頁授權 */ }
      return true
    }).catch(clearGrant).finally(() => requests.delete(sensor))
    requests.set(sensor, request)
    return request
  } catch {
    return clearGrant()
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

/**
 * 將感測器 event.timeStamp 正規化到 performance.now() 時間域。
 * 部分行動裝置瀏覽器的 DeviceMotionEvent.timeStamp 會回傳 Unix epoch 或 0，
 * 若未正規化會讓後續 rhythmEventServerTime 失靈而喪失體感峰值回溯補償。
 */
export function normalizeMotionTimestamp(eventTime?: number, now = performance.now()): number {
  if (typeof eventTime === 'number' && Number.isFinite(eventTime) && Math.abs(now - eventTime) <= 1000) {
    return eventTime
  }
  return now
}

/** 訂閱感測器，只有收到有效資料才視為已啟用。 */
export function subscribeMotion(
  onSample: (s: MotionSample) => void,
  onOrientation?: (beta: number, gamma: number) => void,
): { stop: () => void; receiving: () => boolean } {
  const sampler = new MotionSampler()
  let got = false
  const motion = (e: DeviceMotionEvent) => {
    const sample = sampler.read(e, normalizeMotionTimestamp(e.timeStamp))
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

export function vibrate(pattern: number | number[] = 25) {
  if (phonePreferences.value?.vibration === false) return false
  try {
    return navigator.vibrate?.(typeof pattern === 'number' && pattern > 0 ? Math.max(25, pattern) : pattern) ?? false
  } catch {
    return false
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
