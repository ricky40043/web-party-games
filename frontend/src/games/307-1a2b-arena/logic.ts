import type { GameResult, RosterPlayer } from '@/sdk/types'

export type Arena1A2BPhase = 'setup' | 'guessing' | 'ended'

export interface Arena1A2BOptions {
  digits: number
  setupSeconds: number
  allowDuplicate: number
}

export interface GuessRecord {
  index: number
  guess: string
  a: number
  b: number
  elapsedSec: number
}

export interface LiveFeedEntry {
  id: number
  playerId: string
  playerName: string
  hex: string
  a: number
  b: number
  guessCount: number
  solved: boolean
  elapsedSec: number
}

export interface Arena1A2BBoardCard {
  id: string
  name: string
  hex: string
  emoji: string
  online: boolean
  secretReady: boolean
  targetId: string
  targetName: string
  targetHex: string
  guessCount: number
  bestA: number
  bestB: number
  bestText: string
  hasGuess: boolean
  solved: boolean
  finishTimeSec: number | null
  score: number
  rank: number
  attackerGuessCount: number
  secretReveal: string | null
}

/** 傳給單一玩家手機的私密視圖；進行中嚴格不包含任何對手的秘密密碼。 */
export interface Arena1A2BPlayerView {
  phase: Arena1A2BPhase
  digits: number
  allowDuplicate: boolean
  setupRemainingSec: number
  elapsedSec: number
  remainingSec: number
  hasSecret: boolean
  mySecret: string | null
  targetId: string
  targetName: string
  targetHex: string
  targetReady: boolean
  targetSecretReveal: string | null
  attackerName: string
  attackerHex: string
  attackerGuessCount: number
  attackerBestText: string
  attackerSolved: boolean
  guesses: GuessRecord[]
  bestText: string
  solved: boolean
  finishTimeSec: number | null
  score: number
  rank: number
  totalPlayers: number
  readyCount: number
  solvedCount: number
  lastError: string | null
}

interface InternalPlayer {
  id: string
  name: string
  hex: string
  emoji: string
  online: boolean
  secret: string | null
  targetId: string
  targetName: string
  targetHex: string
  attackerId: string
  guesses: GuessRecord[]
  bestA: number
  bestB: number
  solved: boolean
  finishTimeSec: number | null
  lastError: string | null
}

export interface ActionFeedback {
  ok: boolean
  error?: string
  solved?: boolean
  phaseChanged?: boolean
  a?: number
  b?: number
}

function round1(val: number): number {
  return Math.round(val * 10) / 10
}

export function normalizeOptions(raw?: Partial<Arena1A2BOptions>): {
  digits: number
  setupSeconds: number
  allowDuplicate: boolean
} {
  const digits = raw?.digits === 3 ? 3 : 4
  const setupRaw = Number.isFinite(raw?.setupSeconds) ? Math.round(raw!.setupSeconds!) : 45
  const setupSeconds = Math.max(10, Math.min(120, setupRaw))
  const allowDuplicate = raw?.allowDuplicate === 1
  return { digits, setupSeconds, allowDuplicate }
}

/** 驗證密碼／猜測字串是否符合位數與重複規則 */
export function isValidCode(code: string, digits: number, allowDuplicate: boolean): boolean {
  if (typeof code !== 'string' || code.length !== digits) return false
  if (!/^\d+$/.test(code)) return false
  if (!allowDuplicate) {
    return new Set(code).size === digits
  }
  return true
}

/** 產生符合規則的隨機數字密碼 */
export function generateSecret(digits: number, allowDuplicate: boolean, rng: () => number): string {
  if (allowDuplicate) {
    let out = ''
    for (let i = 0; i < digits; i++) {
      out += String(Math.floor(rng() * 10) % 10)
    }
    return out
  }
  const pool = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
  let out = ''
  for (let i = 0; i < digits; i++) {
    const idx = Math.floor(rng() * pool.length) % pool.length
    out += pool[idx]
    pool.splice(idx, 1)
  }
  return out
}

