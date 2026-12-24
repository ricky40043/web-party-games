import type { RosterPlayer } from '@/sdk/types'
import topicsJson from './topics.json'

export type BombHeat = 'calm' | 'warm' | 'hot'
export type BombPhase = 'playing' | 'boom' | 'finished'

export interface TopicItem {
  pack: string
  icon: string
  text: string
}

export interface TimeBombOptions {
  /** 0=現場口頭交棒，1=手機打字作答 */
  inputMode?: number
  /** 0=一般話題，1=聖誕交換禮物，2=混合 */
  theme?: number
  /** 總回合數（2 / 3 / 5） */
  rounds?: number
}

export interface BombAnswer {
  id: number
  text: string
  normalized: string
  playerId: string
  playerName: string
  emoji: string
  hex: string
}

export interface BombPassRecord {
  id: number
  fromId: string
  fromName: string
  fromEmoji: string
  fromHex: string
  toId: string
  toName: string
  answerText?: string
  hostAssisted?: boolean
}

export interface BombBoomInfo {
  round: number
  victimId: string
  victimName: string
  victimEmoji: string
  victimHex: string
  topic: TopicItem
  answerCount: number
  passCount: number
  /** 僅於引爆揭曉時公開，引爆前絕不外洩 */
  fuseDurationSec: number
}

export interface BombStanding {
  rank: number
  id: string
  name: string
  emoji: string
  hex: string
  score: number
  booms: number
  passes: number
  online: boolean
  isHolder: boolean
}

/** 傳送給手機端玩家的視圖：引爆前絕不包含任何精確剩餘毫秒或引信秒數 */
export interface TimeBombPlayerView {
  phase: BombPhase
  inputMode: 0 | 1
  theme: 0 | 1 | 2
  round: number
  totalRounds: number
  topic: TopicItem
  /** 粗粒度緊張階段提示：calm / warm / hot（嚴禁透露精確倒數） */
  heat: BombHeat
  holderId: string
  holderName: string
  holderEmoji: string
  holderHex: string
  isHolder: boolean
  passCount: number
  recentAnswers: string[]
  myScore: number
  myBooms: number
  myPasses: number
  lastError: string
  boom: {
    victimName: string
    victimEmoji: string
    explodedOnMe: boolean
    survived: boolean
    fuseDurationSec: number
    answerCount: number
  } | null
  standings: BombStanding[]
}

/** 大螢幕公開快照：引爆前同樣嚴禁洩漏精確引信秒數 */
export interface TimeBombPublicSnapshot {
  phase: BombPhase
  inputMode: 0 | 1
  theme: 0 | 1 | 2
  round: number
  totalRounds: number
  topic: TopicItem
  heat: BombHeat
  holderId: string
  holderName: string
  passCount: number
  answers: BombAnswer[]
  recentPasses: BombPassRecord[]
  boom: BombBoomInfo | null
  standings: BombStanding[]
}

export interface PassResult {
  ok: boolean
  reason?: 'not-playing' | 'not-holder' | 'wrong-mode' | 'empty' | 'too-long' | 'duplicate'
  message?: string
  answer?: BombAnswer
}

export type TickEvent = 'none' | 'heat-change' | 'boom' | 'next-round' | 'finished'

export const FUSE_MIN_SEC = 12
export const FUSE_MAX_SEC = 28
export const BOOM_HOLD_SEC = 4
export const SURVIVE_SCORE = 100
export const MAX_ANSWER_LEN = 24

interface PlayerStats {
  score: number
  booms: number
  passes: number
  online: boolean
}

const RAW_TOPICS = topicsJson as {
  general: TopicItem[]
  christmas: TopicItem[]
}

/** 取得話題庫（回傳複本，方便外部與單元測試檢視） */
export function getTopicBank(): { general: TopicItem[]; christmas: TopicItem[] } {
  return {
    general: [...RAW_TOPICS.general],
    christmas: [...RAW_TOPICS.christmas],
  }
}

/** 正規化玩家輸入的文字以進行防重複比對 */
export function normalizeAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，。！？、；：,.!?;:"'「」『』（）()~～·・\-—_]+/g, '')
}

export function themeLabel(theme: number): string {
  if (theme === 0) return '一般話題'
  if (theme === 1) return '聖誕交換禮物'
  return '混合話題'
}

export function heatLabel(heat: BombHeat): string {
  if (heat === 'hot') return '燙手！快傳！'
  if (heat === 'warm') return '急速升溫'
  return '微溫倒數'
}

export function computeHeat(elapsedSec: number, fuseSec: number): BombHeat {
  if (fuseSec <= 0) return 'hot'
  const ratio = elapsedSec / fuseSec
  if (ratio >= 0.75) return 'hot'
  if (ratio >= 0.42) return 'warm'
  return 'calm'
}

