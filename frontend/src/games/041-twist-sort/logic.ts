/**
 * 041 旋轉分類：純規則，不碰畫面。
 * - 物品序列全員共用、同一時間落下；每件物品從上方落進漏斗，FALL 秒後從出口掉出
 * - 玩家左右傾斜（tilt.x）轉動漏斗出口：x < -ZONE 指向左籃、x > ZONE 指向右籃、中間指向中籃
 * - 掉出瞬間（以輸入的伺服器時間對照）出口指向哪個籃子就進哪個：正確 +1、錯誤 −1
 * - 掉落時間隨遊戲進行從 FALL_START 線性縮短到 FALL_END（越來越快）
 * - 原始分數 = 正確數 − 錯誤數（可能為負）
 */
export type Category = 'fruit' | 'can' | 'paper'
export const BASKETS: Category[] = ['fruit', 'can', 'paper']
export const CATEGORY_LABEL: Record<Category, string> = { fruit: '水果', can: '罐頭', paper: '紙類' }
export const CATEGORY_ICON: Record<Category, string> = { fruit: '🍎', can: '🥫', paper: '📄' }
export const ITEMS: Record<Category, string[]> = {
  fruit: ['🍎', '🍌', '🍇', '🍊', '🍓', '🍐'],
  can: ['🥫'],
  paper: ['📄', '📰', '📦', '📚', '✉️'],
}

export const ZONE = 0.33
export const FIRST_DROP = 0.6
export const FALL_START = 2.2
export const FALL_END = 0.9
export const GAP = 0.25
/** 傾斜歷史保留多久（毫秒） */
const HISTORY_MS = 4000

export interface Item {
  index: number
  cat: Category
  emoji: string
  spawn: number // 遊戲時間（秒）
  land: number
  resolved: boolean
}

export interface Sorter {
  tiltX: number
  /** 以伺服器時間排序的傾斜紀錄 */
  history: { at: number; x: number }[]
  score: number
  correct: number
  wrong: number
  streak: number
}

export interface Landing {
  item: Item
  results: { playerId: string; basket: number; correct: boolean }[]
}

export function basketFor(x: number) {
  if (x < -ZONE) return 0
  if (x > ZONE) return 2
  return 1
}

export function fallTime(t: number, duration: number) {
  const k = Math.max(0, Math.min(1, t / duration))
  return FALL_START + (FALL_END - FALL_START) * k
}

/** 依亂數產生整回合共用的物品序列（落地時間超過 duration 的不產生） */
export function generateItems(random: () => number, duration: number, gap = GAP): Item[] {
  const out: Item[] = []
  let t = FIRST_DROP
  let prev: Category | null = null
  let repeat = 0
  for (let i = 0; i < 500; i++) {
    const fall = fallTime(t, duration)
    if (t + fall > duration) break
    let cat = BASKETS[Math.floor(random() * 3) % 3]
    // 同一類最多連續 3 個，避免整局都不用動
    if (cat === prev && repeat >= 2) cat = BASKETS[(BASKETS.indexOf(cat) + 1 + Math.floor(random() * 2)) % 3]
    repeat = cat === prev ? repeat + 1 : 0
    prev = cat
    const list = ITEMS[cat]
    out.push({ index: i, cat, emoji: list[Math.floor(random() * list.length) % list.length], spawn: t, land: t + fall, resolved: false })
    t += fall + gap
  }
  return out
}

export class TwistSortLogic {
  sorters = new Map<string, Sorter>()
  next = 0 // 下一件尚未結算的物品

  constructor(
    ids: string[],
    readonly items: Item[],
    readonly duration: number,
  ) {
    ids.forEach((id) => this.sorters.set(id, { tiltX: 0, history: [], score: 0, correct: 0, wrong: 0, streak: 0 }))
  }

  /** atMs：輸入發生的伺服器時間 */
  setTilt(id: string, x: number, atMs: number) {
    const s = this.sorters.get(id)
    if (!s) return
    const v = Math.max(-1, Math.min(1, Number.isFinite(x) ? x : 0))
    s.tiltX = v
    // 封包可能亂序：插入到正確位置
    let i = s.history.length
    while (i > 0 && s.history[i - 1].at > atMs) i--
    s.history.splice(i, 0, { at: atMs, x: v })
    const cut = s.history[s.history.length - 1].at - HISTORY_MS
    while (s.history.length > 1 && s.history[1].at <= cut) s.history.shift()
  }

  /** 在伺服器時間 atMs 時，這位玩家的傾斜 x（取該時間點之前最後一筆，沒有紀錄就 0） */
  tiltAt(id: string, atMs: number) {
    const s = this.sorters.get(id)
    if (!s) return 0
    let x = 0
    for (const h of s.history) {
      if (h.at > atMs) break
      x = h.x
    }
    return x
  }

  /** 目前畫面上正在掉的物品 */
  current(now: number): Item | undefined {
    const it = this.items[this.next]
    if (!it || now < it.spawn || now >= this.duration) return undefined
    return it
  }

  /**
   * 結算落地時間 ≤ judgeUpTo 的物品。toMs 把遊戲時間（秒）換成伺服器時間（毫秒），
   * 用來查「落地那一刻」的傾斜值，抵消網路延遲。
   */
  step(judgeUpTo: number, toMs: (gameSec: number) => number): Landing[] {
    const out: Landing[] = []
    while (this.next < this.items.length) {
      const it = this.items[this.next]
      if (it.land > judgeUpTo || it.land > this.duration) break
      it.resolved = true
      this.next++
      const landMs = toMs(it.land)
      const results: Landing['results'] = []
      this.sorters.forEach((s, id) => {
        const basket = basketFor(this.tiltAt(id, landMs))
        const correct = BASKETS[basket] === it.cat
        if (correct) {
          s.score += 1
          s.correct += 1
          s.streak += 1
        } else {
          s.score -= 1
          s.wrong += 1
          s.streak = 0
        }
        results.push({ playerId: id, basket, correct })
      })
      out.push({ item: it, results })
    }
    return out
  }

  isOver(now: number) {
    return now >= this.duration || (this.next >= this.items.length && now >= (this.items[this.items.length - 1]?.land ?? 0))
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.sorters.forEach((s, id) => (out[id] = s.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.sorters.forEach((s, id) => (out[id] = `✅${s.correct} ❌${s.wrong}`))
    return out
  }
}
