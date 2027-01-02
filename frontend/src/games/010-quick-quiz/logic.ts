/**
 * 010 極速搶答：純規則，不碰畫面。
 * - 每回合抽 ROUND_SIZE 題，選項順序打亂
 * - 每題每人只能作答一次；答錯立即 WRONG_PENALTY 並鎖住
 * - 公布答案時，答對者依作答時間（伺服器時鐘 ms）先後拿 POINTS[0], POINTS[1] …
 * - 全員作答或 ANSWER_SEC 秒到就公布，REVEAL_SEC 秒後下一題；題目出完或時間到結束
 */
import { shuffle } from '@/sdk/random'
import type { Question } from './questions'

export const ROUND_SIZE = 8
export const ANSWER_SEC = 7
export const REVEAL_SEC = 1.5
export const POINTS = [100, 70, 50, 30, 20, 15, 10, 5]
export const WRONG_PENALTY = -20

export interface QuizItem {
  question: string
  choices: string[]
  answerIndex: number
}

/** 從題庫抽 n 題，每題選項也打亂 */
export function pickQuestions(bank: readonly Question[], rng: () => number, n = ROUND_SIZE): QuizItem[] {
  return shuffle([...bank], rng)
    .slice(0, n)
    .map((q) => {
      const choices = shuffle([...q.choices], rng)
      return { question: q.question, choices, answerIndex: choices.indexOf(q.answer) }
    })
}

export function pointsForRank(rank: number) {
  return POINTS[Math.min(rank, POINTS.length - 1)]
}

export interface Answer {
  choice: number
  atMs: number
  correct: boolean
  points: number // 公布後才填答對的得分；答錯立即是 WRONG_PENALTY
}

export type Phase = 'idle' | 'question' | 'reveal' | 'done'

export interface PlayerStat {
  score: number
  correct: number
}

export type AnswerResult = 'ok' | 'wrong' | 'ignored'

export class QuickQuizLogic {
  phase: Phase = 'idle'
  index = -1
  /** 本題開始的遊戲時間（秒）與伺服器時間（ms） */
  phaseStartedAt = 0
  questionStartMs = 0
  answers = new Map<string, Answer>()
  stats = new Map<string, PlayerStat>()

  constructor(
    readonly ids: string[],
    readonly items: QuizItem[],
    readonly duration: number,
    readonly answerSeconds = ANSWER_SEC,
    readonly wrongPenalty = WRONG_PENALTY,
  ) {
    ids.forEach((id) => this.stats.set(id, { score: 0, correct: 0 }))
  }

  get current(): QuizItem | undefined {
    return this.items[this.index]
  }

  /** 出下一題；沒題目了就結束。回傳是否有新題目 */
  nextQuestion(gameTime: number, serverMs: number): boolean {
    this.index += 1
    this.answers = new Map()
    if (this.index >= this.items.length) {
      this.phase = 'done'
      return false
    }
    this.phase = 'question'
    this.phaseStartedAt = gameTime
    this.questionStartMs = serverMs
    return true
  }

  /** 作答。atMs：伺服器時鐘的作答時間 */
  answer(id: string, choice: number, atMs: number): AnswerResult {
    const stat = this.stats.get(id)
    const item = this.current
    if (!stat || !item || this.phase !== 'question') return 'ignored'
    if (this.answers.has(id)) return 'ignored'
    if (!Number.isInteger(choice) || choice < 0 || choice >= item.choices.length) return 'ignored'
    // 上一題按的按鈕晚到，不能算到這一題
    if (atMs < this.questionStartMs) return 'ignored'
    const correct = choice === item.answerIndex
    const a: Answer = { choice, atMs, correct, points: correct ? 0 : this.wrongPenalty }
    this.answers.set(id, a)
    if (!correct) stat.score += this.wrongPenalty
    return correct ? 'ok' : 'wrong'
  }

  allAnswered() {
    return this.ids.every((id) => this.answers.has(id))
  }

  /** 公布答案：答對者依時間先後計分（同毫秒同分） */
  reveal(gameTime: number) {
    if (this.phase !== 'question') return
    const right = [...this.answers.entries()].filter(([, a]) => a.correct).sort((x, y) => x[1].atMs - y[1].atMs)
    let rank = 0
    right.forEach(([id, a], i) => {
      if (i > 0 && a.atMs !== right[i - 1][1].atMs) rank = i
      a.points = pointsForRank(rank)
      const s = this.stats.get(id)!
      s.score += a.points
      s.correct += 1
    })
    this.phase = 'reveal'
    this.phaseStartedAt = gameTime
  }

  /** 推進狀態機，回傳這一格發生的事件 */
  tick(gameTime: number, serverMs: number): 'reveal' | 'next' | 'end' | null {
    if (this.phase === 'done') return null
    if (gameTime >= this.duration) {
      this.reveal(gameTime) // 時間到還在作答的題目照樣結算
      this.phase = 'done'
      return 'end'
    }
    if (this.phase === 'idle') {
      return this.nextQuestion(gameTime, serverMs) ? 'next' : 'end'
    }
    if (this.phase === 'question' && (this.allAnswered() || gameTime - this.phaseStartedAt >= this.answerSeconds)) {
      this.reveal(gameTime)
      return 'reveal'
    }
    if (this.phase === 'reveal' && gameTime - this.phaseStartedAt >= REVEAL_SEC) {
      return this.nextQuestion(gameTime, serverMs) ? 'next' : 'end'
    }
    return null
  }

  isOver() {
    return this.phase === 'done'
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.stats.forEach((s, id) => (out[id] = s.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.stats.forEach((s, id) => (out[id] = `答對 ${s.correct} 題・${s.score} 分`))
    return out
  }
}
