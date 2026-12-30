import { tiedRanks } from '@/sdk/ranks'
import type { GameResult, RosterPlayer } from '@/sdk/types'

export type BingoPhase = 'calling' | 'finished'

export interface BingoOptions {
  /** 賓果卡邊長（4 或 5） */
  boardSize?: number
  /** 達成幾條連線獲勝 */
  targetLines?: number
  /** 每次自動開號間隔（秒） */
  callSeconds?: number
}

export interface BingoCellFeedback {
  kind: 'marked' | 'line' | 'bingo' | 'uncalled' | 'already' | 'shuffled' | 'locked' | 'info'
  message: string
  seq: number
  number?: number
}

export interface BingoWishItem {
  number: number
  count: number
}

export interface BingoLeaderboardRow {
  id: string
  name: string
  hex: string
  emoji: string
  lines: number
  markedCount: number
  score: number
  rank: number
  online: boolean
  isWinner: boolean
  wishNumber: number | null
}

/** 僅傳送給該玩家本人的私密視圖，不包含他人盤面或未抽出號碼池 */
export interface BingoPlayerView {
  phase: BingoPhase
  boardSize: number
  maxNumber: number
  targetLines: number
  callSeconds: number
  calledNumbers: number[]
  latestNumber: number | null
  nextCallIn: number
  poolRemaining: number
  canShuffle: boolean
  card: number[]
  marked: number[]
  lineCells: number[]
  lines: number
  markedCount: number
  score: number
  rank: number
  wishNumber: number | null
  feedback: BingoCellFeedback | null
  leaderboard: BingoLeaderboardRow[]
  /** 冠軍；搶先連線只有一位，逾時結算同分時並列 */
  winnerIds: string[]
  winnerName: string | null
  /** 有人達成目標連線（不是逾時結算） */
  bingo: boolean
  isWinner: boolean
}

export interface BingoPlayerState {
  id: string
  name: string
  hex: string
  emoji: string
  card: number[]
  marked: Set<number>
  lineCells: Set<number>
  lines: number
  score: number
  rank: number
  online: boolean
  wishNumber: number | null
  reachedAtSeq: number | null
  feedback: BingoCellFeedback | null
}

export const MARK_POINTS = 10
export const LINE_POINTS = 100
export const BINGO_BONUS = 200
/** 開局第一球的暖身倒數上限（秒），讓玩家有時間重洗卡片又能迅速進入開號互動 */
export const FIRST_CALL_MAX_DELAY = 2.5
/** 號碼池抽空後等待最後補劃的時間（秒） */
export const FINAL_GRACE_SECONDS = 15

export function clampBoardSize(raw?: number): 4 | 5 {
  return raw === 4 ? 4 : 5
}

export function clampTargetLines(raw: number | undefined, boardSize: number): number {
  const maxPossible = boardSize * 2 + 2
  const fallback = 3
  const val = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : fallback
  return Math.max(1, Math.min(maxPossible, val))
}

export function clampCallSeconds(raw?: number): number {
  const val = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : 8
  return Math.max(3, Math.min(30, val))
}

