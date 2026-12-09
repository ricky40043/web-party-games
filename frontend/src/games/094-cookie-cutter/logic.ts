/**
 * 094 餅乾切割：一對多輪替。
 * 每段一位切刀手，其餘人在大餅乾上各有一個標記。每刀前有 MOVE_SEC 秒讓大家移動，
 * 接著切刀手在手機觸控板畫一條直線，整條弦切過餅乾，離線距離 < HIT_R 的人本段出局。
 *
 * 座標：餅乾正規化到 0..1 的正方形，圓心 (0.5, 0.5)、半徑 0.5；觸控板的 0..1 直接對應過來。
 *
 * 計分換算到同一尺度：躲藏者每撐過一刀 +1（每段最多 CUTS 分）；
 * 切刀手每切到一人拿 KEEPER_FACTOR / m 分（m = 本段躲藏者人數），全切光剛好也是 CUTS 分。
 */

export interface Pt {
  x: number
  y: number
}

export const CUTS = 3
export const INTRO_SEC = 1.2
export const MOVE_SEC = 3
export const CUT_SEC = 3
export const REVEAL_SEC = 1
export const SEGMENT_SEC = INTRO_SEC + CUTS * (MOVE_SEC + CUT_SEC + REVEAL_SEC)
/** 切線與標記中心的距離小於這個值就算切到 */
export const HIT_R = 0.07
/** 太短的線（點一下）無法決定方向，不算一刀 */
export const MIN_CUT_LEN = 0.12
/** 標記中心離圓心的最大距離（留在餅乾上） */
export const MARKER_LIMIT = 0.46
export const KEEPER_FACTOR = CUTS

export function segmentsThatFit(players: number, duration: number): number {
  return Math.max(1, Math.min(players, Math.floor(duration / SEGMENT_SEC)))
}

export function durationForAll(players: number): number {
  return Math.ceil(players * SEGMENT_SEC)
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

/** 把點限制在餅乾內 */
export function clampToCookie(p: Pt): Pt {
  const dx = p.x - 0.5
  const dy = p.y - 0.5
  const d = Math.hypot(dx, dy)
  if (d <= MARKER_LIMIT) return { x: p.x, y: p.y }
  const k = MARKER_LIMIT / d
  return { x: 0.5 + dx * k, y: 0.5 + dy * k }
}

/** 點到「通過 a、b 的無限直線」的距離 */
export function distToLine(p: Pt, a: Pt, b: Pt): number {
  const len = dist(a, b)
  if (len < 1e-9) return dist(p, a)
  return Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len
}

export function isValidCut(a: Pt, b: Pt): boolean {
  return dist(a, b) >= MIN_CUT_LEN
}

/** 通過 a、b 的直線與餅乾圓的兩個交點（畫刀痕用）；不相交回傳 null */
export function chord(a: Pt, b: Pt): [Pt, Pt] | null {
  const len = dist(a, b)
  if (len < 1e-9) return null
  const dx = (b.x - a.x) / len
  const dy = (b.y - a.y) / len
  const fx = a.x - 0.5
  const fy = a.y - 0.5
  const bq = fx * dx + fy * dy
  const cq = fx * fx + fy * fy - 0.25
  const disc = bq * bq - cq
  if (disc < 0) return null
  const s = Math.sqrt(disc)
  const t1 = -bq - s
  const t2 = -bq + s
  return [
    { x: a.x + dx * t1, y: a.y + dy * t1 },
    { x: a.x + dx * t2, y: a.y + dy * t2 },
  ]
}

/** 每段開始時，把躲藏者平均排在餅乾上的一圈 */
export function startPositions(ids: string[], turn = 0): Record<string, Pt> {
  const out: Record<string, Pt> = {}
  ids.forEach((id, i) => {
    const a = (i / Math.max(1, ids.length)) * Math.PI * 2 + turn
    out[id] = { x: 0.5 + Math.cos(a) * 0.3, y: 0.5 + Math.sin(a) * 0.3 }
  })
  return out
}

export interface PlayerStats {
  score: number
  hits: number // 當切刀手時切到的人數
  survived: number // 當躲藏者時撐過的刀數
}

export interface CutOutcome {
  line: [Pt, Pt] | null
  out: string[]
  survivors: string[]
}

export class CookieLogic {
  readonly stats = new Map<string, PlayerStats>()
  keeper = ''
  /** 本段還沒被切到的躲藏者 */
  alive = new Set<string>()

  constructor(readonly ids: string[], readonly keeperPoints = KEEPER_FACTOR){
    ids.forEach((id) => this.stats.set(id, { score: 0, hits: 0, survived: 0 }))
  }

  beginSegment(keeper: string) {
    this.keeper = keeper
    this.alive = new Set(this.ids.filter((id) => id !== keeper))
  }

  /** 結算一刀；line 為 null 代表切刀手沒切（所有存活者都撐過） */
  resolveCut(line: [Pt, Pt] | null, positions: Record<string, Pt>): CutOutcome {
    const valid = line && isValidCut(line[0], line[1]) ? line : null
    const alive = [...this.alive]
    const out = valid ? alive.filter((id) => positions[id] && distToLine(positions[id], valid[0], valid[1]) < HIT_R) : []
    const survivors = alive.filter((id) => !out.includes(id))
    const m = this.ids.length - 1
    const k = this.stats.get(this.keeper)
    if (k && m > 0) {
      k.hits += out.length
      k.score += (this.keeperPoints * out.length) / m
    }
    survivors.forEach((id) => {
      const s = this.stats.get(id)!
      s.survived++
      s.score += 1
    })
    out.forEach((id) => this.alive.delete(id))
    return { line: valid, out, survivors }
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
    this.stats.forEach((s, id) => (out[id] = `${this.score(id).toFixed(1)} 分（切到 ${s.hits}・撐過 ${s.survived} 刀）`))
    return out
  }
}
