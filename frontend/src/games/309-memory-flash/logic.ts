import { MEMORY_SCENES, type HighlightRect, type MemoryQuestionDef, type MemorySceneDef } from './scenes'
import type { GameResult, RosterPlayer } from '@/sdk/types'

export type MemoryFlashPhase = 'observing' | 'answering' | 'reveal' | 'finished'

export const QUESTIONS_PER_ROUND = 3
export const REVEAL_SECONDS = 4.2

export interface MemoryFlashOptions {
  rounds: number
  observeSeconds: number
  answerSeconds: number
}

export interface ShuffledQuestion {
  id: string
  prompt: string
  options: [string, string, string, string]
  correctIndex: 0 | 1 | 2 | 3
  explanation: string
  highlight: HighlightRect
}

export interface MemoryPlayerStat {
  score: number
  correctCount: number
  streak: number
  lastChoice: number | null
  lastCorrect: boolean | null
  lastEarned: number
}

export interface MemoryPlayerView {
  phase: MemoryFlashPhase
  round: number
  totalRounds: number
  sceneTitle: string
  sceneTheme: string
  sceneAccent: string
  questionIndex: number
  questionsPerRound: number
  prompt: string | null
  options: string[]
  remainingSec: number
  observeSeconds: number
  answerSeconds: number
  myChoice: number | null
  answeredCount: number
  onlineCount: number
  totalPlayers: number
  score: number
  streak: number
  /** 僅於 reveal / finished 階段提供，observing 與 answering 恆為 null（防作弊） */
  correctIndex: number | null
  lastCorrect: boolean | null
  lastEarned: number
  explanation: string | null
}

export function normalizeOptions(raw?: Partial<MemoryFlashOptions>): MemoryFlashOptions {
  const rounds = Math.max(1, Math.min(MEMORY_SCENES.length, Math.round(raw?.rounds ?? 3)))
  const observeSeconds = Math.max(3, Math.min(30, Math.round(raw?.observeSeconds ?? 10)))
  const answerSeconds = Math.max(5, Math.min(40, Math.round(raw?.answerSeconds ?? 15)))
  return { rounds, observeSeconds, answerSeconds }
}

export function computeScore(remainingSec: number, answerSeconds: number): number {
  const ratio = Math.max(0, Math.min(1, remainingSec / Math.max(1, answerSeconds)))
  return Math.round(100 + ratio * 50)
}

function shuffleArray<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const idx = Math.max(0, Math.min(i, j))
    const tmp = arr[i]!
    arr[i] = arr[idx]!
    arr[idx] = tmp
  }
  return arr
}

function buildShuffledQuestion(def: MemoryQuestionDef, rng: () => number): ShuffledQuestion {
  const tagged = def.options.map((text, idx) => ({ text, isCorrect: idx === def.answerIndex }))
  const mixed = shuffleArray(tagged, rng)
  const correctIndex = Math.max(0, mixed.findIndex((item) => item.isCorrect)) as 0 | 1 | 2 | 3
  return {
    id: def.id,
    prompt: def.prompt,
    options: [mixed[0]!.text, mixed[1]!.text, mixed[2]!.text, mixed[3]!.text],
    correctIndex,
    explanation: def.explanation,
    highlight: def.highlight,
  }
}

export interface PreparedRound {
  scene: MemorySceneDef
  questions: ShuffledQuestion[]
}

export class MemoryFlashEngine {
  readonly players: RosterPlayer[]
  readonly opts: MemoryFlashOptions
  readonly rng: () => number
  readonly plan: PreparedRound[]
  readonly stats = new Map<string, MemoryPlayerStat>()
  readonly online = new Set<string>()
  readonly answers = new Map<string, { choice: number; earned: number; correct: boolean }>()

  phase: MemoryFlashPhase = 'observing'
  roundIndex = 0 // 0-based
  questionIndex = 0 // 0-based within current round
  remainingSec = 0

