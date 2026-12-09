/**
 * 088 配對高手：純邏輯（不碰 DOM）。
 * 兩隊各有一張 4×6 的翻開圖案牌，裡面 6 對完全相同的圖案混在只差一點點的干擾圖案中。
 * 隊員在手機上點兩格宣告一對：對了消掉、隊伍 +1；錯了該隊員鎖 2 秒。全部找完換新盤。
 */
import { seededRandom } from '@/sdk/random'
import * as teamsUtil from '@/sdk/teams'
import type { Team } from '@/sdk/teams'

export const ROWS = 4
export const COLS = 6
export const CELLS = ROWS * COLS
export const PAIRS = 6
export const LOCK_TIME = 2

/** 圖案三個屬性：符號、底色、點數；完全相同才算一對 */
export const SYMBOLS = ['🍎', '🍋', '🍇', '⭐', '🌸', '🐟', '🍄', '🎈']
export const TILE_COLORS = ['#ff8fab', '#8ecae6', '#b8f2a0', '#ffd166']
export const MAX_DOTS = 3

export interface Pattern {
  sym: number
  color: number
  dots: number // 1..MAX_DOTS
}

export interface Tile extends Pattern {
  /** 已被找到消掉 */
  gone: boolean
}

export const keyOf = (p: Pattern) => `${p.sym}-${p.color}-${p.dots}`
export const cellLabel = (cell: number) => `${String.fromCharCode(65 + Math.floor(cell / COLS))}${(cell % COLS) + 1}`

/**
 * 產生一張盤：6 個基本圖案各出現兩次（成對），另外 12 格是「只改一個屬性」的干擾圖案，
 * 干擾圖案彼此、以及和成對圖案都不重複，所以整張盤剛好 6 對。
 */
export function makeBoard(rnd: () => number, pairCount = PAIRS): Tile[] {
  const used = new Set<string>()
  const bases: Pattern[] = []
  while (bases.length < pairCount) {
    const p = { sym: Math.floor(rnd() * SYMBOLS.length), color: Math.floor(rnd() * TILE_COLORS.length), dots: 1 + Math.floor(rnd() * MAX_DOTS) }
    if (used.has(keyOf(p))) continue
    used.add(keyOf(p))
    bases.push(p)
  }
  const decoys: Pattern[] = []
  const decoyCount = CELLS - pairCount * 2
  for (const b of bases) {
    let made = 0
    let guard = 0
    while (made < 2 && decoys.length < decoyCount && guard++ < 200) {
      const d = { ...b }
      const which = Math.floor(rnd() * 3)
      if (which === 0) d.sym = Math.floor(rnd() * SYMBOLS.length)
      else if (which === 1) d.color = Math.floor(rnd() * TILE_COLORS.length)
      else d.dots = 1 + Math.floor(rnd() * MAX_DOTS)
      if (used.has(keyOf(d))) continue
      used.add(keyOf(d))
      decoys.push(d)
      made++
    }
  }
  // 屬性空間 8×4×3=96 種，一定湊得到 12 個；保險起見仍補齊
  while (decoys.length < decoyCount) {
    const d = { sym: Math.floor(rnd() * SYMBOLS.length), color: Math.floor(rnd() * TILE_COLORS.length), dots: 1 + Math.floor(rnd() * MAX_DOTS) }
    if (used.has(keyOf(d))) continue
    used.add(keyOf(d))
    decoys.push(d)
  }
  const all: Pattern[] = [...bases, ...bases.map((b) => ({ ...b })), ...decoys]
  // Fisher–Yates
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[all[i], all[j]] = [all[j], all[i]]
  }
  return all.map((p) => ({ ...p, gone: false }))
}

export interface TeamBoard {
  team: Team
  tiles: Tile[]
  /** 第幾張盤（0 起算） */
  board: number
  /** 隊伍找到的總對數（跨盤累計） */
  found: number
}

export type TapResult =
  | { kind: 'ignored' }
  | { kind: 'locked'; until: number }
  | { kind: 'select'; cell: number }
  | { kind: 'deselect'; cell: number }
  | { kind: 'match'; cells: [number, number]; teamId: string; cleared: boolean }
  | { kind: 'wrong'; cells: [number, number]; until: number }

export class MatchMakersLogic {
  readonly teams: Team[]
  readonly boards = new Map<string, TeamBoard>()
  readonly teamOf = new Map<string, string>()
  /** 每人找到的對數 */
  readonly pairs = new Map<string, number>()
  /** 每人目前選的第一格 */
  readonly pending = new Map<string, number>()
  /** 每人鎖到何時（遊戲秒） */
  readonly lockedUntil = new Map<string, number>()
  readonly handicap: Record<string, number>
  private seed: number

