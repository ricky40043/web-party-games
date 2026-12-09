/**
 * 046 數字小方塊：純規則，不碰畫面。
 * - 每題是一個 3×3 拉丁方（每列、每欄都是 1/2/3 各一次），挖掉 1 格；偶爾挖 2 格，但只問其中一格（標「?」）
 * - 手機 1/2/3 三顆按鈕；每人每題只能作答一次，答錯 0 分並鎖住
 * - 公布時答對者依作答時間（伺服器時鐘 ms）先後拿 100 / 80 / 65 / 50 / 40 / 30 / 20 / 10（同毫秒同分）
 * - 共 8 題；每題 ANSWER_SEC 秒或全員作答就公布，REVEAL_SEC 秒後下一題（8 ×（4.5＋1.5）＝ 48 秒）
 */
import { shuffle } from '@/sdk/random'

export const QUESTIONS = 8
export const ANSWER_SEC = 4.5
export const REVEAL_SEC = 1.5
export const POINTS = [100, 80, 65, 50, 40, 30, 20, 10]

/** 0 = 空格 */
export type Grid = number[][]

export interface Puzzle {
  /** 完整解答 */
  solution: Grid
  /** 顯示用盤面（挖空的格子為 0） */
  board: Grid
  /** 要問的格子 */
  ask: { r: number; c: number }
  answer: number
}

const BASE: Grid = [
  [1, 2, 3],
  [2, 3, 1],
  [3, 1, 2],
]

/** 打亂列、欄、數字，涵蓋全部 12 種 3×3 拉丁方 */
export function makeLatinSquare(rnd: () => number): Grid {
  const rows = shuffle([0, 1, 2], rnd)
  const cols = shuffle([0, 1, 2], rnd)
  const sym = shuffle([1, 2, 3], rnd)
  return rows.map((r) => cols.map((c) => sym[BASE[r][c] - 1]))
}

export function isLatinSquare(g: Grid): boolean {
  if (g.length !== 3 || g.some((row) => row.length !== 3)) return false
  for (let i = 0; i < 3; i++) {
    const row = new Set(g[i])
    const col = new Set(g.map((r) => r[i]))
    for (let v = 1; v <= 3; v++) if (!row.has(v) || !col.has(v)) return false
  }
  return true
}

/** 列舉所有合法填法（暴力法，最多 3^空格數 種） */
export function solutions(board: Grid): Grid[] {
  const blanks: [number, number][] = []
  board.forEach((row, r) => row.forEach((v, c) => v === 0 && blanks.push([r, c])))
  const out: Grid[] = []
  const g = board.map((row) => row.slice())
  const walk = (k: number) => {
    if (k === blanks.length) {
      if (isLatinSquare(g)) out.push(g.map((row) => row.slice()))
      return
    }
    const [r, c] = blanks[k]
    for (let v = 1; v <= 3; v++) {
      g[r][c] = v
      walk(k + 1)
    }
    g[r][c] = 0
  }
  walk(0)
  return out
}

/** 第 q 題（0 起算）挖 2 格的機率：前面多半 1 格，後面較常 2 格 */
export function twoBlankChance(q: number) {
  return q < 2 ? 0 : q < 5 ? 0.35 : 0.6
}

export function makePuzzle(q: number, rnd: () => number): Puzzle {
  const solution = makeLatinSquare(rnd)
  const cells = shuffle(
    Array.from({ length: 9 }, (_, i) => i),
    rnd,
  )
  const blanks = rnd() < twoBlankChance(q) ? 2 : 1
  const board = solution.map((row) => row.slice())
  cells.slice(0, blanks).forEach((i) => (board[Math.floor(i / 3)][i % 3] = 0))
  const askCell = cells[0]
  const ask = { r: Math.floor(askCell / 3), c: askCell % 3 }
  return { solution, board, ask, answer: solution[ask.r][ask.c] }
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

  constructor(readonly ids: string[], readonly questionCount = QUESTIONS) {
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
    if (!Number.isInteger(value) || value < 1 || value > 3) return 'ignored'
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