  constructor(
    players: RosterPlayer[],
    rawOptions?: Partial<MemoryFlashOptions>,
    rng: () => number = Math.random,
  ) {
    this.players = players
    this.opts = normalizeOptions(rawOptions)
    this.rng = rng

    const pickedScenes = shuffleArray(MEMORY_SCENES, rng).slice(0, this.opts.rounds)
    this.plan = pickedScenes.map((scene) => ({
      scene,
      questions: shuffleArray(scene.questions, rng)
        .slice(0, Math.min(QUESTIONS_PER_ROUND, scene.questions.length))
        .map((q) => buildShuffledQuestion(q, rng)),
    }))

    for (const p of players) {
      this.online.add(p.id)
      this.stats.set(p.id, {
        score: 0,
        correctCount: 0,
        streak: 0,
        lastChoice: null,
        lastCorrect: null,
        lastEarned: 0,
      })
    }

    this.remainingSec = this.opts.observeSeconds
  }

  get currentRound(): PreparedRound {
    return this.plan[Math.min(this.roundIndex, this.plan.length - 1)]!
  }

  get currentScene(): MemorySceneDef {
    return this.currentRound.scene
  }

  get currentQuestion(): ShuffledQuestion {
    const qs = this.currentRound.questions
    return qs[Math.min(this.questionIndex, qs.length - 1)]!
  }

  get answeredCount(): number {
    return this.answers.size
  }

  get onlineCount(): number {
    return this.online.size
  }

  /** 強制立即從 observing 進入 answering（測試或房主捷徑用） */
  startAnsweringNow(): boolean {
    if (this.phase !== 'observing') return false
    this.phase = 'answering'
    this.questionIndex = 0
    this.answers.clear()
    this.resetRoundLastStatus()
    this.remainingSec = this.opts.answerSeconds
    return true
  }

  /** 強制立即揭曉目前題目 */
  revealNow(): boolean {
    if (this.phase !== 'answering') return false
    this.settleCurrentQuestion()
    this.phase = 'reveal'
    this.remainingSec = REVEAL_SECONDS
    return true
  }

  /** 提交作答；若所有在線玩家皆已作答則自動進入 reveal */
  submitAnswer(playerId: string, choiceIndex: number): { accepted: boolean; revealed: boolean } {
    if (this.phase !== 'answering') return { accepted: false, revealed: false }
    if (!this.stats.has(playerId)) return { accepted: false, revealed: false }
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex > 3) {
      return { accepted: false, revealed: false }
    }
    if (this.answers.has(playerId)) return { accepted: false, revealed: false }

    const correct = choiceIndex === this.currentQuestion.correctIndex
    const earned = correct ? computeScore(this.remainingSec, this.opts.answerSeconds) : 0
    this.answers.set(playerId, { choice: choiceIndex, earned, correct })

