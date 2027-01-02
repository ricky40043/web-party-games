/**
 * 058 價格猜猜：純規則，不碰畫面。
 * - 共 QUESTIONS 題，從題庫（ITEMS，台灣常見參考價）隨機抽
 * - 手機觸控板當滑桿：x 0..1 以對數刻度對應 NT$0～本題上限（priceMax：≥ 參考價 2 倍的整數級距）
 * - 手指按著時隨時更新價格，放開（drag down=0）就鎖定；時間到還按著的人以當下位置為答案；沒碰過的人這題 0 分
 * - 本題開始前就送出的舊輸入（控制器心跳會重送最後一筆）不算：要先在本題按下過才會鎖定
 * - 得分 = round(100 × max(0, 1 − 誤差百分比))；最接近的人（可能同時多人）再 +CLOSEST_BONUS
 */
import { shuffle } from '@/sdk/random'

export const QUESTIONS = 8
export const QUESTION_TIME = 10
export const REVEAL_TIME = 2.5
export const CLOSEST_BONUS = 20
const LOG_SPAN = 3 // x=1 時 10^3

export interface Item {
  emoji: string
  name: string
  desc: string
  price: number // 參考價（新台幣）
}

/** 原創題庫：價格為台灣常見的大約售價，僅供遊戲參考 */
export const ITEMS: Item[] = [
  { emoji: '🧋', name: '珍珠奶茶', desc: '手搖飲大杯，半糖少冰', price: 60 },
  { emoji: '🍙', name: '超商御飯糰', desc: '鮪魚口味一個', price: 35 },
  { emoji: '🥚', name: '一盒雞蛋', desc: '超市洗選蛋 10 顆裝', price: 75 },
  { emoji: '🧻', name: '抽取式衛生紙', desc: '一袋 12 包的家庭號', price: 199 },
  { emoji: '☂️', name: '自動折疊傘', desc: '一鍵開收、抗風款', price: 390 },
  { emoji: '🎧', name: '藍牙無線耳機', desc: '入門款真無線耳機', price: 990 },
  { emoji: '📱', name: '旗艦智慧型手機', desc: '最新一代、256GB', price: 32900 },
  { emoji: '🍱', name: '排骨便當', desc: '自助餐店外帶一份', price: 100 },
  { emoji: '☕', name: '超商大杯拿鐵', desc: '熱的，現煮', price: 65 },
  { emoji: '🧴', name: '洗髮精', desc: '開架品牌 700ml 一瓶', price: 189 },
  { emoji: '🪥', name: '電動牙刷', desc: '入門款、附一個刷頭', price: 890 },
  { emoji: '🍜', name: '泡麵', desc: '便利商店單包裝一包', price: 30 },
  { emoji: '🎬', name: '電影票', desc: '數位版全票一張', price: 330 },
  { emoji: '🍍', name: '鳳梨酥禮盒', desc: '12 入伴手禮', price: 450 },
  { emoji: '💡', name: 'LED 燈泡', desc: '13W 白光一顆', price: 99 },
  { emoji: '🧸', name: '夾娃娃', desc: '娃娃機玩一次', price: 10 },
  { emoji: '🛵', name: '機車', desc: '125cc 全新速克達', price: 75000 },
  { emoji: '🍕', name: '大披薩', desc: '外送 12 吋一個', price: 499 },
  { emoji: '👟', name: '慢跑鞋', desc: '運動品牌入門款', price: 2980 },
  { emoji: '🌀', name: '電風扇', desc: '14 吋 DC 立扇', price: 1290 },
  { emoji: '🍚', name: '白米', desc: '超市 3 公斤一包', price: 249 },
  { emoji: '🥤', name: '寶特瓶飲料', desc: '600ml 茶飲一瓶', price: 30 },
  { emoji: '📚', name: '小說', desc: '平裝中文小說一本', price: 350 },
  { emoji: '🔋', name: '行動電源', desc: '10000mAh 快充款', price: 690 },
  { emoji: '🎂', name: '生日蛋糕', desc: '6 吋鮮奶油水果蛋糕', price: 680 },
  { emoji: '🚇', name: '捷運單程票', desc: '短程一段', price: 20 },
  { emoji: '❄️', name: '分離式冷氣', desc: '變頻一對一、4～5 坪，含基本安裝', price: 26900 },
  { emoji: '🎮', name: '電玩主機', desc: '最新家用遊戲主機一台', price: 15980 },
]

const LADDER = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000]

/** 本題滑桿最右邊的價格：≥ 參考價 2 倍的最小級距 */
export function priceMax(price: number) {
  return LADDER.find((v) => v >= price * 2) ?? price * 2
}

/** 讓價格看起來像標價 */
export function nicePrice(p: number) {
  if (p < 100) return Math.round(p)
  if (p < 1000) return Math.round(p / 5) * 5
  if (p < 10000) return Math.round(p / 10) * 10
  return Math.round(p / 100) * 100
}

/** 滑桿位置 x（0..1）→ 價格（對數刻度，x=0 為 0 元，x=1 為上限） */
export function xToPrice(x: number, max: number) {
  const t = Math.min(1, Math.max(0, x))
  return nicePrice((max * (Math.pow(10, LOG_SPAN * t) - 1)) / (Math.pow(10, LOG_SPAN) - 1))
}

/** 價格 → 滑桿位置（畫刻度用） */
export function priceToX(p: number, max: number) {
  const v = 1 + (Math.max(0, p) / max) * (Math.pow(10, LOG_SPAN) - 1)
  return Math.min(1, Math.log10(v) / LOG_SPAN)
}

