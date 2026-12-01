/**
 * 052 天平猜重：純規則，不碰畫面。
 * - 共 6 題；每題 3～4 個物品（emoji）有隨機的整數重量，主畫面顯示 2～3 個天平結果
 * - 題型：「哪個最重？」（選物品）或「🍎 等於幾個 🍇？」（選數字，且不會直接畫出這個天平）
 * - 出題時用暴力列舉 1..MAX_W 的所有整數重量組合，只留下「所有符合天平的組合答案都一致」的題目
 * - 每人每題只能作答一次（答錯鎖住、0 分）；公布時答對者依作答時間（伺服器時鐘）先後拿 POINTS
 */
import { shuffle } from '@/sdk/random'

export const QUESTIONS = 6
export const ANSWER_SEC = 6
export const REVEAL_SEC = 1.3
export const POINTS = [100, 70, 50, 30, 20, 15, 10, 5]
/** 出題時暴力列舉的重量上限 */
export const MAX_W = 12
export const EMOJIS = ['🍎', '🍌', '🍇', '🍉', '🍍', '🥕', '🧀', '🍩', '🎃', '🥥']

export type Rel = '>' | '<' | '='
/** 天平：左盤物品（索引，可重複）與右盤比較 */
export interface Clue {
  left: number[]
  right: number[]
  rel: Rel
}

export type Ask = { type: 'heaviest' } | { type: 'ratio'; x: number; y: number }

export interface Question {
  items: string[]
  weights: number[] // 出題用的實際重量（公布時顯示）
  clues: Clue[]
  ask: Ask
  options: string[] // 手機按鈕文字
  answerIndex: number
}

const sum = (w: ArrayLike<number>, idx: number[]) => idx.reduce((s, i) => s + w[i], 0)

export function clueHolds(c: Clue, w: ArrayLike<number>) {
  const a = sum(w, c.left)
  const b = sum(w, c.right)
  return c.rel === '>' ? a > b : c.rel === '<' ? a < b : a === b
}

/** 依重量回答：heaviest → 唯一最重的索引（並列回 -1）；ratio → x/y 為整數時回倍數，否則 -1 */
export function answerFor(ask: Ask, w: ArrayLike<number>): number {
  if (ask.type === 'ratio') return w[ask.x] % w[ask.y] === 0 ? w[ask.x] / w[ask.y] : -1
  let best = 0
  let tie = false
  for (let i = 1; i < w.length; i++) {
    if (w[i] > w[best]) {
      best = i
      tie = false
    } else if (w[i] === w[best]) tie = true
  }
  return tie ? -1 : best
}

/** 暴力列舉 1..maxW，回傳所有符合天平的組合得到的答案集合 */
export function possibleAnswers(n: number, clues: Clue[], ask: Ask, maxW = MAX_W): Set<number> {
  const out = new Set<number>()
  const w = new Array<number>(n).fill(1)
  const total = maxW ** n
  for (let code = 0; code < total; code++) {
    let c = code
    for (let i = 0; i < n; i++) {
      w[i] = (c % maxW) + 1
      c = Math.floor(c / maxW)
    }
    if (clues.every((cl) => clueHolds(cl, w))) {
      out.add(answerFor(ask, w))
      if (out.size > 1) return out // 已經不唯一
    }
  }
  return out
}

function relOf(a: number, b: number): Rel {
  return a > b ? '>' : a < b ? '<' : '='
}

/** 由實際重量列出所有成立的候選天平 */
export function cluePool(w: number[]): Clue[] {
  const n = w.length
  const pool: Clue[] = []
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue
      if (i < j) pool.push({ left: [i], right: [j], rel: relOf(w[i], w[j]) })
      for (let k = 2; k <= 4; k++) if (w[i] === k * w[j]) pool.push({ left: [i], right: Array(k).fill(j), rel: '=' })
      for (let k = j; k < n; k++) {
        if (k === i) continue
        const r = relOf(w[i], w[j] + w[k])
        // 等式與不等式都收；不等式只收「差距不大」的，比較有推理味道
        if (r === '=' || Math.abs(w[i] - w[j] - w[k]) <= 3) pool.push({ left: [i], right: [j, k], rel: r })
      }
    }
  }
  return pool
}

