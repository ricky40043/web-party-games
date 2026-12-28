/**
 * 092 果菜採收：純規則，不碰畫面。
 * - 2 隊各有一片菜園，兩隊照同一串訂單出貨（例如「3🥕 2🍅 1🥬」）
 * - 每位隊員只負責 1～2 種蔬果（1 人隊負責全部），按下就採收 1 個放進籃子
 * - 籃子湊齊訂單自動出貨 +1、換下一張；某種已經夠了還採 = 爛掉，扣採的人 ROT_PENALTY 分
 * - 個人原始分數 = (自己採到且被用進「已出貨」訂單的數量 − 爛掉數 × ROT_PENALTY) × 人數補正
 *   （隊伍總分 = 隊員相加 = 出貨用掉的蔬果數 − 爛掉扣分；人少的隊用 teams.handicap 補正）
 */
import { shuffle } from '@/sdk/random'
import { handicap, makeTeams, type Team } from '@/sdk/teams'

export const KINDS = [
  { emoji: '🥕', name: '胡蘿蔔', color: '#ff8c1a' },
  { emoji: '🍅', name: '番茄', color: '#ff4d4d' },
  { emoji: '🥬', name: '高麗菜', color: '#2ec27e' },
]
export const ROT_PENALTY = 1
export const MIN_GAP_MS = 120
export const ORDER_COUNT = 60

export type Counts = [number, number, number]

/** 產生訂單：每張 3～6 個、至少 2 種、每種最多 3 個；前幾張比較小 */
export function makeOrders(random: () => number, n = ORDER_COUNT): Counts[] {
  const out: Counts[] = []
  while (out.length < n) {
    const maxTotal = out.length < 2 ? 4 : 6
    const c: Counts = [0, 1, 2].map(() => Math.floor(random() * 4)) as Counts
    const total = c[0] + c[1] + c[2]
    const kinds = c.filter((x) => x > 0).length
    if (total < 3 || total > maxTotal || kinds < 2) continue
    out.push(c)
  }
  return out
}

/** 分工：1 人全包；2 人各 2 種（中間那種兩人都有）；3 人以上前 3 人各 1 種，之後的人各 2 種 */
export function assignRoles(members: string[], random: () => number): Map<string, number[]> {
  const k = shuffle([0, 1, 2], random)
  const out = new Map<string, number[]>()
  members.forEach((m, i) => {
    if (members.length === 1) out.set(m, [0, 1, 2])
    else if (members.length === 2) out.set(m, i === 0 ? [k[0], k[1]].sort() : [k[1], k[2]].sort())
    else if (i < 3) out.set(m, [k[i]])
    else out.set(m, [k[i % 3], k[(i + 1) % 3]].sort())
  })
  return out
}

export function orderText(c: Counts) {
  return c.map((n, i) => (n ? `${n}${KINDS[i].emoji}` : '')).filter(Boolean).join(' ')
}

export interface Garden {
  team: Team
  order: number // 目前第幾張訂單
  shipped: number
  basket: Counts
  /** 目前籃子裡每一個是誰採的（出貨時才算進個人） */
  pending: string[]
  rot: number
  lastShipAt: number
}

export type PickResult = 'ignored' | 'picked' | 'rot' | 'ship'

export class ProducePickLogic {
  readonly gardens: Garden[]
  readonly gardenOf = new Map<string, Garden>()
  readonly roles = new Map<string, number[]>()
  readonly used = new Map<string, number>()
  readonly rotted = new Map<string, number>()
  readonly factor: Record<string, number>
  private readonly offline = new Set<string>()
  private readonly original = new Map<string, number[]>()
  private lastPress = new Map<string, number>()

