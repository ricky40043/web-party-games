/**
 * 048 算術衝刺：純規則，不碰畫面。
 * - 共 10 題，難度逐題升高：兩位數加減 → 九九乘法 → 進位／借位加減 → 乘加 → 混合運算
 * - 手機 4 個選項（正解＋相近的干擾，不重複、不為負，由小到大排列）
 * - 每題 6 秒，全員作答就提早公布；每人只算第一次：答對依速度 100（瞬間）→ 40（最後一刻），答錯或沒答 0
 * - 10 ×（6＋1）＝ 70 秒（目錄 duration 需 70 秒才保證出完 10 題；時間到會照樣結算）
 */
import { shuffle } from '@/sdk/random'

export const QUESTIONS = 10
export const ANSWER_MS = 6000
export const REVEAL_SEC = 1
export const MAX_POINTS = 100
export const MIN_POINTS = 40

export interface Question {
  text: string
  answer: number
  options: number[]
  answerIndex: number
  /** 難度說明（主畫面小字） */
  level: string
}

const int = (lo: number, hi: number, rnd: () => number) => lo + Math.floor(rnd() * (hi - lo + 1))

/** 4 個不重複、不為負的選項：正解＋常見錯誤（±1、±2、±10 與額外提示的近似值） */
export function makeOptions(answer: number, rnd: () => number, extra: number[] = []): number[] {
  const near = [answer + 1, answer - 1, answer + 2, answer - 2, answer + 10, answer - 10, ...extra]
  const pool = [...new Set(near)].filter((v) => v >= 0 && v !== answer && Number.isInteger(v))
  const picks = shuffle(pool, rnd).slice(0, 3)
  // 保底（理論上 pool 至少有 answer+1、+2、+10 三個）
  for (let d = 3; picks.length < 3; d++) if (!picks.includes(answer + d)) picks.push(answer + d)
  return [answer, ...picks].sort((a, b) => a - b)
}

function build(text: string, answer: number, level: string, rnd: () => number, extra: number[] = []): Question {
  const options = makeOptions(answer, rnd, extra)
  return { text, answer, options, answerIndex: options.indexOf(answer), level }
}

/** 第 q 題（0 起算）；越後面越難 */
export function makeQuestion(q: number, rnd: () => number): Question {
  switch (q) {
    case 0: {
      // 兩位數加法（不進位）
      const a = int(1, 4, rnd) * 10 + int(0, 4, rnd)
      const b = int(1, 4, rnd) * 10 + int(0, 5, rnd)
      return build(`${a} + ${b}`, a + b, '暖身加法', rnd)
    }
    case 1: {
      // 兩位數減法（不借位）
      const a = int(5, 9, rnd) * 10 + int(5, 9, rnd)
      const b = int(1, 4, rnd) * 10 + int(0, 5, rnd)
      return build(`${a} − ${b}`, a - b, '暖身減法', rnd)
    }
    case 2:
    case 3: {
      // 九九乘法：先小後大
      const a = q === 2 ? int(2, 5, rnd) : int(6, 9, rnd)
      const b = q === 2 ? int(2, 9, rnd) : int(6, 9, rnd)
      return build(`${a} × ${b}`, a * b, '九九乘法', rnd, [a * (b + 1), a * (b - 1), (a + 1) * b, (a - 1) * b])
    }
    case 4: {
      // 進位加法
      const ua = int(5, 9, rnd)
      const ub = int(10 - ua, 9, rnd)
      const a = int(2, 5, rnd) * 10 + ua
      const b = int(1, 3, rnd) * 10 + ub
      return build(`${a} + ${b}`, a + b, '進位加法', rnd, [a + b - 10])
    }
    case 5: {
      // 借位減法
      const ua = int(0, 4, rnd)
      const ub = int(ua + 1, 9, rnd)
      const a = int(6, 9, rnd) * 10 + ua
      const b = int(1, 4, rnd) * 10 + ub
      return build(`${a} − ${b}`, a - b, '借位減法', rnd, [a - b + 10])
    }
    case 6:
    case 7: {
      // 乘加 / 乘減：先乘後加減
      const a = int(3, 9, rnd)
      const b = int(3, 9, rnd)
      const c = int(2, 19, rnd)
      const plus = q === 6 || a * b <= c
      const answer = plus ? a * b + c : a * b - c
      return build(`${a} × ${b} ${plus ? '+' : '−'} ${c}`, answer, '先乘再加減', rnd, plus ? [a * (b + c)] : [])
    }
    default: {
      // 混合運算：c + a × b 或 (a + b) × c
      if (q === 8) {
        const a = int(3, 9, rnd)
        const b = int(4, 9, rnd)
        const c = int(11, 39, rnd)
        return build(`${c} + ${a} × ${b}`, c + a * b, '混合運算', rnd, [(c + a) * b])
      }
      const a = int(2, 9, rnd)
      const b = int(2, 9, rnd)
      const c = int(3, 9, rnd)
      return build(`(${a} + ${b}) × ${c}`, (a + b) * c, '括號優先', rnd, [a + b * c, (a + b) * (c + 1)])
    }
  }
}

export function makeRound(rnd: () => number, count = QUESTIONS): Question[] {
  return Array.from({ length: count }, (_, q) => makeQuestion(q, rnd))
}

/** 答對的分數：0 秒 100 分，線性降到 6 秒 40 分 */
export function speedPoints(elapsedMs: number) {
  const t = Math.max(0, Math.min(1, elapsedMs / ANSWER_MS))
  return Math.round(MAX_POINTS - (MAX_POINTS - MIN_POINTS) * t)
}

export interface Answer {
  choice: number
  elapsedMs: number
  correct: boolean
  points: number
}

export type AnswerResult = 'ok' | 'wrong' | 'ignored'

export class MathSprintLogic {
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

  /** choice：選項索引；elapsedMs 為負代表上一題晚到的輸入 */
  answer(id: string, choice: number, elapsedMs: number): AnswerResult {
    const q = this.question
    if (!q || !this.open || !this.totals.has(id) || this.answers.has(id)) return 'ignored'
    if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return 'ignored'
    if (elapsedMs < 0) return 'ignored'
    const correct = choice === q.answerIndex
    const points = correct ? speedPoints(elapsedMs) : 0
    this.answers.set(id, { choice, elapsedMs, correct, points })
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