/** 嚴謹的 xAxB 判定，同時正確支援不重複與可重複數字 */
export function evaluateGuess(guess: string, secret: string): { a: number; b: number } {
  const len = Math.min(guess.length, secret.length)
  let a = 0
  let b = 0
  const remainingSecret = new Array<number>(10).fill(0)
  const remainingGuess: number[] = []

  for (let i = 0; i < len; i++) {
    const g = guess.charCodeAt(i) - 48
    const s = secret.charCodeAt(i) - 48
    if (g === s) {
      a++
    } else {
      if (s >= 0 && s <= 9) remainingSecret[s]++
      if (g >= 0 && g <= 9) remainingGuess.push(g)
    }
  }

  for (const g of remainingGuess) {
    if (remainingSecret[g] > 0) {
      b++
      remainingSecret[g]--
    }
  }

  return { a, b }
}

/** 環狀配對：玩家 i 猜 (i + 1) % n；若僅 1 人練習則由系統虛擬對手出題 */
export function buildRingTargets(playerIds: readonly string[]): Map<string, string> {
  const map = new Map<string, string>()
  const n = playerIds.length
  if (n === 1) {
    map.set(playerIds[0], 'SYSTEM_AI')
    return map
  }
  for (let i = 0; i < n; i++) {
    map.set(playerIds[i], playerIds[(i + 1) % n])
  }
  return map
}

export function hitScore(a: number, b: number): number {
  return a * 100 + b * 30
}

export function computePlayerScore(p: {
  solved: boolean
  guessCount: number
  finishTimeSec: number | null
  bestA: number
  bestB: number
}): number {
  if (p.solved) {
    const sec = p.finishTimeSec ?? 0
    return Math.max(450, Math.round(1000 - p.guessCount * 20 - sec))
  }
  if (p.guessCount === 0) return 0
  return hitScore(p.bestA, p.bestB)
}

export class Arena1A2BEngine {
  readonly digits: number
  readonly setupSeconds: number
  readonly allowDuplicate: boolean
  readonly rng: () => number

  phase: Arena1A2BPhase = 'setup'
  setupRemainingSec: number
  guessingElapsedSec = 0
  liveFeed: LiveFeedEntry[] = []

  private nextFeedId = 1
  private readonly order: string[] = []
  private readonly players = new Map<string, InternalPlayer>()
  private systemSecret: string | null = null

  constructor(roster: readonly RosterPlayer[], options: Partial<Arena1A2BOptions> | undefined, rng: () => number) {
    const norm = normalizeOptions(options)
    this.digits = norm.digits
    this.setupSeconds = norm.setupSeconds
    this.allowDuplicate = norm.allowDuplicate
    this.setupRemainingSec = norm.setupSeconds
    this.rng = rng

    const ids = roster.map((r) => r.id)
    const ring = buildRingTargets(ids)
    const byId = new Map(roster.map((r) => [r.id, r]))

    // 反向表：誰在猜我
    const attackerOf = new Map<string, string>()
    for (const [id, targetId] of ring.entries()) {
      attackerOf.set(targetId, id)
    }

    if (roster.length === 1) {
      this.systemSecret = generateSecret(this.digits, this.allowDuplicate, this.rng)
    }

    for (const r of roster) {
      const targetId = ring.get(r.id) ?? 'SYSTEM_AI'
      const target = byId.get(targetId)
      this.order.push(r.id)
      this.players.set(r.id, {
        id: r.id,
        name: r.name,
        hex: r.hex,
        emoji: r.emoji,
        online: true,
        secret: null,
        targetId,
        targetName: target ? target.name : '系統密碼機',
        targetHex: target ? target.hex : '#38bdf8',
        attackerId: attackerOf.get(r.id) ?? 'SYSTEM_AI',
        guesses: [],
        bestA: 0,
        bestB: 0,
        solved: false,
        finishTimeSec: null,
        lastError: null,
      })
    }
  }

  get playerIds(): readonly string[] {
    return this.order
  }

  get readyCount(): number {
    let count = 0
    for (const id of this.order) {
      if (this.players.get(id)?.secret !== null) count++
    }
    return count
  }

  get solvedCount(): number {
    let count = 0
    for (const id of this.order) {
      if (this.players.get(id)?.solved) count++
    }
    return count
  }

  setOnline(playerId: string, online: boolean): boolean {
    const p = this.players.get(playerId)
    if (!p) return false
    p.online = online
    return this.checkAutoFinish()
  }

