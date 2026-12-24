import questionsData from './questions.json'
import type { GameResult, RosterPlayer } from '@/sdk/types'

export interface TriviaQuestion {
  id: number
  category: string
  question: string
  options: [string, string, string, string] | string[]
  correct: number
  explanation: string
}

export type TriviaKingPhase = 'answering' | 'reveal' | 'finished'

export const TRIVIA_KING_QUESTIONS: TriviaQuestion[] = questionsData as TriviaQuestion[]
export const REVEAL_SECONDS = 4
export const BASE_CORRECT_POINTS = 100
export const MAX_SPEED_BONUS = 50
export const COMBO_STEP_BONUS = 20
export const MAX_COMBO_BONUS = 100

export interface TriviaKingOptions {
  questionCount: number
  answerSeconds: number
  comboBonus: number // 0 = 關閉, 1 = 開啟連擊加分
}

export interface TriviaKingPlayerStat {
  score: number
  correctCount: number
  combo: number
  maxCombo: number
  lastChoice: number | null
  lastCorrect: boolean | null
  lastEarned: number
  lastSpeedBonus: number
  lastComboBonus: number
}

export interface TriviaKingAnswerRecord {
  optionIndex: number
  remainingSec: number
}

export interface TriviaKingRevealSummary {
  correctIndex: number
  explanation: string
  voteCounts: [number, number, number, number]
  votePercents: [number, number, number, number]
  totalAnswered: number
  correctIds: string[]
  comboLeaderIds: string[]
  comboLeaderMax: number
}

/**
 * 傳送到玩家手機端的檢視模型。
 * 防作弊硬規範：answering 階段絕不包含正確答案 index、詳解、他人票數或個人對錯。
 */
export interface TriviaKingPlayerView {
  phase: TriviaKingPhase
  round: number
  totalRounds: number
  category: string
  question: string
  options: string[]
  remainingSec: number
  answerSeconds: number
  comboEnabled: boolean
  myChoice: number | null
  answeredCount: number
  totalPlayers: number
  score: number
  combo: number
  maxCombo: number
  // 僅在 reveal / finished 階段提供，answering 階段強制為 null / 0 / []
  correctIndex: number | null
  explanation: string | null
  voteCounts: [number, number, number, number] | null
  votePercents: [number, number, number, number] | null
  myCorrect: boolean | null
  earnedPoints: number
  lastSpeedBonus: number
  lastComboBonus: number
  comboLeaderIds: string[]
  comboLeaderMax: number
  isComboLeader: boolean
}

export function normalizeOptions(raw?: Partial<TriviaKingOptions>): TriviaKingOptions {
  const questionCount = Math.max(1, Math.min(50, Math.round(raw?.questionCount ?? 10)))
  const answerSeconds = Math.max(5, Math.min(60, Math.round(raw?.answerSeconds ?? 15)))
  const comboBonus = (raw?.comboBonus ?? 1) > 0 ? 1 : 0
  return { questionCount, answerSeconds, comboBonus }
}

/** 計算速度加成：依作答瞬間剩餘時間線性給予 0~50 分 */
export function calcSpeedBonus(remainingSec: number, answerSeconds: number): number {
  const clamped = Math.max(0, Math.min(answerSeconds, remainingSec))
  return Math.max(0, Math.min(MAX_SPEED_BONUS, Math.round((clamped / Math.max(1, answerSeconds)) * MAX_SPEED_BONUS)))
}

/** 計算連擊加分：開啟連擊時，第 2 連擊起額外 +combo * 20（上限 +100） */
export function calcComboBonus(combo: number, comboEnabled: boolean): number {
  if (!comboEnabled || combo < 2) return 0
  return Math.min(MAX_COMBO_BONUS, combo * COMBO_STEP_BONUS)
}

export class TriviaKingEngine {
  readonly players: RosterPlayer[]
  readonly opts: TriviaKingOptions
  readonly rng: () => number
  private readonly bank: TriviaQuestion[]

  phase: TriviaKingPhase = 'answering'
  round = 0
  currentQuestion: TriviaQuestion
  remainingSec = 0
  answers = new Map<string, TriviaKingAnswerRecord>()
  online = new Set<string>()
  stats = new Map<string, TriviaKingPlayerStat>()
  lastReveal: TriviaKingRevealSummary | null = null
  askedIds: number[] = []

  private deck: number[] = []
  private deckPos = 0
  private usedIndices = new Set<number>()

