/**
 * 053 旋轉對位：純規則，不碰畫面。
 * - 共 QUESTIONS 題；每題一張圖切成 2×2，四塊各自隨機旋轉（所有人同一題、各自一份）
 * - 點一塊就順時針轉 90°；四塊都轉正 = 完成，依完成先後（伺服器時鐘）得 100/80/65/50/40/30/20/10
 * - 每題最多 ROUND_TIME 秒，全員完成就提早公布；沒完成的人該題 0 分
 * - 原始分數：五題得分總和
 */
export const ROWS = 2
export const COLS = 2
export const TILES = ROWS * COLS
export const QUESTIONS = 5
export const ROUND_TIME = 10
export const REVEAL_TIME = 1.5
export const POINTS = [100, 80, 65, 50, 40, 30, 20, 10]
/** 每題至少有幾塊是歪的 */
export const MIN_ROTATED = 2

export type Phase = 'playing' | 'reveal' | 'over'

export function cellLabel(cell: number) {
  return `${String.fromCharCode(65 + Math.floor(cell / COLS))}${(cell % COLS) + 1}`
}

/** 每塊的旋轉量（0～3，單位 90°，0 = 正） */
export function makeRotations(random: () => number): number[] {
  for (;;) {
    const r = Array.from({ length: TILES }, () => Math.floor(random() * 4))
    if (r.filter((x) => x !== 0).length >= MIN_ROTATED) return r
  }
}

/** 轉正最少要點幾下 */
export function tapsNeeded(rot: number[]) {
  return rot.reduce((n, r) => n + ((4 - r) % 4), 0)
}

export type TapResult = { result: 'ignored' } | { result: 'turn'; cell: number } | { result: 'finish'; cell: number; rank: number }

export class RotateLogic {
  readonly puzzles: number[][]
  q = 0
  phase: Phase = 'playing'
  phaseStart = 0 // 遊戲時間（秒）
  qStartMs = -Infinity // 這一題開始的伺服器時鐘；比這早的輸入是上一題的殘留
  boards = new Map<string, number[]>()
  /** finishes[q] = 這題完成的人與伺服器時鐘 */
  finishes: { id: string; ms: number }[][] = []
  connected: Set<string>

  constructor(
    readonly ids: string[],
    random: () => number,
    readonly duration: number,
    readonly questionCount = QUESTIONS,
  ) {
    this.puzzles = Array.from({ length: this.questionCount }, () => makeRotations(random))
    this.connected = new Set(ids)
    this.finishes = Array.from({ length: this.questionCount }, () => [])
    this.resetBoards()
  }

  private resetBoards() {
    this.ids.forEach((id) => this.boards.set(id, this.puzzles[this.q].slice()))
  }

  /** 開始第一題（或測試時重設起點） */
  begin(gameTime: number, nowMs: number) {
    this.phaseStart = gameTime
    this.qStartMs = nowMs
  }

  hasFinished(id: string, q = this.q) {
    return this.finishes[q].some((f) => f.id === id)
  }

  /** 第 q 題的完成名次（1 起算），沒完成回傳 null；同一毫秒依處理順序 */
  rank(id: string, q = this.q): number | null {
    const list = this.finishes[q].slice().sort((a, b) => a.ms - b.ms)
    const i = list.findIndex((f) => f.id === id)
    return i < 0 ? null : i + 1
  }

  tap(id: string, cell: number, atMs: number, gameTime: number): TapResult {
    const b = this.boards.get(id)
    if (!b || this.phase !== 'playing' || gameTime >= this.duration) return { result: 'ignored' }
    if (atMs < this.qStartMs || this.hasFinished(id)) return { result: 'ignored' }
    if (!Number.isInteger(cell) || cell < 0 || cell >= TILES) return { result: 'ignored' }
    b[cell] = (b[cell] + 1) % 4
    if (b.every((r) => r === 0)) {
      this.finishes[this.q].push({ id, ms: atMs })
      return { result: 'finish', cell, rank: this.rank(id)! }
    }
    return { result: 'turn', cell }
  }

  /** 每格呼叫；回傳這一格發生的階段轉換 */
  advance(gameTime: number, nowMs: number): 'reveal' | 'next' | 'over' | null {
    if (this.phase === 'over') return null
    if (gameTime >= this.duration) {
      this.phase = 'over'
      return 'over'
    }
    if (this.phase === 'playing') {
      const active = this.ids.filter((id) => this.connected.has(id))
      const allDone = active.length > 0 && active.every((id) => this.hasFinished(id))
      if (allDone || gameTime - this.phaseStart >= ROUND_TIME) {
        this.phase = 'reveal'
        this.phaseStart = gameTime
        return 'reveal'
      }
      return null
    }
    if (gameTime - this.phaseStart >= REVEAL_TIME) {
      if (this.q >= this.questionCount - 1) {
        this.phase = 'over'
        return 'over'
      }
      this.q += 1
      this.resetBoards()
      this.phase = 'playing'
      this.phaseStart = gameTime
      this.qStartMs = nowMs
      return 'next'
    }
    return null
  }

  isOver(gameTime: number) {
    return this.phase === 'over' || gameTime >= this.duration
  }

  total(id: string) {
    let sum = 0
    for (let q = 0; q < this.questionCount; q++) {
      const r = this.rank(id, q)
      if (r !== null) sum += POINTS[Math.min(r, POINTS.length) - 1]
    }
    return sum
  }

  solvedCount(id: string) {
    return this.finishes.filter((list) => list.some((f) => f.id === id)).length
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.ids.forEach((id) => (out[id] = this.total(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.ids.forEach((id) => (out[id] = `完成 ${this.solvedCount(id)} / ${this.questionCount} 題・${this.total(id)} 分`))
    return out
  }
}
