import type { RosterPlayer } from '@/sdk/types'
import combosJson from './combos.json'

export const BOPOMOFO_INITIALS = [
  'ㄅ', 'ㄆ', 'ㄇ', 'ㄈ',
  'ㄉ', 'ㄊ', 'ㄋ', 'ㄌ',
  'ㄍ', 'ㄎ', 'ㄏ',
  'ㄐ', 'ㄑ', 'ㄒ',
  'ㄓ', 'ㄔ', 'ㄕ', 'ㄖ',
  'ㄗ', 'ㄘ', 'ㄙ',
] as const

export const POINTS_CORRECT = 100
export const REVEAL_HOLD_SEC = 2.4
export const MAX_WORD_LEN = 12
export const DEFAULT_LETTER_COUNT = 2
export const DEFAULT_ROUND_SECONDS = 15
export const DEFAULT_ROUNDS = 8

export type BopomofoMode = 0 | 1
export type LetterCount = 2 | 3 | 4 | 5
export type BopomofoPhase = 'playing' | 'reveal' | 'finished'

export interface BopomofoOptions {
  /** 0=現場口頭／單機大螢幕主持，1=手機打字搶答 */
  inputMode?: number
  /** 每題注音聲母個數（2 / 3 / 4 / 5） */
  letterCount?: number
  /** 每題倒數秒數（10 / 15 / 20 / 30） */
  roundSeconds?: number
  /** 總題數（5 / 8 / 10 / 15） */
  rounds?: number
}

export interface ComboEntry {
  initials: string
  symbols: string[]
  hint: string
}

export interface BuzzRecord {
  playerId: string
  playerName: string
  emoji: string
  hex: string
  elapsedSec: number
}

export interface WordWallEntry {
  id: number
  text: string
  normalized: string
  playerId: string
  playerName: string
  emoji: string
  hex: string
  /** pending＝等主持人確認；expired＝來不及確認，不計分 */
  status: 'pending' | 'accepted' | 'rejected' | 'expired'
  reason?: string
  matchedHint?: boolean
  elapsedSec: number
}

export interface RoundSummary {
  round: number
  initials: string
  symbols: string[]
  hint: string
  winnerId: string | null
  winnerName: string
  winnerEmoji: string
  winningWord: string
  reason: 'host-correct' | 'typed' | 'timeout' | 'skipped'
  points: number
  /** 這題結束時還沒確認、因此不計分的答案數 */
  expiredCount: number
}

export interface BopomofoStanding {
  rank: number
  id: string
  name: string
  emoji: string
  hex: string
  score: number
  correctCount: number
  buzzCount: number
  online: boolean
  isBuzzer: boolean
  buzzOrder: number | null
}

/** 傳給手機端玩家的視圖：作答進行中絕不含 hint（參考答案），避免偷看作弊 */
export interface BopomofoPlayerView {
  phase: BopomofoPhase
  inputMode: BopomofoMode
  isSolo: boolean
  round: number
  totalRounds: number
  letterCount: LetterCount
  roundSeconds: number
  remainingSec: number
  symbols: string[]
  initials: string
  hasBuzzed: boolean
  myBuzzOrder: number | null
  activeBuzzerId: string | null
  activeBuzzerName: string
  activeBuzzerEmoji: string
  buzzCount: number
  myScore: number
  myCorrect: number
  myRank: number
  lastError: string
  lastNotice: string
  recentWords: Array<{
    id: number
    text: string
    playerName: string
    emoji: string
    status: WordWallEntry['status']
  }>
  /** 自己正在等主持人確認的答案；order 從 1 起算 */
  myPending: { text: string; order: number } | null
  /** 僅於 reveal / finished 階段公開參考答案 */
  reveal: {
    hint: string
    winnerId: string | null
    winnerName: string
    winnerEmoji: string
    winningWord: string
    wonByMe: boolean
    reason: RoundSummary['reason']
    points: number
    expiredCount: number
  } | null
  /** 前一題非阻塞結果回顧（僅含已結束題目的參考詞） */
  lastSummary: {
    round: number
    initials: string
    hint: string
    winnerName: string
    winningWord: string
    reason: RoundSummary['reason']
  } | null
  standings: BopomofoStanding[]
}

