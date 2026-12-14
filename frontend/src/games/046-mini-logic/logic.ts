/**
 * 046 數字小方塊：純規則，不碰畫面。
 * - 共 5 題，盤面由小到大：3×3 → 4×4 → 4×4 → 5×5 → 5×5（N×N 拉丁方：每列、每欄 1～N 各一次）
 * - 每題挖掉多格（3×3 挖 4、4×4 挖 7、5×5 挖 11），保證整盤只有一種填法；只問其中一格（標「?」）
 * - 手機 1～N 按鈕；每人每題只能作答一次，答錯 0 分並鎖住
 * - 公布時答對者依作答時間（伺服器時鐘 ms）先後拿 100 / 80 / 65 / 50 / 40 / 30 / 20 / 10（同毫秒同分）
 * - 每題 answerSec(N) 秒或全員作答就公布，REVEAL_SEC 秒後下一題
 */
import { shuffle } from '@/sdk/random'

/** 每一題的盤面大小 */
export const SIZES = [3, 4, 4, 5, 5] as const
export const QUESTIONS = SIZES.length
export const REVEAL_SEC = 2.5
export const POINTS = [100, 80, 65, 50, 40, 30, 20, 10]
const BLANKS: Record<number, number> = { 3: 4, 4: 7, 5: 11 }
const ANSWER: Record<number, number> = { 3: 10, 4: 15, 5: 20 }

export const sizeFor = (q: number) => SIZES[Math.min(Math.max(0, q), SIZES.length - 1)]
export const answerSec = (size: number) => ANSWER[size] ?? 20
export const blanksFor = (size: number) => BLANKS[size] ?? 1
/** 前 count 題全部作答與公布所需秒數 */
export const totalSec = (count = QUESTIONS) =>
  SIZES.slice(0, count).reduce((t, n) => t + answerSec(n) + REVEAL_SEC, 0)

/** 0 = 空格 */
export type Grid = number[][]

export interface Puzzle {
  size: number
  /** 完整解答 */
  solution: Grid
  /** 顯示用盤面（挖空的格子為 0） */
  board: Grid
  /** 要問的格子 */
  ask: { r: number; c: number }
  answer: number
}

/** 隨機 N×N 拉丁方（逐格回溯、數字順序隨機，任何拉丁方都可能出現） */
export function makeLatinSquare(rnd: () => number, n = 3): Grid {
  const g: Grid = Array.from({ length: n }, () => Array(n).fill(0))
  const fill = (k: number): boolean => {
    if (k === n * n) return true
    const r = Math.floor(k / n), c = k % n
    for (const v of shuffle(Array.from({ length: n }, (_, i) => i + 1), rnd)) {
      if (g[r].includes(v) || g.some((row) => row[c] === v)) continue
      g[r][c] = v
      if (fill(k + 1)) return true
    }
    g[r][c] = 0
    return false
  }
  fill(0)
  return g
}

export function isLatinSquare(g: Grid): boolean {
  const n = g.length
  if (n < 1 || g.some((row) => row.length !== n)) return false
  for (let i = 0; i < n; i++) {
    const row = new Set(g[i])
    const col = new Set(g.map((r) => r[i]))
    for (let v = 1; v <= n; v++) if (!row.has(v) || !col.has(v)) return false
  }
  return true
}

/** 列舉合法填法（回溯並即時檢查列欄衝突；limit 封頂以免大盤面爆量） */
export function solutions(board: Grid, limit = Infinity): Grid[] {
  const n = board.length
  const blanks: [number, number][] = []
  board.forEach((row, r) => row.forEach((v, c) => v === 0 && blanks.push([r, c])))
  const out: Grid[] = []
  const g = board.map((row) => row.slice())
  const walk = (k: number) => {
    if (out.length >= limit) return
    if (k === blanks.length) {
      if (isLatinSquare(g)) out.push(g.map((row) => row.slice()))
      return
    }
    const [r, c] = blanks[k]
    for (let v = 1; v <= n; v++) {
      if (g[r].includes(v) || g.some((row) => row[c] === v)) continue
      g[r][c] = v
      walk(k + 1)
      g[r][c] = 0
    }
  }
  walk(0)
  return out
}

