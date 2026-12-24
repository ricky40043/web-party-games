import type { RosterPlayer } from '@/sdk/types'
import topicsJson from './topics.json'

export type RhythmChainPhase = 'playing' | 'finished'

export interface RhythmTopicItem {
  pack: string
  icon: string
  text: string
}

export interface RhythmChainOptions {
  /** 每分鐘節拍數（80 / 100 / 120 / 140） */
  bpm?: number
  /** 每位玩家作答拍數（4 / 6 / 8） */
  answerBeats?: number
  /** 0=現場口頭／單機大螢幕主持按過關，1=手機打字送出 */
  inputMode?: number
}

export interface ChainWordEntry {
  id: number
  topicText: string
  text: string
  playerId: string
  playerName: string
  emoji: string
  hex: string
  beat: number
  combo: number
  hostAssisted?: boolean
}

export interface ChainEventBanner {
  id: number
  kind: 'pass' | 'miss' | 'skip'
  text: string
  playerId?: string
  playerName?: string
  playerEmoji?: string
  hostAssisted?: boolean
}

export interface ChainStanding {
  rank: number
  id: string
  name: string
  emoji: string
  hex: string
  score: number
  passes: number
  misses: number
  combo: number
  bestCombo: number
  online: boolean
  isActive: boolean
}

export interface RhythmChainPlayerView {
  phase: RhythmChainPhase
  isSolo: boolean
  bpm: number
  answerBeats: number
  inputMode: 0 | 1
  topic: RhythmTopicItem
  topicIndex: number
  currentBeat: number
  remainingBeats: number
  beatSeq: number
  activePlayerId: string
  activePlayerName: string
  activePlayerEmoji: string
  activePlayerHex: string
  isMyTurn: boolean
  turnSeq: number
  chainCount: number
  topicChainCount: number
  combo: number
  bestCombo: number
  totalMisses: number
  myScore: number
  myPasses: number
  myMisses: number
  recentWords: string[]
  lastError: string
  lastEvent: ChainEventBanner | null
  standings: ChainStanding[]
}

export interface RhythmChainPublicSnapshot {
  phase: RhythmChainPhase
  isSolo: boolean
  bpm: number
  answerBeats: number
  inputMode: 0 | 1
  topic: RhythmTopicItem
  topicIndex: number
  currentBeat: number
  remainingBeats: number
  beatSeq: number
  activePlayerId: string
  activePlayerName: string
  activePlayerEmoji: string
  activePlayerHex: string
  turnSeq: number
  chainCount: number
  topicChainCount: number
  combo: number
  bestCombo: number
  totalMisses: number
  words: ChainWordEntry[]
  topicWords: ChainWordEntry[]
  lastEvent: ChainEventBanner | null
  standings: ChainStanding[]
}

export interface ActionResult {
  ok: boolean
  reason?: 'not-playing' | 'not-active' | 'wrong-mode' | 'empty' | 'too-long' | 'duplicate'
  message?: string
  entry?: ChainWordEntry
}

export interface TickOutcome {
  advancedBeat: boolean
  isDownbeat: boolean
  isLastBeat: boolean
  timedOut: boolean
  missedPlayerId?: string
  missedPlayerName?: string
  currentBeat: number
}

export const PASS_SCORE = 100
export const MAX_WORD_LEN = 24
export const DEFAULT_BPM = 100
export const DEFAULT_ANSWER_BEATS = 4
/** 多人模式最後一拍後的微幅網路與反應寬限秒數（避免踩拍送出卻判定掉拍） */
export const TURN_GRACE_SEC = 0.25

const ALLOWED_BPMS = new Set([80, 100, 120, 140])
const ALLOWED_BEATS = new Set([4, 6, 8])

const RAW_TOPICS = topicsJson as {
  classic: RhythmTopicItem[]
  christmas: RhythmTopicItem[]
}

interface PlayerStats {
  score: number
  passes: number
  misses: number
  combo: number
  bestCombo: number
  online: boolean
}

/** 取得完整題庫（回傳複本，包含經典 30 題與聖誕 12 題） */
export function getTopicBank(): { classic: RhythmTopicItem[]; christmas: RhythmTopicItem[] } {
  return {
    classic: [...RAW_TOPICS.classic],
    christmas: [...RAW_TOPICS.christmas],
  }
}

/** 取得合併去重後的出題池（保留原始經典順序與不重複聖誕主題） */
export function getMergedTopics(): RhythmTopicItem[] {
  const seen = new Set<string>()
  const merged: RhythmTopicItem[] = []
  for (const item of [...RAW_TOPICS.classic, ...RAW_TOPICS.christmas]) {
    const key = normalizeWord(item.text)
    if (!key || seen.has(key)) continue
    seen.add(key)
    merged.push(item)
  }
  return merged
}

