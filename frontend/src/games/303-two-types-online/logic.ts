import questionsData from './questions.json'
import type { GameResult, RosterPlayer } from '@/sdk/types'

export interface TwoTypesQuestion {
  category: string
  question: string
  optionA: string
  optionB: string
}

export type TwoTypesChoice = 'A' | 'B'
export type TwoTypesPhase = 'answering' | 'reveal' | 'finished'

export const TWO_TYPES_QUESTIONS: TwoTypesQuestion[] = questionsData as TwoTypesQuestion[]

/** 猜中的基本分，另加最多 50 分速度加成 */
export const BASE_POINTS = 100

export interface TwoTypesOptions {
  questionCount: number
  answerSeconds: number
  maxRerolls: number
}

export interface TwoTypesPlayerStat {
  score: number
  correctCount: number
  subjectCount: number
  lastEarned: number
  lastCorrect: boolean | null
}

export interface TwoTypesRevealSummary {
  subjectId: string
  subjectChoice: TwoTypesChoice | null
  countA: number
  countB: number
  pctA: number
  pctB: number
  correctIds: string[]
  /** 有作答的猜題者人數；主角拿他們的平均分 */
  guesserCount: number
  /** 這題用兩人局規則：主角不得分 */
  duel: boolean
  subjectBonus: number
}

export interface TwoTypesPlayerView {
  phase: TwoTypesPhase
  round: number
  totalRounds: number
  /** 這題用兩人局規則：主角不得分 */
  duel: boolean
  isSubject: boolean
  subjectId: string
  subjectName: string
  category: string
  question: string
  optionA: string
  optionB: string
  myChoice: TwoTypesChoice | null
  subjectChoice: TwoTypesChoice | null
  rerollsLeft: number
  remainingSec: number
  correct: boolean | null
  earnedPoints: number
  score: number
  answeredCount: number
  totalPlayers: number
}

export const CATEGORY_LABELS: Record<string, string> = {
  digital: '數位生活',
  entertainment: '娛樂休閒',
  extreme: '極限假設',
  finance: '理財消費',
  food: '飲食爭議',
  general: '日常綜合',
  habit: '生活習慣',
  health: '健康作息',
  holidays: '節慶假期',
  learning: '學習成長',
  life: '日常選擇',
  love: '戀愛交友',
  money: '消費理財',
  other: '生活二選一',
  personality: '個性偏好',
  social: '人際社交',
  superpower: '超能力腦洞',
  tech: '科技使用',
  transport: '交通通勤',
  travel: '旅遊外出',
  trivial: '冷門小習慣',
  work: '職場學校',
}

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category
}

export function normalizeOptions(raw?: Partial<TwoTypesOptions>): TwoTypesOptions {
  const questionCount = Math.max(1, Math.min(20, Math.round(raw?.questionCount ?? 5)))
  const answerSeconds = Math.max(10, Math.min(90, Math.round(raw?.answerSeconds ?? 30)))
  const maxRerolls = Math.max(0, Math.min(5, Math.round(raw?.maxRerolls ?? 3)))
  return { questionCount, answerSeconds, maxRerolls }
}

/** 公平輪替挑選本題主角：優先從當過主角次數最少的在線玩家中隨機選 */
export function pickNextSubject(
  playerIds: string[],
  subjectCounts: Map<string, number>,
  onlineIds: Set<string>,
  rng: () => number,
  lastSubjectId?: string,
): string {
  const active = playerIds.filter((id) => onlineIds.has(id))
  const pool = active.length > 0 ? active : playerIds
  if (pool.length === 0) return ''
  let minCount = Infinity
  for (const id of pool) {
    const c = subjectCounts.get(id) ?? 0
    if (c < minCount) minCount = c
  }
  let candidates = pool.filter((id) => (subjectCounts.get(id) ?? 0) === minCount)
  if (candidates.length > 1 && lastSubjectId) {
    candidates = candidates.filter((id) => id !== lastSubjectId)
  }
  const idx = Math.floor(rng() * candidates.length)
  return candidates[Math.max(0, Math.min(candidates.length - 1, idx))]
}

