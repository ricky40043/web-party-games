/**
 * 009 找不同：純規則，不碰畫面。
 * - 共 ROUNDS 題；每題左右兩張 ROWS×COLS 的圖，右圖恰好一格與左圖不同
 * - 玩家在手機格子上點座標：點對依「第幾個答對」（以輸入時間排序）得 POINTS；點錯鎖 WRONG_LOCK 秒
 * - 答對的人這題鎖住；全員（在線者）答對或 ROUND_TIME 秒到 → 公布答案 REVEAL_TIME 秒 → 下一題
 * - 全部題目結束或總時間到就結束；原始分數 = 總分
 */
export const ROWS = 4
export const COLS = 6
export const CELLS = ROWS * COLS
export const ROUNDS = 5
export const ROUND_TIME = 10
export const REVEAL_TIME = 2
export const WRONG_LOCK = 2
export const POINTS = [100, 80, 65, 50, 40, 30, 20, 10]

export const SHAPES = ['circle', 'square', 'triangle', 'star', 'heart', 'diamond', 'arrow', 'moon'] as const
export type Shape = (typeof SHAPES)[number] | 'none'
/** 轉向後看得出差別的形狀 */
export const ROTATABLE: Shape[] = ['triangle', 'arrow', 'moon', 'heart']
export const COLORS = ['#ff4d4d', '#ff9f1c', '#ffd60a', '#3ddc84', '#2fa8ff', '#9b5de5', '#ff5ca8']

export type DiffKind = 'color' | 'shape' | 'missing' | 'rotate' | 'count'
export const DIFF_KINDS: DiffKind[] = ['color', 'shape', 'missing', 'rotate', 'count']

export interface Cell {
  shape: Shape
  color: number // COLORS 索引
  rot: number // 0..3，四分之一圈
  count: 1 | 2
}

export interface Puzzle {
  left: Cell[]
  right: Cell[]
  answer: number // 0..CELLS-1
  kind: DiffKind
}

export const cellLabel = (cell: number) => `${String.fromCharCode(65 + Math.floor(cell / COLS))}${(cell % COLS) + 1}`

export function sameCell(a: Cell, b: Cell) {
  return a.shape === b.shape && a.color === b.color && a.rot === b.rot && a.count === b.count
}

const randInt = (rnd: () => number, n: number) => Math.min(n - 1, Math.floor(rnd() * n))

function randomCell(rnd: () => number): Cell {
  const shape = SHAPES[randInt(rnd, SHAPES.length)]
  return {
    shape,
    color: randInt(rnd, COLORS.length),
    rot: ROTATABLE.includes(shape) ? randInt(rnd, 4) : 0,
    count: rnd() < 0.25 ? 2 : 1,
  }
}

/** 產生一題：右圖是左圖的複本，只改 answer 那一格 */
export function makePuzzle(rnd: () => number): Puzzle {
  const left = Array.from({ length: CELLS }, () => randomCell(rnd))
  const answer = randInt(rnd, CELLS)
  const kind = DIFF_KINDS[randInt(rnd, DIFF_KINDS.length)]
  const base = left[answer]
  let changed: Cell
  switch (kind) {
    case 'color':
      changed = { ...base, color: (base.color + 1 + randInt(rnd, COLORS.length - 1)) % COLORS.length }
      break
    case 'shape': {
      const others = SHAPES.filter((s) => s !== base.shape)
      const shape = others[randInt(rnd, others.length)]
      changed = { ...base, shape, rot: ROTATABLE.includes(shape) ? randInt(rnd, 4) : 0 }
      break
    }
    case 'missing':
      changed = { ...base, shape: 'none' }
      break
    case 'rotate':
      // 原本不能轉的形狀先換成能轉的（左右兩張都改，仍只差這一格）
      if (!ROTATABLE.includes(base.shape)) {
        left[answer] = { ...base, shape: ROTATABLE[randInt(rnd, ROTATABLE.length)], rot: randInt(rnd, 4) }
      }
      changed = { ...left[answer], rot: (left[answer].rot + 1 + randInt(rnd, 3)) % 4 }
      break
    case 'count':
      changed = { ...base, count: base.count === 1 ? 2 : 1 }
      break
  }
  const right = left.map((c) => ({ ...c }))
  right[answer] = changed
  return { left, right, answer, kind }
}