  constructor(
    players: RosterPlayer[],
    opts?: Partial<TriviaKingOptions>,
    rng: () => number = Math.random,
    bank: TriviaQuestion[] = TRIVIA_KING_QUESTIONS,
  ) {
    this.players = [...players]
    this.opts = normalizeOptions(opts)
    this.rng = rng
    this.bank = bank.length > 0 ? bank : TRIVIA_KING_QUESTIONS
    for (const p of this.players) {
      this.online.add(p.id)
      this.stats.set(p.id, {
        score: 0,
        correctCount: 0,
        combo: 0,
        maxCombo: 0,
        lastChoice: null,
        lastCorrect: null,
        lastEarned: 0,
        lastSpeedBonus: 0,
        lastComboBonus: 0,
      })
    }
    this.currentQuestion = this.bank[0]
    this.startRound(1)
  }

  private refillDeck() {
    const fresh = this.bank.map((_, i) => i)
    for (let i = fresh.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1))
      const safeJ = Math.max(0, Math.min(i, j))
      ;[fresh[i], fresh[safeJ]] = [fresh[safeJ], fresh[i]]
    }
    this.deck = fresh
    this.deckPos = 0
  }

  private drawQuestion(): TriviaQuestion {
    if (this.usedIndices.size >= this.bank.length) {
      this.usedIndices.clear()
    }
    if (this.deckPos >= this.deck.length) {
      this.refillDeck()
    }
    while (this.deckPos < this.deck.length) {
      const idx = this.deck[this.deckPos++]
      if (!this.usedIndices.has(idx)) {
        this.usedIndices.add(idx)
        return this.bank[idx]
      }
    }
    this.refillDeck()
    const idx = this.deck[this.deckPos++] ?? 0
    this.usedIndices.add(idx)
    return this.bank[idx]
  }

  startRound(roundNumber: number) {
    this.round = roundNumber
    this.phase = 'answering'
    this.currentQuestion = this.drawQuestion()
    this.askedIds.push(this.currentQuestion.id)
    this.remainingSec = this.opts.answerSeconds
    this.answers.clear()
    this.lastReveal = null
    for (const s of this.stats.values()) {
      s.lastChoice = null
      s.lastCorrect = null
      s.lastEarned = 0
      s.lastSpeedBonus = 0
      s.lastComboBonus = 0
    }
  }

  setOnline(playerId: string, isOnline: boolean) {
    if (isOnline) this.online.add(playerId)
    else this.online.delete(playerId)
    if (this.phase === 'answering' && this.players.length > 0 && this.allActiveAnswered()) {
      this.reveal()
    }
  }

  submitAnswer(playerId: string, optionIndex: number): boolean {
    if (this.phase !== 'answering') return false
    if (!this.stats.has(playerId)) return false
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= 4) return false
    if (this.answers.has(playerId)) return false
    this.answers.set(playerId, {
      optionIndex,
      remainingSec: this.remainingSec,
    })
    if (this.allActiveAnswered()) {
      this.reveal()
    }
    return true
  }

  /** 單人試玩用：替尚未作答的電腦對手隨機作答 */
  autoFillUnanswered(exceptId?: string): number {
    if (this.phase !== 'answering') return 0
    let filled = 0
    for (const p of this.players) {
      if (p.id === exceptId) continue
      if (this.answers.has(p.id)) continue
      const pick = this.rng() < 0.6
        ? this.currentQuestion.correct
        : Math.max(0, Math.min(3, Math.floor(this.rng() * 4)))
      this.answers.set(p.id, {
        optionIndex: pick,
        remainingSec: this.remainingSec,
      })
      filled++
    }
    if (this.allActiveAnswered()) {
      this.reveal()
    }
    return filled
  }

  allActiveAnswered(): boolean {
    const active = this.players.filter((p) => this.online.has(p.id))
    const check = active.length > 0 ? active : this.players
    return check.length > 0 && check.every((p) => this.answers.has(p.id))
  }

  tick(dtSec: number): boolean {
    if (this.phase !== 'answering') return false
    this.remainingSec = Math.max(0, this.remainingSec - dtSec)
    if (this.remainingSec <= 0) {
      this.reveal()
      return true
    }
    return false
  }

  /** 找出目前全場連擊王（至少 2 連擊才有徽章） */
  getComboLeaders(): { ids: string[]; maxCombo: number } {
    let best = 0
    for (const p of this.players) {
      const c = this.stats.get(p.id)?.combo ?? 0
      if (c > best) best = c
    }
    if (best < 2) return { ids: [], maxCombo: best }
    const ids = this.players.filter((p) => (this.stats.get(p.id)?.combo ?? 0) === best).map((p) => p.id)
    return { ids, maxCombo: best }
  }

  reveal(): TriviaKingRevealSummary {
    if (this.phase !== 'answering' && this.lastReveal) return this.lastReveal
    this.phase = 'reveal'

    const correctIndex = this.currentQuestion.correct
    const comboEnabled = this.opts.comboBonus > 0
    const voteCounts: [number, number, number, number] = [0, 0, 0, 0]
    const correctIds: string[] = []

    for (const p of this.players) {
      const stat = this.stats.get(p.id)!
      const rec = this.answers.get(p.id)
      if (!rec) {
        stat.combo = 0
        stat.lastChoice = null
        stat.lastCorrect = false
        stat.lastEarned = 0
        stat.lastSpeedBonus = 0
        stat.lastComboBonus = 0
        continue
      }
      voteCounts[rec.optionIndex] += 1
      stat.lastChoice = rec.optionIndex
      if (rec.optionIndex === correctIndex) {
        stat.combo += 1
        if (stat.combo > stat.maxCombo) stat.maxCombo = stat.combo
        const speedBonus = calcSpeedBonus(rec.remainingSec, this.opts.answerSeconds)
        const comboBonus = calcComboBonus(stat.combo, comboEnabled)
        const earned = BASE_CORRECT_POINTS + speedBonus + comboBonus
        stat.score += earned
        stat.correctCount += 1
        stat.lastCorrect = true
        stat.lastSpeedBonus = speedBonus
        stat.lastComboBonus = comboBonus
        stat.lastEarned = earned
        correctIds.push(p.id)
      } else {
        stat.combo = 0
        stat.lastCorrect = false
        stat.lastSpeedBonus = 0
        stat.lastComboBonus = 0
        stat.lastEarned = 0
      }
    }

    const totalAnswered = voteCounts[0] + voteCounts[1] + voteCounts[2] + voteCounts[3]
    const votePercents: [number, number, number, number] = [0, 0, 0, 0]
    if (totalAnswered > 0) {
      for (let i = 0; i < 4; i++) {
        votePercents[i] = Math.round((voteCounts[i] / totalAnswered) * 100)
      }
    }

    const leaders = this.getComboLeaders()
    this.lastReveal = {
      correctIndex,
      explanation: this.currentQuestion.explanation ?? '',
      voteCounts,
      votePercents,
      totalAnswered,
      correctIds,
      comboLeaderIds: leaders.ids,
      comboLeaderMax: leaders.maxCombo,
    }
    return this.lastReveal
  }

  /** 前進下一題或結束遊戲，回傳是否整局結束 */
  nextRound(): boolean {
    if (this.phase === 'answering') {
      this.reveal()
      return false
    }
    if (this.round >= this.opts.questionCount) {
      this.phase = 'finished'
      return true
    }
    this.startRound(this.round + 1)
    return false
  }

  finish() {
    if (this.phase === 'answering') this.reveal()
    this.phase = 'finished'
  }

  playerView(playerId: string): TriviaKingPlayerView {
    const stat = this.stats.get(playerId)
    const rec = this.answers.get(playerId)
    const revealed = this.phase !== 'answering'
    const rev = revealed ? this.lastReveal : null
    const leaderIds = rev ? rev.comboLeaderIds : []
    return {
      phase: this.phase,
      round: this.round,
      totalRounds: this.opts.questionCount,
      category: this.currentQuestion.category,
      question: this.currentQuestion.question,
      options: [...this.currentQuestion.options],
      remainingSec: Math.ceil(this.remainingSec),
      answerSeconds: this.opts.answerSeconds,
      comboEnabled: this.opts.comboBonus > 0,
      myChoice: rec ? rec.optionIndex : null,
      answeredCount: this.answers.size,
      totalPlayers: this.players.length,
      score: stat?.score ?? 0,
      combo: stat?.combo ?? 0,
      maxCombo: stat?.maxCombo ?? 0,
      correctIndex: rev ? rev.correctIndex : null,
      explanation: rev ? rev.explanation : null,
      voteCounts: rev ? [...rev.voteCounts] as [number, number, number, number] : null,
      votePercents: rev ? [...rev.votePercents] as [number, number, number, number] : null,
      myCorrect: revealed ? (stat?.lastCorrect ?? null) : null,
      earnedPoints: revealed ? (stat?.lastEarned ?? 0) : 0,
      lastSpeedBonus: revealed ? (stat?.lastSpeedBonus ?? 0) : 0,
      lastComboBonus: revealed ? (stat?.lastComboBonus ?? 0) : 0,
      comboLeaderIds: leaderIds,
      comboLeaderMax: rev ? rev.comboLeaderMax : 0,
      isComboLeader: revealed && leaderIds.includes(playerId),
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    const total = Math.max(1, this.round)
    for (const p of this.players) {
      const stat = this.stats.get(p.id)!
      scores[p.id] = stat.score
      details[p.id] = `答對 ${stat.correctCount}/${total} 題・最高 ${stat.maxCombo} 連擊・${stat.score} 分`
    }
    return { scores, details }
  }
}