export class TimeBombEngine {
  readonly players: RosterPlayer[]
  readonly inputMode: 0 | 1
  readonly theme: 0 | 1 | 2
  readonly totalRounds: number
  private readonly rng: () => number
  private readonly stats = new Map<string, PlayerStats>()

  phase: BombPhase = 'playing'
  round = 1
  topic: TopicItem = { pack: '一般話題', icon: '💣', text: '派對必帶物品' }
  holderId = ''
  passCount = 0
  answers: BombAnswer[] = []
  recentPasses: BombPassRecord[] = []
  lastBoom: BombBoomInfo | null = null
  lastError = ''
  lastPassPulse = 0
  boomRemainingSec = 0

  /** 嚴格私有欄位：引信總秒數與經過秒數絕不透過公開欄位或快照外洩 */
  #fuseSec = 20
  #elapsedSec = 0
  #lastHeat: BombHeat = 'calm'
  #answerSet = new Set<string>()
  #usedTopics = new Set<string>()
  #lastTopicText = ''
  #nextAnswerId = 1
  #nextPassId = 1

  constructor(players: RosterPlayer[], options: TimeBombOptions = {}, rng: () => number = Math.random) {
    this.players = [...players]
    this.inputMode = options.inputMode === 1 ? 1 : 0
    this.theme = options.theme === 0 || options.theme === 1 ? options.theme : 2
    const rounds = Number(options.rounds ?? 3)
    this.totalRounds = Number.isInteger(rounds) && rounds >= 1 ? Math.min(12, rounds) : 3
    this.rng = rng

    for (const p of this.players) {
      this.stats.set(p.id, { score: 0, booms: 0, passes: 0, online: true })
    }

    this.startRound(1)
  }

  private getTopicPool(): TopicItem[] {
    if (this.theme === 0) return RAW_TOPICS.general
    if (this.theme === 1) return RAW_TOPICS.christmas
    return [...RAW_TOPICS.general, ...RAW_TOPICS.christmas]
  }

