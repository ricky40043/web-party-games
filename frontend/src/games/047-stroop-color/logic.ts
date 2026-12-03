/**
 * 047 顏色陷阱：12 題分兩階段，前 6 題選字體顏色，後 6 題選文字意思。
 * 每題 3～5 秒（預設 5），全員作答提前公布；答對 100～40 分、答錯 −20、未答 0。
 * 手機按鈕順序及干擾底色每題重新排列。
 */
import { shuffle } from '@/sdk/random'

export const QUESTIONS = 12
export const STAGE_QUESTIONS = QUESTIONS / 2
export const ANSWER_SECONDS = [3, 4, 5] as const
export const DEFAULT_ANSWER_SECONDS = 5
export const ANSWER_MS = DEFAULT_ANSWER_SECONDS * 1000
export const STAGE_TRANSITION_SEC = 2
export const PODIUM_SEC = 3

export function normalizeAnswerSeconds(value?: number): number {
  return ANSWER_SECONDS.some((s) => s === value) ? value! : DEFAULT_ANSWER_SECONDS
}
export const REVEAL_SEC = 0.3
export const MAX_POINTS = 100
export const MIN_POINTS = 40
export const WRONG_PENALTY = -20
/** 包含階段提示、公布、頒獎及排程餘裕；伺服器目錄使用最大值。 */
export function roundDurationSeconds(answerSeconds?: number): number {
  return Math.ceil(QUESTIONS * (normalizeAnswerSeconds(answerSeconds) + REVEAL_SEC) + STAGE_TRANSITION_SEC + PODIUM_SEC + 3)
}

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

/** 說明頁兩個階段以相同的藍色「紅」字示範，答案依規則不同。 */
export function instructionExamples(): [Question, Question] {
  const buttons: StroopButton[] = [
    { id: 'red', bg: 'blue' }, { id: 'blue', bg: 'green' },
    { id: 'green', bg: 'yellow' }, { id: 'yellow', bg: 'red' },
  ]
  return [
    { word: 'red', ink: 'blue', reverse: false, answer: 'blue', buttons },
    { word: 'red', ink: 'blue', reverse: true, answer: 'red', buttons },
  ]
}

/** 前半段固定選顏色，後半段固定選字義；不再混合規則。 */
export function makeRound(rnd: () => number): Question[] {
  return Array.from({ length: QUESTIONS }, (_, i) => makeQuestion(i >= STAGE_QUESTIONS, rnd))
}

/** 答對的分數：0 秒 100 分，線性降到當題時限 40 分 */
export function speedPoints(elapsedMs: number, answerMs = ANSWER_MS) {
  const t = Math.max(0, Math.min(1, elapsedMs / answerMs))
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

  constructor(readonly ids: string[], readonly answerMs = ANSWER_MS) {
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
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > this.answerMs) return 'ignored'
    const correct = value === q.answer
    const points = correct ? speedPoints(elapsedMs, this.answerMs) : WRONG_PENALTY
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