  constructor(
    readonly ids: string[],
    readonly orders: Counts[],
    readonly duration: number,
    random: () => number,
    teamList?: Team[],
    readonly rotPenalty = ROT_PENALTY,
  ) {
    const tl = teamList ?? makeTeams(ids, 2, random)
    this.factor = handicap(tl)
    this.gardens = tl.map((team) => ({ team, order: 0, shipped: 0, basket: [0, 0, 0], pending: [], rot: 0, lastShipAt: -Infinity }))
    this.gardens.forEach((g) => {
      g.team.members.forEach((m) => this.gardenOf.set(m, g))
      assignRoles(g.team.members, random).forEach((v, k) => {
        this.original.set(k, v)
        this.roles.set(k, v)
      })
    })
    ids.forEach((id) => {
      this.used.set(id, 0)
      this.rotted.set(id, 0)
    })
  }

  /** 斷線只移交無人採收的種類，避免整隊卡單。重連時恢復原分工。 */
  setConnected(id: string, connected: boolean): string[] {
    const garden = this.gardenOf.get(id)
    if (!garden) return []
    if (connected) this.offline.delete(id)
    else this.offline.add(id)
    const active = garden.team.members.filter(m => !this.offline.has(m))
    for (const m of garden.team.members) {
      this.roles.set(m, this.offline.has(m) ? [] : [...this.original.get(m)!])
    }
    if (!active.length) return []
    for (let k = 0; k < KINDS.length; k++) {
      if (active.some(m => this.roles.get(m)!.includes(k))) continue
      const owner = active.reduce((a,b) => this.roles.get(a)!.length <= this.roles.get(b)!.length ? a : b)
      this.roles.get(owner)!.push(k)
    }
    return active
  }

  need(g: Garden): Counts {
    return this.orders[g.order % this.orders.length]
  }

  /** atMs：伺服器時鐘的輸入時間；gameTime：遊戲時間（秒） */
  pick(id: string, kind: number, atMs: number, gameTime: number): PickResult {
    const g = this.gardenOf.get(id)
    if (!g || this.isOver(gameTime)) return 'ignored'
    if (!(this.roles.get(id) ?? []).includes(kind)) return 'ignored'
    if (atMs - (this.lastPress.get(id) ?? -Infinity) < MIN_GAP_MS) return 'ignored'
    this.lastPress.set(id, atMs)
    const need = this.need(g)
    if (g.basket[kind] >= need[kind]) {
      g.rot++
      this.rotted.set(id, (this.rotted.get(id) ?? 0) + 1)
      return 'rot'
    }
    g.basket[kind]++
    g.pending.push(id)
    if (g.basket.every((v, i) => v === need[i])) {
      g.pending.forEach((m) => this.used.set(m, (this.used.get(m) ?? 0) + 1))
      g.pending = []
      g.basket = [0, 0, 0]
      g.shipped++
      g.order++
      g.lastShipAt = gameTime
      return 'ship'
    }
    return 'picked'
  }

  isOver(gameTime: number) {
    return gameTime >= this.duration
  }

  teamScore(g: Garden) {
    return g.team.members.reduce((s, m) => s + this.scoreOf(m), 0)
  }

  private scoreOf(id: string) {
    const g = this.gardenOf.get(id)
    const f = g ? (this.factor[g.team.id] ?? 1) : 1
    const raw = (this.used.get(id) ?? 0) - (this.rotted.get(id) ?? 0) * this.rotPenalty
    return Math.round(raw * f * 1000) / 1000
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.ids.forEach((id) => (out[id] = this.scoreOf(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.ids.forEach((id) => {
      const g = this.gardenOf.get(id)
      if (!g) return
      const rot = this.rotted.get(id) ?? 0
      const lost = g.team.members.reduce((n, m) => n + (this.rotted.get(m) ?? 0), 0) * this.rotPenalty
      const total = Math.round(this.teamScore(g) * 10) / 10
      out[id] = `${g.team.name} ${total} 分（出貨 ${g.shipped} 張，爛掉扣 ${lost}）｜你採 ${this.used.get(id) ?? 0}、爛 ${rot}`
    })
    return out
  }
}