    const allOnlineAnswered = [...this.online].every((id) => this.answers.has(id))
    if (allOnlineAnswered && this.online.size > 0) {
      this.revealNow()
      return { accepted: true, revealed: true }
    }
    return { accepted: true, revealed: false }
  }

  private resetRoundLastStatus(): void {
    for (const st of this.stats.values()) {
      st.lastChoice = null
      st.lastCorrect = null
      st.lastEarned = 0
    }
  }

  private settleCurrentQuestion(): void {
    for (const p of this.players) {
      const st = this.stats.get(p.id)!
      const ans = this.answers.get(p.id)
      if (!ans) {
        st.lastChoice = null
        st.lastCorrect = false
        st.lastEarned = 0
        st.streak = 0
      } else if (ans.correct) {
        st.score += ans.earned
        st.correctCount += 1
        st.streak += 1
        st.lastChoice = ans.choice
        st.lastCorrect = true
        st.lastEarned = ans.earned
      } else {
        st.streak = 0
        st.lastChoice = ans.choice
        st.lastCorrect = false
        st.lastEarned = 0
      }
    }
  }

  /** 前進至下一題、下一輪觀察，或結算遊戲 */
  advanceAfterReveal(): boolean {
    if (this.phase === 'finished') return true
    const qs = this.currentRound.questions
    if (this.questionIndex + 1 < qs.length) {
      this.questionIndex += 1
      this.answers.clear()
      this.resetRoundLastStatus()
      this.phase = 'answering'
      this.remainingSec = this.opts.answerSeconds
      return false
    }
    if (this.roundIndex + 1 < this.plan.length) {
      this.roundIndex += 1
      this.questionIndex = 0
      this.answers.clear()
      this.resetRoundLastStatus()
      this.phase = 'observing'
      this.remainingSec = this.opts.observeSeconds
      return false
    }
    this.phase = 'finished'
    this.remainingSec = 0
    return true
  }

  /** 推進遊戲時間，回傳本次是否發生階段轉換 */
  tick(dt: number): { changed: boolean; finished: boolean; phase: MemoryFlashPhase } {
    if (this.phase === 'finished' || dt <= 0) {
      return { changed: false, finished: this.phase === 'finished', phase: this.phase }
    }
    this.remainingSec = Math.max(0, this.remainingSec - dt)
    if (this.remainingSec > 0) {
      return { changed: false, finished: false, phase: this.phase }
    }
    if (this.phase === 'observing') {
      this.startAnsweringNow()
      return { changed: true, finished: false, phase: this.phase }
    }
    if (this.phase === 'answering') {
      this.revealNow()
      return { changed: true, finished: false, phase: this.phase }
    }
    const done = this.advanceAfterReveal()
    return { changed: true, finished: done, phase: this.phase }
  }

  setOnline(playerId: string, isOnline: boolean): boolean {
    if (!this.stats.has(playerId)) return false
    if (isOnline) {
      this.online.add(playerId)
      return false
    }
    this.online.delete(playerId)
    if (this.phase === 'answering' && this.online.size > 0) {
      const allOnlineAnswered = [...this.online].every((id) => this.answers.has(id))
      if (allOnlineAnswered) {
        this.revealNow()
        return true
      }
    }
    return false
  }

  finishNow(): void {
    if (this.phase === 'answering') {
      this.settleCurrentQuestion()
    }
    this.phase = 'finished'
    this.remainingSec = 0
  }

  /** 產出送往單一玩家手機的視圖（嚴格遮蔽進行中題目的正解與解析） */
  playerView(playerId: string): MemoryPlayerView {
    const st = this.stats.get(playerId) ?? {
      score: 0,
      correctCount: 0,
      streak: 0,
      lastChoice: null,
      lastCorrect: null,
      lastEarned: 0,
    }
    const scene = this.currentScene
    const q = this.currentQuestion
    const isObserving = this.phase === 'observing'
    const isReveal = this.phase === 'reveal' || this.phase === 'finished'
    const myAnswer = this.answers.get(playerId)

    return {
      phase: this.phase,
      round: this.roundIndex + 1,
      totalRounds: this.plan.length,
      sceneTitle: scene.title,
      sceneTheme: scene.theme,
      sceneAccent: scene.accent,
      questionIndex: this.questionIndex + 1,
      questionsPerRound: this.currentRound.questions.length,
      prompt: isObserving ? null : q.prompt,
      options: isObserving ? [] : [...q.options],
      remainingSec: Math.ceil(this.remainingSec),
      observeSeconds: this.opts.observeSeconds,
      answerSeconds: this.opts.answerSeconds,
      myChoice: isReveal ? st.lastChoice : (myAnswer?.choice ?? null),
      answeredCount: this.answeredCount,
      onlineCount: this.onlineCount,
      totalPlayers: this.players.length,
      score: st.score,
      streak: st.streak,
      correctIndex: isReveal ? q.correctIndex : null,
      lastCorrect: isReveal ? st.lastCorrect : null,
      lastEarned: isReveal ? st.lastEarned : 0,
      explanation: isReveal ? q.explanation : null,
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    const totalQ = this.plan.reduce((sum, r) => sum + r.questions.length, 0)
    for (const p of this.players) {
      const st = this.stats.get(p.id)!
      scores[p.id] = st.score
      details[p.id] = `答對 ${st.correctCount}/${totalQ} 題・${st.score} 分`
    }
    return { scores, details }
  }
}
