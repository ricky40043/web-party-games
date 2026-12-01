/**
 * 047 顏色陷阱：純規則，不碰畫面。
 * - 共 12 題；主畫面用 A 色寫「B」字（A ≠ B），問「這個字是什麼『顏色』？」→ 答 A
 * - 其中幾題（第 4 題以後隨機 3 題）反轉規則：「這次回答『字』的意思」→ 答 B
 * - 手機 4 顆按鈕（紅/藍/綠/黃），位置每題打亂，按鈕底色故意用「別的」顏色干擾
 * - 每題 3 秒；每人只算第一次作答：答對依速度 100（瞬間）→ 40（最後一刻），答錯 −20，沒答 0
 * - 全員作答就提早公布；12 ×（3＋0.3）＝ 39.6 秒，放得進 40 秒
 */
import { shuffle } from '@/sdk/random'

export const QUESTIONS = 12
export const ANSWER_MS = 3000
export const REVEAL_SEC = 0.3
export const MAX_POINTS = 100
export const MIN_POINTS = 40
export const WRONG_PENALTY = -20
export const REVERSE_COUNT = 3
/** 前 FIRST_REVERSE 題不反轉，先讓大家熟悉 */
export const FIRST_REVERSE = 3

export type ColorId = 'red' | 'blue' | 'green' | 'yellow'
export const COLOR_IDS: ColorId[] = ['red', 'blue', 'green', 'yellow']
export const COLOR_NAME: Record<ColorId, string> = { red: '紅', blue: '藍', green: '綠', yellow: '黃' }
export const COLOR_HEX: Record<ColorId, string> = { red: '#ef233c', blue: '#1e6bff', green: '#16a34a', yellow: '#ffd60a' }
/** 手機按鈕底色（字是白色，黃色調深一點才看得清楚） */
export const BUTTON_HEX: Record<ColorId, string> = { red: '#e5383b', blue: '#2563eb', green: '#15803d', yellow: '#d49a00' }

export interface StroopButton {
  /** 按鈕代表的答案（label 文字） */
  id: ColorId
  /** 按鈕底色（一定和 label 不同） */
  bg: ColorId
}

export interface Question {
  word: ColorId
  ink: ColorId
  reverse: boolean
  answer: ColorId
  buttons: StroopButton[]
}

/** 4 個顏色的錯位排列：每個位置都和原本不同 */
export function derangement(ids: ColorId[], rnd: () => number): ColorId[] {
  for (;;) {
    const p = shuffle(ids, rnd)
    if (p.every((v, i) => v !== ids[i])) return p
  }
}

export function makeQuestion(reverse: boolean, rnd: () => number): Question {
  const word = COLOR_IDS[Math.floor(rnd() * 4)]
  const others = COLOR_IDS.filter((c) => c !== word)
  const ink = others[Math.floor(rnd() * others.length)]
  const order = shuffle(COLOR_IDS, rnd)
  const bgs = derangement(order, rnd)
  return {
    word,
    ink,
    reverse,
    answer: reverse ? word : ink,
    buttons: order.map((id, i) => ({ id, bg: bgs[i] })),
  }
}

/** 一整回合的題目：第 FIRST_REVERSE+1 題以後隨機挑 REVERSE_COUNT 題反轉 */
export function makeRound(rnd: () => number): Question[] {
  const candidates = Array.from({ length: QUESTIONS - FIRST_REVERSE }, (_, i) => i + FIRST_REVERSE)
  const rev = new Set(shuffle(candidates, rnd).slice(0, REVERSE_COUNT))
  return Array.from({ length: QUESTIONS }, (_, i) => makeQuestion(rev.has(i), rnd))
}

/** 答對的分數：0 秒 100 分，線性降到 3 秒 40 分 */
export function speedPoints(elapsedMs: number) {
  const t = Math.max(0, Math.min(1, elapsedMs / ANSWER_MS))
  return Math.round(MAX_POINTS - (MAX_POINTS - MIN_POINTS) * t)
}

export interface Answer {
  value: ColorId
  elapsedMs: number
  correct: boolean
  points: number
}

export type AnswerResult = 'ok' | 'wrong' | 'ignored'

export class StroopLogic {
  totals = new Map<string, number>()
  correct = new Map<string, number>()
  answers = new Map<string, Answer>()
  question: Question | null = null
  index = -1
  open = false

  constructor(readonly ids: string[]) {
    ids.forEach((id) => {
      this.totals.set(id, 0)
      this.correct.set(id, 0)
    })
  }

  begin(q: Question) {
    this.index += 1
    this.question = q
    this.answers = new Map()
    this.open = true
  }

  /** elapsedMs：從出題（伺服器時鐘）到作答的毫秒；負值代表上一題晚到的輸入 */
  answer(id: string, value: string, elapsedMs: number): AnswerResult {
    const q = this.question
    if (!q || !this.open || !this.totals.has(id) || this.answers.has(id)) return 'ignored'
    if (!COLOR_IDS.includes(value as ColorId)) return 'ignored'
    if (elapsedMs < 0) return 'ignored'
    const correct = value === q.answer
    const points = correct ? speedPoints(elapsedMs) : WRONG_PENALTY
    this.answers.set(id, { value: value as ColorId, elapsedMs, correct, points })
    this.totals.set(id, (this.totals.get(id) ?? 0) + points)
    if (correct) this.correct.set(id, (this.correct.get(id) ?? 0) + 1)
    return correct ? 'ok' : 'wrong'
  }

  allAnswered() {
    return this.ids.every((id) => this.answers.has(id))
  }

  close() {
    this.open = false
  }

  get finished() {
    return this.index >= QUESTIONS - 1 && !this.open
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.totals.forEach((v, id) => (out[id] = v))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.totals.forEach((v, id) => (out[id] = `${v} 分・答對 ${this.correct.get(id) ?? 0} / ${QUESTIONS} 題`))
    return out
  }
}