export function shuffleNumbers(items: number[], rng: () => number): number[] {
  const arr = items.slice()
  for (let i = arr.length - 1; i > 0; i--) {
    const r = Math.min(0.9999999, Math.max(0, rng()))
    const j = Math.floor(r * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

export function generateBingoCard(boardSize: number, rng: () => number): number[] {
  const total = boardSize * boardSize
  const nums = Array.from({ length: total }, (_, i) => i + 1)
  return shuffleNumbers(nums, rng)
}

/** 計算橫、直、雙對角線完成條數與屬於已完成連線的格子索引 */
export function countLines(boardSize: number, marked: ReadonlySet<number>): { count: number; cells: number[]; lines: number[][] } {
  const completed: number[][] = []
  const cellSet = new Set<number>()

  for (let i = 0; i < boardSize; i++) {
    const row: number[] = []
    const col: number[] = []
    for (let j = 0; j < boardSize; j++) {
      row.push(i * boardSize + j)
      col.push(j * boardSize + i)
    }
    if (row.every((idx) => marked.has(idx))) {
      completed.push(row)
      for (const idx of row) cellSet.add(idx)
    }
    if (col.every((idx) => marked.has(idx))) {
      completed.push(col)
      for (const idx of col) cellSet.add(idx)
    }
  }

  const diagA: number[] = []
  const diagB: number[] = []
  for (let i = 0; i < boardSize; i++) {
    diagA.push(i * boardSize + i)
    diagB.push(i * boardSize + (boardSize - 1 - i))
  }
  if (diagA.every((idx) => marked.has(idx))) {
    completed.push(diagA)
    for (const idx of diagA) cellSet.add(idx)
  }
  if (diagB.every((idx) => marked.has(idx))) {
    completed.push(diagB)
    for (const idx of diagB) cellSet.add(idx)
  }

  return {
    count: completed.length,
    cells: [...cellSet].sort((a, b) => a - b),
    lines: completed,
  }
}

export class PartyBingoEngine {
  readonly boardSize: 4 | 5
  readonly maxNumber: number
  readonly targetLines: number
  readonly callSeconds: number

  phase: BingoPhase = 'calling'
  readonly calledNumbers: number[] = []
  readonly calledSet = new Set<number>()
  /** 私有未抽出號碼池：絕不外流至 playerView */
  private remainingPool: number[] = []
  private readonly rng: () => number
  private readonly playerMap = new Map<string, BingoPlayerState>()
  private readonly playerOrder: string[] = []

  nextCallIn: number
  graceRemaining = FINAL_GRACE_SECONDS
  winnerIds: string[] = []
  bingo = false
  private feedbackSeq = 0
  private winSeq = 0
  lastCalledAtSeq = 0

  constructor(players: RosterPlayer[], options: BingoOptions = {}, rng: () => number = Math.random) {
    this.rng = rng
    this.boardSize = clampBoardSize(options.boardSize)
    this.maxNumber = this.boardSize * this.boardSize
    this.targetLines = clampTargetLines(options.targetLines, this.boardSize)
    this.callSeconds = clampCallSeconds(options.callSeconds)

    const allNums = Array.from({ length: this.maxNumber }, (_, i) => i + 1)
    this.remainingPool = shuffleNumbers(allNums, this.rng)
    this.nextCallIn = Math.min(this.callSeconds, FIRST_CALL_MAX_DELAY)

    for (const p of players) {
      this.playerOrder.push(p.id)
      this.playerMap.set(p.id, {
        id: p.id,
        name: p.name,
        hex: p.hex,
        emoji: p.emoji || '🎱',
        card: generateBingoCard(this.boardSize, this.rng),
        marked: new Set<number>(),
        lineCells: new Set<number>(),
        lines: 0,
        score: 0,
        rank: 0,
        online: true,
        wishNumber: null,
        reachedAtSeq: null,
        feedback: null,
      })
    }
  }

  get latestNumber(): number | null {
    return this.calledNumbers.length > 0 ? this.calledNumbers[this.calledNumbers.length - 1] : null
  }

  get canShuffle(): boolean {
    return this.phase === 'calling' && this.calledNumbers.length === 0
  }

  get poolRemaining(): number {
    return this.remainingPool.length
  }

  getPlayer(playerId: string): BingoPlayerState | undefined {
    return this.playerMap.get(playerId)
  }

  allPlayers(): BingoPlayerState[] {
    return this.playerOrder.map((id) => this.playerMap.get(id)!).filter(Boolean)
  }

  private setFeedback(p: BingoPlayerState, kind: BingoCellFeedback['kind'], message: string, number?: number) {
    this.feedbackSeq += 1
    p.feedback = { kind, message, seq: this.feedbackSeq, number }
  }

  shuffleCard(playerId: string): boolean {
    const p = this.playerMap.get(playerId)
    if (!p) return false
    if (!this.canShuffle) {
      this.setFeedback(p, 'locked', '已開始開號，卡片已鎖定無法重洗')
      return false
    }
    p.card = generateBingoCard(this.boardSize, this.rng)
    p.wishNumber = null
    this.setFeedback(p, 'shuffled', '已為你重洗全新賓果卡！')
    return true
  }

  /** 抽出下一顆號碼球；開出第 1 球後即鎖定所有玩家的賓果卡 */
  callNextNumber(): number | null {
    if (this.phase !== 'calling') return null
    if (this.remainingPool.length === 0) return null
    const next = this.remainingPool.pop()!
    this.calledNumbers.push(next)
    this.calledSet.add(next)
    this.lastCalledAtSeq += 1
    this.nextCallIn = this.remainingPool.length > 0 ? this.callSeconds : 0
    for (const p of this.playerMap.values()) {
      if (p.wishNumber === next) {
        p.wishNumber = null
        this.setFeedback(p, 'info', `🎯 你許願的 ${next} 號開出來了！快點標記！`, next)
      }
    }
    return next
  }

  /** 玩家點擊格子：若已開號則劃記並計分；未開號則拒絕劃記並轉為「許願喊號」提示 */
  tapCell(playerId: string, cellIndex: number): { ok: boolean; reason: BingoCellFeedback['kind']; newLines: number; won: boolean } {
    const p = this.playerMap.get(playerId)
    if (!p || this.phase !== 'calling') {
      return { ok: false, reason: 'locked', newLines: 0, won: false }
    }
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= this.maxNumber) {
      return { ok: false, reason: 'info', newLines: 0, won: false }
    }
    const num = p.card[cellIndex]
    if (p.marked.has(cellIndex)) {
      this.setFeedback(p, 'already', `${num} 號已經劃記過了`, num)
      return { ok: false, reason: 'already', newLines: 0, won: false }
    }
    if (!this.calledSet.has(num)) {
      p.wishNumber = num
      this.setFeedback(p, 'uncalled', `${num} 號還沒開出！已幫你喊號許願`, num)
      return { ok: false, reason: 'uncalled', newLines: 0, won: false }
    }

    p.marked.add(cellIndex)
    if (p.wishNumber === num) p.wishNumber = null
    p.score += MARK_POINTS

    const prevLines = p.lines
    const lineInfo = countLines(this.boardSize, p.marked)
    p.lines = lineInfo.count
    p.lineCells = new Set(lineInfo.cells)
    const newLines = Math.max(0, p.lines - prevLines)

    if (newLines > 0) {
      p.score += newLines * LINE_POINTS
    }

    let won = false
    if (p.lines >= this.targetLines && !this.bingo) {
      this.winSeq += 1
      p.reachedAtSeq = this.winSeq
      p.score += BINGO_BONUS
      this.bingo = true
      this.winnerIds = [p.id]
      this.phase = 'finished'
      this.assignRanks()
      this.setFeedback(p, 'bingo', `🎉 BINGO！搶先達成 ${p.lines} 條連線！+${BINGO_BONUS} 冠軍獎勵`, num)
      won = true
    } else if (newLines > 0) {
      this.setFeedback(p, 'line', `✨ 劃中 ${num} 號，新增 ${newLines} 條連線！+${MARK_POINTS + newLines * LINE_POINTS} 分`, num)
    } else {
      this.setFeedback(p, 'marked', `✅ 劃中 ${num} 號！+${MARK_POINTS} 分`, num)
    }

    return { ok: true, reason: won ? 'bingo' : newLines > 0 ? 'line' : 'marked', newLines, won }
  }

  /** 玩家手動設定想喊的號碼（未開出時有效） */
  setWishNumber(playerId: string, num: number): boolean {
    const p = this.playerMap.get(playerId)
    if (!p || this.phase !== 'calling') return false
    if (!Number.isInteger(num) || num < 1 || num > this.maxNumber) return false
    if (this.calledSet.has(num)) return false
    p.wishNumber = num
    this.setFeedback(p, 'uncalled', `📣 你許願想喊 ${num} 號！`, num)
    return true
  }

  tick(dt: number): { calledNumber: number | null; finishedNow: boolean } {
    if (this.phase !== 'calling' || !Number.isFinite(dt) || dt <= 0) {
      return { calledNumber: null, finishedNow: false }
    }
    if (this.remainingPool.length > 0) {
      this.nextCallIn -= dt
      if (this.nextCallIn <= 0) {
        const num = this.callNextNumber()
        return { calledNumber: num, finishedNow: false }
      }
      return { calledNumber: null, finishedNow: false }
    }

    this.graceRemaining = Math.max(0, this.graceRemaining - dt)
    if (this.graceRemaining <= 0) {
      this.forceFinish()
      return { calledNumber: null, finishedNow: true }
    }
    return { calledNumber: null, finishedNow: false }
  }

  setOnline(playerId: string, online: boolean): boolean {
    const p = this.playerMap.get(playerId)
    if (!p || p.online === online) return false
    p.online = online
    return true
  }

  wishLeaderboard(): BingoWishItem[] {
    const counts = new Map<number, number>()
    for (const p of this.playerMap.values()) {
      if (p.wishNumber !== null && !this.calledSet.has(p.wishNumber)) {
        counts.set(p.wishNumber, (counts.get(p.wishNumber) ?? 0) + 1)
      }
    }
    return [...counts.entries()]
      .map(([number, count]) => ({ number, count }))
      .sort((a, b) => b.count - a.count || a.number - b.number)
  }

  leaderboard(): BingoLeaderboardRow[] {
    const rows = this.allPlayers().map((p) => ({
      id: p.id,
      name: p.name,
      hex: p.hex,
      emoji: p.emoji,
      lines: p.lines,
      markedCount: p.marked.size,
      score: p.score,
      rank: p.rank,
      online: p.online,
      isWinner: this.winnerIds.includes(p.id),
      wishNumber: p.wishNumber,
    }))
    rows.sort((a, b) => {
      if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1
      // 結算後以分數為準，名次才會和正式結果一致
      if (this.phase === 'finished' && b.score !== a.score) return b.score - a.score
      if (b.lines !== a.lines) return b.lines - a.lines
      if (b.score !== a.score) return b.score - a.score
      if (b.markedCount !== a.markedCount) return b.markedCount - a.markedCount
      return a.name.localeCompare(b.name)
    })
    // 結算時同分同名次，和正式名次一致
    const ties = this.phase === 'finished' ? tiedRanks(rows.map((r) => r.score)) : null
    rows.forEach((row, idx) => {
      row.rank = ties ? ties[idx] : idx + 1
    })
    return rows
  }

  private assignRanks() {
    const sorted = this.leaderboard()
    sorted.forEach((row) => {
      const p = this.playerMap.get(row.id)
      if (p) p.rank = row.rank
    })
  }

  winnerNames(): string | null {
    return this.winnerIds.map((id) => this.playerMap.get(id)?.name ?? '').join('、') || null
  }

  forceFinish() {
    if (this.phase === 'finished') return
    this.phase = 'finished'
    // 沒有人連線成功：分數最高的人並列冠軍，和正式名次一致；全場 0 分就沒有冠軍
    const top = Math.max(0, ...this.allPlayers().map((p) => p.score))
    if (top > 0) this.winnerIds = this.allPlayers().filter((p) => p.score === top).map((p) => p.id)
    this.assignRanks()
  }

  playerView(playerId: string): BingoPlayerView | null {
    const p = this.playerMap.get(playerId)
    if (!p) return null
    const lb = this.leaderboard()
    const rank = lb.find((row) => row.id === p.id)?.rank ?? 0
    return {
      phase: this.phase,
      boardSize: this.boardSize,
      maxNumber: this.maxNumber,
      targetLines: this.targetLines,
      callSeconds: this.callSeconds,
      calledNumbers: this.calledNumbers.slice(),
      latestNumber: this.latestNumber,
      nextCallIn: Math.max(0, Math.ceil(this.remainingPool.length > 0 ? this.nextCallIn : this.graceRemaining)),
      poolRemaining: this.remainingPool.length,
      canShuffle: this.canShuffle,
      card: p.card.slice(),
      marked: [...p.marked].sort((a, b) => a - b),
      lineCells: [...p.lineCells].sort((a, b) => a - b),
      lines: p.lines,
      markedCount: p.marked.size,
      score: p.score,
      rank,
      wishNumber: p.wishNumber,
      feedback: p.feedback ? { ...p.feedback } : null,
      leaderboard: lb,
      winnerIds: [...this.winnerIds],
      winnerName: this.winnerNames(),
      bingo: this.bingo,
      isWinner: this.winnerIds.includes(p.id),
    }
  }

  getResult(): GameResult {
    this.assignRanks()
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.allPlayers()) {
      scores[p.id] = p.score
      const trophy = this.winnerIds.includes(p.id) ? ' 🏆' : ''
      details[p.id] = `${p.lines} 條連線・劃中 ${p.marked.size} 格${trophy}`
    }
    return { scores, details }
  }
}
