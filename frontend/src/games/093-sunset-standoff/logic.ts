/**
 * 093 夕陽對決：一對多輪替。
 * 每段一位守門員，其餘是躲藏者；每輪所有人用「掃動準星 + 單鍵鎖定」選左／中／右。
 * 守門員猜中的躲藏者被水球淋濕（0 分），沒被猜中的躲藏者 +1。
 *
 * 計分換算到同一尺度：亂猜時躲藏者每輪期望 2/3 分；守門員每輪命中 k 人（共 m 個躲藏者）
 * 拿 KEEPER_FACTOR × k / m 分，亂猜期望也是 2/3。所以不管輪到幾次守門員，分數都可以直接比。
 */

export type Side = 0 | 1 | 2
export const SIDE_NAMES = ['左邊', '中間', '右邊'] as const
export const SIDE_ARROWS = ['⬅️', '⏺️', '➡️'] as const

export const ROUNDS_PER_SEGMENT = 4
export const INTRO_SEC = 1.4
export const AIM_SEC = 2.6
export const REVEAL_SEC = 1.4
export const SEGMENT_SEC = INTRO_SEC + ROUNDS_PER_SEGMENT * (AIM_SEC + REVEAL_SEC)
/** 守門員命中的換算係數：亂猜命中率 p = 1/3，(1-p)/p = 2 */
export const KEEPER_FACTOR = 2

/** 時間內能放幾段（每段一位守門員），最多每人一次 */
export function segmentsThatFit(players: number, duration: number): number {
  return Math.max(1, Math.min(players, Math.floor(duration / SEGMENT_SEC)))
}

/** 8 人全部輪到一次需要的秒數 */
export function durationForAll(players: number): number {
  return Math.ceil(players * SEGMENT_SEC)
}

/** 準星在 0..1 之間來回掃（三角波），t 秒、period 秒走完一趟來回 */
export function sweepPos(t: number, period: number, phase = 0): number {
  const u = (((t / period + phase) % 1) + 1) % 1
  return u < 0.5 ? u * 2 : 2 - u * 2
}

export function zoneOf(pos: number): Side {
  return pos < 1 / 3 ? 0 : pos < 2 / 3 ? 1 : 2
}

export interface RoundOutcome {
  keeper: string
  throwSide: Side
  wet: string[]
  dry: string[]
  choices: Record<string, Side>
}

export interface PlayerStats {
  score: number
  hits: number // 當守門員時命中人次
  dodges: number // 當躲藏者時躲過次數
  soaked: number // 被淋濕次數
}

export class StandoffLogic {
  readonly stats = new Map<string, PlayerStats>()

  constructor(readonly ids: string[], readonly keeperPoints = KEEPER_FACTOR) {
    ids.forEach((id) => this.stats.set(id, { score: 0, hits: 0, dodges: 0, soaked: 0 }))
  }

  /**
   * 結算一輪。choices 是每位躲藏者的位置（沒鎖定的人由呼叫端先補隨機位置）。
   * 不在名單內或等於守門員的 id 會被忽略。
   */
  resolveRound(keeper: string, throwSide: Side, choices: Record<string, Side>): RoundOutcome {
    const hiders = this.ids.filter((id) => id !== keeper && choices[id] !== undefined)
    const m = this.ids.length - 1
    const wet = hiders.filter((id) => choices[id] === throwSide)
    const dry = hiders.filter((id) => choices[id] !== throwSide)
    const k = this.stats.get(keeper)
    if (k && m > 0) {
      k.hits += wet.length
      k.score += (this.keeperPoints * wet.length) / m
    }
    dry.forEach((id) => {
      const s = this.stats.get(id)!
      s.dodges++
      s.score += 1
    })
    wet.forEach((id) => this.stats.get(id)!.soaked++)
    const picked: Record<string, Side> = {}
    hiders.forEach((id) => (picked[id] = choices[id]))
    return { keeper, throwSide, wet, dry, choices: picked }
  }

  score(id: string): number {
    return Math.round((this.stats.get(id)?.score ?? 0) * 100) / 100
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.ids.forEach((id) => (out[id] = this.score(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.stats.forEach((s, id) => (out[id] = `${this.score(id).toFixed(1)} 分（命中 ${s.hits}・躲過 ${s.dodges}）`))
    return out
  }
}
