/**
 * 007 懸崖急停：純規則，不碰畫面。
 * - 起點到崖邊 CLIFF 公尺；每人只有一次：press 開始加速、release 開始煞車
 * - 按住時長 H 用伺服器時鐘（ctx.inputTime）計算，最終位置用封閉公式，不受網路延遲影響
 *   加速度 ACCEL（速度上限 VMAX），放開後減速度 DECEL；停止位置 = 加速段距離 + v²/(2·DECEL)
 * - 停止位置超過崖邊 = 掉下去；一直按著不放，車子開到崖邊就掉下去
 * - 原始分數：停止位置（越接近 CLIFF 越高）；完全沒按 = 0；掉下去 = -1
 */
export const CLIFF = 100
export const ACCEL = 14
export const VMAX = 40
export const DECEL = 18
/** 加速到極速所需時間（秒） */
export const T_VMAX = VMAX / ACCEL
/** 加速到極速時已走的距離 */
export const X_VMAX = 0.5 * ACCEL * T_VMAX * T_VMAX
/** 一直按住時開到崖邊所需時間（秒） */
export const T_HOLD_FALL = holdCrossTime()
/** 停下後多久才算「結束動畫」（毫秒） */
export const SETTLE_MS = 600
/** 掉下去後播多久動畫（毫秒） */
export const FALL_ANIM_MS = 1500

function holdCrossTime() {
  const tAccel = Math.sqrt((2 * CLIFF) / ACCEL)
  if (tAccel <= VMAX / ACCEL) return tAccel
  return VMAX / ACCEL + (CLIFF - 0.5 * VMAX * (VMAX / ACCEL)) / VMAX
}

/** 按住 t 秒時的速度 */
export function speedAfterHold(t: number) {
  return Math.min(ACCEL * Math.max(0, t), VMAX)
}

/** 按住 t 秒時走過的距離（加速段，含極速巡航） */
export function holdDistance(t: number) {
  t = Math.max(0, t)
  if (t <= T_VMAX) return 0.5 * ACCEL * t * t
  return X_VMAX + VMAX * (t - T_VMAX)
}

/** 按住 H 秒後放開，最終停止位置（不考慮懸崖） */
export function stopPosition(H: number, decel = DECEL) {
  const v = speedAfterHold(H)
  return holdDistance(H) + (v * v) / (2 * decel)
}

/** 按住 H 秒（Infinity = 還沒放開）時，press 後第 t 秒的位置與速度（不考慮懸崖） */
export function motionAt(H: number, t: number, decel = DECEL): { x: number; v: number } {
  t = Math.max(0, t)
  if (t <= H) return { x: holdDistance(t), v: speedAfterHold(t) }
  const v0 = speedAfterHold(H)
  const tb = Math.min(t - H, v0 / decel)
  return { x: holdDistance(H) + v0 * tb - 0.5 * decel * tb * tb, v: v0 - decel * tb }
}

/** 按住 H 秒後放開，從 press 到完全停下的秒數 */
export function stopTime(H: number, decel = DECEL) {
  return H + speedAfterHold(H) / decel
}

/** 位置第一次超過崖邊的時間（press 後秒數）；不會掉下去回傳 null */
export function crossTime(H: number, decel = DECEL): number | null {
  if (Number.isFinite(H) && stopPosition(H, decel) <= CLIFF) return null
  if (H >= T_HOLD_FALL) return T_HOLD_FALL
  // 在煞車段越過崖邊：位置對時間單調遞增，二分搜尋即可
  let lo = H
  let hi = stopTime(H, decel)
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (motionAt(H, mid, decel).x > CLIFF) hi = mid
    else lo = mid
  }
  return hi
}

export interface Car {
  pressAt: number | null // 伺服器時鐘 ms
  releaseAt: number | null
  /** 按住秒數；null = 還沒放開（或沒按） */
  hold: number | null
  fallen: boolean
}

export type Phase = 'idle' | 'accel' | 'brake' | 'stopped' | 'falling'

export interface CarView {
  x: number // 公尺（掉下去時可能超過 CLIFF）
  v: number
  phase: Phase
  /** 放開的位置（煞車痕起點） */
  releaseX: number | null
  /** 掉下去後經過的秒數 */
  fallFor: number
}