  /** 在 setup 階段手動設定自己的秘密密碼 */
  setSecret(playerId: string, rawCode: string): ActionFeedback {
    if (this.phase !== 'setup') return { ok: false, error: '目前不是設定密碼階段' }
    const p = this.players.get(playerId)
    if (!p) return { ok: false, error: '找不到玩家' }
    const code = String(rawCode ?? '').trim()
    if (!isValidCode(code, this.digits, this.allowDuplicate)) {
      const rule = this.allowDuplicate ? `${this.digits} 位數字` : `${this.digits} 位不重複數字`
      p.lastError = `請輸入 ${rule}`
      return { ok: false, error: p.lastError }
    }
    p.secret = code
    p.lastError = null
    const allReady = this.order.length > 0 && this.readyCount === this.order.length
    if (allReady) {
      this.startGuessing()
      return { ok: true, phaseChanged: true }
    }
    return { ok: true }
  }

  /** 一鍵為自己隨機產生並鎖定密碼 */
  setRandomSecret(playerId: string): ActionFeedback {
    if (this.phase !== 'setup') return { ok: false, error: '目前不是設定密碼階段' }
    const code = generateSecret(this.digits, this.allowDuplicate, this.rng)
    return this.setSecret(playerId, code)
  }

  /** 為所有尚未設定密碼的玩家隨機補齊（不自動開戰，或由房主按直接開戰呼叫） */
  fillMissingSecrets(): number {
    let filled = 0
    for (const id of this.order) {
      const p = this.players.get(id)!
      if (p.secret === null) {
        p.secret = generateSecret(this.digits, this.allowDuplicate, this.rng)
        p.lastError = null
        filled++
      }
    }
    return filled
  }

  /** 強制補完缺漏密碼並立刻進入 guessing 階段 */
  startGuessing(): boolean {
    if (this.phase !== 'setup') return false
    this.fillMissingSecrets()
    for (const id of this.order) {
      this.players.get(id)!.lastError = null
    }
    this.phase = 'guessing'
    this.guessingElapsedSec = 0
    return true
  }

  /** 推進遊戲時間；回傳 phase 是否在此次 tick 發生變化 */
  tick(dt: number): boolean {
    if (dt <= 0 || this.phase === 'ended') return false
    if (this.phase === 'setup') {
      this.setupRemainingSec = Math.max(0, this.setupRemainingSec - dt)
      if (this.setupRemainingSec <= 0) {
        this.startGuessing()
        return true
      }
      return false
    }
    this.guessingElapsedSec += dt
    return false
  }

  /** 取得指定玩家的猜測目標答案（僅內部判定或結束揭曉使用） */
  private getTargetSecret(p: InternalPlayer): string | null {
    if (p.targetId === 'SYSTEM_AI') return this.systemSecret
    return this.players.get(p.targetId)?.secret ?? null
  }

  submitGuess(playerId: string, rawGuess: string): ActionFeedback {
    if (this.phase !== 'guessing') return { ok: false, error: '目前不是猜題階段' }
    const p = this.players.get(playerId)
    if (!p) return { ok: false, error: '找不到玩家' }
    if (p.solved) return { ok: false, error: '你已經成功破解了' }

    const guess = String(rawGuess ?? '').trim()
    if (!isValidCode(guess, this.digits, this.allowDuplicate)) {
      const rule = this.allowDuplicate ? `${this.digits} 位數字` : `${this.digits} 位不重複數字`
      p.lastError = `請輸入 ${rule}`
      return { ok: false, error: p.lastError }
    }
    if (p.guesses.some((g) => g.guess === guess)) {
      p.lastError = `你已經猜過 ${guess} 了`
      return { ok: false, error: p.lastError }
    }

    const secret = this.getTargetSecret(p)
    if (!secret) return { ok: false, error: '目標密碼尚未就緒' }

    const { a, b } = evaluateGuess(guess, secret)
    const elapsedSec = round1(this.guessingElapsedSec)
    const record: GuessRecord = {
      index: p.guesses.length + 1,
      guess,
      a,
      b,
      elapsedSec,
    }
    p.guesses.push(record)
    p.lastError = null

    const prevBest = p.guesses.length === 1 ? -1 : hitScore(p.bestA, p.bestB)
    const curScore = hitScore(a, b)
    if (curScore > prevBest) {
      p.bestA = a
      p.bestB = b
    }

    const solved = a === this.digits
    if (solved) {
      p.solved = true
      p.finishTimeSec = elapsedSec
    }

    // 公開實況動態僅含玩家暱稱與 xAyB，嚴格不洩漏猜測數字與答案
    this.liveFeed.unshift({
      id: this.nextFeedId++,
      playerId: p.id,
      playerName: p.name,
      hex: p.hex,
      a,
      b,
      guessCount: p.guesses.length,
      solved,
      elapsedSec,
    })
    if (this.liveFeed.length > 14) {
      this.liveFeed.length = 14
    }

    const ended = this.checkAutoFinish()
    return { ok: true, a, b, solved, phaseChanged: ended }
  }