  constructor(
    ids: string[],
    readonly duration: number,
    random: () => number,
    readonly pairCount = PAIRS,
  ) {
    this.teams = teamsUtil.makeTeams(ids, 2, random)
    this.handicap = teamsUtil.handicap(this.teams)
    // 兩隊用同一串盤面（公平），盤 k 由固定種子產生
    this.seed = Math.floor(random() * 1e9)
    for (const t of this.teams) {
      this.boards.set(t.id, { team: t, tiles: this.boardAt(0), board: 0, found: 0 })
      t.members.forEach((id) => this.teamOf.set(id, t.id))
    }
    ids.forEach((id) => this.pairs.set(id, 0))
  }

  boardAt(k: number) {
    return makeBoard(seededRandom(this.seed + k * 7919), this.pairCount)
  }

  boardOf(playerId: string) {
    const t = this.teamOf.get(playerId)
    return t ? this.boards.get(t) : undefined
  }

  isLocked(id: string, now: number) {
    return (this.lockedUntil.get(id) ?? -1) > now
  }

  tap(id: string, cell: number, now: number): TapResult {
    const b = this.boardOf(id)
    if (!b || !Number.isInteger(cell) || cell < 0 || cell >= CELLS || this.isOver(now)) return { kind: 'ignored' }
    if (this.isLocked(id, now)) return { kind: 'locked', until: this.lockedUntil.get(id)! }
    if (b.tiles[cell].gone) return { kind: 'ignored' }
    const first = this.pending.get(id)
    if (first === undefined || b.tiles[first].gone) {
      this.pending.set(id, cell)
      return { kind: 'select', cell }
    }
    if (first === cell) {
      this.pending.delete(id)
      return { kind: 'deselect', cell }
    }
    this.pending.delete(id)
    const a = b.tiles[first]
    const c = b.tiles[cell]
    if (keyOf(a) !== keyOf(c)) {
      const until = now + LOCK_TIME
      this.lockedUntil.set(id, until)
      return { kind: 'wrong', cells: [first, cell], until }
    }
    a.gone = true
    c.gone = true
    b.found++
    this.pairs.set(id, (this.pairs.get(id) ?? 0) + 1)
    // 隊友選到這兩格的選擇作廢
    for (const m of b.team.members) {
      const p = this.pending.get(m)
      if (p === first || p === cell) this.pending.delete(m)
    }
    const cleared = b.tiles.every((t) => t.gone || !this.hasTwin(b.tiles, t))
    if (cleared) {
      b.board++
      b.tiles = this.boardAt(b.board)
      b.team.members.forEach((m) => this.pending.delete(m))
    }
    return { kind: 'match', cells: [first, cell], teamId: b.team.id, cleared }
  }

  private hasTwin(tiles: Tile[], t: Tile) {
    const k = keyOf(t)
    return tiles.some((o) => o !== t && !o.gone && keyOf(o) === k)
  }

  remainingPairs(teamId: string) {
    const b = this.boards.get(teamId)!
    const seen = new Map<string, number>()
    b.tiles.forEach((t) => !t.gone && seen.set(keyOf(t), (seen.get(keyOf(t)) ?? 0) + 1))
    return [...seen.values()].filter((n) => n >= 2).length
  }

  disconnect(id: string) {
    this.pending.delete(id)
  }

  isOver(now: number) {
    return now >= this.duration
  }

  /** 隊伍分數（含人數補正） */
  teamScore(teamId: string) {
    return this.boards.get(teamId)!.found * (this.handicap[teamId] ?? 1)
  }

  /** 個人原始分數 = 自己找到的對數 × 隊伍補正；隊伍總分 = 隊員相加 */
  scores() {
    const out: Record<string, number> = {}
    this.pairs.forEach((n, id) => (out[id] = Math.round(n * (this.handicap[this.teamOf.get(id)!] ?? 1) * 100) / 100))
    return out
  }

  details() {
    const out: Record<string, string> = {}
    this.pairs.forEach((n, id) => {
      const t = this.boards.get(this.teamOf.get(id)!)!
      out[id] = `${t.team.name} ${t.found} 對｜自己找到 ${n} 對`
    })
    return out
  }

  teamMap() {
    return teamsUtil.teamMap(this.teams)
  }
}
