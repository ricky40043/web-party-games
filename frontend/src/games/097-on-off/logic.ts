/**
 * 097 開關陷阱：一對多輪替。
 * 場上 4 塊彩色地板。每段一位開關手，其餘是挑戰者；每輪挑戰者選一塊站上去，
 * 開關手同時選一塊「關掉」，揭曉時站在被關地板上的人掉下去（本段出局）。
 *
 * 計分換算到同一尺度：挑戰者每撐過一輪 +1；開關手每讓一人掉下去拿 KEEPER_FACTOR / m 分
 * （m = 本段挑戰者人數）。亂選時每輪存活率 q = 3/4，取 KEEPER_FACTOR = q/(1-q) = 3，
 * 兩邊的期望總分剛好相同：Σq^k = 3 × (1 - q^5)。
 */

export const TILES = [
  { id: 'red', name: '紅', color: '#ff4d6d' },
  { id: 'blue', name: '藍', color: '#3a86ff' },
  { id: 'green', name: '綠', color: '#2ec27e' },
  { id: 'yellow', name: '黃', color: '#ffc21a' },
] as const
export type TileId = (typeof TILES)[number]['id']
export const TILE_IDS: TileId[] = TILES.map((t) => t.id)
export const isTile = (v: unknown): v is TileId => typeof v === 'string' && (TILE_IDS as string[]).includes(v)
export const tileName = (id: TileId) => TILES.find((t) => t.id === id)!.name

export const ROUNDS_PER_SEGMENT = 5
export const INTRO_SEC = 1.2
export const CHOOSE_SEC = 3
export const REVEAL_SEC = 1.3
export const SEGMENT_SEC = INTRO_SEC + ROUNDS_PER_SEGMENT * (CHOOSE_SEC + REVEAL_SEC)
export const KEEPER_FACTOR = 3

export function segmentsThatFit(players: number, duration: number): number {
  return Math.max(1, Math.min(players, Math.floor(duration / SEGMENT_SEC)))
}

export function durationForAll(players: number): number {
  return Math.ceil(players * SEGMENT_SEC)
}

export interface PlayerStats {
  score: number
  drops: number // 當開關手時讓人掉下去的人次
  survived: number // 當挑戰者時撐過的輪數
}

export interface RoundOutcome {
  off: TileId
  fell: string[]
  safe: string[]
  choices: Record<string, TileId>
}

export class OnOffLogic {
  readonly stats = new Map<string, PlayerStats>()
  keeper = ''
  alive = new Set<string>()

  constructor(readonly ids: string[], readonly keeperPoints = KEEPER_FACTOR) {
    ids.forEach((id) => this.stats.set(id, { score: 0, drops: 0, survived: 0 }))
  }

  beginSegment(keeper: string) {
    this.keeper = keeper
    this.alive = new Set(this.ids.filter((id) => id !== keeper))
  }

  /** 結算一輪；choices 需包含每位存活挑戰者（沒選的由呼叫端補隨機），其他 id 會被忽略 */
  resolveRound(off: TileId, choices: Record<string, TileId>): RoundOutcome {
    const alive = [...this.alive].filter((id) => isTile(choices[id]))
    const fell = alive.filter((id) => choices[id] === off)
    const safe = alive.filter((id) => choices[id] !== off)
    const m = this.ids.length - 1
    const k = this.stats.get(this.keeper)
    if (k && m > 0) {
      k.drops += fell.length
      k.score += (this.keeperPoints * fell.length) / m
    }
    safe.forEach((id) => {
      const s = this.stats.get(id)!
      s.survived++
      s.score += 1
    })
    fell.forEach((id) => this.alive.delete(id))
    const picked: Record<string, TileId> = {}
    alive.forEach((id) => (picked[id] = choices[id]))
    return { off, fell, safe, choices: picked }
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
    this.stats.forEach((s, id) => (out[id] = `${this.score(id).toFixed(1)} 分（陷害 ${s.drops}・撐過 ${s.survived} 輪）`))
    return out
  }
}