function randomWeights(n: number, ask: Ask['type'], rnd: () => number): { w: number[]; ask: Ask } {
  if (ask === 'heaviest') {
    const w = shuffle(
      Array.from({ length: 10 }, (_, i) => i + 1),
      rnd,
    ).slice(0, n)
    return { w, ask: { type: 'heaviest' } }
  }
  const unit = rnd() < 0.7 ? 1 : 2
  const k = 2 + Math.floor(rnd() * (unit === 1 ? 5 : 3)) // 2..6 或 2..4
  const idx = shuffle(
    Array.from({ length: n }, (_, i) => i),
    rnd,
  )
  const [x, y] = idx
  const w = new Array<number>(n)
  w[y] = unit
  w[x] = unit * k
  const used = new Set([w[x], w[y]])
  const free = shuffle(
    Array.from({ length: 8 }, (_, i) => i + 1).filter((v) => !used.has(v)),
    rnd,
  )
  idx.slice(2).forEach((i, t) => (w[i] = free[t]))
  return { w, ask: { type: 'ratio', x, y } }
}

/** 第 q 題的設定：物品數、天平數、題型（難度逐題提高，題型交錯） */
export const PLAN: { n: number; clues: number; ask: Ask['type'] }[] = [
  { n: 3, clues: 2, ask: 'heaviest' },
  { n: 3, clues: 2, ask: 'ratio' },
  { n: 4, clues: 3, ask: 'heaviest' },
  { n: 3, clues: 2, ask: 'ratio' },
  { n: 4, clues: 3, ask: 'heaviest' },
  { n: 4, clues: 3, ask: 'ratio' },
]

function ratioOptions(k: number, rnd: () => number): number[] {
  const pool = [k - 2, k - 1, k + 1, k + 2, k + 3].filter((v) => v >= 1)
  return [k, ...shuffle(pool, rnd).slice(0, 3)].sort((a, b) => a - b)
}

export function makeQuestion(q: number, rnd: () => number): Question {
  const plan = PLAN[q % PLAN.length]
  for (let attempt = 0; attempt < 200; attempt++) {
    const { w, ask } = randomWeights(plan.n, plan.ask, rnd)
    let pool = cluePool(w)
    // 問倍數時，不能直接畫出「X = k 個 Y」
    if (ask.type === 'ratio') pool = pool.filter((c) => !(c.rel === '=' && c.left.length === 1 && c.left[0] === ask.x && c.right.every((r) => r === ask.y)))
    if (pool.length < plan.clues) continue
    for (let t = 0; t < 30; t++) {
      const clues = shuffle(pool, rnd).slice(0, plan.clues)
      // 每個物品至少上過一次天平
      const seen = new Set(clues.flatMap((c) => [...c.left, ...c.right]))
      if (seen.size !== plan.n) continue
      const truth = answerFor(ask, w)
      const ans = possibleAnswers(plan.n, clues, ask)
      if (ans.size !== 1 || !ans.has(truth) || truth < 0) continue
      const items = shuffle(EMOJIS, rnd).slice(0, plan.n)
      // 隨機左右對調讓「>」「<」都會出現
      const shown = clues.map((c) => (rnd() < 0.5 ? c : { left: c.right, right: c.left, rel: c.rel === '>' ? '<' : c.rel === '<' ? '>' : '=' } as Clue))
      if (ask.type === 'heaviest') return { items, weights: w, clues: shown, ask, options: items.slice(), answerIndex: truth }
      const opts = ratioOptions(truth, rnd)
      return { items, weights: w, clues: shown, ask, options: opts.map(String), answerIndex: opts.indexOf(truth) }
    }
  }
  throw new Error('天平猜重出題失敗')
}

export function makeQuestions(rnd: () => number, n = QUESTIONS): Question[] {
  return Array.from({ length: n }, (_, q) => makeQuestion(q, rnd))
}

export function questionText(q: Question) {
  return q.ask.type === 'heaviest' ? '哪個最重？' : `1 個 ${q.items[q.ask.x]} 等於幾個 ${q.items[q.ask.y]}？`
}

export function pointsForRank(rank: number) {
  return POINTS[Math.min(rank, POINTS.length - 1)]
}

export interface Answer {
  choice: number
  atMs: number
  correct: boolean
  points: number
}

export class ScaleGuessLogic {
  totals = new Map<string, number>()
  correct = new Map<string, number>()
  answers = new Map<string, Answer>()
  index = -1
  open = false
  startMs = 0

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

  begin(startMs: number): boolean {
    if (this.index + 1 >= this.questions.length) return false
    this.index += 1
    this.answers = new Map()
    this.open = true
    this.startMs = startMs
    return true
  }

  answer(id: string, choice: number, atMs: number): 'ok' | 'wrong' | 'ignored' {
    const q = this.question
    if (!q || !this.open || !this.totals.has(id) || this.answers.has(id)) return 'ignored'
    if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return 'ignored'
    if (atMs < this.startMs) return 'ignored'
    const correct = choice === q.answerIndex
    this.answers.set(id, { choice, atMs, correct, points: 0 })
    return correct ? 'ok' : 'wrong'
  }

  allAnswered() {
    return this.ids.every((id) => this.answers.has(id))
  }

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
