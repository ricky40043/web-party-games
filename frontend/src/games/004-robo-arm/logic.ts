/**
 * 004 機械腕力王：純規則，不碰畫面。
 * - 每位玩家各自和一台機械手臂比腕力。角度 0～100，從 50 開始；0 = 被壓倒、100 = 壓倒機器
 * - 每次搖晃給推力 PUSH_BASE + power × PUSH_POWER（替代操作每下 power 固定 0.6）
 * - 玩家推力率 = 近 WINDOW 秒內推力的總和（舊推力自動衰減掉）
 * - 機器力量隨時間上升：force(t) = FORCE_BASE + FORCE_RAMP × t
 * - 每幀角度 += (玩家推力率 − 機器力) × ANGLE_GAIN × dt
 * - 同一玩家兩次輸入間隔 < MIN_GAP_MS 不算（控制器另有冷卻）
 * - 全員分出結果或時間到就結束
 * - 原始分數：壓倒機器 = 1000 + 剩餘秒數×10；撐到時間到 = 500 + 最終角度；被壓倒 = 撐住秒數×10
 */
export const START_ANGLE = 50
export const PUSH_BASE = 4
export const PUSH_POWER = 6
export const FALLBACK_POWER = 0.6
export const WINDOW = 1 // 秒
export const FORCE_BASE = 15
export const FORCE_RAMP = 2
/** 推力與角度的換算比例：讓一場比賽有拉鋸感，不會一兩秒就分出勝負 */
export const ANGLE_GAIN = 0.2
export const MIN_GAP_MS = 60

export type Outcome = 'playing' | 'won' | 'lost'

export interface Arm {
  angle: number
  /** 推力紀錄（遊戲時間秒、推力），只保留近 WINDOW 秒 */
  pushes: { t: number; push: number }[]
  lastInputMs: number
  outcome: Outcome
  /** 分出結果的遊戲時間（秒） */
  endedAt: number | null
}

export function machineForce(t: number, ramp = FORCE_RAMP) {
  return FORCE_BASE + ramp * Math.max(0, t)
}

export function pushFor(power: number, fallback: boolean) {
  const p = fallback ? FALLBACK_POWER : Math.max(0, Math.min(1, Number.isFinite(power) ? power : 0))
  return PUSH_BASE + p * PUSH_POWER
}

const round2 = (v: number) => Math.round(v * 100) / 100

export class RoboArmLogic {
  arms = new Map<string, Arm>()
  private time = 0

  constructor(
    ids: string[],
    readonly duration: number,
    readonly forceRamp = FORCE_RAMP,
  ) {
    ids.forEach((id) =>
      this.arms.set(id, { angle: START_ANGLE, pushes: [], lastInputMs: -Infinity, outcome: 'playing', endedAt: null }),
    )
  }

  /**
   * 一次搖晃。atMs：輸入時間（伺服器時鐘 ms，用來擋過快連發）；
   * gameTime：輸入發生時的遊戲時間（秒）。回傳是否算數
   */
  shake(id: string, power: number, fallback: boolean, atMs: number, gameTime: number): boolean {
    const a = this.arms.get(id)
    if (!a || a.outcome !== 'playing' || this.isOver(Math.max(this.time, gameTime))) return false
    if (atMs - a.lastInputMs < MIN_GAP_MS) return false
    a.lastInputMs = atMs
    a.pushes.push({ t: gameTime, push: pushFor(power, fallback) })
    return true
  }

  /** 玩家推力率（近 WINDOW 秒推力總和） */
  rate(id: string, now = this.time) {
    const a = this.arms.get(id)
    if (!a) return 0
    let sum = 0
    for (const p of a.pushes) if (p.t > now - WINDOW && p.t <= now + 0.05) sum += p.push
    return sum
  }

  /** 斷線：推力歸零 */
  release(id: string) {
    const a = this.arms.get(id)
    if (a) a.pushes = []
  }

  /** 推進時間；回傳這一步剛分出結果的玩家 */
  update(now: number): { id: string; outcome: Outcome }[] {
    const changed: { id: string; outcome: Outcome }[] = []
    if (this.isOver(this.time)) return changed
    const end = Math.min(now, this.duration)
    const step = Math.max(0, end - this.time)
    // 以遊戲時間 now 的差推進（暫停時 now 不動）；切小步讓積分穩定
    const n = Math.max(1, Math.ceil(step / 0.05))
    const h = step / n
    for (let k = 0; k < n; k++) {
      const t = this.time + h * (k + 1)
      const force = machineForce(t, this.forceRamp)
      this.arms.forEach((a, id) => {
        if (a.outcome !== 'playing') return
        a.angle += (this.rate(id, t) - force) * ANGLE_GAIN * h
        if (a.angle <= 0) {
          a.angle = 0
          a.outcome = 'lost'
          a.endedAt = t
          changed.push({ id, outcome: 'lost' })
        } else if (a.angle >= 100) {
          a.angle = 100
          a.outcome = 'won'
          a.endedAt = t
          changed.push({ id, outcome: 'won' })
        }
      })
    }
    this.time = end
    this.arms.forEach((a) => {
      a.pushes = a.pushes.filter((p) => p.t > this.time - WINDOW)
    })
    return changed
  }

  get now() {
    return this.time
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    return [...this.arms.values()].every((a) => a.outcome !== 'playing')
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.arms.forEach((a, id) => {
      if (a.outcome === 'won') out[id] = round2(1000 + (this.duration - (a.endedAt ?? this.duration)) * 10)
      else if (a.outcome === 'lost') out[id] = round2((a.endedAt ?? 0) * 10)
      else out[id] = round2(500 + a.angle)
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.arms.forEach((a, id) => {
      if (a.outcome === 'won') out[id] = `${(a.endedAt ?? 0).toFixed(1)} 秒壓倒機器`
      else if (a.outcome === 'lost') out[id] = `撐了 ${(a.endedAt ?? 0).toFixed(1)} 秒`
      else out[id] = `撐到最後（角度 ${Math.round(a.angle)}）`
    })
    return out
  }
}
