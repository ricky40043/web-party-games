import type { GameResult, RosterPlayer } from '@/sdk/types'
import rawQuestions from './questions.json'

export type QACategory = 'geography' | 'science' | 'history' | 'current-affairs' | 'sports' | 'culture'
export type QADifficulty = 'easy' | 'medium' | 'hard'
export type QATeamId = 'red' | 'blue'
export type QAPhase = 'answering' | 'reveal' | 'finished'

export interface QAQuestion {
  id: number
  category: QACategory | string
  difficulty: QADifficulty | string
  question: string
  options: [string, string, string, string]
  correct: string
}

export interface ActiveQAQuestion {
  id: number
  category: string
  difficulty: string
  question: string
  options: [string, string, string, string]
  correctIndex: number
  correctText: string
}

export interface QADuelOptions {
  questionCount: number
  answerSeconds: number
  teamMode: number
}

export interface QAAnswerRecord {
  choiceIndex: number
  remainingSec: number
  submittedAtSec: number
  isCorrect: boolean
  isFirstCorrect: boolean
  earnedPoints: number
}

export interface QAPlayerStats {
  score: number
  correctCount: number
  firstCount: number
  answeredCount: number
  streak: number
  maxStreak: number
  lastChoice: number | null
  lastCorrect: boolean | null
  lastEarned: number
  lastIsFirst: boolean
  online: boolean
}

export interface QATeamSummary {
  redScore: number
  blueScore: number
  redCount: number
  blueCount: number
  redRoundPoints: number
  blueRoundPoints: number
  redRoundCorrect: number
  blueRoundCorrect: number
}

export interface QARevealSummary {
  round: number
  correctIndex: number
  correctText: string
  firstCorrectId: string | null
  firstCorrectName: string | null
  firstCorrectTeam: QATeamId | null
  optionCounts: [number, number, number, number]
  optionPickers: string[][]
  correctIds: string[]
  redRoundPoints: number
  blueRoundPoints: number
  redRoundCorrect: number
  blueRoundCorrect: number
}

export interface QADuelPlayerView {
  phase: QAPhase
  round: number
  totalRounds: number
  category: string
  categoryLabel: string
  difficulty: string
  difficultyLabel: string
  question: string
  options: [string, string, string, string]
  remainingSec: number
  answerSeconds: number
  revealRemainingSec: number
  teamMode: boolean
  myTeam: QATeamId | null
  score: number
  redScore: number
  blueScore: number
  streak: number
  answeredCount: number
  totalPlayers: number
  myChoice: number | null
  /** 作答階段必為 null，揭曉後才公開 */
  correctIndex: number | null
  /** 作答階段必為 null，揭曉後才公開 */
  correctText: string | null
  /** 作答階段必為 null，揭曉後才公開 */
  isCorrect: boolean | null
  /** 作答階段必為 0，揭曉後才公開 */
  earnedPoints: number
  /** 作答階段必為 false，揭曉後才公開 */
  isFirstCorrect: boolean
  /** 作答階段必為 null，揭曉後才公開 */
  firstCorrectName: string | null
  /** 作答階段必為 null，揭曉後才公開 */
  firstCorrectTeam: QATeamId | null
}

export const QA_QUESTIONS: readonly QAQuestion[] = rawQuestions as QAQuestion[]

export const REVEAL_SECONDS = 4
export const FIRST_CORRECT_BONUS = 50
export const BASE_CORRECT_POINTS = 100
export const SPEED_BONUS_MAX = 40

const CATEGORY_LABELS: Record<string, string> = {
  geography: '地理',
  science: '科學',
  history: '歷史',
  'current-affairs': '時事',
  sports: '體育',
  culture: '文化',
}

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: '簡單',
  medium: '中等',
  hard: '挑戰',
}

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category
}

export function difficultyLabel(difficulty: string): string {
  return DIFFICULTY_LABELS[difficulty] ?? difficulty
}

export function teamLabel(team: QATeamId): string {
  return team === 'red' ? '紅隊' : '藍隊'
}

export function normalizeOptions(input?: Partial<QADuelOptions>): QADuelOptions {
  const questionCount = Number.isFinite(input?.questionCount)
    ? Math.max(1, Math.min(30, Math.round(input!.questionCount!)))
    : 10
  const answerSeconds = Number.isFinite(input?.answerSeconds)
    ? Math.max(5, Math.min(60, Math.round(input!.answerSeconds!)))
    : 15
  const teamMode = input?.teamMode === 1 ? 1 : 0
  return { questionCount, answerSeconds, teamMode }
}