/** 大螢幕公開快照：playing 階段絕不洩漏當題 hint（參考答案） */
export interface BopomofoPublicSnapshot {
  phase: BopomofoPhase
  inputMode: BopomofoMode
  isSolo: boolean
  round: number
  totalRounds: number
  letterCount: LetterCount
  roundSeconds: number
  remainingSec: number
  symbols: string[]
  initials: string
  buzzQueue: BuzzRecord[]
  activeBuzzerId: string | null
  wordWall: WordWallEntry[]
  /** 打字模式待確認的答案，依送出順序；主持人只能處理第一個 */
  pendingAnswers: WordWallEntry[]
  /** 僅於 reveal / finished 階段公開當題 hint */
  currentReveal: RoundSummary | null
  /** 上一題已結束的回顧橫幅 */
  lastSummary: RoundSummary | null
  standings: BopomofoStanding[]
  /** 供大螢幕顯示「已答對/待選玩家」提示 */
  renderVersion: number
}

export interface ActionResult {
  ok: boolean
  reason?:
    | 'not-playing'
    | 'wrong-mode'
    | 'unknown-player'
    | 'already-buzzed'
    | 'empty'
    | 'too-long'
    | 'bad-length'
    | 'not-chinese'
    | 'duplicate'
    | 'no-target'
    | 'no-buzzer'
    | 'pending'
    | 'stale'
  message?: string
  winnerId?: string
  points?: number
  advanced?: boolean
  finished?: boolean
  matchedHint?: boolean
  /** 已收下，等主持人確認 */
  pending?: boolean
}

export type TickEvent = 'none' | 'typed' | 'timeout' | 'next-round' | 'finished'

interface PlayerStats {
  score: number
  correctCount: number
  buzzCount: number
  online: boolean
  lastError: string
  lastNotice: string
}

const RAW_COMBOS = combosJson as unknown as Record<string, Array<[string, string]>>

const VALID_LETTER_COUNTS = new Set([2, 3, 4, 5])
const VALID_ROUND_SECONDS = new Set([10, 15, 20, 30])
const VALID_ROUNDS = new Set([5, 8, 10, 15])
const PURE_CJK_RE = /^[\u4e00-\u9fff]+$/

function clampLetterCount(raw?: number): LetterCount {
  const n = Number(raw ?? DEFAULT_LETTER_COUNT)
  if (VALID_LETTER_COUNTS.has(n)) return n as LetterCount
  if (n <= 2) return 2
  if (n === 3) return 3
  if (n === 4) return 4
  return 5
}

function clampRoundSeconds(raw?: number): number {
  const n = Number(raw ?? DEFAULT_ROUND_SECONDS)
  if (VALID_ROUND_SECONDS.has(n)) return n
  if (Number.isFinite(n) && n >= 5 && n <= 60) return Math.round(n)
  return DEFAULT_ROUND_SECONDS
}

function clampRounds(raw?: number): number {
  const n = Number(raw ?? DEFAULT_ROUNDS)
  if (VALID_ROUNDS.has(n)) return n
  if (Number.isInteger(n) && n >= 1 && n <= 30) return n
  return DEFAULT_ROUNDS
}

export function getComboBank(letterCount: LetterCount): ComboEntry[] {
  const rows = RAW_COMBOS[String(letterCount)] ?? RAW_COMBOS['2'] ?? []
  return rows.map(([initials, hint]) => ({
    initials,
    symbols: [...initials],
    hint,
  }))
}

export function modeLabel(mode: BopomofoMode, isSolo: boolean): string {
  if (isSolo && mode === 0) return '單機主持挑戰'
  return mode === 0 ? '口頭搶答判分' : '手機打字搶答'
}