export class CliffStopLogic {
  cars = new Map<string, Car>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly decel = DECEL,
  ) {
    ids.forEach((id) => this.cars.set(id, { pressAt: null, releaseAt: null, hold: null, fallen: false }))
  }

  /** 開始加速；每人只有一次，第二次忽略。回傳是否算數 */
  press(id: string, atMs: number): boolean {
    const c = this.cars.get(id)
    if (!c || c.pressAt !== null) return false
    c.pressAt = atMs
    return true
  }

  /** 開始煞車。回傳是否算數 */
  release(id: string, atMs: number): boolean {
    const c = this.cars.get(id)
    if (!c || c.pressAt === null || c.hold !== null) return false
    c.releaseAt = Math.max(atMs, c.pressAt)
    c.hold = (c.releaseAt - c.pressAt) / 1000
    c.fallen = stopPosition(c.hold, this.decel) > CLIFF
    return true
  }

  /** 每幀呼叫：一直按著的人開到崖邊就掉下去。回傳這次剛掉下去的人 */
  tick(nowMs: number): string[] {
    const out: string[] = []
    this.cars.forEach((c, id) => {
      if (c.pressAt === null || c.hold !== null) return
      if ((nowMs - c.pressAt) / 1000 >= T_HOLD_FALL) {
        c.hold = T_HOLD_FALL
        c.releaseAt = c.pressAt + T_HOLD_FALL * 1000
        c.fallen = true
        out.push(id)
      }
    })
    return out
  }

  /** 時間到：還按著的人視為在此刻放開 */
  finishAll(nowMs: number) {
    this.cars.forEach((c, id) => {
      if (c.pressAt !== null && c.hold === null) this.release(id, nowMs)
    })
  }

  /** 這台車的動畫結束了沒（停穩或掉落動畫播完） */
  settled(id: string, nowMs: number): boolean {
    const c = this.cars.get(id)
    if (!c || c.pressAt === null || c.hold === null) return false
    const t = (nowMs - c.pressAt) / 1000
    if (c.fallen) return t * 1000 >= (crossTime(c.hold, this.decel) ?? 0) * 1000 + FALL_ANIM_MS
    return t * 1000 >= stopTime(c.hold, this.decel) * 1000 + SETTLE_MS
  }

  isOver(nowMs: number, gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.cars.keys()].every((id) => this.settled(id, nowMs))
  }

  view(id: string, nowMs: number): CarView {
    const c = this.cars.get(id)
    if (!c || c.pressAt === null) return { x: 0, v: 0, phase: 'idle', releaseX: null, fallFor: 0 }
    const t = Math.max(0, (nowMs - c.pressAt) / 1000)
    const H = c.hold ?? Infinity
    const cross = c.fallen ? crossTime(H, this.decel) : null
    if (cross !== null && t >= cross) {
      // 越過崖邊後以越過時的速度水平飛出
      const v = motionAt(H, cross, this.decel).v
      const fallFor = t - cross
      return { x: CLIFF + v * fallFor, v, phase: 'falling', releaseX: c.hold !== null && c.hold < cross ? holdDistance(c.hold) : null, fallFor }
    }
    const m = motionAt(H, t, this.decel)
    const releaseX = c.hold !== null && t > c.hold ? holdDistance(c.hold) : null
    let phase: Phase = 'accel'
    if (t > H) phase = m.v <= 0 ? 'stopped' : 'brake'
    return { x: m.x, v: Math.max(0, m.v), phase, releaseX, fallFor: 0 }
  }

  /** 最終停止位置；沒按 = 0；還沒放開 = null；掉下去 = -1 */
  finalPosition(id: string): number | null {
    const c = this.cars.get(id)
    if (!c) return null
    if (c.pressAt === null) return 0
    if (c.hold === null) return null
    if (c.fallen) return -1
    return stopPosition(c.hold, this.decel)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.cars.forEach((_, id) => {
      const p = this.finalPosition(id)
      out[id] = p === null ? 0 : p < 0 ? -1 : Math.round(p * 100) / 100
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.cars.forEach((_, id) => {
      const p = this.finalPosition(id)
      if (p === -1) out[id] = '掉下去了'
      else out[id] = `離崖邊 ${(CLIFF - Math.round((p ?? 0) * 100) / 100).toFixed(2)} m`
    })
    return out
  }
}