export function scoreFor(guess: number, price: number) {
  const err = Math.abs(guess - price) / price
  return { err, points: Math.round(100 * Math.max(0, 1 - err)) }
}

export function formatPrice(p: number) {
  return `NT$${p.toLocaleString('en-US')}`
}

export interface Answer {
  guess: number
  err: number
  points: number
  bonus: number
}

interface Hand {
  touched: boolean // 本題按下過
  x: number | null
  locked: boolean
}

export type Phase = 'playing' | 'reveal' | 'over'
export type DragResult = 'ignored' | 'move' | 'lock'

export class PriceGuessLogic {
  round = 0
  phase: Phase = 'playing'
  phaseStart = 0
  readonly items: Item[]
  readonly ids: string[]
  connected = new Set<string>()
  hands = new Map<string, Hand>()
  /** 每題每人的答案（沒作答的人不在裡面） */
  answers: Map<string, Answer>[] = []
  totals = new Map<string, number>()

  constructor(
    ids: string[],
    random: () => number,
    readonly duration: number,
    items?: Item[],
    readonly questionCount = QUESTIONS,
  ) {
    this.ids = ids
    this.items = items ?? shuffle(ITEMS, random).slice(0, this.questionCount)
    ids.forEach((id) => {
      this.connected.add(id)
      this.totals.set(id, 0)
    })
    this.answers = this.items.map(() => new Map())
    this.resetHands()
  }

  private resetHands() {
    this.ids.forEach((id) => this.hands.set(id, { touched: false, x: null, locked: false }))
  }

  get item() {
    return this.items[Math.min(this.round, this.items.length - 1)]
  }

  get max() {
    return priceMax(this.item.price)
  }

  /** 目前手指位置對應的價格（沒碰過回傳 null） */
  current(id: string) {
    const h = this.hands.get(id)
    return h && h.x !== null ? xToPrice(h.x, this.max) : null
  }

  isLocked(id: string) {
    return this.hands.get(id)?.locked ?? false
  }

  /** at：輸入發生當下的遊戲時間（秒） */
  drag(id: string, x: number, down: boolean, at: number): DragResult {
    const h = this.hands.get(id)
    if (!h || this.phase !== 'playing' || h.locked || !Number.isFinite(x)) return 'ignored'
    if (at < this.phaseStart) return 'ignored' // 上一題留下來的心跳
    if (down) {
      h.touched = true
      h.x = Math.min(1, Math.max(0, x))
      return 'move'
    }
    if (!h.touched) return 'ignored'
    h.x = Math.min(1, Math.max(0, x))
    this.lock(id)
    return 'lock'
  }

  /** 離散 tap：等同按下（快速點一下時，連續的 down=1 可能被合併掉） */
  tap(id: string, x: number, at: number): DragResult {
    return this.drag(id, x, true, at)
  }

  private lock(id: string) {
    const h = this.hands.get(id)!
    if (h.locked || h.x === null) return
    h.locked = true
    const guess = xToPrice(h.x, this.max)
    const { err, points } = scoreFor(guess, this.item.price)
    this.answers[this.round].set(id, { guess, err, points, bonus: 0 })
  }

  /** 斷線：手指狀態歸零（已鎖定的答案保留） */
  release(id: string) {
    const h = this.hands.get(id)
    if (!h || h.locked) return
    h.touched = false
    h.x = null
  }

  /** 結算本題：還按著的人以當下位置鎖定，最接近者加分 */
  private settle() {
    this.ids.forEach((id) => {
      const h = this.hands.get(id)!
      if (h.touched && !h.locked) this.lock(id)
    })
    const ans = this.answers[this.round]
    if (ans.size) {
      const best = Math.min(...[...ans.values()].map((a) => a.err))
      ans.forEach((a) => {
        if (a.err - best < 1e-9) a.bonus = CLOSEST_BONUS
      })
    }
    ans.forEach((a, id) => this.totals.set(id, this.totals.get(id)! + a.points + a.bonus))
  }

  advance(now: number): 'reveal' | 'next' | 'over' | null {
    if (this.phase === 'over') return null
    if (now >= this.duration) {
      if (this.phase === 'playing') this.settle()
      this.phase = 'over'
      return 'over'
    }
    if (this.phase === 'playing') {
      const active = this.ids.filter((id) => this.connected.has(id))
      const allLocked = active.length > 0 && active.every((id) => this.isLocked(id))
      if (allLocked || now - this.phaseStart >= QUESTION_TIME) {
        this.settle()
        this.phase = 'reveal'
        this.phaseStart = now
        return 'reveal'
      }
      return null
    }
    if (now - this.phaseStart >= REVEAL_TIME) {
      if (this.round + 1 >= this.items.length) {
        this.phase = 'over'
        return 'over'
      }
      this.round += 1
      this.phase = 'playing'
      this.phaseStart = now
      this.resetHands()
      return 'next'
    }
    return null
  }

  isOver(now: number) {
    return this.phase === 'over' || now >= this.duration
  }

  scores(): Record<string, number> {
    return Object.fromEntries(this.ids.map((id) => [id, this.totals.get(id)!]))
  }

  details(): Record<string, string> {
    return Object.fromEntries(
      this.ids.map((id) => {
        const errs = this.answers.flatMap((m) => (m.has(id) ? [m.get(id)!.err] : []))
        if (!errs.length) return [id, '沒有作答']
        const avg = (errs.reduce((a, b) => a + b, 0) / errs.length) * 100
        return [id, `${errs.length} 題，平均誤差 ${avg.toFixed(0)}%・${this.totals.get(id)} 分`]
      }),
    )
  }
}
