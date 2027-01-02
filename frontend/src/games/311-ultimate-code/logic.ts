import type { GameResult, RosterPlayer } from '@/sdk/types'

export type UltimateCodePhase = 'guessing' | 'boom' | 'finished'
export type GuessDirection = 'higher' | 'lower' | 'boom'

export interface UltimateCodeOptions {
  /** 上限數字（初始開區間為 1 < n < maxRange） */
  maxRange?: number
  /** 總局數 */
  rounds?: number
  /** 每次出手倒數秒數 */
  turnSeconds?: number
  /** 先手的名單位置；正式遊戲不填，由本局亂數抽 */
  first?: number
}

export interface HistoryEntry {
  step: number
  playerId: string
  playerName: string
  hex: string
  emoji: string
  guess: number
  newMin: number
  newMax: number
  direction: GuessDirection
  auto: boolean
}

export interface BoomReveal {
  round: number
  playerId: string
  playerName: string
  hex: string
  emoji: string
  bomb: number
  guessCount: number
}

export interface CompletedRound {
  round: number
  bomb: number
  victimId: string
  victimName: string
  guessCount: number
}

export interface StandingEntry {
  id: string
  name: string
  hex: string
  emoji: string
  score: number
  hits: number
  survivedRounds: number
  rank: number
  online: boolean
  isCurrent: boolean
}

export interface UltimateCodePlayerView {
  phase: UltimateCodePhase
  round: number
  totalRounds: number
  min: number
  max: number
  initialMax: number
  availableCount: number
  tension: number
  onlyOneLeft: boolean
  currentPlayerId: string
  currentPlayerName: string
  currentPlayerHex: string
  currentPlayerEmoji: string
  isMyTurn: boolean
  remainingSec: number
  turnSeconds: number
  myScore: number
  myHits: number
  lastGuess: {
    playerId: string
    playerName: string
    guess: number
    direction: GuessDirection
    auto: boolean
  } | null
  boom: {
    round: number
    playerId: string
    playerName: string
    bomb: number
    survived: boolean
  } | null
  standings: StandingEntry[]
  lastError: string | null
}

export interface SubmitOutcome {
  ok: boolean
  reason?: string
  outcome?: GuessDirection
  guess?: number
  min?: number
  max?: number
  auto?: boolean
  /** 僅在 outcome === 'boom' 時帶出揭曉數字 */
  bomb?: number
}

const DEFAULT_MIN = 1
const DEFAULT_MAX_RANGE = 100
const DEFAULT_ROUNDS = 3
const DEFAULT_TURN_SECONDS = 15
const BOOM_REVEAL_SECONDS = 3.2
const OFFLINE_SKIP_GRACE_SECONDS = 0.8
const SURVIVE_BONUS = 100

function clampInt(raw: number | undefined, fallback: number, minVal: number, maxVal: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  const n = Math.floor(raw)
  if (n < minVal) return minVal
  if (n > maxVal) return maxVal
  return n
}

export class UltimateCodeEngine {
  readonly players: RosterPlayer[]
  readonly initialMin = DEFAULT_MIN
  readonly initialMax: number
  readonly totalRounds: number
  readonly turnSeconds: number
  private readonly rng: () => number

  phase: UltimateCodePhase = 'guessing'
  round = 1
  min = DEFAULT_MIN
  max: number
  /** 嚴格私有：當局炸彈數字，引爆前絕不透過任何視圖或快照公開 */
  private bomb = 0

  turnOrder: string[]
  turnIndex = 0
  turnRemainingSec: number
  boomRemainingSec = 0
  private offlineGraceSec = 0

  history: HistoryEntry[] = []
  lastBoom: BoomReveal | null = null
  completedRounds: CompletedRound[] = []
  lastChangedSide: 'min' | 'max' | null = null
  lastGuessPulse = 0

  private readonly scoreMap = new Map<string, number>()
  private readonly hitMap = new Map<string, number>()
  private readonly survivedMap = new Map<string, number>()
  private readonly onlineSet = new Set<string>()
  private readonly lastErrorMap = new Map<string, string>()

  constructor(players: RosterPlayer[], options: UltimateCodeOptions = {}, rng: () => number = Math.random) {
    this.players = players.slice()
    this.initialMax = clampInt(options.maxRange, DEFAULT_MAX_RANGE, 10, 9999)
    this.totalRounds = clampInt(options.rounds, DEFAULT_ROUNDS, 1, 20)
    this.turnSeconds = clampInt(options.turnSeconds, DEFAULT_TURN_SECONDS, 5, 120)
    this.rng = rng
    this.max = this.initialMax
    this.turnOrder = this.players.map((p) => p.id)
    this.turnRemainingSec = this.turnSeconds

    for (const p of this.players) {
      this.scoreMap.set(p.id, 0)
      this.hitMap.set(p.id, 0)
      this.survivedMap.set(p.id, 0)
      this.onlineSet.add(p.id)
    }

    if (this.players.length === 0) {
      this.phase = 'finished'
    } else {
      this.startRound(1, 0)
      // 先手由本局亂數決定，不固定名單首位
      this.turnIndex = options.first ?? Math.floor(this.rng() * this.turnOrder.length) % this.turnOrder.length
    }
  }