export class TwoTypesEngine {
  readonly players: RosterPlayer[]
  readonly opts: TwoTypesOptions
  readonly rng: () => number
  private readonly bank: TwoTypesQuestion[]

  phase: TwoTypesPhase = 'answering'
  round = 0
  /** 實際題數；兩人局為了讓猜題次數相同，可能比設定多 1 題 */
  totalRounds = 0
  /** 這題開始時在場不超過 2 人，整題都用兩人局規則 */
  duel = false
  currentQuestion: TwoTypesQuestion
  subjectId = ''
  rerollsLeft = 0
  remainingSec = 0
  answers = new Map<string, TwoTypesChoice>()
  /** 每人作答當下的剩餘秒數；兩人局的速度加成用 */
  private answeredAt = new Map<string, number>()
  online = new Set<string>()
  stats = new Map<string, TwoTypesPlayerStat>()
  lastReveal: TwoTypesRevealSummary | null = null

  /** 目前這兩人對戰以來各當過幾次主角；換了對手就重算 */
  private duelPair = ''
  private duelSubjects = new Map<string, number>()

  private deck: number[] = []
  private deckPos = 0
  private usedQuestions = new Set<number>()

  constructor(
    players: RosterPlayer[],
    opts?: Partial<TwoTypesOptions>,
    rng: () => number = Math.random,
    bank: TwoTypesQuestion[] = TWO_TYPES_QUESTIONS,
  ) {
    this.players = [...players]
    this.opts = normalizeOptions(opts)
    this.rng = rng
    this.bank = bank.length > 0 ? bank : TWO_TYPES_QUESTIONS
    for (const p of this.players) {
      this.online.add(p.id)
      this.stats.set(p.id, { score: 0, correctCount: 0, subjectCount: 0, lastEarned: 0, lastCorrect: null })
    }
    this.currentQuestion = this.bank[0]
    this.startRound(1)
  }

