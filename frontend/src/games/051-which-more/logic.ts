/**
 * 051 哪邊比較多：純規則，不碰畫面。
 * - 共 10 題；左右兩區各散佈一堆物件，數量差距從 8 逐題縮小到 1
 * - 干擾：數量多的一邊通常物件比較小、擠在比較小的範圍裡（看起來反而比較少）
 * - 物件顯示 SHOW_SEC 秒後蓋掉；從出現起就能作答，ANSWER_SEC 秒收卷
 * - 有 3 題多一顆「一樣多」按鈕（其中 1～2 題真的一樣多），其他題兩邊一定不同
 * - 每人每題只算第一次；答對依速度 100（瞬間）→ 40（最後一刻）分，答錯或沒答 0 分
 */
import { shuffle } from '@/sdk/random'

export const QUESTIONS = 10
export const SHOW_SEC = 2.5
export const ANSWER_SEC = 4
export const REVEAL_SEC = 1
export const ANSWER_MS = ANSWER_SEC * 1000
export const MAX_POINTS = 100
export const MIN_POINTS = 40
export const EMOJIS = ['🍬', '🐞', '🌰', '🍒', '⚽', '🐣', '🫐', '🌼', '🪙', '🐟']

export type Choice = 'left' | 'right' | 'same'
export const CHOICE_LABEL: Record<Choice, string> = { left: '⬅️ 左邊多', right: '右邊多 ➡️', same: '🟰 一樣多' }

export interface Item {
  x: number // 0..1 在該側區域內的相對位置
  y: number
  size: number // 相對大小
  rot: number
}

export interface Side {
  emoji: string
  count: number
  items: Item[]
}

export interface Question {
  left: Side
  right: Side
  choices: Choice[]
  answer: Choice
}

/** 第 q 題（0 起算）的數量差距：8 → 1 */
export function diffFor(q: number) {
  const t = Math.max(0, Math.min(1, q / (QUESTIONS - 1)))
  return Math.max(1, Math.round(8 - 7 * t))
}

/** 在區域內不重疊散佈 n 個物件：spread 為佔用的區域比例（越小越密） */
export function scatter(n: number, spread: number, size: number, rnd: () => number): Item[] {
  const w = Math.sqrt(spread)
  const ox = (1 - w) * rnd()
  const oy = (1 - w) * rnd()
  const cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.4)))
  const rows = Math.ceil((n * 1.4) / cols)
  const cells = shuffle(
    Array.from({ length: cols * rows }, (_, i) => i),
    rnd,
  ).slice(0, n)
  return cells.map((c) => ({
    x: ox + (((c % cols) + 0.5 + (rnd() - 0.5) * 0.4) / cols) * w,
    y: oy + ((Math.floor(c / cols) + 0.5 + (rnd() - 0.5) * 0.4) / rows) * w,
    size: size * (0.9 + rnd() * 0.2),
    rot: (rnd() - 0.5) * 0.7,
  }))
}

/** 哪幾題有「一樣多」按鈕、哪幾題真的一樣多 */
export function sameSlots(rnd: () => number) {
  const withSame = shuffle([3, 4, 5, 6, 7, 8, 9], rnd).slice(0, 3)
  const equal = withSame.slice(0, rnd() < 0.5 ? 1 : 2)
  return { withSame: new Set(withSame), equal: new Set(equal) }
}

export function makeQuestion(q: number, rnd: () => number, hasSame: boolean, equal: boolean): Question {
  const diff = equal ? 0 : diffFor(q)
  const small = 16 + Math.floor(q * 1.2) + Math.floor(rnd() * 5)
  const big = small + diff
  const bigOnLeft = rnd() < 0.5
  const kinds = shuffle(EMOJIS, rnd)
  const sameEmoji = rnd() < 0.7
  // 干擾：多的一邊物件比較小、比較擠（65%）；否則隨機
  const trick = rnd() < 0.65
  const bigSize = trick ? 0.72 + rnd() * 0.12 : 0.8 + rnd() * 0.35
  const smallSize = trick ? 1.0 + rnd() * 0.2 : 0.8 + rnd() * 0.35
  const bigSpread = trick ? 0.5 + rnd() * 0.15 : 0.6 + rnd() * 0.4
  const smallSpread = trick ? 0.85 + rnd() * 0.15 : 0.6 + rnd() * 0.4
  const bigSide: Side = { emoji: kinds[0], count: big, items: scatter(big, bigSpread, bigSize, rnd) }
  const smallSide: Side = { emoji: sameEmoji ? kinds[0] : kinds[1], count: small, items: scatter(small, smallSpread, smallSize, rnd) }
  const left = bigOnLeft ? bigSide : smallSide
  const right = bigOnLeft ? smallSide : bigSide
  const answer: Choice = left.count === right.count ? 'same' : left.count > right.count ? 'left' : 'right'
  const choices: Choice[] = hasSame ? ['left', 'same', 'right'] : ['left', 'right']
  return { left, right, choices, answer }
}

export function makeQuestions(rnd: () => number, n = QUESTIONS): Question[] {
  const { withSame, equal } = sameSlots(rnd)
  return Array.from({ length: n }, (_, q) => makeQuestion(q, rnd, withSame.has(q), equal.has(q)))
}

/** 答對的分數：0 秒 100 分，線性降到 ANSWER_SEC 秒 40 分 */
export function speedPoints(elapsedMs: number) {
  const t = Math.max(0, Math.min(1, elapsedMs / ANSWER_MS))
  return Math.round(MAX_POINTS - (MAX_POINTS - MIN_POINTS) * t)
}

export interface Answer {
  choice: Choice
  elapsedMs: number
  points: number
}

export class WhichMoreLogic {
  totals = new Map<string, number>()
  correct = new Map<string, number>()
  answers = new Map<string, Answer>()
  index = -1
  open = false

  constructor(
    readonly ids: string[],
    readonly questions: Question[],
  ) {
    ids.forEach((id) => {
      this.totals.set(id, 0)
      this.correct.set(id, 0)
    })
  }

  get question(): Question | undefined {
    return this.questions[this.index]
  }

  /** 出下一題並開放作答；回傳是否還有題目 */
  begin(): boolean {
    if (this.index + 1 >= this.questions.length) return false
    this.index += 1
    this.answers = new Map()
    this.open = true
    return true
  }

  /** elapsedMs：從題目出現起算；負值代表上一題晚到的輸入，不收 */
  answer(id: string, choice: Choice, elapsedMs: number): boolean {
    const q = this.question
    if (!q || !this.open || !this.totals.has(id) || this.answers.has(id)) return false
    if (!q.choices.includes(choice) || elapsedMs < 0) return false
    this.answers.set(id, { choice, elapsedMs, points: choice === q.answer ? speedPoints(elapsedMs) : 0 })
    return true
  }

  allAnswered() {
    return this.ids.every((id) => this.answers.has(id))
  }

  close() {
    if (!this.open) return
    this.open = false
    this.answers.forEach((a, id) => {
      this.totals.set(id, (this.totals.get(id) ?? 0) + a.points)
      if (a.points > 0) this.correct.set(id, (this.correct.get(id) ?? 0) + 1)
    })
  }

  get finished() {
    return this.index >= this.questions.length - 1 && !this.open
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.totals.forEach((v, id) => (out[id] = v))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.totals.forEach((t, id) => (out[id] = `${t} 分・答對 ${this.correct.get(id) ?? 0} / ${this.questions.length} 題`))
    return out
  }
}
