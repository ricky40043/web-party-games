import { nextTurn, turnBudget, turnsUneven, type TurnRotation } from '@/sdk/equal-turns'
import { tiedRanks } from '@/sdk/ranks'
import type { GameResult, RosterPlayer } from '@/sdk/types'
import categoriesJson from './categories.json'

export type WordChainPhase = 'playing' | 'finished'

export interface CategoryItem {
  id: string
  group: string
  icon: string
  title: string
  hint: string
  lengthHint?: string
}

export interface WordChainOptions {
  /** 0=現場口頭交棒，1=手機打字防重複接詞 */
  inputMode?: number
  /** 0=一般分類，1=聖誕快手，2=混合 */
  theme?: number
  /** 每位玩家作答倒數秒數（8 / 12 / 15 / 20） */
  turnSeconds?: number
  /** 總輪數（2 / 3 / 5） */
  rounds?: number
  /** 先手的名單位置；正式遊戲不填，由本局亂數抽 */
  first?: number
}

export interface WordEntry {
  id: number
  text: string
  normalized: string
  playerId: string
  playerName: string
  emoji: string
  hex: string
  round: number
  turnIndex: number
  hostAssisted?: boolean
}

export interface WordChainEvent {
  seq: number
  kind: 'start' | 'pass' | 'skip' | 'miss' | 'timeout' | 'finish' | 'disconnect'
  text: string
  playerId?: string
  playerName?: string
  word?: string
}

export interface WordChainStanding {
  rank: number
  id: string
  name: string
  emoji: string
  hex: string
  score: number
  passes: number
  misses: number
  maxStreak: number
  online: boolean
  isCurrent: boolean
}

export interface WordChainPlayerView {
  phase: WordChainPhase
  isSoloHost: boolean
  inputMode: 0 | 1
  theme: 0 | 1 | 2
  round: number
  totalRounds: number
  turnSeconds: number
  remainingSec: number
  timerExpired: boolean
  closing: boolean
  category: CategoryItem
  currentPlayerId: string
  currentPlayerName: string
  currentPlayerEmoji: string
  currentPlayerHex: string
  isMyTurn: boolean
  streak: number
  maxStreak: number
  roundWordCount: number
  totalWordCount: number
  recentWords: WordEntry[]
  myScore: number
  myPasses: number
  myMisses: number
  lastError: string
  lastEvent: WordChainEvent | null
  standings: WordChainStanding[]
}

export interface WordChainPublicSnapshot {
  phase: WordChainPhase
  isSoloHost: boolean
  inputMode: 0 | 1
  theme: 0 | 1 | 2
  round: number
  totalRounds: number
  turnSeconds: number
  remainingSec: number
  timerExpired: boolean
  closing: boolean
  category: CategoryItem
  currentPlayerId: string
  currentPlayerName: string
  currentPlayerEmoji: string
  currentPlayerHex: string
  streak: number
  maxStreak: number
  topicsPlayed: number
  roundWords: WordEntry[]
  totalWordCount: number
  lastEvent: WordChainEvent | null
  standings: WordChainStanding[]
}

export type ActionFailReason =
  | 'finished'
  | 'not-turn'
  | 'wrong-mode'
  | 'empty'
  | 'too-long'
  | 'duplicate'
  | 'no-player'

export interface ActionResult {
  ok: boolean
  reason?: ActionFailReason
  message?: string
  entry?: WordEntry
  finished?: boolean
  roundChanged?: boolean
}

export type TickEvent = 'none' | 'timeout-hold' | 'timeout-miss' | 'finished'

export const PASS_SCORE = 20
export const MAX_WORD_LEN = 20
export const DEFAULT_INPUT_MODE = 0
export const DEFAULT_THEME = 2
export const DEFAULT_TURN_SECONDS = 12
export const DEFAULT_ROUNDS = 3

const VALID_TURN_SECONDS = [8, 12, 15, 20] as const
const VALID_ROUNDS = [2, 3, 5] as const

const FALLBACK_SOLO_PLAYER: RosterPlayer = {
  id: 'solo-host',
  name: '現場主持隊',
  avatar: '',
  color: 'amber',
  hex: '#f59e0b',
  character: 'host',
  emoji: '🎤',
}

