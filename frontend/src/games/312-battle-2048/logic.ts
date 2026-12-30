import { tiedRanks } from '@/sdk/ranks'
import type { GameResult, RosterPlayer } from '@/sdk/types'

export const GRID_SIZE = 4
export const MILESTONE_BONUS = 500

export type Direction = 'up' | 'down' | 'left' | 'right'
export type Grid = number[][]
export type Battle2048Phase = 'playing' | 'ended'

export interface Battle2048Options {
  durationSec?: number
  targetTile?: number
}

export interface NormalizedBattle2048Options {
  durationSec: number
  targetTile: number
}

export interface TileStyle {
  bg: string
  fg: string
  glow?: string
  border?: string
}

export interface SlideLineResult {
  line: number[]
  gained: number
  moved: boolean
  mergedIndices: number[]
}

export interface ApplyMoveResult {
  grid: Grid
  gained: number
  moved: boolean
  mergedCells: Array<[number, number]>
}

export interface SpawnResult {
  row: number
  col: number
  value: number
}

export interface PlayerMoveOutcome {
  moved: boolean
  gained: number
  reachedTargetNow: boolean
  firstToTargetNow: boolean
  stuckNow: boolean
}

export interface PlayerBoardState {
  id: string
  grid: Grid
  score: number
  mergeScore: number
  milestoneBonus: number
  reachedTarget: boolean
  isFirstToTarget: boolean
  maxTile: number
  moves: number
  resets: number
  stuck: boolean
  lastSpawn: [number, number] | null
  lastMerged: Array<[number, number]>
  lastMoveSeq: number
  online: boolean
}

export interface MilestoneEvent {
  seq: number
  playerId: string
  playerName: string
  targetTile: number
  bonus: number
}

export interface Battle2048PlayerView {
  phase: Battle2048Phase
  remainingSec: number
  durationSec: number
  targetTile: number
  grid: Grid
  score: number
  mergeScore: number
  milestoneBonus: number
  reachedTarget: boolean
  isFirstToTarget: boolean
  firstWinnerName: string | null
  maxTile: number
  moves: number
  resets: number
  stuck: boolean
  rank: number
  totalPlayers: number
  leaderScore: number
  lastSpawn: [number, number] | null
  lastMerged: Array<[number, number]>
  lastMoveSeq: number
  milestoneEvent: { seq: number; text: string } | null
}

const VALID_DIRS: ReadonlySet<string> = new Set<Direction>(['up', 'down', 'left', 'right'])

export function isValidDirection(value: unknown): value is Direction {
  return typeof value === 'string' && VALID_DIRS.has(value)
}

/** 參考原版 2048 暖色盤並強化高階方塊在深色玻璃舞台的對比與發光層次 */
export function getTileStyle(value: number): TileStyle {
  switch (value) {
    case 0:
      return { bg: 'rgba(255,255,255,0.08)', fg: 'transparent', border: 'rgba(255,255,255,0.06)' }
    case 2:
      return { bg: '#eee4da', fg: '#5c534a' }
    case 4:
      return { bg: '#ede0c8', fg: '#5c534a' }
    case 8:
      return { bg: '#f2b179', fg: '#ffffff' }
    case 16:
      return { bg: '#f59563', fg: '#ffffff' }
    case 32:
      return { bg: '#f67c5f', fg: '#ffffff' }
    case 64:
      return { bg: '#f65e3b', fg: '#ffffff', glow: '0 0 12px rgba(246,94,59,0.45)' }
    case 128:
      return { bg: '#edcf72', fg: '#3b2e07', glow: '0 0 14px rgba(237,207,114,0.45)' }
    case 256:
      return { bg: '#edcc61', fg: '#3b2e07', glow: '0 0 16px rgba(237,204,97,0.52)' }
    case 512:
      return { bg: '#edc850', fg: '#3b2e07', glow: '0 0 18px rgba(237,200,80,0.6)' }
    case 1024:
      return { bg: '#f59e0b', fg: '#ffffff', glow: '0 0 20px rgba(245,158,11,0.65)' }
    case 2048:
      return { bg: '#fbbf24', fg: '#1e1b4b', glow: '0 0 24px rgba(251,191,36,0.8)', border: '#fef08a' }
    case 4096:
      return { bg: '#38bdf8', fg: '#082f49', glow: '0 0 24px rgba(56,189,248,0.8)', border: '#bae6fd' }
    default:
      return { bg: '#c084fc', fg: '#2e1065', glow: '0 0 26px rgba(192,132,252,0.85)', border: '#f3e8ff' }
  }
}