export interface Find {
  playerId: string
  at: number // 輸入時間（伺服器時鐘 ms）
}

export type TapResult =
  | { result: 'correct'; rank: number }
  | { result: 'wrong'; lockedUntil: number }
  | { result: 'ignored' }

export type Phase = 'playing' | 'reveal' | 'over'

export class SpotLogic {
  puzzles: Puzzle[]
  round = 0
  phase: Phase = 'playing'
  phaseStart = 0 // 遊戲時間（秒）
  /** finds[round]：該題答對紀錄 */
  finds: Find[][] = []
  lockedUntil = new Map<string, number>() // 遊戲時間（秒）
  connected: Set<string>

  constructor(
    readonly ids: string[],
    rnd: () => number,
    readonly duration: number,
    readonly rounds: number = ROUNDS,
  ) {
    this.puzzles = Array.from({ length: this.rounds }, () => makePuzzle(rnd))
    this.finds = this.puzzles.map(() => [])
    this.connected = new Set(ids)
  }

  get puzzle() {
    return this.puzzles[Math.min(this.round, this.rounds - 1)]
  }

  hasFound(id: string, round = this.round) {
    return this.finds[round]?.some((f) => f.playerId === id) ?? false
  }

  isLocked(id: string, gameTime: number) {
    return (this.lockedUntil.get(id) ?? -Infinity) > gameTime
  }

  /** atMs：輸入時間（伺服器時鐘 ms）；gameTime：目前遊戲時間（秒） */
  tap(id: string, cell: number, atMs: number, gameTime: number): TapResult {
    if (!this.ids.includes(id) || this.phase !== 'playing' || gameTime >= this.duration) return { result: 'ignored' }
    if (!Number.isInteger(cell) || cell < 0 || cell >= CELLS) return { result: 'ignored' }
    if (this.hasFound(id) || this.isLocked(id, gameTime)) return { result: 'ignored' }
    if (cell === this.puzzle.answer) {
      const list = this.finds[this.round]
      list.push({ playerId: id, at: atMs })
      list.sort((a, b) => a.at - b.at) // 穩定排序：同時間依收到順序
      return { result: 'correct', rank: list.findIndex((f) => f.playerId === id) + 1 }
    }
    const lockedUntil = gameTime + WRONG_LOCK
    this.lockedUntil.set(id, lockedUntil)
    return { result: 'wrong', lockedUntil }
  }

  /** 推進題目狀態，回傳這次發生的轉換 */
  advance(gameTime: number): 'reveal' | 'next' | 'over' | null {
    if (this.phase === 'over') return null
    if (gameTime >= this.duration) {
      this.phase = 'over'
      return 'over'
    }
    if (this.phase === 'playing') {
      const active = this.ids.filter((id) => this.connected.has(id))
      const allFound = active.length > 0 && active.every((id) => this.hasFound(id))
      if (allFound || gameTime - this.phaseStart >= ROUND_TIME) {
        this.phase = 'reveal'
        this.phaseStart = gameTime
        return 'reveal'
      }
      return null
    }
    if (gameTime - this.phaseStart >= REVEAL_TIME) {
      if (this.round + 1 >= this.rounds) {
        this.phase = 'over'
        return 'over'
      }
      this.round += 1
      this.phase = 'playing'
      this.phaseStart = gameTime
      this.lockedUntil.clear()
      return 'next'
    }
    return null
  }

  isOver(gameTime: number) {
    return this.phase === 'over' || gameTime >= this.duration
  }

  static pointsFor(rank: number) {
    return POINTS[Math.min(rank, POINTS.length) - 1]
  }

  /** 某題某人的得分（排名依輸入時間） */
  pointsIn(round: number, id: string) {
    const idx = this.finds[round].findIndex((f) => f.playerId === id)
    return idx < 0 ? 0 : SpotLogic.pointsFor(idx + 1)
  }

  total(id: string) {
    return this.finds.reduce((sum, _, r) => sum + this.pointsIn(r, id), 0)
  }

  foundCount(id: string) {
    return this.finds.filter((_, r) => this.hasFound(id, r)).length
  }

  scores(): Record<string, number> {
    return Object.fromEntries(this.ids.map((id) => [id, this.total(id)]))
  }

  details(): Record<string, string> {
    return Object.fromEntries(this.ids.map((id) => [id, `找到 ${this.foundCount(id)} 處・${this.total(id)} 分`]))
  }
}