export function normalizeWord(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, '')
    .replace(/[，。！？、；：,.!?;:"'「」『』（）()~～·・\-—_]+/g, '')
}

export function hintList(hint: string): string[] {
  return hint
    .split(/[、,，/]/)
    .map((w) => w.trim())
    .filter(Boolean)
}

export function validateTypedWord(
  rawText: unknown,
  letterCount: number,
  usedWords: ReadonlySet<string>,
): { ok: true; text: string; normalized: string } | { ok: false; reason: ActionResult['reason']; message: string } {
  const text = typeof rawText === 'string' ? rawText.trim() : ''
  const normalized = normalizeWord(text)
  if (!normalized) {
    return { ok: false, reason: 'empty', message: '請先輸入中文詞彙！' }
  }
  if (normalized.length > MAX_WORD_LEN) {
    return { ok: false, reason: 'too-long', message: `字數過長，請輸入 ${letterCount} 個中文字！` }
  }
  if (!PURE_CJK_RE.test(normalized)) {
    return { ok: false, reason: 'not-chinese', message: '請只輸入中文字（不含英數或符號）！' }
  }
  if (normalized.length !== letterCount) {
    return { ok: false, reason: 'bad-length', message: `請輸入剛好 ${letterCount} 個字（目前 ${normalized.length} 字）！` }
  }
  if (usedWords.has(normalized)) {
    return { ok: false, reason: 'duplicate', message: `「${normalized}」已經有人提交過囉，換一個詞！` }
  }
  return { ok: true, text: normalized, normalized }
}

export class BopomofoEngine {
  readonly players: RosterPlayer[]
  readonly inputMode: BopomofoMode
  readonly letterCount: LetterCount
  readonly roundSeconds: number
  readonly totalRounds: number
  readonly isSolo: boolean

  private readonly rng: () => number
  private readonly stats = new Map<string, PlayerStats>()
  private readonly usedCombos = new Set<string>()
  private readonly usedWordsInRound = new Set<string>()
  private readonly usedWordsInGame = new Set<string>()
  private nextWordId = 1

  phase: BopomofoPhase = 'playing'
  round = 1
  remainingSec = DEFAULT_ROUND_SECONDS
  revealRemainingSec = 0
  elapsedInRound = 0
  buzzQueue: BuzzRecord[] = []
  wordWall: WordWallEntry[] = []
  /** 打字模式依送出順序排隊的答案，每人最多一個 */
  private pendingQueue: WordWallEntry[] = []
  currentReveal: RoundSummary | null = null
  lastSummary: RoundSummary | null = null
  selectedPlayerId: string | null = null
  renderVersion = 1

  /** 嚴格私有欄位：當題參考答案在 playing 階段絕不透過公開欄位或快照外洩 */
  #currentCombo: ComboEntry = { initials: 'ㄅㄆ', symbols: ['ㄅ', 'ㄆ'], hint: '' }

  constructor(players: RosterPlayer[], options: BopomofoOptions = {}, rng: () => number = Math.random) {
    this.players = [...players]
    this.inputMode = options.inputMode === 1 ? 1 : 0
    this.letterCount = clampLetterCount(options.letterCount)
    this.roundSeconds = clampRoundSeconds(options.roundSeconds)
    this.totalRounds = clampRounds(options.rounds)
    this.isSolo = this.players.length <= 1
    this.rng = rng

    for (const p of this.players) {
      this.stats.set(p.id, {
        score: 0,
        correctCount: 0,
        buzzCount: 0,
        online: true,
        lastError: '',
        lastNotice: '',
      })
    }
    if (this.isSolo && this.players[0]) {
      this.selectedPlayerId = this.players[0].id
    }

    this.startRound(1)
  }

  private bump() {
    this.renderVersion += 1
  }

  private pickCombo(): ComboEntry {
    const bank = getComboBank(this.letterCount)
    if (bank.length === 0) {
      const syms = BOPOMOFO_INITIALS.slice(0, this.letterCount)
      return { initials: syms.join(''), symbols: [...syms], hint: '' }
    }
    let available = bank.filter((c) => !this.usedCombos.has(c.initials))
    if (available.length === 0) {
      this.usedCombos.clear()
      available = bank.slice()
    }
    if (available.length > 1 && this.#currentCombo.initials) {
      const noImmediateRepeat = available.filter((c) => c.initials !== this.#currentCombo.initials)
      if (noImmediateRepeat.length > 0) available = noImmediateRepeat
    }
    const r = Math.max(0, Math.min(0.999999, this.rng()))
    const picked = available[Math.floor(r * available.length)]
    this.usedCombos.add(picked.initials)
    return picked
  }

  private clearPlayerMessages() {
    for (const st of this.stats.values()) {
      st.lastError = ''
      st.lastNotice = ''
    }
  }

  private startRound(roundNum: number) {
    this.round = roundNum
    this.phase = 'playing'
    this.#currentCombo = this.pickCombo()
    this.remainingSec = this.roundSeconds
    this.revealRemainingSec = 0
    this.elapsedInRound = 0
    this.buzzQueue = []
    this.wordWall = []
    this.pendingQueue = []
    this.currentReveal = null
    this.usedWordsInRound.clear()
    this.clearPlayerMessages()
    this.selectedPlayerId = this.isSolo ? (this.players[0]?.id ?? null) : null
    this.bump()
  }

  /** 僅供測試或結算後讀取當題參考答案；進行中請勿廣播給玩家 */
  getCurrentComboInitials(): string {
    return this.#currentCombo.initials
  }

  /** 取得目前最優先搶答者 */
  getActiveBuzzer(): BuzzRecord | null {
    return this.buzzQueue[0] ?? null
  }

  /** 房主選擇／切換目前預計判分的玩家（多人模式） */
  selectPlayer(playerId: string | null): boolean {
    if (playerId !== null && !this.stats.has(playerId)) return false
    this.selectedPlayerId = playerId
    this.bump()
    return true
  }

  /** 手機端搶答（mode 0） */
  submitBuzz(playerId: string): ActionResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '目前非作答階段' }
    if (this.inputMode !== 0) return { ok: false, reason: 'wrong-mode', message: '本局為手機打字模式，請輸入詞彙送出' }
    const player = this.players.find((p) => p.id === playerId)
    const st = this.stats.get(playerId)
    if (!player || !st) return { ok: false, reason: 'unknown-player', message: '找不到玩家' }
    if (this.buzzQueue.some((b) => b.playerId === playerId)) {
      return { ok: false, reason: 'already-buzzed', message: '你已經按下搶答囉！' }
    }

    const record: BuzzRecord = {
      playerId: player.id,
      playerName: player.name,
      emoji: player.emoji,
      hex: player.hex,
      elapsedSec: Number(this.elapsedInRound.toFixed(2)),
    }
    this.buzzQueue.push(record)
    st.buzzCount += 1
    st.lastError = ''
    st.lastNotice = this.buzzQueue.length === 1
      ? '搶到第一順位！快大聲說出詞彙！'
      : `已排入搶答順位 #${this.buzzQueue.length}`

    // 第一位搶答者自動成為預設選中目標
    if (this.buzzQueue.length === 1) {
      this.selectedPlayerId = player.id
    }
    this.bump()
    return { ok: true, winnerId: player.id }
  }

  /**
   * 手機端送出中文詞彙（mode 1）。答案依送出順序排隊：
   * 輪到時若是參考詞就自動給分，其他詞要主持人按「通過」才給分，先送出的人不會被後面的人插隊。
   */
  submitWord(playerId: string, rawText: unknown): ActionResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing', message: '本題已結束，請等待下一題' }
    if (this.inputMode !== 1) return { ok: false, reason: 'wrong-mode', message: '本局為口頭搶答模式，請按搶答按鈕' }
    const player = this.players.find((p) => p.id === playerId)
    const st = this.stats.get(playerId)
    if (!player || !st) return { ok: false, reason: 'unknown-player', message: '找不到玩家' }

    if (this.pendingQueue.some((w) => w.playerId === playerId)) {
      return { ok: false, reason: 'pending', message: '你的上一個答案還在等主持人確認' }
    }

    const combinedUsed = new Set<string>([...this.usedWordsInRound, ...this.usedWordsInGame])
    const check = validateTypedWord(rawText, this.letterCount, combinedUsed)
    if (!check.ok) {
      const displayRaw = typeof rawText === 'string' ? rawText.trim().slice(0, MAX_WORD_LEN) : ''
      if (displayRaw) {
        this.wordWall.push({
          id: this.nextWordId++,
          text: displayRaw,
          normalized: normalizeWord(displayRaw),
          playerId: player.id,
          playerName: player.name,
          emoji: player.emoji,
          hex: player.hex,
          status: 'rejected',
          reason: check.message,
          elapsedSec: Number(this.elapsedInRound.toFixed(2)),
        })
        if (this.wordWall.length > 24) this.wordWall = this.wordWall.slice(-24)
      }
      st.lastError = check.message
      st.lastNotice = ''
      this.bump()
      return { ok: false, reason: check.reason, message: check.message }
    }

    const matchedHint = hintList(this.#currentCombo.hint).includes(check.normalized)
    this.usedWordsInRound.add(check.normalized)
    const entry: WordWallEntry = {
      id: this.nextWordId++,
      text: check.text,
      normalized: check.normalized,
      playerId: player.id,
      playerName: player.name,
      emoji: player.emoji,
      hex: player.hex,
      status: 'pending',
      matchedHint,
      elapsedSec: Number(this.elapsedInRound.toFixed(2)),
    }
    this.wordWall.push(entry)
    if (this.wordWall.length > 24) this.wordWall = this.wordWall.slice(-24)
    this.pendingQueue.push(entry)
    st.lastError = ''
    st.lastNotice = ''

    if (this.resolveReferenceHead()) {
      return { ok: true, winnerId: player.id, points: POINTS_CORRECT, matchedHint: true, finished: false }
    }
    this.bump()
    return { ok: true, pending: true, finished: false }
  }

  /** 輪到的答案若是參考詞，不必等主持人，直接給分 */
  private resolveReferenceHead(): boolean {
    const head = this.pendingQueue[0]
    if (!head?.matchedHint) return false
    this.awardWord(head)
    return true
  }

  /** 沒有輪到或來不及確認的答案一律不計分；回傳數量 */
  private expirePending(): number {
    const count = this.pendingQueue.length
    for (const w of this.pendingQueue) w.status = 'expired'
    this.pendingQueue = []
    return count
  }

  /** 給分的唯一入口：只由參考詞比對或主持人的「通過」呼叫 */
  private awardWord(entry: WordWallEntry) {
    const st = this.stats.get(entry.playerId)
    this.pendingQueue = this.pendingQueue.filter((w) => w !== entry)
    entry.status = 'accepted'
    this.usedWordsInGame.add(entry.normalized)
    if (st) {
      st.score += POINTS_CORRECT
      st.correctCount += 1
      st.lastError = ''
      st.lastNotice = entry.matchedHint ? '命中參考詞！+100 分' : '主持人判定通過！+100 分'
    }
    const expiredCount = this.expirePending()

    const summary: RoundSummary = {
      round: this.round,
      initials: this.#currentCombo.initials,
      symbols: [...this.#currentCombo.symbols],
      hint: this.#currentCombo.hint,
      winnerId: entry.playerId,
      winnerName: entry.playerName,
      winnerEmoji: entry.emoji,
      winningWord: entry.text,
      reason: 'typed',
      points: POINTS_CORRECT,
      expiredCount,
    }
    this.lastSummary = summary
    this.currentReveal = summary
    this.phase = 'reveal'
    this.revealRemainingSec = REVEAL_HOLD_SEC
    this.bump()
  }

  /**
   * 主持人判定打字答案（只由大螢幕呼叫，玩家的輸入不會走到這裡）。
   * 只能處理排在最前面的那一個；entryId 對不上代表畫面已經換人，忽略這次點擊。
   */
  hostJudge(entryId: number, pass: boolean): ActionResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing' }
    if (this.inputMode !== 1) return { ok: false, reason: 'wrong-mode' }
    const head = this.pendingQueue[0]
    if (!head || head.id !== entryId) return { ok: false, reason: 'stale' }
    if (pass) {
      this.awardWord(head)
      return { ok: true, winnerId: head.playerId, points: POINTS_CORRECT, finished: false }
    }
    this.pendingQueue.shift()
    head.status = 'rejected'
    head.reason = '主持人判定不通過'
    const st = this.stats.get(head.playerId)
    if (st) st.lastError = `「${head.text}」沒有通過，換一個詞再試！`
    const next = this.pendingQueue[0]
    if (this.resolveReferenceHead()) return { ok: true, winnerId: next.playerId, points: POINTS_CORRECT, finished: false }
    this.bump()
    return { ok: true, finished: false }
  }

  /** 房主按下「這位沒對，換下一位搶答者」 */
  dismissActiveBuzzer(): ActionResult {
    if (this.phase !== 'playing') return { ok: false, reason: 'not-playing' }
    if (this.buzzQueue.length === 0) return { ok: false, reason: 'no-buzzer', message: '目前沒有搶答者' }
    const removed = this.buzzQueue.shift()!
    const st = this.stats.get(removed.playerId)
    if (st) st.lastNotice = '這次沒通過，下一題再戰！'
    const next = this.buzzQueue[0]
    this.selectedPlayerId = next ? next.playerId : null
    if (next) {
      const nextSt = this.stats.get(next.playerId)
      if (nextSt) nextSt.lastNotice = '輪到你囉！快大聲說出答案！'
    }
    this.bump()
    return { ok: true, winnerId: next?.playerId }
  }

  /**
   * 房主判定答對加分：
   * - 單人模式：直接給該玩家 +100 並立即進下一題（或最後一題直接結算）
   * - 多人模式：優先頒給指定 targetPlayerId -> 否則首位搶答者 -> 否則目前選中玩家
   */
  hostCorrect(targetPlayerId?: string): ActionResult {
    if (this.phase === 'finished') return { ok: false, reason: 'not-playing', message: '遊戲已結束' }
    if (this.phase === 'reveal') {
      const ev = this.advanceAfterReveal()
      return { ok: true, advanced: true, finished: ev === 'finished' }
    }

    // 打字模式只能用 hostJudge 判定送出的詞，不能直接點人給分
    if (this.inputMode === 1) return { ok: false, reason: 'wrong-mode', message: '打字模式請對送出的答案按「通過」或「不通過」' }

    let winnerId: string | undefined = targetPlayerId
    if (!winnerId) {
      if (this.isSolo && this.players[0]) {
        winnerId = this.players[0].id
      } else if (this.buzzQueue.length > 0) {
        winnerId = this.buzzQueue[0].playerId
      } else if (this.selectedPlayerId) {
        winnerId = this.selectedPlayerId
      }
    }

    if (!winnerId) {
      return { ok: false, reason: 'no-target', message: '請先點選答對的玩家卡片，或等玩家按搶答！' }
    }

    const winner = this.players.find((p) => p.id === winnerId)
    const st = this.stats.get(winnerId)
    if (!winner || !st) {
      return { ok: false, reason: 'unknown-player', message: '找不到該位玩家' }
    }

    st.score += POINTS_CORRECT
    st.correctCount += 1
    st.lastError = ''
    st.lastNotice = '房主判定答對！+100 分'

    const summary: RoundSummary = {
      round: this.round,
      initials: this.#currentCombo.initials,
      symbols: [...this.#currentCombo.symbols],
      hint: this.#currentCombo.hint,
      winnerId: winner.id,
      winnerName: winner.name,
      winnerEmoji: winner.emoji,
      winningWord: '',
      reason: 'host-correct',
      points: POINTS_CORRECT,
      expiredCount: 0,
    }
    this.lastSummary = summary

    if (this.round >= this.totalRounds) {
      this.currentReveal = summary
      this.phase = 'finished'
      this.revealRemainingSec = 0
      this.bump()
      return { ok: true, winnerId: winner.id, points: POINTS_CORRECT, advanced: false, finished: true }
    }

    this.startRound(this.round + 1)
    return { ok: true, winnerId: winner.id, points: POINTS_CORRECT, advanced: true, finished: false }
  }

  /** 房主按下「下一組注音」跳過／換題 */
  hostNext(): ActionResult {
    if (this.phase === 'finished') return { ok: false, reason: 'not-playing' }
    if (this.phase === 'reveal') {
      const ev = this.advanceAfterReveal()
      return { ok: true, advanced: true, finished: ev === 'finished' }
    }

    const summary: RoundSummary = {
      round: this.round,
      initials: this.#currentCombo.initials,
      symbols: [...this.#currentCombo.symbols],
      hint: this.#currentCombo.hint,
      winnerId: null,
      winnerName: '',
      winnerEmoji: '',
      winningWord: '',
      reason: 'skipped',
      points: 0,
      expiredCount: this.expirePending(),
    }
    this.lastSummary = summary

    if (this.round >= this.totalRounds) {
      this.currentReveal = summary
      this.phase = 'finished'
      this.revealRemainingSec = 0
      this.bump()
      return { ok: true, advanced: false, finished: true }
    }

    this.startRound(this.round + 1)
    return { ok: true, advanced: true, finished: false }
  }

  private advanceAfterReveal(): TickEvent {
    if (this.round >= this.totalRounds) {
      this.phase = 'finished'
      this.revealRemainingSec = 0
      this.bump()
      return 'finished'
    }
    this.startRound(this.round + 1)
    return 'next-round'
  }

  /** 推進遊戲時間（秒） */
  tick(dt: number): TickEvent {
    if (!Number.isFinite(dt) || dt <= 0 || this.phase === 'finished') return 'none'

    if (this.phase === 'playing') {
      this.elapsedInRound += dt
      this.remainingSec = Math.max(0, this.remainingSec - dt)
      if (this.remainingSec <= 0) {
        // 時間到：主持人還沒確認的不給分；排隊中的參考詞不需要主持人，最早的那個照樣給分
        const reference = this.pendingQueue.find((w) => w.matchedHint)
        if (reference) {
          this.awardWord(reference)
          return 'typed'
        }
        const summary: RoundSummary = {
          round: this.round,
          initials: this.#currentCombo.initials,
          symbols: [...this.#currentCombo.symbols],
          hint: this.#currentCombo.hint,
          winnerId: null,
          winnerName: '',
          winnerEmoji: '',
          winningWord: '',
          reason: 'timeout',
          points: 0,
          expiredCount: this.expirePending(),
        }
        this.lastSummary = summary
        this.currentReveal = summary
        this.phase = 'reveal'
        this.revealRemainingSec = REVEAL_HOLD_SEC
        this.bump()
        return 'timeout'
      }
      return 'none'
    }

    // phase === 'reveal'
    this.revealRemainingSec = Math.max(0, this.revealRemainingSec - dt)
    if (this.revealRemainingSec <= 0) {
      return this.advanceAfterReveal()
    }
    return 'none'
  }

  setOnline(playerId: string, online: boolean): void {
    const st = this.stats.get(playerId)
    if (!st) return
    st.online = online
    this.bump()
  }

  forceFinish(): void {
    this.phase = 'finished'
    this.revealRemainingSec = 0
    this.expirePending()
    if (!this.currentReveal) {
      this.currentReveal = this.lastSummary
    }
    this.bump()
  }

  getStandings(): BopomofoStanding[] {
    const buzzIndex = new Map<string, number>()
    this.buzzQueue.forEach((b, idx) => buzzIndex.set(b.playerId, idx + 1))

    const rows: BopomofoStanding[] = this.players.map((p) => {
      const st = this.stats.get(p.id) ?? { score: 0, correctCount: 0, buzzCount: 0, online: false, lastError: '', lastNotice: '' }
      const order = buzzIndex.get(p.id) ?? null
      return {
        rank: 1,
        id: p.id,
        name: p.name,
        emoji: p.emoji,
        hex: p.hex,
        score: st.score,
        correctCount: st.correctCount,
        buzzCount: st.buzzCount,
        online: st.online,
        isBuzzer: this.phase === 'playing' && order === 1,
        buzzOrder: this.phase === 'playing' ? order : null,
      }
    })
    rows.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount
      if (b.buzzCount !== a.buzzCount) return b.buzzCount - a.buzzCount
      return a.id.localeCompare(b.id)
    })
    for (let i = 0; i < rows.length; i++) {
      if (i > 0 && rows[i].score === rows[i - 1].score && rows[i].correctCount === rows[i - 1].correctCount) {
        rows[i].rank = rows[i - 1].rank
      } else {
        rows[i].rank = i + 1
      }
    }
    return rows
  }

  /** 防作弊手機視圖：playing 階段絕不包含當題參考答案（hint） */
  playerView(playerId: string): BopomofoPlayerView {
    const st = this.stats.get(playerId) ?? { score: 0, correctCount: 0, buzzCount: 0, online: false, lastError: '', lastNotice: '' }
    const standings = this.getStandings()
    const myRow = standings.find((r) => r.id === playerId)
    const active = this.getActiveBuzzer()
    const pendingIdx = this.pendingQueue.findIndex((w) => w.playerId === playerId)
    const buzzIdx = this.buzzQueue.findIndex((b) => b.playerId === playerId)
    const revealVisible = (this.phase === 'reveal' || this.phase === 'finished') && this.currentReveal !== null

    return {
      phase: this.phase,
      inputMode: this.inputMode,
      isSolo: this.isSolo,
      round: this.round,
      totalRounds: this.totalRounds,
      letterCount: this.letterCount,
      roundSeconds: this.roundSeconds,
      remainingSec: Math.ceil(this.remainingSec),
      symbols: [...this.#currentCombo.symbols],
      initials: this.#currentCombo.initials,
      hasBuzzed: buzzIdx >= 0,
      myBuzzOrder: buzzIdx >= 0 ? buzzIdx + 1 : null,
      activeBuzzerId: active?.playerId ?? null,
      activeBuzzerName: active?.playerName ?? '',
      activeBuzzerEmoji: active?.emoji ?? '✋',
      buzzCount: this.buzzQueue.length,
      myScore: st.score,
      myCorrect: st.correctCount,
      myRank: myRow?.rank ?? 1,
      lastError: st.lastError,
      lastNotice: st.lastNotice,
      recentWords: this.wordWall.slice(-6).reverse().map((w) => ({
        id: w.id,
        text: w.text,
        playerName: w.playerName,
        emoji: w.emoji,
        status: w.status,
      })),
      myPending: pendingIdx >= 0 ? { text: this.pendingQueue[pendingIdx].text, order: pendingIdx + 1 } : null,
      reveal: revealVisible && this.currentReveal
        ? {
            hint: this.currentReveal.hint,
            winnerId: this.currentReveal.winnerId,
            winnerName: this.currentReveal.winnerName,
            winnerEmoji: this.currentReveal.winnerEmoji,
            winningWord: this.currentReveal.winningWord,
            wonByMe: this.currentReveal.winnerId === playerId,
            reason: this.currentReveal.reason,
            points: this.currentReveal.points,
            expiredCount: this.currentReveal.expiredCount,
          }
        : null,
      lastSummary: this.lastSummary
        ? {
            round: this.lastSummary.round,
            initials: this.lastSummary.initials,
            hint: this.lastSummary.hint,
            winnerName: this.lastSummary.winnerName,
            winningWord: this.lastSummary.winningWord,
            reason: this.lastSummary.reason,
          }
        : null,
      standings,
    }
  }

  /** 防作弊大螢幕快照：playing 階段絕不包含當題參考答案（hint） */
  publicSnapshot(): BopomofoPublicSnapshot {
    const active = this.getActiveBuzzer()
    const revealVisible = (this.phase === 'reveal' || this.phase === 'finished') && this.currentReveal !== null
    return {
      phase: this.phase,
      inputMode: this.inputMode,
      isSolo: this.isSolo,
      round: this.round,
      totalRounds: this.totalRounds,
      letterCount: this.letterCount,
      roundSeconds: this.roundSeconds,
      remainingSec: this.remainingSec,
      symbols: [...this.#currentCombo.symbols],
      initials: this.#currentCombo.initials,
      buzzQueue: [...this.buzzQueue],
      activeBuzzerId: active?.playerId ?? null,
      wordWall: this.wordWall.map((w) => ({ ...w })),
      pendingAnswers: this.pendingQueue.map((w) => ({ ...w })),
      currentReveal: revealVisible && this.currentReveal ? { ...this.currentReveal } : null,
      lastSummary: this.lastSummary ? { ...this.lastSummary } : null,
      standings: this.getStandings(),
      renderVersion: this.renderVersion,
    }
  }

  getResult(): { scores: Record<string, number>; details: Record<string, string> } {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.players) {
      const st = this.stats.get(p.id)
      const score = st?.score ?? 0
      const correct = st?.correctCount ?? 0
      const buzz = st?.buzzCount ?? 0
      scores[p.id] = score
      details[p.id] = this.inputMode === 0
        ? `答對 ${correct} 題・搶答 ${buzz} 次`
        : `搶答答對 ${correct} 題`
    }
    return { scores, details }
  }
}