  private randomIntInclusive(low: number, high: number): number {
    if (high <= low) return low
    const r = Math.min(0.999999999, Math.max(0, this.rng()))
    return low + Math.floor(r * (high - low + 1))
  }

  private startRound(roundNum: number, startIdx: number) {
    this.round = roundNum
    this.phase = 'guessing'
    this.min = this.initialMin
    this.max = this.initialMax
    this.bomb = this.randomIntInclusive(this.min + 1, this.max - 1)
    this.history = []
    this.lastBoom = null
    this.lastChangedSide = null
    this.turnIndex = this.turnOrder.length > 0 ? ((startIdx % this.turnOrder.length) + this.turnOrder.length) % this.turnOrder.length : 0
    this.turnRemainingSec = this.turnSeconds
    this.boomRemainingSec = 0
    this.offlineGraceSec = OFFLINE_SKIP_GRACE_SECONDS
    this.lastErrorMap.clear()
  }

  get availableCount(): number {
    return Math.max(0, this.max - this.min - 1)
  }

  /** 對數比例計算緊張度（0..1），讓區間每折半一次張力就穩定上升 */
  get tension(): number {
    const total = Math.max(2, this.initialMax - this.initialMin - 1)
    const avail = Math.max(1, this.availableCount)
    if (this.phase === 'boom') return 1
    if (avail <= 1) return 1
    const ratio = 1 - Math.log(avail) / Math.log(total)
    return Math.max(0, Math.min(1, ratio))
  }

  currentPlayerId(): string {
    if (this.turnOrder.length === 0) return ''
    return this.turnOrder[this.turnIndex] ?? ''
  }

  currentPlayer(): RosterPlayer | undefined {
    const id = this.currentPlayerId()
    return this.players.find((p) => p.id === id)
  }

  getPlayerScore(playerId: string): number {
    return this.scoreMap.get(playerId) ?? 0
  }

  getPlayerHits(playerId: string): number {
    return this.hitMap.get(playerId) ?? 0
  }

  isOnline(playerId: string): boolean {
    return this.onlineSet.has(playerId)
  }

  setOnline(playerId: string, online: boolean): void {
    if (!this.scoreMap.has(playerId)) return
    if (online) {
      this.onlineSet.add(playerId)
    } else {
      this.onlineSet.delete(playerId)
      if (this.phase === 'guessing' && this.currentPlayerId() === playerId) {
        this.offlineGraceSec = OFFLINE_SKIP_GRACE_SECONDS
      }
    }
  }

  /** 取得給玩家 UI 驗證用的錯誤訊息並清除 */
  getLastError(playerId: string): string | null {
    return this.lastErrorMap.get(playerId) ?? null
  }

  /** 僅在目前區間剩餘有效範圍內驗證數字是否合法（不檢查炸彈） */
  validateGuess(raw: unknown): { ok: true; value: number } | { ok: false; reason: string } {
    if (typeof raw !== 'number' && typeof raw !== 'string') {
      return { ok: false, reason: '請輸入有效整數' }
    }
    const text = typeof raw === 'string' ? raw.trim() : String(raw)
    if (!/^-?\d+$/.test(text)) {
      return { ok: false, reason: '請輸入有效整數' }
    }
    const value = Number(text)
    if (!Number.isSafeInteger(value)) {
      return { ok: false, reason: '數字超出範圍' }
    }
    if (value <= this.min || value >= this.max) {
      return { ok: false, reason: `請輸入 ${this.min + 1} ～ ${this.max - 1} 之間的整數` }
    }
    return { ok: true, value }
  }

