import wordsData from './words.json'
import type { GameResult, RosterPlayer } from '@/sdk/types'

export interface SpyWordPair {
  id: number
  wordA: string
  wordB: string
  category: string
}

export type SpyRole = 'civilian' | 'spy' | 'blank'
export type SpyPhase = 'reveal_words' | 'speaking' | 'voting' | 'vote_result' | 'finished'
export type SpyWinner = 'civilian' | 'spy' | null

export const SPY_WORDS: SpyWordPair[] = wordsData as SpyWordPair[]

/** 連續幾輪完全沒有真人投票就提前結束，判平手 */
export const NO_VOTE_LIMIT = 2
export const NO_VOTE_REASON = `連續 ${NO_VOTE_LIMIT} 輪沒有人投票，本局平手，全員並列第 1`

export interface SpyOptions {
  spyCount: number
  blankCount: number
  speakSeconds: number
}

export interface SpySeat {
  id: string
  name: string
  hex: string
  isAI: boolean
  online: boolean
  alive: boolean
  role: SpyRole
  word: string
  ready: boolean
  eliminatedRound: number | null
  speechNote: string
}

export interface SpyVoteResult {
  round: number
  tally: Record<string, number>
  eliminatedId: string | null
  eliminatedRole: SpyRole | null
  isTie: boolean
  forcedBreakTie: boolean
  /** 場上還有真人，卻沒有任何真人投票（電腦玩家的票不算） */
  noVotes: boolean
}

export interface SpyPlayerView {
  phase: SpyPhase
  round: number
  myId: string
  alive: boolean
  role: SpyRole | null
  myWord: string | null
  isBlank: boolean
  category: string
  ready: boolean
  speakerId: string
  speakerName: string
  isMyTurn: boolean
  votedForId: string | null
  remainingSec: number
  candidates: { id: string; name: string; hex: string; isAI: boolean }[]
  winner: SpyWinner
  /** 提前平手的原因；空字串代表沒有平手 */
  drawReason: string
  civilianWord: string | null
  spyWord: string | null
  lastVoteResult: SpyVoteResult | null
  score: number
}

const AI_NAMES = ['偵探阿福', '眼鏡小美', '神算阿明', '冷靜小安']
const AI_COLORS = ['#94a3b8', '#a78bfa', '#34d399', '#fbbf24']
const AI_SPEECH_HINTS = [
  '這個東西平常滿常看到的',
  '我覺得它跟生活滿有關聯的',
  '它給人的感覺有點特別，大家應該都知道',
  '我怕講太明顯，就先點到為止吧',
  '聽前面人的說法，感覺跟我的滿像的',
]

export function normalizeSpyOptions(raw?: Partial<SpyOptions>): SpyOptions {
  const spyCount = Math.max(1, Math.min(3, Math.round(raw?.spyCount ?? 1)))
  const blankCount = Math.max(0, Math.min(2, Math.round(raw?.blankCount ?? 0)))
  const speakSeconds = Math.max(15, Math.min(90, Math.round(raw?.speakSeconds ?? 30)))
  return { spyCount, blankCount, speakSeconds }
}

