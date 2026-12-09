/**
 * 015 划船競速：純規則，不碰畫面。
 * - 平行水道，每次揮動 = 一槳。推進（速度增量）= BASE_IMPULSE × 節奏係數 × (0.5 + power × 0.5)
 * - 節奏係數看與上一槳的間隔（以輸入的伺服器時間計）：
 *   < 0.4 秒 → 0.3；0.4～0.8 秒線性升到 1.0；0.8～1.1 秒 = 1.0（目標節奏）；> 1.1 秒每多 1 秒 −0.6，最低 0.3
 *   第一槳沒有節奏可比，係數 FIRST_STROKE
 * - 船有慣性：速度每秒以 DRAG 的比例衰減（指數衰減），位置 = 速度積分
 * - 先划完 FINISH 公尺記下抵達時間；全員抵達或時間到結束
 * - 原始分數：抵達者 = FINISH + 剩餘秒數（一定高過沒到的人）；沒到 = 距離（公尺）
 */
export const FINISH = 200
export const BASE_IMPULSE = 5 // m/s
export const DRAG = 0.6 // 每秒衰減係數
export const FIRST_STROKE = 0.6
/** 間隔小於這個視為同一槳的重送，忽略 */
export const MIN_GAP_MS = 150
export const TARGET_MIN = 0.8
export const TARGET_MAX = 1.1

export function rhythmFactor(intervalSec: number | null): number {
  if (intervalSec === null) return FIRST_STROKE
  if (intervalSec < 0.4) return 0.3
  if (intervalSec < TARGET_MIN) return 0.3 + ((intervalSec - 0.4) / (TARGET_MIN - 0.4)) * 0.7
  if (intervalSec <= TARGET_MAX) return 1
  return Math.max(0.3, 1 - (intervalSec - TARGET_MAX) * 0.6)
}

export type RhythmTag = 'first' | 'fast' | 'good' | 'slow'

export function rhythmTag(intervalSec: number | null): RhythmTag {
  if (intervalSec === null) return 'first'
  if (intervalSec < TARGET_MIN) return 'fast'
  if (intervalSec <= TARGET_MAX) return 'good'
  return 'slow'
}

export interface Boat {
  x: number // 公尺
  v: number // m/s
  strokes: number
  lastStrokeMs: number | null
  lastFactor: number
  lastTag: RhythmTag
  finishedAt: number | null // 遊戲時間（秒）
}

export class RowingLogic {
  boats = new Map<string, Boat>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly finish: number = FINISH,
  ) {
    ids.forEach((id) => this.boats.set(id, { x: 0, v: 0, strokes: 0, lastStrokeMs: null, lastFactor: 0, lastTag: 'first', finishedAt: null }))
  }

  /** 划一槳。atMs：輸入的伺服器時間；power 0..1；gameTime 遊戲時間（秒）。回傳是否算數 */
  stroke(id: string, atMs: number, power: number, gameTime: number): boolean {
    const b = this.boats.get(id)
    if (!b || b.finishedAt !== null || this.isOver(gameTime)) return false
    const interval = b.lastStrokeMs === null ? null : (atMs - b.lastStrokeMs) / 1000
    if (interval !== null && interval * 1000 < MIN_GAP_MS) return false
    const p = Math.max(0, Math.min(1, Number.isFinite(power) ? power : 0))
    const f = rhythmFactor(interval)
    b.v += BASE_IMPULSE * f * (0.5 + p * 0.5)
    b.lastStrokeMs = atMs
    b.lastFactor = f
    b.lastTag = rhythmTag(interval)
    b.strokes += 1
    return true
  }

  /** 物理推進 dt 秒，gameTime 為推進後的遊戲時間 */
  step(dt: number, gameTime: number) {
    if (dt <= 0) return
    const decay = Math.exp(-DRAG * dt)
    this.boats.forEach((b) => {
      if (b.finishedAt !== null) return
      // 指數衰減的速度積分：∫ v·e^(−kt) dt = v(1 − e^(−kt))/k
      const dx = (b.v * (1 - decay)) / DRAG
      const before = b.x
      b.x += dx
      b.v *= decay
      if (b.x >= this.finish) {
        // 用這一格內的比例內插出抵達時間，避免受畫面更新率影響
        const frac = dx > 0 ? (this.finish - before) / dx : 1
        b.finishedAt = Math.min(gameTime, gameTime - dt + dt * frac)
        b.x = this.finish
        b.v = 0
      }
    })
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.boats.values()].every((b) => b.finishedAt !== null)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.boats.forEach((b, id) => {
      out[id] = b.finishedAt !== null ? this.finish + Math.round((this.duration - b.finishedAt) * 100) / 100 : Math.round(b.x * 10) / 10
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.boats.forEach((b, id) => {
      out[id] = b.finishedAt !== null ? `${b.finishedAt.toFixed(2)} 秒抵達` : `${b.x.toFixed(1)} m`
    })
    return out
  }
}