export function createEmptyGrid(): Grid {
  return Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(0))
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => [...row])
}

export function getMaxTile(grid: Grid): number {
  let max = 0
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] > max) max = grid[r][c]
    }
  }
  return max
}

/** 單行向左滑動與合併；單趟掃描確保同次滑動內同格不會二次合併 */
export function slideLineLeft(input: readonly number[]): SlideLineResult {
  const compact: number[] = []
  for (let i = 0; i < GRID_SIZE; i++) {
    if (input[i] !== 0) compact.push(input[i])
  }

  const out: number[] = []
  const mergedIndices: number[] = []
  let gained = 0

  for (let i = 0; i < compact.length; ) {
    if (i + 1 < compact.length && compact[i] === compact[i + 1]) {
      const merged = compact[i] * 2
      mergedIndices.push(out.length)
      out.push(merged)
      gained += merged
      i += 2
    } else {
      out.push(compact[i])
      i += 1
    }
  }

  while (out.length < GRID_SIZE) out.push(0)

  let moved = false
  for (let i = 0; i < GRID_SIZE; i++) {
    if (out[i] !== input[i]) {
      moved = true
      break
    }
  }

  return { line: out, gained, moved, mergedIndices }
}

/** 套用四方向滑動與合併，不修改傳入的 grid */
export function applyMove(grid: Grid, dir: Direction): ApplyMoveResult {
  const next = createEmptyGrid()
  const mergedCells: Array<[number, number]> = []
  let gained = 0
  let moved = false

  if (dir === 'left' || dir === 'right') {
    for (let r = 0; r < GRID_SIZE; r++) {
      const source = dir === 'left' ? [...grid[r]] : [...grid[r]].reverse()
      const res = slideLineLeft(source)
      if (res.moved) moved = true
      gained += res.gained
      const finalRow = dir === 'left' ? res.line : [...res.line].reverse()
      next[r] = finalRow
      for (const idx of res.mergedIndices) {
        const col = dir === 'left' ? idx : GRID_SIZE - 1 - idx
        mergedCells.push([r, col])
      }
    }
  } else {
    for (let c = 0; c < GRID_SIZE; c++) {
      const colVals = Array.from({ length: GRID_SIZE }, (_, r) => grid[r][c])
      const source = dir === 'up' ? colVals : [...colVals].reverse()
      const res = slideLineLeft(source)
      if (res.moved) moved = true
      gained += res.gained
      const finalCol = dir === 'up' ? res.line : [...res.line].reverse()
      for (let r = 0; r < GRID_SIZE; r++) {
        next[r][c] = finalCol[r]
      }
      for (const idx of res.mergedIndices) {
        const row = dir === 'up' ? idx : GRID_SIZE - 1 - idx
        mergedCells.push([row, c])
      }
    }
  }

  return { grid: next, gained, moved, mergedCells }
}

/** 盤面是否仍有空位或相鄰可合併方塊 */
export function canMove(grid: Grid): boolean {
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cur = grid[r][c]
      if (cur === 0) return true
      if (c < GRID_SIZE - 1 && grid[r][c + 1] === cur) return true
      if (r < GRID_SIZE - 1 && grid[r + 1][c] === cur) return true
    }
  }
  return false
}

/** 於空格隨機生成 2（90%）或 4（10%） */
export function spawnRandomTile(grid: Grid, rng: () => number): SpawnResult | null {
  const empty: Array<[number, number]> = []
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] === 0) empty.push([r, c])
    }
  }
  if (empty.length === 0) return null
  const idx = Math.min(empty.length - 1, Math.floor(rng() * empty.length))
  const [row, col] = empty[idx]
  const value = rng() < 0.9 ? 2 : 4
  grid[row][col] = value
  return { row, col, value }
}

function clampDuration(sec: number | undefined): number {
  const v = Number(sec)
  if (!Number.isFinite(v) || v <= 0) return 120
  return Math.max(30, Math.min(230, Math.round(v)))
}