  submitGuess(playerId: string, rawValue: unknown, auto = false): SubmitOutcome {
    if (this.phase !== 'guessing') {
      return { ok: false, reason: '目前非猜數字階段' }
    }
    const activeId = this.currentPlayerId()
    if (playerId !== activeId) {
      return { ok: false, reason: '還沒輪到你出手' }
    }

    const check = this.validateGuess(rawValue)
    if (!check.ok) {
      this.lastErrorMap.set(playerId, check.reason)
      return { ok: false, reason: check.reason }
    }

    this.lastErrorMap.delete(playerId)
    const guess = check.value
    const player = this.currentPlayer()
    const step = this.history.length + 1
    this.lastGuessPulse += 1

    if (guess === this.bomb) {
      this.hitMap.set(playerId, (this.hitMap.get(playerId) ?? 0) + 1)
      for (const p of this.players) {
        if (p.id !== playerId) {
          this.scoreMap.set(p.id, (this.scoreMap.get(p.id) ?? 0) + SURVIVE_BONUS)
          this.survivedMap.set(p.id, (this.survivedMap.get(p.id) ?? 0) + 1)
        }
      }

      const boomReveal: BoomReveal = {
        round: this.round,
        playerId,
        playerName: player?.name ?? playerId,
        hex: player?.hex ?? '#fb7185',
        emoji: player?.emoji ?? '💥',
        bomb: this.bomb,
        guessCount: step,
      }
      this.lastBoom = boomReveal
      this.completedRounds.push({
        round: this.round,
        bomb: this.bomb,
        victimId: playerId,
        victimName: boomReveal.playerName,
        guessCount: step,
      })

      this.history.push({
        step,
        playerId,
        playerName: boomReveal.playerName,
        hex: boomReveal.hex,
        emoji: boomReveal.emoji,
        guess,
        newMin: this.min,
        newMax: this.max,
        direction: 'boom',
        auto,
      })

      this.phase = 'boom'
      this.boomRemainingSec = BOOM_REVEAL_SECONDS
      this.lastChangedSide = null
      return {
        ok: true,
        outcome: 'boom',
        guess,
        min: this.min,
        max: this.max,
        auto,
        bomb: this.bomb,
      }
    }

    let direction: GuessDirection
    if (guess < this.bomb) {
      this.min = guess
      this.lastChangedSide = 'min'
      direction = 'higher'
    } else {
      this.max = guess
      this.lastChangedSide = 'max'
      direction = 'lower'
    }

    this.history.push({
      step,
      playerId,
      playerName: player?.name ?? playerId,
      hex: player?.hex ?? '#38bdf8',
      emoji: player?.emoji ?? '🎲',
      guess,
      newMin: this.min,
      newMax: this.max,
      direction,
      auto,
    })

    this.advanceTurn()
    return {
      ok: true,
      outcome: direction,
      guess,
      min: this.min,
      max: this.max,
      auto,
    }
  }

  private advanceTurn() {
    if (this.turnOrder.length === 0) return
    this.turnIndex = (this.turnIndex + 1) % this.turnOrder.length
    this.turnRemainingSec = this.turnSeconds
    this.offlineGraceSec = OFFLINE_SKIP_GRACE_SECONDS
  }

  /** 從目前安全數字中隨機選一個（若只剩唯一炸彈數，回傳該數字） */
  private pickAutoGuess(): number {
    const low = this.min + 1
    const high = this.max - 1
    if (high <= low) return low
    // 區間內至少有 2 個數字，確保不會選中炸彈
    const safeCount = high - low // (high - low + 1) - 1
    const offset = Math.floor(Math.min(0.999999999, Math.max(0, this.rng())) * safeCount)
    const candidate = low + offset
    return candidate >= this.bomb ? candidate + 1 : candidate
  }

  /** 跳過離線玩家（保留給斷線且尚有其他在線玩家時使用） */
  skipOfflineTurn(): boolean {
    if (this.phase !== 'guessing') return false
    const activeId = this.currentPlayerId()
    if (!activeId || this.onlineSet.has(activeId)) return false
    const hasOnline = this.players.some((p) => this.onlineSet.has(p.id))
    if (!hasOnline) return false
    this.advanceTurn()
    return true
  }

  /** 每幀推進時間；回傳事件類型供 UI 與音效反應 */
  tick(dt: number): { changed: boolean; event?: 'auto-guess' | 'auto-boom' | 'skip-offline' | 'next-round' | 'finished' } {
    if (this.phase === 'finished' || dt <= 0) return { changed: false }

    if (this.phase === 'boom') {
      this.boomRemainingSec = Math.max(0, this.boomRemainingSec - dt)
      if (this.boomRemainingSec <= 0) {
        if (this.round >= this.totalRounds) {
          this.phase = 'finished'
          return { changed: true, event: 'finished' }
        }
        const nextStart = (this.turnIndex + 1) % Math.max(1, this.turnOrder.length)
        this.startRound(this.round + 1, nextStart)
        return { changed: true, event: 'next-round' }
      }
      return { changed: false }
    }

    // 輪到已斷線玩家且場上還有其他在線玩家：短暫寬限後自動跳過，不拖慢整場
    const activeId = this.currentPlayerId()
    if (activeId && !this.onlineSet.has(activeId)) {
      const hasOnline = this.players.some((p) => this.onlineSet.has(p.id))
      if (hasOnline) {
        this.offlineGraceSec -= dt
        if (this.offlineGraceSec <= 0) {
          this.skipOfflineTurn()
          return { changed: true, event: 'skip-offline' }
        }
      }
    }

    this.turnRemainingSec = Math.max(0, this.turnRemainingSec - dt)
    if (this.turnRemainingSec <= 0) {
      const autoGuess = this.pickAutoGuess()
      const res = this.submitGuess(activeId, autoGuess, true)
      if (res.ok && res.outcome === 'boom') {
        return { changed: true, event: 'auto-boom' }
      }
      return { changed: true, event: 'auto-guess' }
    }

    return { changed: false }
  }

