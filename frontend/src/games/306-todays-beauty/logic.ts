import questionsData from './questions.json'
import type { GameResult, RosterPlayer } from '@/sdk/types'

export interface BeautyQuestion {
  id: number
  mode: 'solo' | 'group'
  category: string
  difficulty: number
  text: string
  exampleSvg?: string
}

export type BeautyPhase = 'capturing' | 'judging' | 'gallery' | 'finished'

export interface BeautySubmission {
  playerId: string
  playerName: string
  playerHex: string
  questionId: number
  photoId: string
  url: string
  submittedAt: number
  featuredUntil: number
}

export interface BeautyChampionEntry {
  questionIndex: number
  questionText: string
  mode: 'solo' | 'group'
  playerId: string
  playerName: string
  playerHex: string
  photoId: string
  url: string
}

export interface BeautyOptions {
  playMode: number // 0 = 單人, 1 = 團體, 2 = 混合
  questionCount: number
  captureSeconds: number
}

export interface BeautyPlayerView {
  phase: BeautyPhase
  practice: boolean
  questionIndex: number
  totalQuestions: number
  questionId: number
  questionMode: 'solo' | 'group'
  questionText: string
  remainingSec: number
  submittedUrl: string | null
  submittedCount: number
  totalPlayers: number
  score: number
  wins: number
  lastRank: number | null
}

export const BEAUTY_QUESTIONS: BeautyQuestion[] = questionsData as BeautyQuestion[]
export const BEAUTY_BY_ID = new Map<number, BeautyQuestion>(BEAUTY_QUESTIONS.map((q) => [q.id, q]))
export const RANK_POINTS = [100, 80, 60, 40, 20] as const
export const GROUP_COOP_BONUS = 50

/** 驗證投稿照片網址，避免外部或危險 scheme 注入大螢幕 img */
export function isSafePhotoUrl(url: string, practice: boolean): boolean {
  if (!url || /\s/.test(url) || url.includes('..')) return false
  if (url.startsWith('/api/photos/')) return url.length > '/api/photos/'.length
  if (practice && url.startsWith('blob:')) return url.length > 'blob:'.length
  return false
}

export function normalizeBeautyOptions(raw?: Partial<BeautyOptions>): BeautyOptions {
  const playMode = raw?.playMode === 0 || raw?.playMode === 1 ? raw.playMode : 2
  const questionCount = Math.max(1, Math.min(10, Math.round(raw?.questionCount ?? 3)))
  const captureSeconds = Math.max(15, Math.min(180, Math.round(raw?.captureSeconds ?? 45)))
  return { playMode, questionCount, captureSeconds }
}

