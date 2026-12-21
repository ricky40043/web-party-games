/**
 * 050 翻牌記憶：純規則，不碰畫面。
 * - 4×5 = 20 張牌（10 對），全員共用一個盤面
 * - 依名單順序輪流；輪到的人翻兩張：相同 → 得 1 分、可再翻一次（回合計時重算）；
 *   不同 → 亮 MISS_SHOW 秒後蓋回、換下一位
 * - 每回合限時 TURN_TIME 秒，逾時跳過（已翻開的一張蓋回）
 * - 斷線的玩家輪到時直接跳過；輪到他時斷線也立刻換人
 * - 全部配完或時間到結束；原始分數 = 配對數
 */
import { shuffle } from '@/sdk/random'

export const ROWS = 4
export const COLS = 5
export const PAIRS = (ROWS * COLS) / 2
export const TURN_TIME = 6
export const MISS_SHOW = 1

/** 原創 emoji 圖案池（每局抽 10 種） */
export const SYMBOLS = ['🍎', '🍌', '🍇', '🍉', '🍓', '🥕', '🌽', '🍄', '🌵', '🌻', '🐳', '🦋', '🐢', '🦊', '🚀', '🎈', '⭐', '🌈', '🍩', '🎁']

export interface Card {
  symbol: string
  /** 配對成功的人；null = 還沒配對 */
  owner: string | null
}

export type TapResult =
  | { kind: 'ignored' }
  | { kind: 'first'; cell: number }
  | { kind: 'match'; cells: [number, number]; symbol: string }
  | { kind: 'miss'; cells: [number, number] }

export type TickEvent = { kind: 'timeout'; playerId: string } | { kind: 'turn'; playerId: string } | null

export const cellLabel = (cell: number) => `${String.fromCharCode(65 + Math.floor(cell / COLS))}${(cell % COLS) + 1}`

export class FlipMatchLogic {
  cards: Card[]
  order: string[]
  connected: Set<string>
  pairs = new Map<string, number>()
  turnIdx = 0
  /** 目前這次（含配對後再翻）的開始時間 */
  turnStart = 0
  /** pick：可以翻牌；miss：兩張不同、亮牌中 */
  phase: 'pick' | 'miss' = 'pick'
  missUntil = 0
  /** 本次已翻開（還沒判定）的牌 */
  flipped: number[] = []
  turnsTaken = 0

  constructor(
    ids: string[],
    readonly duration: number,
    random: () => number,
    readonly turnSeconds = TURN_TIME,
  ) {
    this.order = ids.slice()
    this.connected = new Set(ids)
    ids.forEach((id) => this.pairs.set(id, 0))
    const symbols = shuffle(SYMBOLS, random).slice(0, PAIRS)
    this.cards = shuffle([...symbols, ...symbols], random).map((symbol) => ({ symbol, owner: null }))
  }

  get current(): string {
    return this.order[this.turnIdx]
  }

  matchedCount() {
    return this.cards.filter((c) => c.owner !== null).length / 2
  }

  isOver(now: number) {
    return now >= this.duration || this.matchedCount() >= PAIRS
  }

  /** 牌面是否朝上（已配對、或本次翻開） */
  isFaceUp(cell: number) {
    return this.cards[cell].owner !== null || this.flipped.includes(cell)
  }

  /** 本回合剩餘秒數 */
  turnRemaining(now: number) {
    return Math.max(0, this.turnSeconds - (now - this.turnStart))
  }

  tap(id: string, cell: number, now: number): TapResult {
    if (this.isOver(now) || this.phase !== 'pick' || id !== this.current || !this.connected.has(id)) return { kind: 'ignored' }
    if (!Number.isInteger(cell) || cell < 0 || cell >= this.cards.length) return { kind: 'ignored' }
    if (this.isFaceUp(cell)) return { kind: 'ignored' }
    if (now - this.turnStart >= this.turnSeconds) return { kind: 'ignored' }
    this.flipped.push(cell)
    if (this.flipped.length < 2) return { kind: 'first', cell }
    const [a, b] = this.flipped as [number, number]
    if (this.cards[a].symbol === this.cards[b].symbol) {
      this.cards[a].owner = id
      this.cards[b].owner = id
      this.pairs.set(id, (this.pairs.get(id) ?? 0) + 1)
      this.flipped = []
      this.turnStart = now // 配對成功：再翻一次，重新計時
      return { kind: 'match', cells: [a, b], symbol: this.cards[a].symbol }
    }
    this.phase = 'miss'
    this.missUntil = now + MISS_SHOW
    return { kind: 'miss', cells: [a, b] }
  }

  /** 每幀呼叫：處理亮牌結束、逾時 */
  tick(now: number): TickEvent {
    if (this.isOver(now)) return null
    if (this.phase === 'miss') {
      if (now < this.missUntil) return null
      return this.advance(now)
    }
    if (now - this.turnStart >= this.turnSeconds) {
      const who = this.current
      this.advance(now)
      return { kind: 'timeout', playerId: who }
    }
    return null
  }

  disconnect(id: string, now: number): TickEvent {
    this.connected.delete(id)
    if (id === this.current && this.phase === 'pick' && !this.isOver(now)) return this.advance(now)
    return null
  }

  reconnect(id: string, now = this.turnStart) {
    if (!this.pairs.has(id)) return
    // Everyone left. Give the first returning player a full turn, without
    // interrupting the reveal period of a mismatched pair.
    if (!this.connected.size && this.phase === 'pick' && !this.isOver(now)) {
      this.turnIdx = this.order.indexOf(id)
      this.turnStart = now
    }
    this.connected.add(id)
  }

  /** 蓋回翻開的牌、換下一位在線玩家（都不在線就維持原位，等人回來或時間到） */
  private advance(now: number): TickEvent {
    this.flipped = []
    this.phase = 'pick'
    this.turnStart = now
    this.turnsTaken += 1
    for (let step = 1; step <= this.order.length; step++) {
      const idx = (this.turnIdx + step) % this.order.length
      if (this.connected.has(this.order[idx])) {
        this.turnIdx = idx
        return { kind: 'turn', playerId: this.current }
      }
    }
    return { kind: 'turn', playerId: this.current }
  }

  /** 開局時若第一位不在線，往後找 */
  begin(now: number) {
    this.turnStart = now
    if (!this.connected.has(this.current)) {
      this.turnIdx = (this.turnIdx - 1 + this.order.length) % this.order.length
      this.advance(now)
      this.turnsTaken = 0
    }
  }

  scores(): Record<string, number> {
    return Object.fromEntries(this.pairs)
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.pairs.forEach((n, id) => (out[id] = `${n} 對`))
    return out
  }
}
