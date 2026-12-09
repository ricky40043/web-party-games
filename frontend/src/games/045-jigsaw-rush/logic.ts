/**
 * 045 拼圖快手：純規則，不碰畫面。
 * - 一張圖切成 ROWS×COLS 塊，所有人拿到同一個打亂盤面（各自一份）
 * - 點一格選取，再點另一格就交換兩塊；點同一格取消選取
 * - 全部放對 = 完成，依完成先後（伺服器時鐘）排名
 * - 原始分數：完成者 = 100 − 完成名次（一定高過沒完成的人）；沒完成 = 放對的塊數
 */
export const ROWS = 3
export const COLS = 3
export const N = ROWS * COLS
/** 打亂後最多允許幾塊剛好在正確位置（避免太簡單） */
export const MAX_CORRECT_AFTER_SHUFFLE = 2

export function cellLabel(cell: number) {
  return `${String.fromCharCode(65 + Math.floor(cell / COLS))}${(cell % COLS) + 1}`
}

/** board[位置] = 拼圖塊編號；拼好時 board[i] === i */
export function countCorrect(board: number[]) {
  return board.reduce((n, piece, pos) => n + (piece === pos ? 1 : 0), 0)
}

export function isSolved(board: number[]) {
  return countCorrect(board) === board.length
}

/** 產生打亂的盤面：保證不是完成狀態，且放對的塊數不超過 MAX_CORRECT_AFTER_SHUFFLE */
export function scramble(random: () => number, n = N, maxCorrect = MAX_CORRECT_AFTER_SHUFFLE): number[] {
  for (;;) {
    const b = Array.from({ length: n }, (_, i) => i)
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[b[i], b[j]] = [b[j], b[i]]
    }
    if (!isSolved(b) && countCorrect(b) <= Math.min(maxCorrect, n - 2)) return b
  }
}

export interface Solver {
  board: number[]
  selected: number | null
  swaps: number
  finishedMs: number | null // 完成時的伺服器時鐘（排名用）
  finishedAt: number | null // 完成時的遊戲時間（秒，顯示用）
}

export type TapResult =
  | { result: 'ignored' }
  | { result: 'select'; cell: number }
  | { result: 'deselect'; cell: number }
  | { result: 'swap'; a: number; b: number }
  | { result: 'finish'; a: number; b: number; rank: number }

export class JigsawLogic {
  solvers = new Map<string, Solver>()
  readonly start: number[]
  connected: Set<string>

  constructor(
    readonly ids: string[],
    random: () => number,
    readonly duration: number,
    maxCorrect = MAX_CORRECT_AFTER_SHUFFLE,
  ) {
    this.start = scramble(random, N, maxCorrect)
    ids.forEach((id) => this.solvers.set(id, { board: this.start.slice(), selected: null, swaps: 0, finishedMs: null, finishedAt: null }))
    this.connected = new Set(ids)
  }

  tap(id: string, cell: number, atMs: number, gameTime: number): TapResult {
    const s = this.solvers.get(id)
    if (!s || s.finishedMs !== null || this.isOver(gameTime)) return { result: 'ignored' }
    if (!Number.isInteger(cell) || cell < 0 || cell >= N) return { result: 'ignored' }
    if (s.selected === null) {
      s.selected = cell
      return { result: 'select', cell }
    }
    if (s.selected === cell) {
      s.selected = null
      return { result: 'deselect', cell }
    }
    const a = s.selected
    ;[s.board[a], s.board[cell]] = [s.board[cell], s.board[a]]
    s.selected = null
    s.swaps += 1
    if (isSolved(s.board)) {
      s.finishedMs = atMs
      s.finishedAt = gameTime
      return { result: 'finish', a, b: cell, rank: this.rank(id)! }
    }
    return { result: 'swap', a, b: cell }
  }

  correct(id: string) {
    const s = this.solvers.get(id)
    return s ? countCorrect(s.board) : 0
  }

  /** 完成名次（1 起算），沒完成回傳 null。同一毫秒完成依名單順序 */
  rank(id: string): number | null {
    const s = this.solvers.get(id)
    if (!s || s.finishedMs === null) return null
    const done = this.ids.filter((x) => this.solvers.get(x)!.finishedMs !== null)
    done.sort((x, y) => this.solvers.get(x)!.finishedMs! - this.solvers.get(y)!.finishedMs!)
    return done.indexOf(id) + 1
  }

  finishedCount() {
    return [...this.solvers.values()].filter((s) => s.finishedMs !== null).length
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    // 離線的人不擋提早結束；但至少要有一位在線
    const active = this.ids.filter((id) => this.connected.has(id))
    if (active.length === 0) return false
    return active.every((id) => this.solvers.get(id)!.finishedMs !== null)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.ids.forEach((id) => {
      const r = this.rank(id)
      out[id] = r !== null ? 100 - r : this.correct(id)
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.ids.forEach((id) => {
      const s = this.solvers.get(id)!
      const r = this.rank(id)
      out[id] = r !== null ? `第 ${r} 個拼完（${s.finishedAt!.toFixed(1)} 秒）` : `放對 ${this.correct(id)} / ${N} 塊`
    })
    return out
  }
}