function shuffle<T>(list: readonly T[], rng: () => number): T[] {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function prepareActiveQuestion(q: QAQuestion, rng: () => number): ActiveQAQuestion {
  const shuffled = shuffle(q.options, rng) as [string, string, string, string]
  let correctIndex = shuffled.indexOf(q.correct)
  if (correctIndex === -1) {
    correctIndex = 0
  }
  return {
    id: q.id,
    category: q.category,
    difficulty: q.difficulty,
    question: q.question,
    options: shuffled,
    correctIndex,
    correctText: shuffled[correctIndex],
  }
}

function pickBalancedQuestions(pool: readonly QAQuestion[], count: number, rng: () => number): QAQuestion[] {
  const byCat = new Map<string, QAQuestion[]>()
  for (const q of pool) {
    const list = byCat.get(q.category) ?? []
    list.push(q)
    byCat.set(q.category, list)
  }
  const queues = shuffle(Array.from(byCat.keys()), rng).map((cat) => shuffle(byCat.get(cat)!, rng))
  const picked: QAQuestion[] = []
  let cursor = 0
  while (picked.length < count) {
    let progressed = false
    for (let i = 0; i < queues.length && picked.length < count; i++) {
      const qList = queues[(cursor + i) % queues.length]
      if (qList.length > 0) {
        picked.push(qList.shift()!)
        progressed = true
      }
    }
    cursor++
    if (!progressed) break
  }
  return shuffle(picked, rng)
}

export function calcCorrectPoints(remainingSec: number, answerSeconds: number, isFirstCorrect: boolean): number {
  const ratio = answerSeconds > 0 ? clamp(remainingSec / answerSeconds, 0, 1) : 0
  const base = Math.round(BASE_CORRECT_POINTS + ratio * SPEED_BONUS_MAX)
  return isFirstCorrect ? base + FIRST_CORRECT_BONUS : base
}

export class QADuelEngine {
  readonly players: readonly RosterPlayer[]
  readonly opts: QADuelOptions
  readonly isTeamMode: boolean
  readonly teams = new Map<string, QATeamId>()
  readonly stats = new Map<string, QAPlayerStats>()
  readonly answers = new Map<string, QAAnswerRecord>()

  private readonly rng: () => number
  private readonly deck: ActiveQAQuestion[]

  phase: QAPhase = 'answering'
  round = 1
  remainingSec: number
  revealRemainingSec = 0
  firstCorrectId: string | null = null
  lastReveal: QARevealSummary | null = null

  private elapsedInRound = 0
  private finished = false

  constructor(
    players: readonly RosterPlayer[],
    opts?: Partial<QADuelOptions>,
    rng: () => number = Math.random,
    questionPool: readonly QAQuestion[] = QA_QUESTIONS,
  ) {
    this.players = players
    this.opts = normalizeOptions(opts)
    this.isTeamMode = this.opts.teamMode === 1
    this.rng = rng

    // 紅藍分隊：依序平均分配（2 人 1v1、3 人 2v1、4 人 2v2、8 人 4v4）
    players.forEach((p, idx) => {
      if (this.isTeamMode) {
        this.teams.set(p.id, idx % 2 === 0 ? 'red' : 'blue')
      }
      this.stats.set(p.id, {
        score: 0,
        correctCount: 0,
        firstCount: 0,
        answeredCount: 0,
        streak: 0,
        maxStreak: 0,
        lastChoice: null,
        lastCorrect: null,
        lastEarned: 0,
        lastIsFirst: false,
        online: true,
      })
    })

    const source = questionPool.length > 0 ? questionPool : QA_QUESTIONS
    const chosen = pickBalancedQuestions(source, Math.min(this.opts.questionCount, source.length), this.rng)
    this.deck = chosen.map((q) => prepareActiveQuestion(q, this.rng))
    if (this.deck.length === 0) {
      throw new Error('題庫不可為空')
    }
    this.remainingSec = this.opts.answerSeconds
  }

  get totalRounds(): number {
    return this.deck.length
  }

  get currentQuestion(): ActiveQAQuestion {
    const idx = Math.max(0, Math.min(this.round - 1, this.deck.length - 1))
    return this.deck[idx]
  }

  teamOf(playerId: string): QATeamId | null {
    return this.isTeamMode ? (this.teams.get(playerId) ?? null) : null
  }

  teamSummary(): QATeamSummary {
    let redScore = 0
    let blueScore = 0
    let redCount = 0
    let blueCount = 0
    let redRoundPoints = 0
    let blueRoundPoints = 0
    let redRoundCorrect = 0
    let blueRoundCorrect = 0

    for (const p of this.players) {
      const team = this.teams.get(p.id)
      const st = this.stats.get(p.id)
      const rec = this.answers.get(p.id)
      if (!team || !st) continue
      if (team === 'red') {
        redCount++
        redScore += st.score
        if (this.phase !== 'answering' && rec?.isCorrect) {
          redRoundCorrect++
          redRoundPoints += rec.earnedPoints
        }
      } else {
        blueCount++
        blueScore += st.score
        if (this.phase !== 'answering' && rec?.isCorrect) {
          blueRoundCorrect++
          blueRoundPoints += rec.earnedPoints
        }
      }
    }

    return {
      redScore,
      blueScore,
      redCount,
      blueCount,
      redRoundPoints,
      blueRoundPoints,
      redRoundCorrect,
      blueRoundCorrect,
    }
  }

  setOnline(playerId: string, online: boolean): void {
    const st = this.stats.get(playerId)
    if (!st) return
    st.online = online
    if (online === false && this.phase === 'answering' && this.allActiveAnswered()) {
      this.reveal()
    }
  }

  private allActiveAnswered(): boolean {
    const onlinePlayers = this.players.filter((p) => this.stats.get(p.id)?.online !== false)
    if (onlinePlayers.length === 0) return false
    return onlinePlayers.every((p) => this.answers.has(p.id))
  }

  answer(playerId: string, choiceIndex: number): boolean {
    if (this.finished || this.phase !== 'answering') return false
    if (!this.stats.has(playerId)) return false
    if (this.answers.has(playerId)) return false
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex > 3) return false

    const q = this.currentQuestion
    const isCorrect = choiceIndex === q.correctIndex
    let isFirstCorrect = false
    if (isCorrect && this.firstCorrectId === null) {
      this.firstCorrectId = playerId
      isFirstCorrect = true
    }

    const earnedPoints = isCorrect ? calcCorrectPoints(this.remainingSec, this.opts.answerSeconds, isFirstCorrect) : 0
    this.answers.set(playerId, {
      choiceIndex,
      remainingSec: this.remainingSec,
      submittedAtSec: this.elapsedInRound,
      isCorrect,
      isFirstCorrect,
      earnedPoints,
    })

    if (this.allActiveAnswered()) {
      this.reveal()
    }
    return true
  }

  autoFillUnanswered(skipPlayerId?: string): number {
    if (this.finished || this.phase !== 'answering') return 0
    let filled = 0
    for (const p of this.players) {
      if (p.id === skipPlayerId) continue
      if (this.answers.has(p.id)) continue
      const pick = Math.floor(this.rng() * 4)
      if (this.answer(p.id, pick)) filled++
      if (this.phase !== 'answering') break
    }
    return filled
  }

  reveal(): boolean {
    if (this.finished || this.phase !== 'answering') return false
    const q = this.currentQuestion
    this.phase = 'reveal'
    this.revealRemainingSec = REVEAL_SECONDS

    const optionCounts: [number, number, number, number] = [0, 0, 0, 0]
    const optionPickers: string[][] = [[], [], [], []]
    const correctIds: string[] = []
    let redRoundPoints = 0
    let blueRoundPoints = 0
    let redRoundCorrect = 0
    let blueRoundCorrect = 0

    for (const p of this.players) {
      const st = this.stats.get(p.id)!
      const rec = this.answers.get(p.id)
      if (rec) {
        optionCounts[rec.choiceIndex]++
        optionPickers[rec.choiceIndex].push(p.id)
        st.answeredCount++
        st.lastChoice = rec.choiceIndex
        st.lastCorrect = rec.isCorrect
        st.lastEarned = rec.earnedPoints
        st.lastIsFirst = rec.isFirstCorrect
        if (rec.isCorrect) {
          st.score += rec.earnedPoints
          st.correctCount++
          st.streak++
          if (st.streak > st.maxStreak) st.maxStreak = st.streak
          if (rec.isFirstCorrect) st.firstCount++
          correctIds.push(p.id)
          const t = this.teams.get(p.id)
          if (t === 'red') {
            redRoundCorrect++
            redRoundPoints += rec.earnedPoints
          } else if (t === 'blue') {
            blueRoundCorrect++
            blueRoundPoints += rec.earnedPoints
          }
        } else {
          st.streak = 0
        }
      } else {
        st.lastChoice = null
        st.lastCorrect = null
        st.lastEarned = 0
        st.lastIsFirst = false
        st.streak = 0
      }
    }

    const firstPlayer = this.firstCorrectId ? this.players.find((p) => p.id === this.firstCorrectId) : undefined
    this.lastReveal = {
      round: this.round,
      correctIndex: q.correctIndex,
      correctText: q.correctText,
      firstCorrectId: this.firstCorrectId,
      firstCorrectName: firstPlayer?.name ?? null,
      firstCorrectTeam: this.firstCorrectId ? (this.teams.get(this.firstCorrectId) ?? null) : null,
      optionCounts,
      optionPickers,
      correctIds,
      redRoundPoints,
      blueRoundPoints,
      redRoundCorrect,
      blueRoundCorrect,
    }
    return true
  }

  /** 前進下一題；若已完成全部題目則結算並回傳 true */
  nextRound(): boolean {
    if (this.finished) return true
    if (this.phase === 'answering') {
      this.reveal()
      return false
    }
    if (this.round >= this.totalRounds) {
      this.finish()
      return true
    }
    this.round++
    this.phase = 'answering'
    this.remainingSec = this.opts.answerSeconds
    this.revealRemainingSec = 0
    this.elapsedInRound = 0
    this.firstCorrectId = null
    this.lastReveal = null
    this.answers.clear()
    for (const st of this.stats.values()) {
      st.lastChoice = null
      st.lastCorrect = null
      st.lastEarned = 0
      st.lastIsFirst = false
    }
    return false
  }

  /** 推進遊戲時間；狀態階段轉換時回傳 'reveal' | 'next' | 'finished' */
  tick(dt: number): 'none' | 'reveal' | 'next' | 'finished' {
    if (this.finished || dt <= 0) return 'none'
    if (this.phase === 'answering') {
      this.elapsedInRound += dt
      this.remainingSec = Math.max(0, this.remainingSec - dt)
      if (this.remainingSec <= 0) {
        this.reveal()
        return 'reveal'
      }
      return 'none'
    }
    if (this.phase === 'reveal') {
      this.revealRemainingSec = Math.max(0, this.revealRemainingSec - dt)
      if (this.revealRemainingSec <= 0) {
        const done = this.nextRound()
        return done ? 'finished' : 'next'
      }
    }
    return 'none'
  }

  finish(): void {
    if (this.finished) return
    if (this.phase === 'answering' && this.answers.size > 0) {
      this.reveal()
    }
    this.finished = true
    this.phase = 'finished'
    this.revealRemainingSec = 0
  }

  playerView(playerId: string): QADuelPlayerView {
    const q = this.currentQuestion
    const st = this.stats.get(playerId)
    const rec = this.answers.get(playerId)
    const isRevealed = this.phase !== 'answering'
    const ts = this.teamSummary()
    const firstPlayer = isRevealed && this.firstCorrectId
      ? this.players.find((p) => p.id === this.firstCorrectId)
      : undefined

    // 嚴格防作弊：answering 階段絕不傳遞正確答案、對錯判斷、閃電得主或得分明細
    return {
      phase: this.phase,
      round: this.round,
      totalRounds: this.totalRounds,
      category: q.category,
      categoryLabel: categoryLabel(q.category),
      difficulty: q.difficulty,
      difficultyLabel: difficultyLabel(q.difficulty),
      question: q.question,
      options: [...q.options] as [string, string, string, string],
      remainingSec: Math.ceil(this.remainingSec),
      answerSeconds: this.opts.answerSeconds,
      revealRemainingSec: Math.ceil(this.revealRemainingSec),
      teamMode: this.isTeamMode,
      myTeam: this.teamOf(playerId),
      score: st?.score ?? 0,
      redScore: ts.redScore,
      blueScore: ts.blueScore,
      streak: st?.streak ?? 0,
      answeredCount: this.answers.size,
      totalPlayers: this.players.length,
      myChoice: rec ? rec.choiceIndex : null,
      correctIndex: isRevealed ? q.correctIndex : null,
      correctText: isRevealed ? q.correctText : null,
      isCorrect: isRevealed ? (rec ? rec.isCorrect : false) : null,
      earnedPoints: isRevealed ? (rec?.earnedPoints ?? 0) : 0,
      isFirstCorrect: isRevealed ? Boolean(rec?.isFirstCorrect) : false,
      firstCorrectName: isRevealed ? (firstPlayer?.name ?? null) : null,
      firstCorrectTeam: isRevealed && this.firstCorrectId ? (this.teams.get(this.firstCorrectId) ?? null) : null,
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    const teams: Record<string, string> = {}

    for (const p of this.players) {
      const st = this.stats.get(p.id)!
      scores[p.id] = st.score
      const teamTag = this.isTeamMode ? `${teamLabel(this.teams.get(p.id)!)}・` : ''
      details[p.id] = `${teamTag}${st.score} 分（答對 ${st.correctCount}・閃電 ${st.firstCount}）`
      if (this.isTeamMode) {
        teams[p.id] = this.teams.get(p.id)!
      }
    }

    return this.isTeamMode ? { scores, teams, details } : { scores, details }
  }
}