  /** 單人練習或示範：為尚未破解的玩家自動送出一組未猜過的隨機猜測 */
  autoGuessRound(): { acted: boolean; ended: boolean } {
    if (this.phase !== 'guessing') return { acted: false, ended: false }
    let acted = false
    let ended = false
    for (const id of this.order) {
      const p = this.players.get(id)!
      if (p.solved || !p.online) continue
      const seen = new Set(p.guesses.map((g) => g.guess))
      for (let attempt = 0; attempt < 20; attempt++) {
        const candidate = generateSecret(this.digits, this.allowDuplicate, this.rng)
        if (!seen.has(candidate)) {
          const res = this.submitGuess(id, candidate)
          acted = true
          if (res.phaseChanged) ended = true
          break
        }
      }
      if (ended) break
    }
    return { acted, ended }
  }

  private checkAutoFinish(): boolean {
    if (this.phase !== 'guessing') return false
    const list = this.order.map((id) => this.players.get(id)!)
    if (list.length === 0) return false
    const online = list.filter((p) => p.online)
    const allSolved = list.every((p) => p.solved)
    const onlineAllSolved = online.length > 0 && online.every((p) => p.solved)
    if (allSolved || onlineAllSolved) {
      this.finish()
      return true
    }
    return false
  }

  finish(): void {
    if (this.phase === 'ended') return
    if (this.phase === 'setup') {
      this.fillMissingSecrets()
    }
    this.phase = 'ended'
  }

  private rankedIds(): string[] {
    return [...this.order].sort((idA, idB) => {
      const a = this.players.get(idA)!
      const b = this.players.get(idB)!
      if (a.solved !== b.solved) return a.solved ? -1 : 1
      if (a.solved && b.solved) {
        const scoreA = computePlayerScore({
          solved: true,
          guessCount: a.guesses.length,
          finishTimeSec: a.finishTimeSec,
          bestA: a.bestA,
          bestB: a.bestB,
        })
        const scoreB = computePlayerScore({
          solved: true,
          guessCount: b.guesses.length,
          finishTimeSec: b.finishTimeSec,
          bestA: b.bestA,
          bestB: b.bestB,
        })
        if (scoreA !== scoreB) return scoreB - scoreA
        if (a.guesses.length !== b.guesses.length) return a.guesses.length - b.guesses.length
        return (a.finishTimeSec ?? 0) - (b.finishTimeSec ?? 0)
      }
      const hitA = a.guesses.length === 0 ? -1 : hitScore(a.bestA, a.bestB)
      const hitB = b.guesses.length === 0 ? -1 : hitScore(b.bestA, b.bestB)
      if (hitA !== hitB) return hitB - hitA
      return a.guesses.length - b.guesses.length
    })
  }

  private rankMap(): Map<string, number> {
    const ranks = new Map<string, number>()
    this.rankedIds().forEach((id, idx) => ranks.set(id, idx + 1))
    return ranks
  }

  /** 大螢幕公開資訊牆：進行中嚴格不揭曉任何秘密密碼或猜測數字 */
  publicBoard(): Arena1A2BBoardCard[] {
    const ranks = this.rankMap()
    const revealSecrets = this.phase === 'ended'
    return this.rankedIds().map((id) => {
      const p = this.players.get(id)!
      const attacker = this.players.get(p.attackerId)
      const hasGuess = p.guesses.length > 0
      const score = computePlayerScore({
        solved: p.solved,
        guessCount: p.guesses.length,
        finishTimeSec: p.finishTimeSec,
        bestA: p.bestA,
        bestB: p.bestB,
      })
      return {
        id: p.id,
        name: p.name,
        hex: p.hex,
        emoji: p.emoji,
        online: p.online,
        secretReady: p.secret !== null,
        targetId: p.targetId,
        targetName: p.targetName,
        targetHex: p.targetHex,
        guessCount: p.guesses.length,
        bestA: p.bestA,
        bestB: p.bestB,
        bestText: hasGuess ? `${p.bestA}A${p.bestB}B` : '—',
        hasGuess,
        solved: p.solved,
        finishTimeSec: p.finishTimeSec,
        score,
        rank: ranks.get(p.id) ?? 1,
        attackerGuessCount: attacker ? attacker.guesses.length : 0,
        secretReveal: revealSecrets ? p.secret : null,
      }
    })
  }