interface PlayerState {
  player: RosterPlayer
  score: number
  passes: number
  misses: number
  /** 已用掉的出棒次數（成功或失誤） */
  turns: number
  streak: number
  maxStreak: number
  online: boolean
  lastError: string
}

export function getCategoryBank(): { general: CategoryItem[]; christmas: CategoryItem[] } {
  return {
    general: categoriesJson.general.map((item) => ({ ...item })),
    christmas: categoriesJson.christmas.map((item) => ({ ...item })),
  }
}

export function themeLabel(theme: 0 | 1 | 2): string {
  if (theme === 0) return '一般分類'
  if (theme === 1) return '聖誕快手'
  return '混合主題'
}

export function normalizeWord(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw
    .trim()
    .replace(/[，。！？、；：,.!?;:"'「」『』（）()【】[\]\s·•~～—–-]+/g, '')
    .toLowerCase()
}

function clampOption(val: number | undefined, allowed: readonly number[], fallback: number): number {
  if (typeof val === 'number' && allowed.includes(val)) return val
  return fallback
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)) % (i + 1)
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

export class WordChainEngine {
  readonly inputMode: 0 | 1
  readonly theme: 0 | 1 | 2
  readonly turnSeconds: number
  readonly totalRounds: number
  readonly isSoloHost: boolean

  private readonly rng: () => number
  private readonly roster: RosterPlayer[]
  private readonly stateById = new Map<string, PlayerState>()
  private readonly pool: CategoryItem[]
  private deck: CategoryItem[] = []
  private deckCursor = 0

  phase: WordChainPhase = 'playing'
  round = 1
  category: CategoryItem
  remainingSec: number
  timerExpired = false
  streak = 0
  maxStreak = 0
  topicsPlayed = 1
  totalWordCount = 0
  roundWords: WordEntry[] = []
  lastEvent: WordChainEvent | null = null

  private currentIdx = 0
  /** 收尾中：只讓次數較少的人補棒，補齊就結算 */
  closing = false
  /** 距離整局強制結算的秒數，由遊戲主迴圈更新 */
  timeLeft = Infinity
  private wordSeq = 0
  private eventSeq = 0
  private usedNormalized = new Set<string>()

  constructor(
    players: readonly RosterPlayer[],
    options: WordChainOptions = {},
    rng: () => number = Math.random,
  ) {
    this.rng = rng
    this.inputMode = options.inputMode === 1 ? 1 : DEFAULT_INPUT_MODE
    this.theme = options.theme === 0 || options.theme === 1 || options.theme === 2 ? options.theme : DEFAULT_THEME
    this.turnSeconds = clampOption(options.turnSeconds, VALID_TURN_SECONDS, DEFAULT_TURN_SECONDS)
    this.totalRounds = clampOption(options.rounds, VALID_ROUNDS, DEFAULT_ROUNDS)

    this.roster = players.length > 0 ? players.map((p) => ({ ...p })) : [{ ...FALLBACK_SOLO_PLAYER }]
    this.isSoloHost = this.roster.length <= 1

    for (const p of this.roster) {
      this.stateById.set(p.id, {
        player: p,
        score: 0,
        passes: 0,
        misses: 0,
        turns: 0,
        streak: 0,
        maxStreak: 0,
        online: true,
        lastError: '',
      })
    }

    const bank = getCategoryBank()
    this.pool = this.theme === 0
      ? bank.general
      : this.theme === 1
        ? bank.christmas
        : [...bank.general, ...bank.christmas]

    this.deck = shuffleWithRng(this.pool, this.rng)
    this.category = this.drawNextCategory()
    this.remainingSec = this.turnSeconds
    // 先手由本局亂數決定，不固定名單首位
    this.currentIdx = options.first ?? Math.floor(this.rng() * this.roster.length) % this.roster.length
    this.pushEvent('start', `第 1 輪主題：${this.category.title}`)
  }

  get currentPlayerId(): string {
    return this.roster[this.currentIdx]?.id ?? ''
  }

  getCurrentPlayer(): RosterPlayer {
    return this.roster[this.currentIdx] ?? this.roster[0]
  }

  getPlayerStats(playerId: string): { score: number; passes: number; misses: number; streak: number; maxStreak: number; online: boolean } {
    const s = this.stateById.get(playerId)
    if (!s) return { score: 0, passes: 0, misses: 0, streak: 0, maxStreak: 0, online: false }
    return {
      score: s.score,
      passes: s.passes,
      misses: s.misses,
      streak: s.streak,
      maxStreak: s.maxStreak,
      online: s.online,
    }
  }

  private drawNextCategory(excludeId?: string): CategoryItem {
    if (this.pool.length === 0) {
      return { id: 'fallback', group: '自由發揮', icon: '🔗', title: '自由詞語接龍', hint: '說出不重複詞彙' }
    }
    if (this.pool.length === 1) return this.pool[0]

    for (let tries = 0; tries < this.pool.length + 2; tries++) {
      if (this.deckCursor >= this.deck.length) {
        this.deck = shuffleWithRng(this.pool, this.rng)
        this.deckCursor = 0
      }
      const next = this.deck[this.deckCursor++]
      if (!excludeId || next.id !== excludeId) return next
    }
    return this.pool[0]
  }

  private pushEvent(kind: WordChainEvent['kind'], text: string, extra?: { playerId?: string; playerName?: string; word?: string }) {
    this.eventSeq += 1
    this.lastEvent = {
      seq: this.eventSeq,
      kind,
      text,
      ...extra,
    }
  }

  private clearAllErrors() {
    for (const s of this.stateById.values()) {
      s.lastError = ''
    }
  }

  /** 出棒次數：成功與失誤都算一次 */
  turnsOf(playerId: string): number {
    return this.stateById.get(playerId)?.turns ?? 0
  }

  private rotation(): TurnRotation {
    return {
      ids: this.roster.map((p) => p.id),
      turnsOf: (id) => this.turnsOf(id),
      isOnline: (id) => this.stateById.get(id)?.online === true,
      from: this.currentPlayerId,
      closing: this.closing,
      timeLeft: this.timeLeft,
      turnSec: this.turnSeconds,
    }
  }

  /** 換下一位並重置倒數；次數已補齊且該收尾時直接結算。回傳是否已結束 */
  private moveOn(): boolean {
    this.timerExpired = false
    this.remainingSec = this.turnSeconds
    this.clearAllErrors()
    if (this.isSoloHost) return false
    if (!this.anyOnline()) {
      this.currentIdx = (this.currentIdx + 1) % this.roster.length
      return false
    }
    const next = nextTurn(this.rotation())
    this.closing = next.closing
    if (next.id === null) {
      this.phase = 'finished'
      this.remainingSec = 0
      return true
    }
    this.currentIdx = this.roster.findIndex((p) => p.id === next.id)
    return false
  }

  /** 收尾時的共用訊息；還沒進入收尾回傳空字串 */
  private closingText(): string {
    if (this.phase === 'finished') return '每人出棒次數相同，進入結算！'
    return this.closing ? `補齊最後一圈，換 ${this.getCurrentPlayer().name}` : ''
  }

  /** 主持人按結算：還有人少一次就先補齊；補齊途中再按一次立即結束。回傳是否已結束 */
  requestFinish(): boolean {
    if (this.phase === 'finished') return true
    if (this.isSoloHost || this.closing || !turnsUneven(this.rotation())) {
      this.forceFinish()
      return true
    }
    this.closing = true
    const current = this.stateById.get(this.currentPlayerId)!
    const most = Math.max(...[...this.stateById.values()].map((s) => s.turns))
    if (!current.online || current.turns >= most) this.moveOn()
    this.pushEvent('pass', `主持人收尾・${this.closingText()}`)
    return false
  }

  private anyOnline(): boolean {
    for (const s of this.stateById.values()) {
      if (s.online) return true
    }
    return false
  }

  private applyPassSuccess(actorState: PlayerState, rawWord: string, hostAssisted: boolean): ActionResult {
    actorState.score += PASS_SCORE
    actorState.passes += 1
    actorState.turns += 1
    actorState.streak += 1
    if (actorState.streak > actorState.maxStreak) actorState.maxStreak = actorState.streak
    actorState.lastError = ''

    this.streak += 1
    if (this.streak > this.maxStreak) this.maxStreak = this.streak
    this.totalWordCount += 1

    const displayText = rawWord.trim()
    const normalized = normalizeWord(displayText)
    if (normalized) this.usedNormalized.add(normalized)

    this.wordSeq += 1
    const entry: WordEntry = {
      id: this.wordSeq,
      text: displayText || `接詞 #${this.totalWordCount}`,
      normalized: normalized || `__oral_${this.wordSeq}`,
      playerId: actorState.player.id,
      playerName: actorState.player.name,
      emoji: actorState.player.emoji,
      hex: actorState.player.hex,
      round: this.round,
      turnIndex: this.roundWords.length + 1,
      hostAssisted: hostAssisted || undefined,
    }
    this.roundWords.push(entry)
    // 泡泡牆最多保留最近 48 個（usedNormalized 保留全部以嚴格防重複）
    if (this.roundWords.length > 48) {
      this.roundWords.shift()
    }

    const finished = this.moveOn()
    if (this.closing) {
      this.pushEvent(finished ? 'finish' : 'pass', `${actorState.player.name} 接詞成功 +${PASS_SCORE}！${this.closingText()}`, {
        playerId: actorState.player.id,
        playerName: actorState.player.name,
        word: displayText || undefined,
      })
      return { ok: true, entry, finished }
    }

    const nextPlayer = this.getCurrentPlayer()
    const eventText = this.isSoloHost
      ? `${actorState.player.name} 接詞成功 +${PASS_SCORE}！已連勝 ${this.streak} 棒`
      : displayText
        ? `${actorState.player.name} 接出「${displayText}」+${PASS_SCORE}！換 ${nextPlayer.name}`
        : `${actorState.player.name} 接詞成功 +${PASS_SCORE}！換 ${nextPlayer.name}`

    this.pushEvent('pass', eventText, {
      playerId: actorState.player.id,
      playerName: actorState.player.name,
      word: displayText || undefined,
    })

    return { ok: true, entry }
  }

  /** 玩家手機口頭交棒（僅限 inputMode === 0 且輪到自己） */
  submitPass(playerId: string): ActionResult {
    if (this.phase === 'finished') return { ok: false, reason: 'finished', message: '本局已結束' }
    if (this.inputMode !== 0) return { ok: false, reason: 'wrong-mode', message: '目前為打字模式，請輸入詞語送出' }
    const current = this.getCurrentPlayer()
    if (!current || current.id !== playerId) return { ok: false, reason: 'not-turn', message: '還沒輪到你哦' }
    const state = this.stateById.get(playerId)
    if (!state) return { ok: false, reason: 'no-player', message: '找不到玩家' }
    return this.applyPassSuccess(state, '', false)
  }

  /** 玩家手機打字送出詞語（僅限 inputMode === 1，自動檢查非空、長度與不重複） */
  submitWord(playerId: string, rawText: unknown): ActionResult {
    if (this.phase === 'finished') return { ok: false, reason: 'finished', message: '本局已結束' }
    if (this.inputMode !== 1) return { ok: false, reason: 'wrong-mode', message: '目前為口頭模式，喊出後按按鈕交棒即可' }
    const current = this.getCurrentPlayer()
    if (!current || current.id !== playerId) return { ok: false, reason: 'not-turn', message: '還沒輪到你哦' }
    const state = this.stateById.get(playerId)
    if (!state) return { ok: false, reason: 'no-player', message: '找不到玩家' }

    const cleaned = typeof rawText === 'string' ? rawText.trim() : ''
    const normalized = normalizeWord(cleaned)
    if (!normalized) {
      const msg = '請先輸入一個有效的詞語！'
      state.lastError = msg
      return { ok: false, reason: 'empty', message: msg }
    }
    if ([...cleaned].length > MAX_WORD_LEN) {
      const msg = `詞語請控制在 ${MAX_WORD_LEN} 字以內！`
      state.lastError = msg
      return { ok: false, reason: 'too-long', message: msg }
    }
    if (this.usedNormalized.has(normalized)) {
      const msg = `「${cleaned}」本輪已經接過了！換一個詞！`
      state.lastError = msg
      return { ok: false, reason: 'duplicate', message: msg }
    }
    return this.applyPassSuccess(state, cleaned, false)
  }

  /** 大螢幕主持按鈕：接詞成功・下一位（+20 分、重置倒數、換下一位） */
  hostPass(wordLabel?: string): ActionResult {
    if (this.phase === 'finished') return { ok: false, reason: 'finished', message: '本局已結束' }
    const current = this.getCurrentPlayer()
    const state = this.stateById.get(current.id)
    if (!state) return { ok: false, reason: 'no-player', message: '找不到玩家' }
    const label = typeof wordLabel === 'string' ? wordLabel.trim() : ''
    return this.applyPassSuccess(state, label, true)
  }

  /** 大螢幕主持按鈕：換主題並清空本輪已說詞彙 */
  hostSkipTopic(): ActionResult {
    if (this.phase === 'finished') return { ok: false, reason: 'finished', message: '本局已結束' }
    const prevId = this.category.id
    this.category = this.drawNextCategory(prevId)
    this.topicsPlayed += 1
    this.roundWords = []
    this.usedNormalized.clear()
    // 重新倒數不能讓後面的人補不完
    this.remainingSec = this.isSoloHost
      ? this.turnSeconds
      : Math.min(this.turnSeconds, Math.max(this.remainingSec, turnBudget(this.rotation(), this.currentPlayerId)))
    this.timerExpired = false
    this.clearAllErrors()
    this.pushEvent('skip', `換新主題：${this.category.title}（已清空本輪詞語）`)
    return { ok: true }
  }

  /** 大螢幕主持按鈕／多人逾時：記當前玩家 1 次失誤並進入下一輪（達總輪數則結算） */
  hostMiss(reason: 'miss' | 'timeout' = 'miss'): ActionResult {
    if (this.phase === 'finished') return { ok: false, reason: 'finished', message: '本局已結束' }
    const current = this.getCurrentPlayer()
    const state = this.stateById.get(current.id)
    if (state) {
      state.misses += 1
      state.turns += 1
      state.streak = 0
      state.lastError = ''
    }
    this.streak = 0

    const prefix = reason === 'timeout' ? `⏰ ${current.name} 逾時` : `失誤！${current.name}`
    const who = { playerId: current.id, playerName: current.name }

    if (this.isSoloHost && this.round >= this.totalRounds) {
      this.phase = 'finished'
      this.timerExpired = false
      this.remainingSec = 0
      this.clearAllErrors()
      this.pushEvent('finish', `${prefix}・全部 ${this.totalRounds} 輪結束，進入結算！`, who)
      return { ok: true, finished: true, roundChanged: false }
    }
    // 最後一輪失誤後開始收尾，不讓先手多一次得分機會
    if (this.round >= this.totalRounds) this.closing = true
    // 接著上一棒輪下去；若每輪另選起始玩家，有人會多輪到好幾次
    const finished = this.moveOn()
    if (this.closing) {
      this.pushEvent(finished ? 'finish' : reason, `${prefix}・${this.closingText()}`, who)
      return { ok: true, finished, roundChanged: false }
    }

    this.round += 1
    this.topicsPlayed += 1
    this.category = this.drawNextCategory(this.category.id)
    this.roundWords = []
    this.usedNormalized.clear()
    this.pushEvent(reason, `${prefix}記 1 次失誤！進入第 ${this.round} 輪：${this.category.title}`, who)
    return { ok: true, finished: false, roundChanged: true }
  }

  /** 隨時主動結算 */
  forceFinish(): void {
    if (this.phase === 'finished') return
    this.phase = 'finished'
    this.timerExpired = false
    this.clearAllErrors()
    this.pushEvent('finish', '主持人結束本局，揭曉總排行！')
  }

  /** 遊戲主迴圈推進倒數；1 人單機主持模式歸零只亮提醒絕不卡死或自動結束 */
  tick(dt: number): TickEvent {
    if (this.phase !== 'playing' || dt <= 0) return 'none'
    if (!this.isSoloHost && !this.anyOnline()) return 'none'
    if (this.timerExpired) return 'none'

    this.remainingSec = Math.max(0, this.remainingSec - dt)
    if (this.remainingSec > 0) return 'none'

    if (this.isSoloHost) {
      this.timerExpired = true
      this.pushEvent('timeout', '⏰ 時間到！請主持人按下「接詞成功」或「逾時記失誤」繼續')
      return 'timeout-hold'
    }

    const res = this.hostMiss('timeout')
    return res.finished ? 'finished' : 'timeout-miss'
  }

  /** 玩家斷線／重連處理 */
  setOnline(playerId: string, online: boolean): boolean {
    const state = this.stateById.get(playerId)
    if (!state || state.online === online) return false
    state.online = online
    // 輪到的人離線就換人；全員離線後有人回來，也不停在離線的人身上
    const current = this.getCurrentPlayer()
    if (this.phase === 'playing' && !this.isSoloHost && !this.stateById.get(current.id)?.online && this.anyOnline()) {
      const finished = this.moveOn()
      this.pushEvent(finished ? 'finish' : 'disconnect', `${current.name} 暫時離線，${this.closingText() || `輪到 ${this.getCurrentPlayer().name}`}`)
      return true
    }
    return false
  }

  getStandings(): WordChainStanding[] {
    const currentId = this.currentPlayerId
    const sorted = [...this.stateById.values()].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (b.passes !== a.passes) return b.passes - a.passes
      if (a.misses !== b.misses) return a.misses - b.misses
      return b.maxStreak - a.maxStreak
    })
    const ranks = tiedRanks(sorted.map((s) => s.score))
    return sorted.map((s, idx) => ({
      rank: ranks[idx],
      id: s.player.id,
      name: s.player.name,
      emoji: s.player.emoji,
      hex: s.player.hex,
      score: s.score,
      passes: s.passes,
      misses: s.misses,
      maxStreak: s.maxStreak,
      online: s.online,
      isCurrent: this.phase === 'playing' && s.player.id === currentId,
    }))
  }

  publicSnapshot(): WordChainPublicSnapshot {
    const current = this.getCurrentPlayer()
    return {
      phase: this.phase,
      isSoloHost: this.isSoloHost,
      inputMode: this.inputMode,
      theme: this.theme,
      round: this.round,
      totalRounds: this.totalRounds,
      turnSeconds: this.turnSeconds,
      remainingSec: Math.round(this.remainingSec * 10) / 10,
      timerExpired: this.timerExpired,
      closing: this.closing,
      category: this.category,
      currentPlayerId: current.id,
      currentPlayerName: current.name,
      currentPlayerEmoji: current.emoji,
      currentPlayerHex: current.hex,
      streak: this.streak,
      maxStreak: this.maxStreak,
      topicsPlayed: this.topicsPlayed,
      roundWords: [...this.roundWords],
      totalWordCount: this.totalWordCount,
      lastEvent: this.lastEvent ? { ...this.lastEvent } : null,
      standings: this.getStandings(),
    }
  }

  playerView(playerId: string): WordChainPlayerView {
    const current = this.getCurrentPlayer()
    const mine = this.stateById.get(playerId)
    return {
      phase: this.phase,
      isSoloHost: this.isSoloHost,
      inputMode: this.inputMode,
      theme: this.theme,
      round: this.round,
      totalRounds: this.totalRounds,
      turnSeconds: this.turnSeconds,
      remainingSec: Math.round(this.remainingSec * 10) / 10,
      timerExpired: this.timerExpired,
      closing: this.closing,
      category: this.category,
      currentPlayerId: current.id,
      currentPlayerName: current.name,
      currentPlayerEmoji: current.emoji,
      currentPlayerHex: current.hex,
      isMyTurn: this.phase === 'playing' && current.id === playerId,
      streak: this.streak,
      maxStreak: this.maxStreak,
      roundWordCount: this.roundWords.length,
      totalWordCount: this.totalWordCount,
      recentWords: this.roundWords.slice(-24).reverse(),
      myScore: mine?.score ?? 0,
      myPasses: mine?.passes ?? 0,
      myMisses: mine?.misses ?? 0,
      lastError: mine?.lastError ?? '',
      lastEvent: this.lastEvent ? { ...this.lastEvent } : null,
      standings: this.getStandings(),
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.roster) {
      const s = this.stateById.get(p.id)
      const score = s?.score ?? 0
      const passes = s?.passes ?? 0
      const misses = s?.misses ?? 0
      const maxStreak = s?.maxStreak ?? 0
      scores[p.id] = score
      details[p.id] = this.isSoloHost
        ? `接詞 ${passes} 棒・失誤 ${misses} 次・最高連勝 ${maxStreak}・共 ${this.topicsPlayed} 主題`
        : `出棒 ${s?.turns ?? 0} 次・接詞 ${passes} 次・失誤 ${misses} 次・最高連勝 ${maxStreak}`
    }
    return { scores, details }
  }
}