/** 正規化文字以進行防重複比對 */
export function normalizeWord(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，。！？、；：,.!?;:"'「」『』（）()~～·・\-—_]+/g, '')
}

function clampBpm(raw: unknown): number {
  const n = Number(raw)
  if (ALLOWED_BPMS.has(n)) return n
  if (Number.isFinite(n) && n >= 40 && n <= 200) return Math.round(n)
  return DEFAULT_BPM
}

function clampAnswerBeats(raw: unknown): number {
  const n = Number(raw)
  if (ALLOWED_BEATS.has(n)) return n
  if (Number.isInteger(n) && n >= 2 && n <= 16) return n
  return DEFAULT_ANSWER_BEATS
}

function shuffleTopics(items: RhythmTopicItem[], rng: () => number): RhythmTopicItem[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const r = Math.max(0, Math.min(0.999999, rng()))
    const j = Math.floor(r * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

export class RhythmWordChainEngine {
  readonly players: RosterPlayer[]
  readonly isSolo: boolean
  readonly bpm: number
  readonly answerBeats: number
  readonly beatIntervalSec: number
  readonly inputMode: 0 | 1
  private readonly rng: () => number
  private readonly stats = new Map<string, PlayerStats>()
  private readonly topicPool: RhythmTopicItem[]
  private deck: RhythmTopicItem[] = []
  private topicWordSet = new Set<string>()
  private beatAccSec = 0
  private waitingGrace = false
  private graceAccSec = 0
  private nextEntryId = 1
  private nextEventId = 1

  phase: RhythmChainPhase = 'playing'
  topic: RhythmTopicItem = { pack: '經典題庫', icon: '🍢', text: '夜市小吃' }
  topicIndex = 1
  currentBeat = 1
  beatSeq = 1
  activePlayerId = ''
  turnSeq = 1
  chainCount = 0
  topicChainCount = 0
  combo = 0
  bestCombo = 0
  totalMisses = 0
  words: ChainWordEntry[] = []
  topicWords: ChainWordEntry[] = []
  lastError = ''
  lastEvent: ChainEventBanner | null = null

  constructor(
    players: RosterPlayer[],
    options: RhythmChainOptions = {},
    rng: () => number = Math.random,
  ) {
    this.players = [...players]
    this.isSolo = this.players.length <= 1
    this.bpm = clampBpm(options.bpm)
    this.answerBeats = clampAnswerBeats(options.answerBeats)
    this.beatIntervalSec = 60 / this.bpm
    this.inputMode = options.inputMode === 1 ? 1 : 0
    this.rng = rng
    this.topicPool = getMergedTopics()

    for (const p of this.players) {
      this.stats.set(p.id, {
        score: 0,
        passes: 0,
        misses: 0,
        combo: 0,
        bestCombo: 0,
        online: true,
      })
    }

    this.activePlayerId = this.players[0]?.id ?? ''
    this.topic = this.drawNextTopic()
  }

  private drawNextTopic(): RhythmTopicItem {
    if (this.topicPool.length === 0) {
      return { pack: '預設題庫', icon: '🥁', text: '生活常見物品' }
    }
    if (this.deck.length === 0) {
      this.deck = shuffleTopics(this.topicPool, this.rng)
      if (this.deck.length > 1 && this.deck[0].text === this.topic.text) {
        const swap = this.deck.shift()!
        this.deck.push(swap)
      }
    }
    return this.deck.shift()!
  }

  private resetBeatCycle() {
    this.currentBeat = 1
    this.beatAccSec = 0
    this.waitingGrace = false
    this.graceAccSec = 0
    this.beatSeq += 1
  }

  private nextActivePlayerId(fromId: string): string {
    if (this.players.length === 0) return ''
    if (this.isSolo) return this.players[0].id
    const startIdx = Math.max(0, this.players.findIndex((p) => p.id === fromId))
    for (let step = 1; step <= this.players.length; step++) {
      const candidate = this.players[(startIdx + step) % this.players.length]
      if (this.stats.get(candidate.id)?.online !== false) return candidate.id
    }
    return this.players[(startIdx + 1) % this.players.length].id
  }

  private activePlayer(): RosterPlayer | undefined {
    return this.players.find((p) => p.id === this.activePlayerId)
  }

  getPlayerStats(playerId: string): PlayerStats {
    return this.stats.get(playerId) ?? {
      score: 0,
      passes: 0,
      misses: 0,
      combo: 0,
      bestCombo: 0,
      online: false,
    }
  }

  private recordPass(
    playerId: string,
    opts: { wordText?: string; normalized?: string; hostAssisted?: boolean } = {},
  ): ChainWordEntry {
    const player = this.players.find((p) => p.id === playerId)
    const pName = player?.name ?? '現場玩家'
    const pEmoji = player?.emoji ?? '🥁'
    const pHex = player?.hex ?? '#ff8a1f'
    const st = this.stats.get(playerId)

    this.combo += 1
    if (this.combo > this.bestCombo) this.bestCombo = this.combo
    this.chainCount += 1
    this.topicChainCount += 1

    if (st) {
      st.score += PASS_SCORE
      st.passes += 1
      st.combo += 1
      if (st.combo > st.bestCombo) st.bestCombo = st.combo
    }

    const displayText = opts.wordText
      ? opts.wordText
      : opts.hostAssisted
        ? `過關 #${this.topicChainCount}`
        : `接龍 #${this.topicChainCount}`

    if (opts.normalized) {
      this.topicWordSet.add(opts.normalized)
    }

    const entry: ChainWordEntry = {
      id: this.nextEntryId++,
      topicText: this.topic.text,
      text: displayText,
      playerId,
      playerName: pName,
      emoji: pEmoji,
      hex: pHex,
      beat: this.currentBeat,
      combo: this.combo,
      hostAssisted: opts.hostAssisted,
    }

    this.words.push(entry)
    if (this.words.length > 48) {
      this.words = this.words.slice(-48)
    }
    this.topicWords.push(entry)
    if (this.topicWords.length > 36) {
      this.topicWords = this.topicWords.slice(-36)
    }

    this.lastEvent = {
      id: this.nextEventId++,
      kind: 'pass',
      text: opts.wordText
        ? `${pName}：「${opts.wordText}」+${PASS_SCORE}`
        : `${pName} 過關 +${PASS_SCORE}（連擊 ×${this.combo}）`,
      playerId,
      playerName: pName,
      playerEmoji: pEmoji,
      hostAssisted: opts.hostAssisted,
    }
    this.lastError = ''
    this.activePlayerId = this.nextActivePlayerId(playerId)
    this.turnSeq += 1
    this.resetBeatCycle()
    return entry
  }

  private recordMiss(playerId: string, opts: { hostAssisted?: boolean; timedOut?: boolean } = {}) {
    const player = this.players.find((p) => p.id === playerId)
    const pName = player?.name ?? '現場玩家'
    const pEmoji = player?.emoji ?? '🥁'
    const st = this.stats.get(playerId)

    this.combo = 0
    this.totalMisses += 1
    if (st) {
      st.misses += 1
      st.combo = 0
    }

    this.lastEvent = {
      id: this.nextEventId++,
      kind: 'miss',
      text: opts.timedOut
        ? `${pName} 超過 ${this.answerBeats} 拍！掉拍記失誤`
        : `${pName} 掉拍記失誤（連擊歸零）`,
      playerId,
      playerName: pName,
      playerEmoji: pEmoji,
      hostAssisted: opts.hostAssisted,
    }
    this.lastError = ''
    this.activePlayerId = this.nextActivePlayerId(playerId)
    this.turnSeq += 1
    this.resetBeatCycle()
  }

  /** 手機端：現場口頭模式下由輪到的玩家按下過關下一棒 */
  submitPass(playerId: string): ActionResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '遊戲已結束' }
    if (this.inputMode !== 0) return { ok: false, reason: 'wrong-mode', message: '本局為手機打字模式，請輸入接龍詞送出' }
    if (!this.isSolo && playerId !== this.activePlayerId) {
      return { ok: false, reason: 'not-active', message: '還沒輪到你哦，跟著拍點準備！' }
    }
    const targetId = this.isSolo ? (this.activePlayerId || playerId) : playerId
    const entry = this.recordPass(targetId)
    return { ok: true, entry }
  }

  /** 手機端：打字模式下送出不重複接龍詞 */
  submitAnswer(playerId: string, rawText: unknown): ActionResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '遊戲已結束' }
    if (this.inputMode !== 1) return { ok: false, reason: 'wrong-mode', message: '本局為口頭接龍模式，請直接按過關按鈕' }
    if (!this.isSolo && playerId !== this.activePlayerId) {
      return { ok: false, reason: 'not-active', message: '還沒輪到你哦，跟著拍點準備！' }
    }

    const cleaned = typeof rawText === 'string' ? rawText.trim().replace(/\s+/g, ' ') : ''
    const normalized = normalizeWord(cleaned)
    if (!normalized) {
      const message = '請先輸入一個符合主題的詞！'
      this.lastError = message
      return { ok: false, reason: 'empty', message }
    }
    if (cleaned.length > MAX_WORD_LEN) {
      const message = `請保持在 ${MAX_WORD_LEN} 字以內！`
      this.lastError = message
      return { ok: false, reason: 'too-long', message }
    }
    if (this.topicWordSet.has(normalized)) {
      const message = `「${cleaned}」這題已經接過囉！換一個！`
      this.lastError = message
      return { ok: false, reason: 'duplicate', message }
    }

    const targetId = this.isSolo ? (this.activePlayerId || playerId) : playerId
    const entry = this.recordPass(targetId, { wordText: cleaned, normalized })
    return { ok: true, entry }
  }

  /** 大螢幕主持按鈕：🥁 過關下一棒 */
  hostPass(): ActionResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '遊戲已結束' }
    const entry = this.recordPass(this.activePlayerId, { hostAssisted: true })
    return { ok: true, entry }
  }

  /** 大螢幕主持按鈕：🔄 換一題 */
  hostSkipTopic(): ActionResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '遊戲已結束' }
    const next = this.drawNextTopic()
    this.topic = next
    this.topicIndex += 1
    this.topicChainCount = 0
    this.topicWords = []
    this.topicWordSet.clear()
    this.lastError = ''
    this.lastEvent = {
      id: this.nextEventId++,
      kind: 'skip',
      text: `已切換主題：${next.icon} ${next.text}`,
      hostAssisted: true,
    }
    this.resetBeatCycle()
    return { ok: true }
  }

  /** 大螢幕主持按鈕：💥 掉拍記失誤 */
  hostMiss(): ActionResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '遊戲已結束' }
    this.recordMiss(this.activePlayerId, { hostAssisted: true, timedOut: false })
    return { ok: true }
  }

  /** 推進節拍時鐘（秒） */
  tick(dt: number): TickOutcome {
    const none: TickOutcome = {
      advancedBeat: false,
      isDownbeat: false,
      isLastBeat: false,
      timedOut: false,
      currentBeat: this.currentBeat,
    }
    if (!Number.isFinite(dt) || dt <= 0 || this.phase !== 'playing') return none

    if (this.waitingGrace) {
      this.graceAccSec += dt
      if (this.graceAccSec >= TURN_GRACE_SEC) {
        const victim = this.activePlayer()
        this.recordMiss(this.activePlayerId, { timedOut: true })
        return {
          advancedBeat: true,
          isDownbeat: true,
          isLastBeat: false,
          timedOut: true,
          missedPlayerId: victim?.id,
          missedPlayerName: victim?.name,
          currentBeat: this.currentBeat,
        }
      }
      return none
    }

    this.beatAccSec += dt
    if (this.beatAccSec < this.beatIntervalSec) return none

    // 推進單拍（若 dt 過大則消耗一拍並將餘數保留給下一次檢查，上限防爆走）
    this.beatAccSec = Math.min(this.beatAccSec - this.beatIntervalSec, this.beatIntervalSec * 0.99)

    if (this.currentBeat < this.answerBeats) {
      this.currentBeat += 1
      this.beatSeq += 1
      return {
        advancedBeat: true,
        isDownbeat: false,
        isLastBeat: this.currentBeat === this.answerBeats,
        timedOut: false,
        currentBeat: this.currentBeat,
      }
    }

    // 單機模式：絕不自動跳掉拍扣分結束，平滑回到第 1 拍循環打點
    if (this.isSolo) {
      this.currentBeat = 1
      this.beatSeq += 1
      return {
        advancedBeat: true,
        isDownbeat: true,
        isLastBeat: false,
        timedOut: false,
        currentBeat: this.currentBeat,
      }
    }

    // 多人模式：最後一拍結束後進入微幅寬限，逾時則記失誤並推進下一位
    if (TURN_GRACE_SEC > 0) {
      this.waitingGrace = true
      this.graceAccSec = 0
      return none
    }

    const victim = this.activePlayer()
    this.recordMiss(this.activePlayerId, { timedOut: true })
    return {
      advancedBeat: true,
      isDownbeat: true,
      isLastBeat: false,
      timedOut: true,
      missedPlayerId: victim?.id,
      missedPlayerName: victim?.name,
      currentBeat: this.currentBeat,
    }
  }

  setOnline(playerId: string, online: boolean): boolean {
    const st = this.stats.get(playerId)
    if (!st) return false
    st.online = online
    if (!online && this.phase === 'playing' && !this.isSolo && this.activePlayerId === playerId) {
      const next = this.nextActivePlayerId(playerId)
      if (next && next !== playerId) {
        this.activePlayerId = next
        this.lastError = ''
        this.turnSeq += 1
        this.resetBeatCycle()
        return true
      }
    }
    return false
  }

  forceFinish() {
    this.phase = 'finished'
    this.lastError = ''
  }

  getStandings(): ChainStanding[] {
    const rows = this.players.map((p) => {
      const st = this.getPlayerStats(p.id)
      return {
        rank: 1,
        id: p.id,
        name: p.name,
        emoji: p.emoji,
        hex: p.hex,
        score: st.score,
        passes: st.passes,
        misses: st.misses,
        combo: st.combo,
        bestCombo: st.bestCombo,
        online: st.online,
        isActive: this.phase === 'playing' && p.id === this.activePlayerId,
      }
    })
    rows.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (b.bestCombo !== a.bestCombo) return b.bestCombo - a.bestCombo
      if (a.misses !== b.misses) return a.misses - b.misses
      return a.id.localeCompare(b.id)
    })
    for (let i = 0; i < rows.length; i++) {
      if (
        i > 0
        && rows[i].score === rows[i - 1].score
        && rows[i].bestCombo === rows[i - 1].bestCombo
        && rows[i].misses === rows[i - 1].misses
      ) {
        rows[i].rank = rows[i - 1].rank
      } else {
        rows[i].rank = i + 1
      }
    }
    return rows
  }

  playerView(playerId: string): RhythmChainPlayerView {
    const active = this.activePlayer()
    const st = this.getPlayerStats(playerId)
    const isMyTurn = this.phase === 'playing' && (this.isSolo || playerId === this.activePlayerId)
    return {
      phase: this.phase,
      isSolo: this.isSolo,
      bpm: this.bpm,
      answerBeats: this.answerBeats,
      inputMode: this.inputMode,
      topic: this.topic,
      topicIndex: this.topicIndex,
      currentBeat: this.currentBeat,
      remainingBeats: Math.max(1, this.answerBeats - this.currentBeat + 1),
      beatSeq: this.beatSeq,
      activePlayerId: this.activePlayerId,
      activePlayerName: active?.name ?? '現場玩家',
      activePlayerEmoji: active?.emoji ?? '🥁',
      activePlayerHex: active?.hex ?? '#ff8a1f',
      isMyTurn,
      turnSeq: this.turnSeq,
      chainCount: this.chainCount,
      topicChainCount: this.topicChainCount,
      combo: this.combo,
      bestCombo: this.bestCombo,
      totalMisses: this.totalMisses,
      myScore: st.score,
      myPasses: st.passes,
      myMisses: st.misses,
      recentWords: this.topicWords.slice(-8).reverse().map((w) => w.text),
      lastError: isMyTurn ? this.lastError : '',
      lastEvent: this.lastEvent ? { ...this.lastEvent } : null,
      standings: this.getStandings(),
    }
  }

  publicSnapshot(): RhythmChainPublicSnapshot {
    const active = this.activePlayer()
    return {
      phase: this.phase,
      isSolo: this.isSolo,
      bpm: this.bpm,
      answerBeats: this.answerBeats,
      inputMode: this.inputMode,
      topic: this.topic,
      topicIndex: this.topicIndex,
      currentBeat: this.currentBeat,
      remainingBeats: Math.max(1, this.answerBeats - this.currentBeat + 1),
      beatSeq: this.beatSeq,
      activePlayerId: this.activePlayerId,
      activePlayerName: active?.name ?? '現場玩家',
      activePlayerEmoji: active?.emoji ?? '🥁',
      activePlayerHex: active?.hex ?? '#ff8a1f',
      turnSeq: this.turnSeq,
      chainCount: this.chainCount,
      topicChainCount: this.topicChainCount,
      combo: this.combo,
      bestCombo: this.bestCombo,
      totalMisses: this.totalMisses,
      words: [...this.words],
      topicWords: [...this.topicWords],
      lastEvent: this.lastEvent ? { ...this.lastEvent } : null,
      standings: this.getStandings(),
    }
  }

  getResult(): { scores: Record<string, number>; details: Record<string, string> } {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.players) {
      const st = this.getPlayerStats(p.id)
      scores[p.id] = st.score
      details[p.id] = `接龍 ${st.passes} 次・最佳連擊 ×${st.bestCombo}・失誤 ${st.misses} 次`
    }
    return { scores, details }
  }
}
