/**
 * 057 星座連線：純規則，不碰畫面。
 * - 共 QUESTIONS 題，每題一片星空（STAR_COUNT 顆星）＋一個目標星座（5～7 顆星，依序連線）
 * - 星空座標 x,y 都是 0..1，與手機觸控板的正規化座標一一對應；距離用「實體比例」算
 *   （星空寬:高 = FIELD_ASPECT，跟直立手機的觸控板差不多）
 * - 玩家點（tap）星星：點到下一顆正確的星就連線；點到已連的星不算；點到其他星 → 這題重來；點空白處不算
 * - 最先連完的依順序得 FINISH_POINTS；全員連完或時間到就公布，然後下一題
 */
import { shuffle } from '@/sdk/random'

export const QUESTIONS = 6
export const QUESTION_TIME = 9
export const REVEAL_TIME = 1.5
export const FIELD_ASPECT = 0.75 // 星空寬 / 高
export const STAR_COUNT = 16
export const HIT_R = 0.09 // 點擊判定半徑（以星空高度為 1）
export const SHAPE_SEP = 0.13
export const DECOY_SEP = 0.15
export const MARGIN = 0.06
export const FINISH_POINTS = [10, 8, 6, 5, 4, 3, 2, 1]

export interface Shape {
  name: string
  emoji: string
  /** 依連線順序的星星（單位方框 0..1，y 向下） */
  points: [number, number][]
}

/** 原創星座（形狀簡單、好認） */
export const SHAPES: Shape[] = [
  { name: '茶壺座', emoji: '🫖', points: [[0, 0.2], [0.3, 0.45], [0.55, 0.05], [0.8, 0.45], [1, 0.72], [0.72, 1], [0.3, 0.98]] },
  { name: '火箭座', emoji: '🚀', points: [[0.5, 0], [0.75, 0.35], [1, 0.95], [0.5, 0.72], [0, 0.95], [0.25, 0.35]] },
  { name: '雨傘座', emoji: '☂️', points: [[0, 0.35], [0.5, 0], [1, 0.35], [0.5, 0.42], [0.5, 0.78], [0.22, 1]] },
  { name: '小魚座', emoji: '🐟', points: [[0, 0.15], [0.32, 0.5], [0.62, 0.12], [1, 0.5], [0.62, 0.88], [0, 0.85]] },
  { name: '風箏座', emoji: '🪁', points: [[0.12, 0.3], [0.5, 0], [0.88, 0.3], [0.5, 0.62], [0.72, 0.85], [0.42, 1]] },
  { name: '房子座', emoji: '🏠', points: [[0.08, 1], [0.08, 0.45], [0.5, 0], [0.92, 0.45], [0.92, 1], [0.5, 1]] },
  { name: '閃電座', emoji: '⚡', points: [[0.8, 0], [0.3, 0.4], [0.72, 0.5], [0.38, 0.76], [0.06, 1]] },
  { name: '帆船座', emoji: '⛵', points: [[0.5, 0], [0.85, 0.48], [0.5, 0.6], [1, 0.76], [0.78, 1], [0.22, 1], [0, 0.76]] },
]

export interface Star {
  x: number // 0..1（星空寬）
  y: number // 0..1（星空高）
}

export interface Puzzle {
  shape: Shape
  stars: Star[]
  /** 星座依序對應的星星索引 */
  order: number[]
}

/** 兩顆星的實體距離（高 = 1） */
export function dist(a: Star, b: Star) {
  return Math.hypot((a.x - b.x) * FIELD_ASPECT, a.y - b.y)
}

export function makePuzzle(shape: Shape, random: () => number): Puzzle {
  const k = 0.5 + random() * 0.12 // 星座大小（實體單位）
  const ox = MARGIN + random() * Math.max(0, FIELD_ASPECT - 2 * MARGIN - k)
  const oy = MARGIN + random() * Math.max(0, 1 - 2 * MARGIN - k)
  const placed: Star[] = shape.points.map(([u, v]) => ({ x: (ox + u * k) / FIELD_ASPECT, y: oy + v * k }))
  const all = placed.slice()
  for (let tries = 0; tries < 800 && all.length < STAR_COUNT; tries++) {
    const s = { x: (MARGIN * 0.8 + random() * (FIELD_ASPECT - 1.6 * MARGIN)) / FIELD_ASPECT, y: MARGIN * 0.8 + random() * (1 - 1.6 * MARGIN) }
    if (all.every((o) => dist(o, s) >= DECOY_SEP)) all.push(s)
  }
  // 打亂順序，避免星座永遠是前幾顆
  const idx = shuffle(
    all.map((_, i) => i),
    random,
  )
  const stars = idx.map((i) => all[i])
  const order = placed.map((_, j) => idx.indexOf(j))
  return { shape, stars, order }
}