  /** 單一玩家手機視圖：進行中嚴格不包含對手的秘密密碼 */
  playerView(playerId: string, remainingSec = 0): Arena1A2BPlayerView {
    const p = this.players.get(playerId)
    if (!p) {
      return {
        phase: this.phase,
        digits: this.digits,
        allowDuplicate: this.allowDuplicate,
        setupRemainingSec: Math.ceil(this.setupRemainingSec),
        elapsedSec: Math.floor(this.guessingElapsedSec),
        remainingSec: Math.max(0, Math.ceil(remainingSec)),
        hasSecret: false,
        mySecret: null,
        targetId: '',
        targetName: '',
        targetHex: '#38bdf8',
        targetReady: false,
        targetSecretReveal: null,
        attackerName: '',
        attackerHex: '#38bdf8',
        attackerGuessCount: 0,
        attackerBestText: '—',
        attackerSolved: false,
        guesses: [],
        bestText: '—',
        solved: false,
        finishTimeSec: null,
        score: 0,
        rank: 1,
        totalPlayers: this.order.length,
        readyCount: this.readyCount,
        solvedCount: this.solvedCount,
        lastError: null,
      }
    }

    const target = this.players.get(p.targetId)
    const attacker = this.players.get(p.attackerId)
    const ranks = this.rankMap()
    const score = computePlayerScore({
      solved: p.solved,
      guessCount: p.guesses.length,
      finishTimeSec: p.finishTimeSec,
      bestA: p.bestA,
      bestB: p.bestB,
    })

    return {
      phase: this.phase,
      digits: this.digits,
      allowDuplicate: this.allowDuplicate,
      setupRemainingSec: Math.ceil(this.setupRemainingSec),
      elapsedSec: Math.floor(this.guessingElapsedSec),
      remainingSec: Math.max(0, Math.ceil(remainingSec)),
      hasSecret: p.secret !== null,
      mySecret: p.secret,
      targetId: p.targetId,
      targetName: p.targetName,
      targetHex: p.targetHex,
      targetReady: p.targetId === 'SYSTEM_AI' ? true : (target?.secret !== null),
      targetSecretReveal: this.phase === 'ended' ? this.getTargetSecret(p) : null,
      attackerName: p.attackerId === 'SYSTEM_AI' ? '無人（單人模式）' : (attacker?.name ?? ''),
      attackerHex: attacker?.hex ?? '#94a3b8',
      attackerGuessCount: attacker ? attacker.guesses.length : 0,
      attackerBestText: attacker && attacker.guesses.length > 0 ? `${attacker.bestA}A${attacker.bestB}B` : '尚未猜測',
      attackerSolved: attacker ? attacker.solved : false,
      guesses: p.guesses.map((g) => ({ ...g })),
      bestText: p.guesses.length > 0 ? `${p.bestA}A${p.bestB}B` : '—',
      solved: p.solved,
      finishTimeSec: p.finishTimeSec,
      score,
      rank: ranks.get(p.id) ?? 1,
      totalPlayers: this.order.length,
      readyCount: this.readyCount,
      solvedCount: this.solvedCount,
      lastError: p.lastError,
    }
  }

  getResult(): GameResult {
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const id of this.order) {
      const p = this.players.get(id)!
      scores[id] = computePlayerScore({
        solved: p.solved,
        guessCount: p.guesses.length,
        finishTimeSec: p.finishTimeSec,
        bestA: p.bestA,
        bestB: p.bestB,
      })
      if (p.solved) {
        details[id] = `已破解・${p.guesses.length} 次・${(p.finishTimeSec ?? 0).toFixed(1)}s`
      } else if (p.guesses.length > 0) {
        details[id] = `最佳 ${p.bestA}A${p.bestB}B・${p.guesses.length} 次`
      } else {
        details[id] = '尚未猜測'
      }
    }
    return { scores, details }
  }
}