export function filterQuestionsByMode(playMode: number, bank: BeautyQuestion[] = BEAUTY_QUESTIONS): BeautyQuestion[] {
  if (playMode === 0) return bank.filter((q) => q.mode === 'solo')
  if (playMode === 1) return bank.filter((q) => q.mode === 'group')
  return bank
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export class BeautyEngine {
  readonly players: RosterPlayer[]
  readonly opts: BeautyOptions
  readonly practice: boolean
  readonly rng: () => number
  private deck: BeautyQuestion[] = []
  private deckPos = 0

  phase: BeautyPhase = 'capturing'
  questionIndex = 1
  currentQuestion: BeautyQuestion
  remainingSec = 45
  galleryTimer = 0
  submissions = new Map<string, BeautySubmission>() // playerId -> submission
  rankedIds: string[] = []
  groupBonus = false
  hallOfFame: BeautyChampionEntry[] = []
  scores = new Map<string, number>()
  wins = new Map<string, number>()
  lastRanks = new Map<string, number | null>()
  featuredPlayerId: string | null = null
  private online = new Set<string>()

  constructor(
    players: RosterPlayer[],
    opts?: Partial<BeautyOptions>,
    rng: () => number = Math.random,
    practice = false,
    bank: BeautyQuestion[] = BEAUTY_QUESTIONS,
  ) {
    this.players = [...players]
    this.opts = normalizeBeautyOptions(opts)
    this.practice = practice
    this.rng = rng
    const pool = filterQuestionsByMode(this.opts.playMode, bank)
    this.deck = shuffle(pool.length > 0 ? pool : bank, this.rng)
    for (const p of this.players) {
      this.scores.set(p.id, 0)
      this.wins.set(p.id, 0)
      this.lastRanks.set(p.id, null)
      this.online.add(p.id)
    }
    this.currentQuestion = this.drawNextQuestion()
    this.remainingSec = this.opts.captureSeconds
  }

  private drawNextQuestion(): BeautyQuestion {
    if (this.deckPos >= this.deck.length) {
      this.deck = shuffle(this.deck, this.rng)
      this.deckPos = 0
    }
    return this.deck[this.deckPos++]
  }

  setOnline(playerId: string, isOnline: boolean) {
    if (isOnline) this.online.add(playerId)
    else this.online.delete(playerId)
    if (this.phase === 'capturing' && this.allOnlineSubmitted()) {
      this.enterJudging()
    }
  }

  private allOnlineSubmitted(): boolean {
    const active = this.players.filter((p) => this.online.has(p.id))
    return active.length > 0 && active.every((p) => this.submissions.has(p.id))
  }

  submitPhoto(playerId: string, questionId: number, photoId: string, url: string, nowMs: number): boolean {
    if (this.phase !== 'capturing') return false
    if (questionId !== this.currentQuestion.id) return false
    const p = this.players.find((x) => x.id === playerId)
    if (!p || !photoId || !isSafePhotoUrl(url, this.practice)) return false
    this.submissions.set(playerId, {
      playerId,
      playerName: p.name,
      playerHex: p.hex,
      questionId,
      photoId,
      url,
      submittedAt: nowMs,
      featuredUntil: nowMs + 3000,
    })
    this.featuredPlayerId = playerId
    if (this.allOnlineSubmitted()) {
      this.enterJudging()
    }
    return true
  }

  skipQuestion(): boolean {
    if (this.phase !== 'capturing') return false
    this.currentQuestion = this.drawNextQuestion()
    this.submissions.clear()
    this.rankedIds = []
    this.groupBonus = false
    this.featuredPlayerId = null
    this.remainingSec = this.opts.captureSeconds
    return true
  }

  enterJudging() {
    if (this.phase !== 'capturing') return
    this.phase = 'judging'
    this.rankedIds = []
    this.groupBonus = false
    this.featuredPlayerId = null
  }

  /** 房主點選或取消 1–5 名（依點擊順序指派名次，重按即取消並重排） */
  toggleRank(playerId: string): boolean {
    if (this.phase !== 'judging') return false
    if (!this.submissions.has(playerId)) return false
    const idx = this.rankedIds.indexOf(playerId)
    if (idx >= 0) {
      this.rankedIds.splice(idx, 1)
      return true
    }
    if (this.rankedIds.length >= RANK_POINTS.length) return false
    this.rankedIds.push(playerId)
    return true
  }

  toggleGroupBonus(): boolean {
    if (this.phase !== 'judging' || this.currentQuestion.mode !== 'group') return false
    this.groupBonus = !this.groupBonus
    return true
  }

  /** 確認本題評分並切換下一題或進入得獎照片牆 */
  confirmJudging(): boolean {
    if (this.phase !== 'judging') return false
    for (const p of this.players) this.lastRanks.set(p.id, null)

    this.rankedIds.forEach((pid, i) => {
      const pts = RANK_POINTS[i] ?? 0
      this.scores.set(pid, (this.scores.get(pid) ?? 0) + pts)
      this.lastRanks.set(pid, i + 1)
      if (i === 0) {
        this.wins.set(pid, (this.wins.get(pid) ?? 0) + 1)
        const sub = this.submissions.get(pid)
        if (sub) {
          this.hallOfFame.push({
            questionIndex: this.questionIndex,
            questionText: this.currentQuestion.text,
            mode: this.currentQuestion.mode,
            playerId: pid,
            playerName: sub.playerName,
            playerHex: sub.playerHex,
            photoId: sub.photoId,
            url: sub.url,
          })
        }
      }
    })

    if (this.currentQuestion.mode === 'group' && this.groupBonus) {
      for (const p of this.players) {
        this.scores.set(p.id, (this.scores.get(p.id) ?? 0) + GROUP_COOP_BONUS)
      }
    }

    if (this.questionIndex >= this.opts.questionCount) {
      this.phase = 'gallery'
      this.galleryTimer = 10
      return true
    }

    this.questionIndex += 1
    this.currentQuestion = this.drawNextQuestion()
    this.submissions.clear()
    this.rankedIds = []
    this.groupBonus = false
    this.featuredPlayerId = null
    this.phase = 'capturing'
    this.remainingSec = this.opts.captureSeconds
    return false
  }

  finish() {
    this.phase = 'finished'
  }

  tick(dtSec: number): boolean {
    if (this.phase === 'capturing') {
      this.remainingSec = Math.max(0, this.remainingSec - dtSec)
      if (this.remainingSec <= 0) {
        this.enterJudging()
        return true
      }
      return false
    }
    if (this.phase === 'gallery') {
      this.galleryTimer = Math.max(0, this.galleryTimer - dtSec)
      if (this.galleryTimer <= 0) {
        this.finish()
        return true
      }
    }
    return false
  }

  playerView(playerId: string): BeautyPlayerView {
    const sub = this.submissions.get(playerId)
    return {
      phase: this.phase,
      practice: this.practice,
      questionIndex: this.questionIndex,
      totalQuestions: this.opts.questionCount,
      questionId: this.currentQuestion.id,
      questionMode: this.currentQuestion.mode,
      questionText: this.currentQuestion.text,
      remainingSec: Math.ceil(this.remainingSec),
      // 單人試玩時由本地記憶體直接讀 URL，正式房則是 /api/photos/<id>（都超短不佔 WS）
      submittedUrl: sub ? sub.url : null,
      submittedCount: this.submissions.size,
      totalPlayers: this.players.length,
      score: this.scores.get(playerId) ?? 0,
      wins: this.wins.get(playerId) ?? 0,
      lastRank: this.lastRanks.get(playerId) ?? null,
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.players) {
      const s = this.scores.get(p.id) ?? 0
      const w = this.wins.get(p.id) ?? 0
      scores[p.id] = s
      details[p.id] = `奪冠 ${w} 次・${s} 分`
    }
    return { scores, details }
  }
}