function clampTargetTile(tile: number | undefined): number {
  const v = Number(tile)
  if (!Number.isFinite(v) || v < 16) return 2048
  return Math.round(v)
}

export class Battle2048Engine {
  readonly players: RosterPlayer[]
  readonly opts: NormalizedBattle2048Options
  readonly boards = new Map<string, PlayerBoardState>()
  private readonly rng: () => number
  private readonly playerMap = new Map<string, RosterPlayer>()

  phase: Battle2048Phase = 'playing'
  remainingSec: number
  firstTargetPlayerId: string | null = null
  lastMilestone: MilestoneEvent | null = null
  private milestoneSeq = 0

  constructor(players: RosterPlayer[], opts: Battle2048Options = {}, rng: () => number = Math.random) {
    this.players = [...players]
    this.rng = rng
    this.opts = {
      durationSec: clampDuration(opts.durationSec),
      targetTile: clampTargetTile(opts.targetTile),
    }
    this.remainingSec = this.opts.durationSec

    for (const p of this.players) {
      this.playerMap.set(p.id, p)
      const grid = this.freshBoardGrid()
      this.boards.set(p.id, {
        id: p.id,
        grid,
        score: 0,
        mergeScore: 0,
        milestoneBonus: 0,
        reachedTarget: false,
        isFirstToTarget: false,
        maxTile: getMaxTile(grid),
        moves: 0,
        resets: 0,
        stuck: !canMove(grid),
        lastSpawn: null,
        lastMerged: [],
        lastMoveSeq: 0,
        online: true,
      })
    }
  }

  private freshBoardGrid(): Grid {
    const grid = createEmptyGrid()
    spawnRandomTile(grid, this.rng)
    spawnRandomTile(grid, this.rng)
    return grid
  }

  /** 執行單一玩家滑動；不允許在結束後操作 */
  move(playerId: string, dir: Direction): PlayerMoveOutcome {
    const noop: PlayerMoveOutcome = {
      moved: false,
      gained: 0,
      reachedTargetNow: false,
      firstToTargetNow: false,
      stuckNow: false,
    }
    if (this.phase !== 'playing' || !isValidDirection(dir)) return noop
    const st = this.boards.get(playerId)
    if (!st) return noop

    const res = applyMove(st.grid, dir)
    if (!res.moved) return noop

    st.grid = res.grid
    st.mergeScore += res.gained
    st.score += res.gained
    st.moves += 1
    st.lastMerged = res.mergedCells

    const spawned = spawnRandomTile(st.grid, this.rng)
    st.lastSpawn = spawned ? [spawned.row, spawned.col] : null

    const boardMax = getMaxTile(st.grid)
    if (boardMax > st.maxTile) st.maxTile = boardMax

    let reachedTargetNow = false
    let firstToTargetNow = false
    if (!st.reachedTarget && boardMax >= this.opts.targetTile) {
      st.reachedTarget = true
      reachedTargetNow = true
      if (this.firstTargetPlayerId === null) {
        this.firstTargetPlayerId = playerId
        st.isFirstToTarget = true
        st.milestoneBonus += MILESTONE_BONUS
        st.score += MILESTONE_BONUS
        firstToTargetNow = true
        this.milestoneSeq += 1
        this.lastMilestone = {
          seq: this.milestoneSeq,
          playerId,
          playerName: this.playerMap.get(playerId)?.name ?? '玩家',
          targetTile: this.opts.targetTile,
          bonus: MILESTONE_BONUS,
        }
      }
    }

    st.stuck = !canMove(st.grid)
    st.lastMoveSeq += 1

    return {
      moved: true,
      gained: res.gained,
      reachedTargetNow,
      firstToTargetNow,
      stuckNow: st.stuck,
    }
  }

  /** 卡死時重置盤面並保留總分與里程碑紀錄 */
  resetBoard(playerId: string): boolean {
    if (this.phase !== 'playing') return false
    const st = this.boards.get(playerId)
    if (!st || !st.stuck) return false

    st.grid = this.freshBoardGrid()
    st.resets += 1
    st.stuck = !canMove(st.grid)
    st.lastSpawn = null
    st.lastMerged = []
    st.lastMoveSeq += 1
    const boardMax = getMaxTile(st.grid)
    if (boardMax > st.maxTile) st.maxTile = boardMax
    return true
  }

