/**
 * 106 果汁工廠（合作）：純規則，不碰畫面。
 * - 流水線三站：0 榨汁（橘子／蘋果）、1 裝瓶（大瓶／小瓶）、2 出貨（A 店／B 店）
 * - 依人數把玩家分到三站；2 人時一人兼兩站。回合過半「換班」一次，讓每人都輪到不同站
 * - 訂單板依序出單（品項＋瓶型＋店），三站依序做對才完成一單；目前這一站按錯該單作廢；
 *   還沒輪到的站按了不算（也不罰）；每單有 ORDER_TIME 秒期限，逾時作廢
 * - 個人原始分數 = 自己在「完成訂單」中的正確操作次數 + 全隊完成數 × TEAM_BONUS
 */
export type Station = 0 | 1 | 2
export const STATION_NAME = ['榨汁站', '裝瓶站', '出貨站'] as const

export interface Choice {
  id: string
  label: string
  station: Station
  color: string
}
export const CHOICES: Choice[] = [
  { id: 'orange', label: '🍊 榨橘子', station: 0, color: '#ff8c1a' },
  { id: 'apple', label: '🍎 榨蘋果', station: 0, color: '#e63946' },
  { id: 'big', label: '🍾 大瓶', station: 1, color: '#3a86ff' },
  { id: 'small', label: '🥤 小瓶', station: 1, color: '#00b4d8' },
  { id: 'shopA', label: '🏪 送 A 店', station: 2, color: '#2ec27e' },
  { id: 'shopB', label: '🏬 送 B 店', station: 2, color: '#9b5de5' },
]
export const choice = (id: string) => CHOICES.find((c) => c.id === id)

export const ORDER_TIME = 12
export const ORDER_GAP = 0.6
export const TEAM_BONUS = 5

export interface Order {
  no: number
  need: [string, string, string] // 各站正確的按鈕 id
  step: number // 0..3
  credits: string[] // 每一步做對的人
  startAt: number
  doneAt: number | null
  scrappedAt: number | null
  scrapReason: 'wrong' | 'timeout' | null
}

/** 依人數分站；shift = 換班次數 */
export function assignStations(ids: string[], shift: number): Map<string, Station[]> {
  const out = new Map<string, Station[]>()
  if (ids.length === 1) {
    out.set(ids[0], [0, 1, 2])
    return out
  }
  if (ids.length === 2) {
    const a = shift % 2 === 0 ? 0 : 1
    out.set(ids[a], [0, 2])
    out.set(ids[1 - a], [1])
    return out
  }
  ids.forEach((id, i) => out.set(id, [((i + shift) % 3) as Station]))
  return out
}

export type PressResult =
  | { kind: 'ignored' }
  | { kind: 'wait' } // 還沒輪到這一站
  | { kind: 'ok'; order: Order; completed: boolean }
  | { kind: 'wrong'; order: Order }

export class JuiceLogic {
  orders: Order[] = []
  completed = 0
  scrapped = 0
  shift = 0
  private offline = new Set<string>()
  stations: Map<string, Station[]>
  ops = new Map<string, number>()

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private random: () => number,
    readonly orderSeconds = ORDER_TIME,
  ) {
    this.stations = assignStations(ids, 0)
    ids.forEach((id) => this.ops.set(id, 0))
    // 預先產生前幾張單，訂單板可以顯示接下來的單
    for (let i = 0; i < 4; i++) this.makeOrder()
    this.orders[0].startAt = 0
  }

  private makeOrder() {
    const pick = (a: string, b: string) => (this.random() < 0.5 ? a : b)
    this.orders.push({
      no: this.orders.length + 1,
      need: [pick('orange', 'apple'), pick('big', 'small'), pick('shopA', 'shopB')],
      step: 0,
      credits: [],
      startAt: Infinity,
      doneAt: null,
      scrappedAt: null,
      scrapReason: null,
    })
  }

  /** 目前在做的單（下一張還在間隔中時回傳 null） */
  current(now: number): Order | null {
    const o = this.orders.find((x) => x.doneAt === null && x.scrappedAt === null)
    if (!o || now < o.startAt) return null
    return o
  }

  /** 接下來的單（含目前這張） */
  upcoming(k = 3): Order[] {
    return this.orders.filter((x) => x.doneAt === null && x.scrappedAt === null).slice(0, k)
  }

  /** 最近結束的單（畫面特效用） */
  lastFinished(): Order | null {
    const done = this.orders.filter((x) => x.doneAt !== null || x.scrappedAt !== null)
    return done.at(-1) ?? null
  }

  private reassign() {
    this.stations = assignStations(this.ids.filter((id) => !this.offline.has(id)), this.shift)
  }

  setConnected(id: string, online: boolean) {
    if (!this.ops.has(id)) return
    if (online) this.offline.delete(id)
    else this.offline.add(id)
    this.reassign()
  }

  stationsOf(id: string): Station[] {
    return this.stations.get(id) ?? []
  }

  buttonsOf(id: string): Choice[] {
    const st = this.stationsOf(id)
    return CHOICES.filter((c) => st.includes(c.station))
  }

  /** 一張單結束（完成或作廢）後補單，下一張在 ORDER_GAP 秒後開始 */
  private next(now: number) {
    while (this.orders.filter((x) => x.doneAt === null && x.scrappedAt === null).length < 4) this.makeOrder()
    const next = this.orders.find((x) => x.doneAt === null && x.scrappedAt === null)!
    next.startAt = now + ORDER_GAP
  }

  press(id: string, buttonId: string, now: number): PressResult {
    const c = choice(buttonId)
    if (!c || !this.ops.has(id) || this.isOver(now)) return { kind: 'ignored' }
    if (!this.stationsOf(id).includes(c.station)) return { kind: 'ignored' }
    const o = this.current(now)
    if (!o) return { kind: 'ignored' }
    if (o.step !== c.station) return { kind: 'wait' }
    if (o.need[o.step] !== buttonId) {
      o.scrappedAt = now
      o.scrapReason = 'wrong'
      this.scrapped += 1
      this.next(now)
      return { kind: 'wrong', order: o }
    }
    o.credits.push(id)
    o.step += 1
    if (o.step >= 3) {
      o.doneAt = now
      this.completed += 1
      o.credits.forEach((p) => this.ops.set(p, (this.ops.get(p) ?? 0) + 1))
      this.next(now)
      return { kind: 'ok', order: o, completed: true }
    }
    return { kind: 'ok', order: o, completed: false }
  }

  /** 每幀呼叫：處理逾時與換班。回傳 { timeout: 是否有單逾時, shifted: 是否剛換班 } */
  tick(now: number) {
    let timeout = false
    let shifted = false
    const o = this.current(now)
    if (o && now - o.startAt >= this.orderSeconds) {
      o.scrappedAt = now
      o.scrapReason = 'timeout'
      this.scrapped += 1
      this.next(now)
      timeout = true
    }
    if (this.shift === 0 && now >= this.duration / 2) {
      this.shift = 1
      this.reassign()
      shifted = true
    }
    return { timeout, shifted }
  }

  isOver(now: number) {
    return now >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.ops.forEach((n, id) => (out[id] = n + this.completed * TEAM_BONUS))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.ops.forEach((n, id) => (out[id] = `正確 ${n} 次・全隊 ${this.completed} 單`))
    return out
  }
}
