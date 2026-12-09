/**
 * 024 數字閃現：純規則，不碰畫面。
 * - 共 6 題；每題畫面閃過一群物件（1.5 秒逐題縮短到 0.8 秒，混雜 3～4 種 emoji）
 * - 問「剛才有幾個 X？」，手機給 4 個數字選項（正解 ± 1～3 的干擾），作答 6 秒
 * - 每人每題只算第一次作答；答對依速度 100（瞬間）→ 40（最後一刻）分，答錯或沒答 0 分
 */
export const QUESTIONS = 6
export const ANSWER_MS = 6000
export const MAX_POINTS = 100
export const MIN_POINTS = 40
export const EMOJIS = ['🍩', '🍎', '🐟', '⭐', '🎈', '🍓', '🐤', '🌸', '🍄', '🚗']

/** 第 q 題（0 起算）的閃現秒數 */
export function flashSeconds(q: number) {
  const t = Math.max(0, Math.min(1, q / (QUESTIONS - 1)))
  return Math.round((1.5 - 0.7 * t) * 100) / 100
}

export interface Item {
  emoji: string
  x: number // 0..1 在畫面區域內的相對位置
  y: number
  rot: number
  size: number // 0.8..1.2 倍
}

export interface Question {
  target: string
  count: number
  items: Item[]
  options: number[]
}

/** 4 個不重複的選項：正解 + 正解 ±1～3 的干擾（不為負） */
export function makeOptions(answer: number, rnd: () => number): number[] {
  const pool: number[] = []
  for (let d = 1; d <= 3; d++) {
    pool.push(answer + d)
    if (answer - d >= 0) pool.push(answer - d)
  }
  const picks = new Set<number>([answer])
  while (picks.size < 4 && pool.length) {
    const k = Math.floor(rnd() * pool.length)
    picks.add(pool.splice(k, 1)[0])
  }
  return [...picks].sort((a, b) => a - b)
}

export function makeQuestion(q: number, rnd: () => number): Question {
  const kinds = EMOJIS.slice()
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[kinds[i], kinds[j]] = [kinds[j], kinds[i]]
  }
  const kindCount = rnd() < 0.5 ? 3 : 4
  const chosen = kinds.slice(0, kindCount)
  const target = chosen[0]
  // 越後面目標越多：3～6 → 6～10
  const lo = 3 + Math.floor(q * 0.6)
  const count = lo + Math.floor(rnd() * 4)
  const counts = [count, ...chosen.slice(1).map(() => 2 + Math.floor(rnd() * 6))]
  // 在 10×5 的格子裡不重複擺放，加上抖動
  const COLS = 10
  const ROWS = 5
  const cells = Array.from({ length: COLS * ROWS }, (_, i) => i)
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[cells[i], cells[j]] = [cells[j], cells[i]]
  }
  const items: Item[] = []
  let ci = 0
  chosen.forEach((emoji, k) => {
    for (let n = 0; n < counts[k]; n++) {
      const cell = cells[ci++]
      items.push({
        emoji,
        x: ((cell % COLS) + 0.5 + (rnd() - 0.5) * 0.5) / COLS,
        y: (Math.floor(cell / COLS) + 0.5 + (rnd() - 0.5) * 0.5) / ROWS,
        rot: (rnd() - 0.5) * 0.8,
        size: 0.8 + rnd() * 0.4,
      })
    }
  })
  return { target, count, items, options: makeOptions(count, rnd) }
}

/** 答對的分數：0 秒 100 分，線性降到 6 秒 40 分 */
export function speedPoints(elapsedMs: number) {
  const t = Math.max(0, Math.min(1, elapsedMs / ANSWER_MS))
  return Math.round(MAX_POINTS - (MAX_POINTS - MIN_POINTS) * t)
}

export interface Answer {
  value: number
  elapsedMs: number
  points: number
}

export class FlashCountLogic {
  totals = new Map<string, number>()
  correct = new Map<string, number>()
  answers = new Map<string, Answer>()
  question: Question | null = null
  index = -1
  open = false

  constructor(readonly ids: string[], readonly questionCount = QUESTIONS) {
    ids.forEach((id) => {
      this.totals.set(id, 0)
      this.correct.set(id, 0)
    })
  }

  begin(q: Question) {
    this.index += 1
    this.question = q
    this.answers.clear()
    this.open = false
  }

  openAnswers() {
    this.open = true
  }

  /** 回傳是否受理（每人每題只算第一次） */
  answer(id: string, value: number, elapsedMs: number): boolean {
    const q = this.question
    if (!q || !this.open || !this.totals.has(id) || this.answers.has(id)) return false
    if (!q.options.includes(value)) return false
    const points = value === q.count ? speedPoints(elapsedMs) : 0
    this.answers.set(id, { value, elapsedMs, points })
    return true
  }

  allAnswered() {
    return this.ids.every((id) => this.answers.has(id))
  }

  /** 收卷計分 */
  close() {
    if (!this.open) return
    this.open = false
    this.answers.forEach((a, id) => {
      this.totals.set(id, (this.totals.get(id) ?? 0) + a.points)
      if (a.points > 0) this.correct.set(id, (this.correct.get(id) ?? 0) + 1)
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
    this.totals.forEach((total, id) => (out[id] = `${total} 分・答對 ${this.correct.get(id) ?? 0} / ${this.questionCount} 題`))
    return out
  }
}
