/**
 * 028 投籃高手：純規則，不碰畫面。
 * - 揮動的 power（0..1）決定拋物線距離；籃框的「理想力道」中心 c 一開始是 0.625
 *   - |power − c| ≤ SWISH_HALF（預設 0.6～0.65）：空心 3 分
 *   - |power − c| ≤ MAKE_HALF（預設 0.55～0.7）：命中 2 分
 *   - 再偏 RIM_EXTRA 以內：擦框，50% 機率滾進（2 分），用回合種子亂數
 *   - 其他：不進
 * - 籃框每 SHIFT_EVERY 秒微調一次距離，所有人用同一個序列（建構時用種子亂數產生）
 * - 每次出手後 COOLDOWN_MS 內的揮動不算
 */
export const BASE_IDEAL = 0.625
export const SWISH_HALF = 0.025
export const MAKE_HALF = 0.075
export const RIM_EXTRA = 0.04
export const SHIFT_EVERY = 5
export const SHIFT_STEP = 0.16 // 每次微調最多 ±0.08
export const IDEAL_MIN = 0.45
export const IDEAL_MAX = 0.8
export const COOLDOWN_MS = 1000

export type ShotKind = 'swish' | 'make' | 'rim-in' | 'rim-out' | 'short' | 'long'

export interface Shot {
  kind: ShotKind
  points: number
  power: number
  ideal: number
  at: number // 遊戲時間（秒）
}

export interface Shooter {
  score: number
  attempts: number
  made: number
  swishes: number
  lastShotMs: number
  last: Shot | null
}

/** 依種子亂數產生每段 SHIFT_EVERY 秒的理想力道 */
export function idealSchedule(duration: number, random: () => number): number[] {
  const n = Math.ceil(duration / SHIFT_EVERY) + 1
  const out = [BASE_IDEAL]
  for (let i = 1; i < n; i++) {
    const next = out[i - 1] + (random() - 0.5) * SHIFT_STEP
    out.push(Math.round(Math.max(IDEAL_MIN, Math.min(IDEAL_MAX, next)) * 1000) / 1000)
  }
  return out
}

export function judge(power: number, ideal: number, random: () => number): { kind: ShotKind; points: number } {
  const d = Math.abs(power - ideal)
  const eps = 1e-9
  if (d <= SWISH_HALF + eps) return { kind: 'swish', points: 3 }
  if (d <= MAKE_HALF + eps) return { kind: 'make', points: 2 }
  if (d <= MAKE_HALF + RIM_EXTRA + eps) return random() < 0.5 ? { kind: 'rim-in', points: 2 } : { kind: 'rim-out', points: 0 }
  return { kind: power < ideal ? 'short' : 'long', points: 0 }
}

export class BasketShotLogic {
  shooters = new Map<string, Shooter>()
  readonly schedule: number[]

  constructor(
    ids: string[],
    readonly duration: number,
    private random: () => number,
    readonly shotCooldownMs = COOLDOWN_MS,
  ) {
    this.schedule = idealSchedule(duration, random)
    ids.forEach((id) => this.shooters.set(id, { score: 0, attempts: 0, made: 0, swishes: 0, lastShotMs: -Infinity, last: null }))
  }

  /** 遊戲時間 t 秒時籃框的理想力道 */
  idealAt(t: number) {
    const i = Math.max(0, Math.min(this.schedule.length - 1, Math.floor(t / SHIFT_EVERY)))
    return this.schedule[i]
  }

  /** 下次換位置的遊戲時間 */
  nextShiftAt(t: number) {
    return (Math.floor(Math.max(0, t) / SHIFT_EVERY) + 1) * SHIFT_EVERY
  }

  /** 出手；回傳這一球結果，不算數（冷卻中、結束、非名單）回傳 null */
  shoot(id: string, power: number, atMs: number, gameTime: number): Shot | null {
    const s = this.shooters.get(id)
    if (!s || this.isOver(gameTime)) return null
    if (atMs - s.lastShotMs < this.shotCooldownMs) return null
    const p = Number.isFinite(power) ? Math.max(0, Math.min(1, power)) : 0
    s.lastShotMs = atMs
    const ideal = this.idealAt(gameTime)
    const { kind, points } = judge(p, ideal, this.random)
    s.attempts += 1
    if (points > 0) s.made += 1
    if (kind === 'swish') s.swishes += 1
    s.score += points
    s.last = { kind, points, power: p, ideal, at: gameTime }
    return s.last
  }

  isOver(gameTime: number) {
    return gameTime >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.shooters.forEach((s, id) => (out[id] = s.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.shooters.forEach((s, id) => (out[id] = `${s.score} 分（${s.made}/${s.attempts} 進，空心 ${s.swishes}）`))
    return out
  }
}

/** Below the rim-contact band a shorter shot must also peak lower. */
export function shotReach(shot: Shot) {
  return shot.kind === 'short' ? Math.min(1, shot.power / (shot.ideal - MAKE_HALF - RIM_EXTRA)) : 1
}