/** 夾緊臥底與白板數量，確保平民人數嚴格大於臥底＋白板，且至少有 1 位臥底 */
export function clampRoleCounts(total: number, wantSpies: number, wantBlanks: number): { spies: number; blanks: number } {
  const safeTotal = Math.max(3, total)
  // 最多可配置的反派總數 = floor((total - 1) / 2)，保證開局平民 > 反派
  const maxVillains = Math.max(1, Math.floor((safeTotal - 1) / 2))
  const spies = Math.max(1, Math.min(wantSpies, maxVillains))
  const blanks = Math.max(0, Math.min(wantBlanks, maxVillains - spies))
  return { spies, blanks }
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export class SpyEngine {
  readonly realPlayers: RosterPlayer[]
  readonly opts: SpyOptions
  readonly rng: () => number
  readonly seats: SpySeat[] = []
  readonly wordPair: SpyWordPair
  readonly civilianWord: string
  readonly spyWord: string

  phase: SpyPhase = 'reveal_words'
  round = 1
  speakOrder: string[] = []
  speakerCursor = 0
  votes = new Map<string, string>() // voterId -> targetId
  lastVoteResult: SpyVoteResult | null = null
  winner: SpyWinner = null
  remainingSec = 12
  /** 因連續無人投票而提前平手 */
  draw = false
  private consecutiveTies = 0
  private consecutiveNoVotes = 0

  constructor(
    players: RosterPlayer[],
    opts?: Partial<SpyOptions>,
    rng: () => number = Math.random,
    bank: SpyWordPair[] = SPY_WORDS,
  ) {
    this.realPlayers = [...players]
    this.opts = normalizeSpyOptions(opts)
    this.rng = rng

    const list = bank.length > 0 ? bank : SPY_WORDS
    const pairIdx = Math.floor(this.rng() * list.length)
    this.wordPair = list[Math.max(0, Math.min(list.length - 1, pairIdx))]
    const swap = this.rng() < 0.5
    this.civilianWord = swap ? this.wordPair.wordB : this.wordPair.wordA
    this.spyWord = swap ? this.wordPair.wordA : this.wordPair.wordB

    for (const p of this.realPlayers) {
      this.seats.push({
        id: p.id,
        name: p.name,
        hex: p.hex,
        isAI: false,
        online: true,
        alive: true,
        role: 'civilian',
        word: this.civilianWord,
        ready: false,
        eliminatedRound: null,
        speechNote: '',
      })
    }

    // 少於 3 人時自動補 AI 電腦玩家至 4 位，讓 2 人房與單人試玩也能完整體驗
    let aiIdx = 0
    while (this.seats.length < 4 && aiIdx < AI_NAMES.length) {
      this.seats.push({
        id: `ai-${aiIdx + 1}`,
        name: AI_NAMES[aiIdx],
        hex: AI_COLORS[aiIdx],
        isAI: true,
        online: true,
        alive: true,
        role: 'civilian',
        word: this.civilianWord,
        ready: true,
        eliminatedRound: null,
        speechNote: '',
      })
      aiIdx++
    }

    const { spies, blanks } = clampRoleCounts(this.seats.length, this.opts.spyCount, this.opts.blankCount)
    const shuffledIds = shuffle(this.seats.map((s) => s.id), this.rng)
    const spySet = new Set(shuffledIds.slice(0, spies))
    const blankSet = new Set(shuffledIds.slice(spies, spies + blanks))
    for (const seat of this.seats) {
      if (spySet.has(seat.id)) {
        seat.role = 'spy'
        seat.word = this.spyWord
      } else if (blankSet.has(seat.id)) {
        seat.role = 'blank'
        seat.word = ''
      } else {
        seat.role = 'civilian'
        seat.word = this.civilianWord
      }
    }
  }

  seat(id: string): SpySeat | undefined {
    return this.seats.find((s) => s.id === id)
  }

  aliveSeats(): SpySeat[] {
    return this.seats.filter((s) => s.alive)
  }

  currentSpeakerId(): string {
    if (this.phase !== 'speaking') return ''
    return this.speakOrder[this.speakerCursor] ?? ''
  }

  setOnline(playerId: string, online: boolean) {
    const s = this.seat(playerId)
    if (!s || s.isAI) return
    s.online = online
    if (!online && this.phase === 'speaking' && this.currentSpeakerId() === playerId) {
      this.advanceSpeaker()
    } else if (!online && this.phase === 'voting' && this.allAliveHumansVoted()) {
      this.tallyVotes()
    } else if (!online && this.phase === 'reveal_words' && this.allHumansReady()) {
      this.startSpeaking()
    }
  }

  markReady(playerId: string): boolean {
    if (this.phase !== 'reveal_words') return false
    const s = this.seat(playerId)
    if (!s || s.ready) return false
    s.ready = true
    if (this.allHumansReady()) {
      this.startSpeaking()
    }
    return true
  }

  private allHumansReady(): boolean {
    const humans = this.seats.filter((s) => !s.isAI && s.online && s.alive)
    return humans.length === 0 || humans.every((s) => s.ready)
  }

  startSpeaking() {
    if (this.phase === 'finished') return
    this.phase = 'speaking'
    this.speakOrder = shuffle(this.aliveSeats().map((s) => s.id), this.rng)
    this.speakerCursor = 0
    for (const s of this.seats) s.speechNote = ''
    this.remainingSec = this.opts.speakSeconds
    this.skipDisconnectedSpeakers()
  }

  private skipDisconnectedSpeakers() {
    while (this.phase === 'speaking' && this.speakerCursor < this.speakOrder.length) {
      const s = this.seat(this.speakOrder[this.speakerCursor])
      if (s && s.alive && (s.online || s.isAI)) {
        if (s.isAI) {
          s.speechNote = AI_SPEECH_HINTS[Math.floor(this.rng() * AI_SPEECH_HINTS.length)]
          this.remainingSec = Math.min(this.remainingSec, 3)
        } else {
          this.remainingSec = this.opts.speakSeconds
        }
        return
      }
      this.speakerCursor++
    }
    if (this.speakerCursor >= this.speakOrder.length) {
      this.startVoting()
    }
  }

  doneSpeaking(playerId: string): boolean {
    if (this.phase !== 'speaking') return false
    if (this.currentSpeakerId() !== playerId) return false
    this.advanceSpeaker()
    return true
  }

  advanceSpeaker() {
    if (this.phase !== 'speaking') return
    this.speakerCursor++
    if (this.speakerCursor >= this.speakOrder.length) {
      this.startVoting()
    } else {
      this.skipDisconnectedSpeakers()
    }
  }

  startVoting() {
    if (this.phase === 'finished') return
    this.phase = 'voting'
    this.votes.clear()
    this.remainingSec = 30
    // AI 預先投票給非自己的隨機存活對象
    for (const s of this.aliveSeats()) {
      if (!s.isAI) continue
      const targets = this.aliveSeats().filter((t) => t.id !== s.id)
      if (targets.length > 0) {
        const pick = targets[Math.floor(this.rng() * targets.length)]
        this.votes.set(s.id, pick.id)
      }
    }
    if (this.allAliveHumansVoted()) {
      this.tallyVotes()
    }
  }

  castVote(voterId: string, targetId: string): boolean {
    if (this.phase !== 'voting') return false
    const voter = this.seat(voterId)
    const target = this.seat(targetId)
    if (!voter || !target || !voter.alive || !target.alive || voterId === targetId) return false
    if (this.votes.has(voterId)) return false
    this.votes.set(voterId, targetId)
    if (this.allAliveHumansVoted()) {
      this.tallyVotes()
    }
    return true
  }

  private allAliveHumansVoted(): boolean {
    const voters = this.aliveSeats().filter((s) => !s.isAI && s.online)
    return voters.every((s) => this.votes.has(s.id))
  }

  tallyVotes(): SpyVoteResult {
    const tally: Record<string, number> = {}
    for (const targetId of this.votes.values()) {
      tally[targetId] = (tally[targetId] ?? 0) + 1
    }
    let maxVotes = 0
    for (const count of Object.values(tally)) {
      if (count > maxVotes) maxVotes = count
    }
    const topIds = Object.keys(tally).filter((id) => tally[id] === maxVotes)
    let eliminatedId: string | null = null
    let isTie = false
    let forcedBreakTie = false

    if (maxVotes > 0 && topIds.length === 1) {
      eliminatedId = topIds[0]
      this.consecutiveTies = 0
    } else if (topIds.length > 1) {
      isTie = true
      this.consecutiveTies += 1
      if (this.consecutiveTies >= 2) {
        eliminatedId = topIds[Math.floor(this.rng() * topIds.length)]
        forcedBreakTie = true
        this.consecutiveTies = 0
      }
    } else {
      // 完全無票會中斷連續平票，不能把前後兩次平票合算。
      this.consecutiveTies = 0
    }

    const noVotes = this.aliveSeats().some((s) => !s.isAI) && ![...this.votes.keys()].some((id) => !this.seat(id)?.isAI)
    this.consecutiveNoVotes = noVotes ? this.consecutiveNoVotes + 1 : 0

    let eliminatedRole: SpyRole | null = null
    if (eliminatedId) {
      const target = this.seat(eliminatedId)
      if (target) {
        target.alive = false
        target.eliminatedRound = this.round
        eliminatedRole = target.role
      }
    }

    this.lastVoteResult = {
      round: this.round,
      tally,
      eliminatedId,
      eliminatedRole,
      isTie,
      forcedBreakTie,
      noVotes,
    }
    this.phase = 'vote_result'
    this.remainingSec = 6
    // 已經分出勝負就照勝負算，否則才判平手
    if (!this.checkWinner() && this.consecutiveNoVotes >= NO_VOTE_LIMIT) this.draw = true
    return this.lastVoteResult
  }

  checkWinner(): SpyWinner {
    const alive = this.aliveSeats()
    const villains = alive.filter((s) => s.role === 'spy' || s.role === 'blank').length
    const civilians = alive.filter((s) => s.role === 'civilian').length
    if (villains === 0) {
      this.winner = 'civilian'
      return 'civilian'
    }
    if (civilians <= villains) {
      this.winner = 'spy'
      return 'spy'
    }
    return null
  }

  nextRoundOrFinish(): boolean {
    if (this.winner || this.draw) {
      this.phase = 'finished'
      return true
    }
    this.round += 1
    this.startSpeaking()
    return false
  }

  forceFinish() {
    if (!this.winner && !this.draw) {
      // 未分勝負強制結算時，依剩餘反派決定
      const alive = this.aliveSeats()
      const villains = alive.filter((s) => s.role === 'spy' || s.role === 'blank').length
      this.winner = villains > 0 ? 'spy' : 'civilian'
    }
    this.phase = 'finished'
  }

  tick(dtSec: number): boolean {
    if (this.phase === 'finished') return false
    this.remainingSec = Math.max(0, this.remainingSec - dtSec)
    if (this.remainingSec > 0) return false
    if (this.phase === 'reveal_words') {
      this.startSpeaking()
      return true
    }
    if (this.phase === 'speaking') {
      this.advanceSpeaker()
      return true
    }
    if (this.phase === 'voting') {
      this.tallyVotes()
      return true
    }
    if (this.phase === 'vote_result') {
      return this.nextRoundOrFinish()
    }
    return false
  }

  scoreFor(seat: SpySeat): number {
    if (!this.winner) return 0
    const isVillain = seat.role === 'spy' || seat.role === 'blank'
    const won = (this.winner === 'civilian' && !isVillain) || (this.winner === 'spy' && isVillain)
    if (won) return seat.alive ? 100 : 70
    const survived = seat.eliminatedRound ?? this.round
    return Math.min(50, 20 + Math.max(0, survived - 1) * 10)
  }

  playerView(playerId: string): SpyPlayerView {
    const me = this.seat(playerId)
    const isFinished = this.phase === 'finished'
    const speakerId = this.currentSpeakerId()
    const speaker = this.seat(speakerId)
    const candidates = this.aliveSeats()
      .filter((s) => s.id !== playerId)
      .map((s) => ({ id: s.id, name: s.name, hex: s.hex, isAI: s.isAI }))
    return {
      phase: this.phase,
      round: this.round,
      myId: playerId,
      alive: me?.alive ?? false,
      // 嚴格防偷窺：非本人角色與他人詞彙絕不外傳；自己也不知道自己是平民還是臥底，直到結束！
      role: isFinished ? (me?.role ?? null) : null,
      myWord: me ? (me.role === 'blank' ? null : me.word) : null,
      isBlank: me?.role === 'blank',
      category: this.wordPair.category,
      ready: me?.ready ?? false,
      speakerId,
      speakerName: speaker?.name ?? '',
      isMyTurn: this.phase === 'speaking' && speakerId === playerId,
      votedForId: this.votes.get(playerId) ?? null,
      remainingSec: Math.ceil(this.remainingSec),
      candidates,
      winner: isFinished ? this.winner : null,
      drawReason: this.draw ? NO_VOTE_REASON : '',
      civilianWord: isFinished ? this.civilianWord : null,
      spyWord: isFinished ? this.spyWord : null,
      lastVoteResult: this.phase === 'vote_result' || isFinished ? this.lastVoteResult : null,
      score: me ? this.scoreFor(me) : 0,
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    const roleText: Record<SpyRole, string> = { civilian: '平民', spy: '臥底', blank: '白板' }
    for (const p of this.realPlayers) {
      const s = this.seat(p.id)!
      const pts = this.scoreFor(s)
      const isVillain = s.role === 'spy' || s.role === 'blank'
      const won = (this.winner === 'civilian' && !isVillain) || (this.winner === 'spy' && isVillain)
      scores[p.id] = pts
      details[p.id] = `${roleText[s.role]}・${this.draw ? '平手' : won ? '勝' : '敗'}（${s.role === 'blank' ? '無詞' : s.word}）${s.alive ? '存活' : `第 ${s.eliminatedRound ?? this.round} 輪出局`}`
    }
    return { scores, details }
  }
}