  private drawQuestion(): TwoTypesQuestion {
    if (this.deckPos >= this.deck.length) {
      const fresh = this.bank.map((_, i) => i)
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1))
        ;[fresh[i], fresh[j]] = [fresh[j], fresh[i]]
      }
      this.deck = fresh
      this.deckPos = 0
      if (this.usedQuestions.size >= this.bank.length) {
        this.usedQuestions.clear()
      }
    }
    while (this.deckPos < this.deck.length) {
      const idx = this.deck[this.deckPos++]
      if (!this.usedQuestions.has(idx) || this.usedQuestions.size >= this.bank.length) {
        this.usedQuestions.add(idx)
        return this.bank[idx]
      }
    }
    return this.bank[0]
  }

  startRound(roundNumber: number) {
    const prevSubject = this.subjectId
    const subjectCounts = new Map<string, number>()
    for (const p of this.players) {
      subjectCounts.set(p.id, this.stats.get(p.id)?.subjectCount ?? 0)
    }
    this.round = roundNumber
    this.phase = 'answering'
    // 以題目開始時的在場人數決定規則，中途斷線或重連都到下一題才改變
    const present = this.players.map((p) => p.id).filter((id) => this.online.has(id))
    this.duel = present.length <= 2
    const pair = present.length === 2
    if (pair && this.duelPair !== present.join()) {
      this.duelPair = present.join()
      this.duelSubjects = new Map(present.map((id) => [id, 0]))
    }
    this.subjectId = pickNextSubject(
      this.players.map((p) => p.id),
      pair ? this.duelSubjects : subjectCounts,
      this.online,
      this.rng,
      prevSubject,
    )
    const subjectStat = this.stats.get(this.subjectId)
    if (subjectStat) subjectStat.subjectCount += 1
    this.totalRounds = Math.max(this.round, this.opts.questionCount)
    if (pair) {
      this.duelSubjects.set(this.subjectId, this.duelSubjects.get(this.subjectId)! + 1)
      // 剩下的題目輪完後若差一次，補 1 題讓兩人猜題次數相同；最多只補 1 題
      const [a, b] = [...this.duelSubjects.values()]
      const uneven = (Math.abs(a - b) + this.totalRounds - this.round) % 2
      this.totalRounds = Math.min(this.opts.questionCount + 1, this.totalRounds + uneven)
    }
    this.currentQuestion = this.drawQuestion()
    this.rerollsLeft = this.opts.maxRerolls
    this.remainingSec = this.opts.answerSeconds
    this.answers.clear()
    this.answeredAt.clear()
    this.lastReveal = null
    for (const s of this.stats.values()) {
      s.lastEarned = 0
      s.lastCorrect = null
    }
  }

  setOnline(playerId: string, isOnline: boolean) {
    if (isOnline) this.online.add(playerId)
    else this.online.delete(playerId)
    if (this.phase === 'answering' && this.allActiveAnswered()) {
      this.reveal()
    }
  }

  choose(playerId: string, choice: TwoTypesChoice): boolean {
    if (this.phase !== 'answering') return false
    if (!this.stats.has(playerId)) return false
    if (choice !== 'A' && choice !== 'B') return false
    if (this.answers.has(playerId)) return false
    this.answers.set(playerId, choice)
    this.answeredAt.set(playerId, this.remainingSec)
    if (this.allActiveAnswered()) {
      this.reveal()
    }
    return true
  }

  reroll(playerId: string): boolean {
    if (this.phase !== 'answering') return false
    if (playerId !== this.subjectId) return false
    if (this.rerollsLeft <= 0) return false
    this.rerollsLeft -= 1
    this.currentQuestion = this.drawQuestion()
    this.answers.clear()
    this.answeredAt.clear()
    this.remainingSec = this.opts.answerSeconds
    return true
  }

  /** 自動替尚未作答的玩家補上隨機答案（單人試玩用） */
  autoFillUnanswered(exceptId?: string): number {
    if (this.phase !== 'answering') return 0
    let filled = 0
    for (const p of this.players) {
      if (p.id === exceptId) continue
      if (!this.answers.has(p.id)) {
        const pick: TwoTypesChoice = this.rng() < 0.5 ? 'A' : 'B'
        this.answers.set(p.id, pick)
        this.answeredAt.set(p.id, this.remainingSec)
        filled++
      }
    }
    if (this.allActiveAnswered()) {
      this.reveal()
    }
    return filled
  }

  allActiveAnswered(): boolean {
    const active = this.players.filter((p) => this.online.has(p.id))
    const check = active.length > 0 ? active : this.players
    return check.every((p) => this.answers.has(p.id))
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

  reveal(): TwoTypesRevealSummary {
    if (this.phase === 'reveal' && this.lastReveal) return this.lastReveal
    this.phase = 'reveal'

    const subjectChoice = this.answers.get(this.subjectId) ?? null
    let countA = 0
    let countB = 0
    for (const choice of this.answers.values()) {
      if (choice === 'A') countA++
      else countB++
    }
    const totalVotes = countA + countB
    const pctA = totalVotes > 0 ? Math.round((countA / totalVotes) * 100) : 0
    const pctB = totalVotes > 0 ? 100 - pctA : 0

    const guessers = this.players.filter((p) => p.id !== this.subjectId)
    const correctIds: string[] = []
    // 兩人局以猜題者自己的作答時間算速度加成，主角故意拖延也不會讓對手少得分；
    // 3 人以上以揭曉時的剩餘時間計
    const speedBonus = (id: string) =>
      Math.round(((this.duel ? this.answeredAt.get(id) ?? 0 : this.remainingSec) / Math.max(1, this.opts.answerSeconds)) * 50)

    if (subjectChoice) {
      for (const p of guessers) {
        const stat = this.stats.get(p.id)!
        const pick = this.answers.get(p.id)
        if (pick === subjectChoice) {
          const pts = BASE_POINTS + speedBonus(p.id)
          stat.score += pts
          stat.correctCount += 1
          stat.lastEarned = pts
          stat.lastCorrect = true
          correctIds.push(p.id)
        } else {
          stat.lastEarned = 0
          stat.lastCorrect = false
        }
      }
      const subjectStat = this.stats.get(this.subjectId)
      // 主角得有作答的猜題者平均分（猜錯算 0 分，沒作答不列入），四捨五入到整數；沒人作答得 0 分。
      // 主角與猜題者的期望分數相同，所以當主角次數不同也不吃虧。
      const answered = guessers.filter((p) => this.answers.has(p.id))
      // 兩人局的平均就是對手的分數，主角照拿會永遠同分，所以主角不得分。
      const subjectBonus = answered.length && !this.duel
        ? Math.round(answered.reduce((sum, p) => sum + this.stats.get(p.id)!.lastEarned, 0) / answered.length)
        : 0
      if (subjectStat) {
        subjectStat.score += subjectBonus
        subjectStat.lastEarned = subjectBonus
        subjectStat.lastCorrect = null
      }
      this.lastReveal = {
        subjectId: this.subjectId,
        subjectChoice,
        countA,
        countB,
        pctA,
        pctB,
        correctIds,
        guesserCount: answered.length,
        duel: this.duel,
        subjectBonus,
      }
    } else {
      for (const p of this.players) {
        const stat = this.stats.get(p.id)!
        stat.lastEarned = 0
        stat.lastCorrect = null
      }
      // 兩人局主角沒選（含斷線）：有作答的猜題者直接拿基本分，否則主角不作答就能讓對手 0 分
      const answered = guessers.filter((p) => this.answers.has(p.id))
      if (this.duel) {
        for (const p of answered) {
          const stat = this.stats.get(p.id)!
          stat.score += BASE_POINTS
          stat.lastEarned = BASE_POINTS
        }
      }
      this.lastReveal = {
        subjectId: this.subjectId,
        subjectChoice: null,
        countA,
        countB,
        pctA,
        pctB,
        correctIds: [],
        guesserCount: answered.length,
        duel: this.duel,
        subjectBonus: 0,
      }
    }
    return this.lastReveal
  }

  /** 前進下一題或結束整場遊戲，回傳是否已結束 */
  nextRound(): boolean {
    if (this.phase === 'answering') {
      this.reveal()
      return false
    }
    if (this.round >= this.totalRounds) {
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

  playerView(playerId: string): TwoTypesPlayerView {
    const subject = this.players.find((p) => p.id === this.subjectId)
    const stat = this.stats.get(playerId)
    const isReveal = this.phase !== 'answering'
    return {
      phase: this.phase,
      round: this.round,
      totalRounds: this.totalRounds,
      duel: this.duel,
      isSubject: playerId === this.subjectId,
      subjectId: this.subjectId,
      subjectName: subject?.name ?? '主角',
      category: categoryLabel(this.currentQuestion.category),
      question: this.currentQuestion.question,
      optionA: this.currentQuestion.optionA,
      optionB: this.currentQuestion.optionB,
      myChoice: this.answers.get(playerId) ?? null,
      // 嚴格防作弊：answering 階段絕不把主角選項送給任何其他玩家
      subjectChoice: isReveal ? (this.lastReveal?.subjectChoice ?? null) : null,
      rerollsLeft: this.rerollsLeft,
      remainingSec: Math.ceil(this.remainingSec),
      correct: isReveal ? (stat?.lastCorrect ?? null) : null,
      earnedPoints: isReveal ? (stat?.lastEarned ?? 0) : 0,
      score: stat?.score ?? 0,
      answeredCount: this.answers.size,
      totalPlayers: this.players.length,
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.players) {
      const stat = this.stats.get(p.id)!
      scores[p.id] = stat.score
      const guessRounds = Math.max(0, this.round - stat.subjectCount)
      details[p.id] = `猜中 ${stat.correctCount}/${guessRounds} 題・${stat.score} 分`
    }
    return { scores, details }
  }
}