export function makePuzzles(random: () => number, count = QUESTIONS): Puzzle[] {
  return shuffle(SHAPES, random)
    .slice(0, count)
    .map((s) => makePuzzle(s, random))
}

export type TapResult = { kind: 'ignored' } | { kind: 'empty' } | { kind: 'repeat' } | { kind: 'next'; star: number } | { kind: 'wrong'; star: number } | { kind: 'done'; rank: number; points: number }

export type Phase = 'playing' | 'reveal' | 'over'

export class ConstellationLogic {
  round = 0
  phase: Phase = 'playing'
  phaseStart = 0
  readonly puzzles: Puzzle[]
  readonly ids: string[]
  connected = new Set<string>()
  /** 這一題每人已連到第幾顆（0 = 還沒開始） */
  progress = new Map<string, number>()
  /** 每題完成順序 */
  finishes: string[][] = []
  totals = new Map<string, number>()
  solved = new Map<string, number>()
  mistakes = new Map<string, number>()

  constructor(
    ids: string[],
    random: () => number,
    readonly duration: number,
    puzzles?: Puzzle[],
    readonly questionCount = QUESTIONS,
  ) {
    this.ids = ids
    this.puzzles = puzzles ?? makePuzzles(random, this.questionCount)
    ids.forEach((id) => {
      this.connected.add(id)
      this.totals.set(id, 0)
      this.solved.set(id, 0)
      this.mistakes.set(id, 0)
      this.progress.set(id, 0)
    })
    this.finishes = this.puzzles.map(() => [])
  }

  get puzzle() {
    return this.puzzles[Math.min(this.round, this.puzzles.length - 1)]
  }

  /** 離 (x,y) 最近、在判定半徑內的星星；沒有回傳 -1 */
  starAt(x: number, y: number) {
    let best = -1
    let bestD = HIT_R
    this.puzzle.stars.forEach((s, i) => {
      const d = dist(s, { x, y })
      if (d <= bestD) {
        bestD = d
        best = i
      }
    })
    return best
  }

  hasFinished(id: string) {
    return this.finishes[this.round]?.includes(id) ?? false
  }

  tap(id: string, x: number, y: number, gameTime: number): TapResult {
    if (!this.totals.has(id) || this.phase !== 'playing' || gameTime >= this.duration) return { kind: 'ignored' }
    if (!Number.isFinite(x) || !Number.isFinite(y) || this.hasFinished(id)) return { kind: 'ignored' }
    const star = this.starAt(x, y)
    if (star < 0) return { kind: 'empty' }
    const order = this.puzzle.order
    const p = this.progress.get(id)!
    if (order.slice(0, p).includes(star)) return { kind: 'repeat' }
    if (order[p] !== star) {
      this.progress.set(id, 0)
      this.mistakes.set(id, this.mistakes.get(id)! + 1)
      return { kind: 'wrong', star }
    }
    this.progress.set(id, p + 1)
    if (p + 1 < order.length) return { kind: 'next', star }
    const list = this.finishes[this.round]
    list.push(id)
    const points = FINISH_POINTS[list.length - 1] ?? 1
    this.totals.set(id, this.totals.get(id)! + points)
    this.solved.set(id, this.solved.get(id)! + 1)
    return { kind: 'done', rank: list.length, points }
  }

  /** 推進題目；回傳這一格發生的事件 */
  advance(now: number): 'reveal' | 'next' | 'over' | null {
    if (this.phase === 'over') return null
    if (now >= this.duration) {
      this.phase = 'over'
      return 'over'
    }
    if (this.phase === 'playing') {
      const active = this.ids.filter((id) => this.connected.has(id))
      const allDone = active.length > 0 && active.every((id) => this.hasFinished(id))
      if (allDone || now - this.phaseStart >= QUESTION_TIME) {
        this.phase = 'reveal'
        this.phaseStart = now
        return 'reveal'
      }
      return null
    }
    if (now - this.phaseStart >= REVEAL_TIME) {
      if (this.round + 1 >= this.puzzles.length) {
        this.phase = 'over'
        return 'over'
      }
      this.round += 1
      this.phase = 'playing'
      this.phaseStart = now
      this.ids.forEach((id) => this.progress.set(id, 0))
      return 'next'
    }
    return null
  }

  isOver(now: number) {
    return this.phase === 'over' || now >= this.duration
  }

  scores(): Record<string, number> {
    return Object.fromEntries(this.ids.map((id) => [id, this.totals.get(id)!]))
  }

  details(): Record<string, string> {
    return Object.fromEntries(this.ids.map((id) => [id, `連成 ${this.solved.get(id)} 個星座`]))
  }
}