  setOnline(playerId: string, online: boolean): void {
    const st = this.boards.get(playerId)
    if (st) st.online = online
  }

  /** 推進遊戲時間；回傳 true 代表倒數歸零並切換至 ended */
  tick(dt: number): boolean {
    if (this.phase !== 'playing') return false
    if (dt > 0) {
      this.remainingSec = Math.max(0, this.remainingSec - dt)
    }
    if (this.remainingSec <= 0) {
      this.finish()
      return true
    }
    return false
  }

  finish(): void {
    this.phase = 'ended'
    this.remainingSec = 0
  }

  /** 依總分、最高方塊、少步數排序 */
  rankedPlayers(): RosterPlayer[] {
    return [...this.players].sort((a, b) => {
      const sa = this.boards.get(a.id)
      const sb = this.boards.get(b.id)
      const scoreDiff = (sb?.score ?? 0) - (sa?.score ?? 0)
      if (scoreDiff !== 0) return scoreDiff
      const tileDiff = (sb?.maxTile ?? 0) - (sa?.maxTile ?? 0)
      if (tileDiff !== 0) return tileDiff
      return (sa?.moves ?? 0) - (sb?.moves ?? 0)
    })
  }

  /** 比賽中依序排位（大家都 0 分時不會人人戴皇冠）；結算時同分同名次，和正式名次一致。 */
  placesOf(ranked: readonly RosterPlayer[]): number[] {
    return this.phase === 'ended' ? tiedRanks(ranked.map((p) => this.boards.get(p.id)?.score ?? 0)) : ranked.map((_, i) => i + 1)
  }

  playerView(playerId: string): Battle2048PlayerView {
    const st = this.boards.get(playerId)
    const ranked = this.rankedPlayers()
    const rankIdx = ranked.findIndex((p) => p.id === playerId)
    const leaderScore = ranked.length > 0 ? (this.boards.get(ranked[0].id)?.score ?? 0) : 0
    const firstWinnerName = this.firstTargetPlayerId ? (this.playerMap.get(this.firstTargetPlayerId)?.name ?? null) : null
    const milestoneEvent = this.lastMilestone
      ? {
          seq: this.lastMilestone.seq,
          text: `${this.lastMilestone.playerName} 率先合成 ${this.lastMilestone.targetTile}！+${this.lastMilestone.bonus}`,
        }
      : null

    return {
      phase: this.phase,
      remainingSec: Math.ceil(this.remainingSec),
      durationSec: this.opts.durationSec,
      targetTile: this.opts.targetTile,
      grid: st ? cloneGrid(st.grid) : createEmptyGrid(),
      score: st?.score ?? 0,
      mergeScore: st?.mergeScore ?? 0,
      milestoneBonus: st?.milestoneBonus ?? 0,
      reachedTarget: st?.reachedTarget ?? false,
      isFirstToTarget: st?.isFirstToTarget ?? false,
      firstWinnerName,
      maxTile: st?.maxTile ?? 0,
      moves: st?.moves ?? 0,
      resets: st?.resets ?? 0,
      stuck: st?.stuck ?? false,
      rank: rankIdx >= 0 ? this.placesOf(ranked)[rankIdx] : this.players.length,
      totalPlayers: this.players.length,
      leaderScore,
      lastSpawn: st?.lastSpawn ? [...st.lastSpawn] as [number, number] : null,
      lastMerged: st ? st.lastMerged.map((cell) => [...cell] as [number, number]) : [],
      lastMoveSeq: st?.lastMoveSeq ?? 0,
      milestoneEvent,
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.players) {
      const st = this.boards.get(p.id)
      const score = st?.score ?? 0
      const maxTile = st?.maxTile ?? 0
      scores[p.id] = score
      const badges: string[] = [`${score} 分`, `最高 ${maxTile}`]
      if (st?.isFirstToTarget) badges.push(`👑首達${this.opts.targetTile}`)
      else if (st?.reachedTarget) badges.push(`🎯達標`)
      if ((st?.resets ?? 0) > 0) badges.push(`重置${st!.resets}次`)
      details[p.id] = badges.join(' · ')
    }
    return { scores, details }
  }
}