  private pickTopic(): TopicItem {
    const pool = this.getTopicPool()
    if (pool.length === 0) {
      return { pack: '預設話題', icon: '💣', text: '生活裡常見的物品' }
    }
    let available = pool.filter((item) => !this.#usedTopics.has(item.text))
    if (available.length === 0) {
      this.#usedTopics.clear()
      available = pool.slice()
    }
    if (available.length > 1 && this.#lastTopicText) {
      const noRepeat = available.filter((item) => item.text !== this.#lastTopicText)
      if (noRepeat.length > 0) available = noRepeat
    }
    const idx = Math.floor(Math.max(0, Math.min(0.999999, this.rng())) * available.length)
    const picked = available[idx]
    this.#usedTopics.add(picked.text)
    this.#lastTopicText = picked.text
    return picked
  }

  private onlinePlayers(): RosterPlayer[] {
    const active = this.players.filter((p) => this.stats.get(p.id)?.online !== false)
    return active.length > 0 ? active : this.players
  }

  private pickInitialHolder(): string {
    const candidates = this.onlinePlayers()
    if (candidates.length === 0) return ''
    const idx = Math.floor(Math.max(0, Math.min(0.999999, this.rng())) * candidates.length)
    return candidates[idx].id
  }

  private nextHolderId(fromId: string): string {
    if (this.players.length === 0) return ''
    const startIdx = Math.max(0, this.players.findIndex((p) => p.id === fromId))
    for (let step = 1; step <= this.players.length; step++) {
      const candidate = this.players[(startIdx + step) % this.players.length]
      if (this.stats.get(candidate.id)?.online !== false) return candidate.id
    }
    return this.players[(startIdx + 1) % this.players.length].id
  }

  private startRound(roundNum: number) {
    this.round = roundNum
    this.phase = 'playing'
    this.topic = this.pickTopic()
    const r = Math.max(0, Math.min(0.999999, this.rng()))
    this.#fuseSec = FUSE_MIN_SEC + r * (FUSE_MAX_SEC - FUSE_MIN_SEC)
    this.#elapsedSec = 0
    this.#lastHeat = 'calm'
    this.holderId = this.pickInitialHolder()
    this.passCount = 0
    this.answers = []
    this.recentPasses = []
    this.#answerSet.clear()
    this.lastBoom = null
    this.lastError = ''
    this.boomRemainingSec = 0
  }

  /** 公開緊張階段提示（calm / warm / hot） */
  getHeat(): BombHeat {
    if (this.phase === 'boom') return 'hot'
    return computeHeat(this.#elapsedSec, this.#fuseSec)
  }

  getHolder(): RosterPlayer | undefined {
    return this.players.find((p) => p.id === this.holderId)
  }

  getPlayerStats(playerId: string): PlayerStats {
    return this.stats.get(playerId) ?? { score: 0, booms: 0, passes: 0, online: false }
  }

  private recordPass(fromId: string, opts: { answerText?: string; normalized?: string; hostAssisted?: boolean } = {}): BombAnswer | undefined {
    const fromPlayer = this.players.find((p) => p.id === fromId)
    const toId = this.nextHolderId(fromId)
    const toPlayer = this.players.find((p) => p.id === toId)
    const fromStats = this.stats.get(fromId)
    if (fromStats) fromStats.passes += 1

    let answer: BombAnswer | undefined
    if (opts.answerText && opts.normalized) {
      answer = {
        id: this.#nextAnswerId++,
        text: opts.answerText,
        normalized: opts.normalized,
        playerId: fromId,
        playerName: fromPlayer?.name ?? '玩家',
        emoji: fromPlayer?.emoji ?? '🙂',
        hex: fromPlayer?.hex ?? '#94a3b8',
      }
      this.answers.push(answer)
      this.#answerSet.add(opts.normalized)
    }

    this.recentPasses.push({
      id: this.#nextPassId++,
      fromId,
      fromName: fromPlayer?.name ?? '玩家',
      fromEmoji: fromPlayer?.emoji ?? '🙂',
      fromHex: fromPlayer?.hex ?? '#94a3b8',
      toId,
      toName: toPlayer?.name ?? '下一位',
      answerText: opts.answerText,
      hostAssisted: opts.hostAssisted,
    })
    if (this.recentPasses.length > 10) {
      this.recentPasses = this.recentPasses.slice(-10)
    }

    this.passCount += 1
    this.holderId = toId
    this.lastError = ''
    this.lastPassPulse += 1
    return answer
  }

  /** 現場口頭交棒：由目前持彈者按下大按鈕傳給下一位 */
  submitPass(playerId: string): PassResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '目前非進行中' }
    if (this.inputMode !== 0) return { ok: false, reason: 'wrong-mode', message: '本局為手機打字模式，請輸入答案送出' }
    if (playerId !== this.holderId) return { ok: false, reason: 'not-holder', message: '目前炸彈不在你手上' }
    this.recordPass(playerId)
    return { ok: true }
  }

  /** 房主大螢幕代按交棒按鈕（現場口頭交棒輔助） */
  hostForcePass(): PassResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '目前非進行中' }
    if (!this.holderId) return { ok: false, reason: 'not-holder' }
    this.recordPass(this.holderId, { hostAssisted: true })
    return { ok: true }
  }

  /** 手機打字作答：驗證非空且本回合不重複後，立即傳棒給下一位 */
  submitAnswer(playerId: string, rawText: unknown): PassResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '目前非進行中' }
    if (this.inputMode !== 1) return { ok: false, reason: 'wrong-mode', message: '本局為口頭交棒模式，請直接按交棒按鈕' }
    if (playerId !== this.holderId) return { ok: false, reason: 'not-holder', message: '目前炸彈不在你手上' }

    const cleaned = typeof rawText === 'string' ? rawText.trim().replace(/\s+/g, ' ') : ''
    const normalized = normalizeAnswer(cleaned)
    if (!normalized) {
      const message = '請先輸入符合話題的答案！'
      this.lastError = message
      return { ok: false, reason: 'empty', message }
    }
    if (cleaned.length > MAX_ANSWER_LEN) {
      const message = `答案請保持在 ${MAX_ANSWER_LEN} 字以內！`
      this.lastError = message
      return { ok: false, reason: 'too-long', message }
    }
    if (this.#answerSet.has(normalized)) {
      const message = `「${cleaned}」本回合已經講過囉！快換一個！`
      this.lastError = message
      return { ok: false, reason: 'duplicate', message }
    }

    const answer = this.recordPass(playerId, { answerText: cleaned, normalized })
    return { ok: true, answer }
  }

  private detonate() {
    this.phase = 'boom'
    this.boomRemainingSec = BOOM_HOLD_SEC
    this.lastError = ''

    const victim = this.getHolder() ?? this.players[0]
    const victimId = victim?.id ?? ''
    for (const p of this.players) {
      const st = this.stats.get(p.id)
      if (!st) continue
      if (p.id === victimId) {
        st.booms += 1
      } else {
        st.score += SURVIVE_SCORE
      }
    }

    this.lastBoom = {
      round: this.round,
      victimId,
      victimName: victim?.name ?? '玩家',
      victimEmoji: victim?.emoji ?? '😵',
      victimHex: victim?.hex ?? '#ef4444',
      topic: this.topic,
      answerCount: this.answers.length,
      passCount: this.passCount,
      fuseDurationSec: Number(this.#fuseSec.toFixed(1)),
    }
  }

  /** 推進遊戲時間（秒） */
  tick(dt: number): TickEvent {
    if (!Number.isFinite(dt) || dt <= 0 || this.phase === 'finished') return 'none'

    if (this.phase === 'playing') {
      this.#elapsedSec += dt
      if (this.#elapsedSec >= this.#fuseSec) {
        this.detonate()
        return 'boom'
      }
      const heat = computeHeat(this.#elapsedSec, this.#fuseSec)
      if (heat !== this.#lastHeat) {
        this.#lastHeat = heat
        return 'heat-change'
      }
      return 'none'
    }

    // phase === 'boom'
    this.boomRemainingSec = Math.max(0, this.boomRemainingSec - dt)
    if (this.boomRemainingSec <= 0) {
      if (this.round >= this.totalRounds) {
        this.phase = 'finished'
        return 'finished'
      }
      this.startRound(this.round + 1)
      return 'next-round'
    }
    return 'none'
  }

  setOnline(playerId: string, online: boolean): boolean {
    const st = this.stats.get(playerId)
    if (!st) return false
    st.online = online
    if (!online && this.phase === 'playing' && this.holderId === playerId) {
      const next = this.nextHolderId(playerId)
      if (next && next !== playerId) {
        this.holderId = next
        this.lastError = ''
        return true
      }
    }
    return false
  }

  forceFinish() {
    this.phase = 'finished'
    this.boomRemainingSec = 0
  }

  getStandings(): BombStanding[] {
    const rows = this.players.map((p) => {
      const st = this.getPlayerStats(p.id)
      return {
        rank: 1,
        id: p.id,
        name: p.name,
        emoji: p.emoji,
        hex: p.hex,
        score: st.score,
        booms: st.booms,
        passes: st.passes,
        online: st.online,
        isHolder: this.phase === 'playing' && p.id === this.holderId,
      }
    })
    rows.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (a.booms !== b.booms) return a.booms - b.booms
      if (b.passes !== a.passes) return b.passes - a.passes
      return a.id.localeCompare(b.id)
    })
    for (let i = 0; i < rows.length; i++) {
      if (i > 0 && rows[i].score === rows[i - 1].score && rows[i].booms === rows[i - 1].booms) {
        rows[i].rank = rows[i - 1].rank
      } else {
        rows[i].rank = i + 1
      }
    }
    return rows
  }

  /** 嚴格防作弊手機視圖：引爆前絕不含精確引信毫秒／秒數 */
  playerView(playerId: string): TimeBombPlayerView {
    const holder = this.getHolder()
    const st = this.getPlayerStats(playerId)
    const isBoom = this.phase === 'boom' && this.lastBoom !== null
    return {
      phase: this.phase,
      inputMode: this.inputMode,
      theme: this.theme,
      round: this.round,
      totalRounds: this.totalRounds,
      topic: this.topic,
      heat: this.getHeat(),
      holderId: this.holderId,
      holderName: holder?.name ?? '',
      holderEmoji: holder?.emoji ?? '💣',
      holderHex: holder?.hex ?? '#f97316',
      isHolder: this.phase === 'playing' && playerId === this.holderId,
      passCount: this.passCount,
      recentAnswers: this.answers.slice(-8).reverse().map((a) => a.text),
      myScore: st.score,
      myBooms: st.booms,
      myPasses: st.passes,
      lastError: playerId === this.holderId ? this.lastError : '',
      boom: isBoom && this.lastBoom
        ? {
            victimName: this.lastBoom.victimName,
            victimEmoji: this.lastBoom.victimEmoji,
            explodedOnMe: this.lastBoom.victimId === playerId,
            survived: this.lastBoom.victimId !== playerId,
            fuseDurationSec: this.lastBoom.fuseDurationSec,
            answerCount: this.lastBoom.answerCount,
          }
        : null,
      standings: this.getStandings(),
    }
  }

  /** 嚴格防作弊大螢幕公開快照：引爆前絕不含精確引信毫秒／秒數 */
  publicSnapshot(): TimeBombPublicSnapshot {
    const holder = this.getHolder()
    return {
      phase: this.phase,
      inputMode: this.inputMode,
      theme: this.theme,
      round: this.round,
      totalRounds: this.totalRounds,
      topic: this.topic,
      heat: this.getHeat(),
      holderId: this.holderId,
      holderName: holder?.name ?? '',
      passCount: this.passCount,
      answers: [...this.answers],
      recentPasses: [...this.recentPasses],
      boom: this.phase === 'boom' && this.lastBoom ? { ...this.lastBoom } : null,
      standings: this.getStandings(),
    }
  }

  getResult(): { scores: Record<string, number>; details: Record<string, string> } {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.players) {
      const st = this.getPlayerStats(p.id)
      scores[p.id] = st.score
      details[p.id] = `爆炸 ${st.booms} 次・傳棒 ${st.passes} 次`
    }
    return { scores, details }
  }
}
