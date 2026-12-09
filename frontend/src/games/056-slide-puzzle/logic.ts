/**
 * 056 滑塊快拼（3×3 八格滑塊）：純規則，不碰畫面。
 * - board[位置] = 方塊編號 1～8，0 是空格；完成 = [1,2,…,8,0]
 * - 打亂：從完成狀態隨機做 SCRAMBLE_MOVES 步合法移動（不立刻走回頭），所以一定可解；
 *   萬一剛好回到完成狀態就再多走幾步
 * - 點與空格上下左右相鄰的格子 = 那塊滑進空格（步數 +1）；不相鄰或點空格無效
 * - 原始分數：完成者 = 100 − 完成名次；沒完成 = 放對的塊數 − 步數/1000
 */
export const ROWS = 3
export const COLS = 3
export const N = ROWS * COLS
export const SCRAMBLE_MOVES = 40

export const SOLVED = [...Array.from({ length: N - 1 }, (_, i) => i + 1), 0]

export function cellLabel(cell: number) {
  return `${String.fromCharCode(65 + Math.floor(cell / COLS))}${(cell % COLS) + 1}`
}

export function neighbors(pos: number): number[] {
  const r = Math.floor(pos / COLS)
  const c = pos % COLS
  const out: number[] = []
  if (r > 0) out.push(pos - COLS)
  if (r < ROWS - 1) out.push(pos + COLS)
  if (c > 0) out.push(pos - 1)
  if (c < COLS - 1) out.push(pos + 1)
  return out
}

export function isAdjacent(a: number, b: number) {
  return neighbors(a).includes(b)
}

export function isSolved(board: number[]) {
  return board.every((v, i) => v === SOLVED[i])
}

/** 放對的方塊數（不算空格） */
export function countCorrect(board: number[]) {
  return board.reduce((n, v, i) => n + (v !== 0 && v === SOLVED[i] ? 1 : 0), 0)
}

/** 3×3 盤面可解的條件：逆序數為偶數 */
export function isSolvable(board: number[]) {
  const tiles = board.filter((v) => v !== 0)
  let inv = 0
  for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) if (tiles[i] > tiles[j]) inv++
  return inv % 2 === 0
}

export function scramble(random: () => number, moves = SCRAMBLE_MOVES): number[] {
  const b = SOLVED.slice()
  let empty = b.indexOf(0)
  let prev = -1
  let done = 0
  while (done < moves || isSolved(b)) {
    const opts = neighbors(empty).filter((p) => p !== prev)
    const next = opts[Math.floor(random() * opts.length)]
    b[empty] = b[next]
    b[next] = 0
    prev = empty
    empty = next
    done++
  }
  return b
}

export interface Solver {
  board: number[]
  moves: number
  finishedMs: number | null
  finishedAt: number | null
}

export type TapResult =
  | { result: 'ignored' }
  | { result: 'invalid'; cell: number }
  | { result: 'move'; from: number; to: number; tile: number }
  | { result: 'finish'; from: number; to: number; tile: number; rank: number }

export class SlideLogic {
  solvers = new Map<string, Solver>()
  readonly start: number[]
  connected: Set<string>

  constructor(
    readonly ids: string[],
    random: () => number,
    readonly duration: number,
    scrambleMoves = SCRAMBLE_MOVES,
  ) {
    this.start = scramble(random, scrambleMoves)
    ids.forEach((id) => this.solvers.set(id, { board: this.start.slice(), moves: 0, finishedMs: null, finishedAt: null }))
    this.connected = new Set(ids)
  }

  tap(id: string, cell: number, atMs: number, gameTime: number): TapResult {
    const s = this.solvers.get(id)
    if (!s || s.finishedMs !== null || this.isOver(gameTime)) return { result: 'ignored' }
    if (!Number.isInteger(cell) || cell < 0 || cell >= N) return { result: 'ignored' }
    const empty = s.board.indexOf(0)
    if (!isAdjacent(cell, empty)) return { result: 'invalid', cell }
    const tile = s.board[cell]
    s.board[empty] = tile
    s.board[cell] = 0
    s.moves += 1
    if (isSolved(s.board)) {
      s.finishedMs = atMs
      s.finishedAt = gameTime
      return { result: 'finish', from: cell, to: empty, tile, rank: this.rank(id)! }
    }
    return { result: 'move', from: cell, to: empty, tile }
  }

  correct(id: string) {
    const s = this.solvers.get(id)
    return s ? countCorrect(s.board) : 0
  }

  rank(id: string): number | null {
    const s = this.solvers.get(id)
    if (!s || s.finishedMs === null) return null
    const done = this.ids.filter((x) => this.solvers.get(x)!.finishedMs !== null)
    done.sort((x, y) => this.solvers.get(x)!.finishedMs! - this.solvers.get(y)!.finishedMs!)
    return done.indexOf(id) + 1
  }

  isOver(gameTime: number) {
    if (gameTime >= this.duration) return true
    const active = this.ids.filter((id) => this.connected.has(id))
    if (active.length === 0) return false
    return active.every((id) => this.solvers.get(id)!.finishedMs !== null)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.ids.forEach((id) => {
      const r = this.rank(id)
      const s = this.solvers.get(id)!
      out[id] = r !== null ? 100 - r : Math.round((this.correct(id) - s.moves / 1000) * 1000) / 1000
    })
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.ids.forEach((id) => {
      const s = this.solvers.get(id)!
      const r = this.rank(id)
      out[id] = r !== null ? `第 ${r} 個完成（${s.finishedAt!.toFixed(1)} 秒、${s.moves} 步）` : `放對 ${this.correct(id)} / ${N - 1} 塊、${s.moves} 步`
    })
    return out
  }
}