  forceFinish(): void {
    this.phase = 'finished'
  }

  getStandings(): StandingEntry[] {
    const activeId = this.currentPlayerId()
    const rows = this.players.map((p) => ({
      id: p.id,
      name: p.name,
      hex: p.hex,
      emoji: p.emoji,
      score: this.getPlayerScore(p.id),
      hits: this.getPlayerHits(p.id),
      survivedRounds: this.survivedMap.get(p.id) ?? 0,
      rank: 1,
      online: this.onlineSet.has(p.id),
      isCurrent: this.phase === 'guessing' && p.id === activeId,
    }))
    rows.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      if (a.hits !== b.hits) return a.hits - b.hits
      return a.name.localeCompare(b.name, 'zh-Hant')
    })
    for (let i = 0; i < rows.length; i++) {
      if (i > 0 && rows[i].score === rows[i - 1].score && rows[i].hits === rows[i - 1].hits) {
        rows[i].rank = rows[i - 1].rank
      } else {
        rows[i].rank = i + 1
      }
    }
    return rows
  }

  /** 嚴格防作弊：guessing 階段絕不包含炸彈數字或 bomb 鍵 */
  playerView(playerId: string, precomputedStandings?: StandingEntry[]): UltimateCodePlayerView {
    const cur = this.currentPlayer()
    const last = this.history.length > 0 ? this.history[this.history.length - 1] : null
    const revealBoom = this.phase === 'boom' && this.lastBoom !== null

    return {
      phase: this.phase,
      round: this.round,
      totalRounds: this.totalRounds,
      min: this.min,
      max: this.max,
      initialMax: this.initialMax,
      availableCount: this.availableCount,
      tension: Number(this.tension.toFixed(3)),
      onlyOneLeft: this.availableCount === 1,
      currentPlayerId: this.currentPlayerId(),
      currentPlayerName: cur?.name ?? '',
      currentPlayerHex: cur?.hex ?? '#fb923c',
      currentPlayerEmoji: cur?.emoji ?? '🎲',
      isMyTurn: this.phase === 'guessing' && this.currentPlayerId() === playerId,
      remainingSec: Math.ceil(this.turnRemainingSec),
      turnSeconds: this.turnSeconds,
      myScore: this.getPlayerScore(playerId),
      myHits: this.getPlayerHits(playerId),
      lastGuess: last
        ? {
            playerId: last.playerId,
            playerName: last.playerName,
            guess: last.guess,
            direction: last.direction,
            auto: last.auto,
          }
        : null,
      boom: revealBoom && this.lastBoom
        ? {
            round: this.lastBoom.round,
            playerId: this.lastBoom.playerId,
            playerName: this.lastBoom.playerName,
            bomb: this.lastBoom.bomb,
            survived: this.lastBoom.playerId !== playerId,
          }
        : null,
      standings: precomputedStandings ?? this.getStandings(),
      lastError: this.getLastError(playerId),
    }
  }

  /** 提供給測試與大螢幕繪製的公開狀態快照，嚴禁包含炸彈秘密 */
  publicSnapshot() {
    return {
      phase: this.phase,
      round: this.round,
      totalRounds: this.totalRounds,
      min: this.min,
      max: this.max,
      initialMax: this.initialMax,
      availableCount: this.availableCount,
      tension: this.tension,
      currentPlayerId: this.currentPlayerId(),
      remainingSec: Math.ceil(this.turnRemainingSec),
      history: this.history.slice(),
      completedRounds: this.completedRounds.slice(),
      boom: this.phase === 'boom' ? this.lastBoom : null,
      standings: this.getStandings(),
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    const doneCount = this.completedRounds.length
    for (const p of this.players) {
      const score = this.getPlayerScore(p.id)
      const hits = this.getPlayerHits(p.id)
      const survived = this.survivedMap.get(p.id) ?? 0
      scores[p.id] = score
      details[p.id] = `${score} 分｜中彈 ${hits} 次｜過關 ${survived}/${doneCount} 局`
    }
    return {
      scores,
      details,
    }
  }
}