export const isUnique = (board: Grid) => solutions(board, 2).length === 1

/** 第 q 題（0 起算）：依 SIZES 決定大小，盡量挖到目標空格數且整盤唯一解 */
export function makePuzzle(q: number, rnd: () => number): Puzzle {
  const size = sizeFor(q)
  const solution = makeLatinSquare(rnd, size)
  const board = solution.map((row) => row.slice())
  const target = blanksFor(size)
  const dug: number[] = []
  for (const i of shuffle(Array.from({ length: size * size }, (_, k) => k), rnd)) {
    if (dug.length >= target) break
    const r = Math.floor(i / size), c = i % size
    board[r][c] = 0
    if (isUnique(board)) dug.push(i)
    else board[r][c] = solution[r][c]
  }
  const askCell = dug[Math.floor(rnd() * dug.length)]
  const ask = { r: Math.floor(askCell / size), c: askCell % size }
  return { size, solution, board, ask, answer: solution[ask.r][ask.c] }
}

/** 「?」那一格的答案是否唯一：所有合法填法在該格都相同 */
export function askedAnswerUnique(p: Puzzle): boolean {
  const all = solutions(p.board)
  return all.length > 0 && all.every((s) => s[p.ask.r][p.ask.c] === p.answer)
}

export function pointsForRank(rank: number) {
  return POINTS[Math.min(rank, POINTS.length - 1)]
}

export interface Answer {
  value: number
  atMs: number
  correct: boolean
  points: number
}

export type AnswerResult = 'ok' | 'wrong' | 'ignored'

export class MiniLogicLogic {
  totals = new Map<string, number>()
  correct = new Map<string, number>()
  answers = new Map<string, Answer>()
  puzzle: Puzzle | null = null
  index = -1
  open = false
  startMs = 0

  constructor(readonly ids: string[], readonly questionCount: number = QUESTIONS) {
    this.questionCount = Math.max(1, Math.min(QUESTIONS, Math.round(questionCount) || QUESTIONS))
    ids.forEach((id) => {
      this.totals.set(id, 0)
      this.correct.set(id, 0)
    })
  }

  /** 出題並開放作答；startMs 為伺服器時鐘 */
  begin(p: Puzzle, startMs: number) {
    this.index += 1
    this.puzzle = p
    this.answers = new Map()
    this.open = true
    this.startMs = startMs
  }

  answer(id: string, value: number, atMs: number): AnswerResult {
    const p = this.puzzle
    if (!p || !this.open || !this.totals.has(id) || this.answers.has(id)) return 'ignored'
    if (!Number.isInteger(value) || value < 1 || value > p.size) return 'ignored'
    if (atMs < this.startMs) return 'ignored' // 上一題晚到的輸入
    const correct = value === p.answer
    this.answers.set(id, { value, atMs, correct, points: 0 })
    return correct ? 'ok' : 'wrong'
  }

  allAnswered() {
    return this.ids.every((id) => this.answers.has(id))
  }

  /** 收卷：答對者依時間先後計分（同毫秒同名次） */
  close() {
    if (!this.open) return
    this.open = false
    const right = [...this.answers.entries()].filter(([, a]) => a.correct).sort((x, y) => x[1].atMs - y[1].atMs)
    let rank = 0
    right.forEach(([id, a], i) => {
      if (i > 0 && a.atMs !== right[i - 1][1].atMs) rank = i
      a.points = pointsForRank(rank)
      this.totals.set(id, (this.totals.get(id) ?? 0) + a.points)
      this.correct.set(id, (this.correct.get(id) ?? 0) + 1)
    })
  }

  get finished() {
    return this.index >= this.questionCount - 1 && !this.open
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.totals.forEach((v, id) => (out[id] = v))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.totals.forEach((v, id) => (out[id] = `${v} 分・答對 ${this.correct.get(id) ?? 0} / ${this.questionCount} 題`))
    return out
  }
}
