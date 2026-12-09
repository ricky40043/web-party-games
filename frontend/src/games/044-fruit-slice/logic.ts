/**
 * 044 水果切切：純規則，不碰畫面。
 * - 每人一個果盤（0..1 正規化座標，y 向下）；水果出場序列全員共用（同一個種子），各自切各自的
 * - 水果從底下拋出，受重力落下；位置只由時間決定
 * - 手機上連續兩個 drag 點（同一筆、間隔 ≤ GAP_MS）速度 ≥ BLADE_SPEED 才算刀光
 * - 刀光線段碰到水果（點到線段距離 ≤ 半徑＋BLADE_W）就切開：第 k 個連段（COMBO_WINDOW 秒內、同一筆）
 *   得 1 + min(k-1, MAX_BONUS) 分；切到炸彈 −BOMB_PENALTY 並中斷連段
 * - 時間到結束；原始分數 = 總分（可能為負）
 */
export const GRAVITY = 1.5
export const LAUNCH_Y = 1.12
export const FRUIT_R = 0.075
export const BLADE_W = 0.02
export const BLADE_SPEED = 1.5 // 果盤寬 / 秒
export const GAP_MS = 250
export const COMBO_WINDOW = 0.4
export const MAX_BONUS = 3
export const BOMB_PENALTY = 5
export const BOMB = '💣'
export const FRUITS = ['🍉', '🍊', '🍎', '🍍', '🥝', '🍋', '🍑', '🍐', '🥭', '🍇']

export interface Pt {
  x: number
  y: number
}

export interface Item {
  id: number
  t0: number // 出場時間（遊戲秒）
  x0: number
  vx: number
  vy: number // 負值往上
  kind: string
  bomb: boolean
  tEnd: number // 落出果盤的時間
}

export interface Slicer {
  score: number
  cut: Map<number, number> // item id → 切開的遊戲時間
  fruits: number
  bombs: number
  bestCombo: number
  combo: number
  lastCutAt: number
  last: { x: number; y: number; ms: number } | null // 這一筆上一個點
}

export interface SwipeResult {
  blade: boolean // 這一段算刀光
  cuts: { item: Item; points: number; combo: number }[]
  bomb: boolean
}

const NONE: SwipeResult = { blade: false, cuts: [], bomb: false }

export function itemPos(it: Item, t: number): Pt {
  const dt = t - it.t0
  return { x: it.x0 + it.vx * dt, y: LAUNCH_Y + it.vy * dt + 0.5 * GRAVITY * dt * dt }
}

/** 點到線段距離 */
export function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const L2 = dx * dx + dy * dy
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** 產生整場的出場序列（全員共用） */
export function makeSchedule(rnd: () => number, duration: number): Item[] {
  const items: Item[] = []
  let t = 0.6
  let id = 0
  while (t < duration - 1.2) {
    const progress = t / duration
    const n = rnd() < 0.18 + progress * 0.25 ? 3 : rnd() < 0.5 ? 2 : 1
    for (let k = 0; k < n; k++) {
      const x0 = 0.15 + rnd() * 0.7
      const apex = 0.12 + rnd() * 0.3
      const vy = -Math.sqrt(2 * GRAVITY * (LAUNCH_Y - apex))
      const vx = (0.5 - x0) * (0.3 + rnd() * 0.5)
      const bomb = t > 2 && rnd() < 0.15
      const t0 = t + k * 0.12
      items.push({
        id: id++,
        t0,
        x0,
        vx,
        vy,
        bomb,
        kind: bomb ? BOMB : FRUITS[Math.min(FRUITS.length - 1, Math.floor(rnd() * FRUITS.length))],
        tEnd: t0 + (2 * -vy) / GRAVITY + 0.1,
      })
    }
    t += 1.0 - progress * 0.4 + rnd() * 0.3
  }
  return items
}

export class FruitLogic {
  slicers = new Map<string, Slicer>()
  items: Item[]

  constructor(
    ids: string[],
    rnd: () => number,
    readonly duration: number,
    readonly bombPenalty = BOMB_PENALTY,
  ) {
    this.items = makeSchedule(rnd, duration)
    ids.forEach((id) =>
      this.slicers.set(id, { score: 0, cut: new Map(), fruits: 0, bombs: 0, bestCombo: 0, combo: 0, lastCutAt: -9, last: null }),
    )
  }

  /** t 時刻在空中的物件 */
  active(t: number) {
    return this.items.filter((it) => t >= it.t0 && t <= it.tEnd)
  }

  /** 手指按下：新的一筆，不和上一筆連線 */
  penDown(id: string, p: Pt, ms: number, now: number) {
    const s = this.slicers.get(id)
    if (!s || this.isOver(now)) return
    s.last = { x: p.x, y: p.y, ms }
    s.combo = 0
  }

  /** drag：ms＝輸入時間（伺服器時鐘），now＝遊戲時間（秒，水果位置） */
  swipe(id: string, p: Pt, down: boolean, ms: number, now: number): SwipeResult {
    const s = this.slicers.get(id)
    if (!s || this.isOver(now)) return NONE
    const prev = s.last
    s.last = down ? { x: p.x, y: p.y, ms } : null
    if (!prev) return NONE
    const dtMs = ms - prev.ms
    if (dtMs > GAP_MS || dtMs < 0) return NONE
    const len = Math.hypot(p.x - prev.x, p.y - prev.y)
    if (len === 0 || len / Math.max(0.02, dtMs / 1000) < BLADE_SPEED) {
      s.combo = 0 // 停下來就斷連段
      return NONE
    }
    const res: SwipeResult = { blade: true, cuts: [], bomb: false }
    // 依沿著刀光的先後切
    const hits = this.active(now)
      .filter((it) => !s.cut.has(it.id))
      .map((it) => ({ it, pos: itemPos(it, now) }))
      .filter(({ pos }) => segDist(pos, prev, p) <= FRUIT_R + BLADE_W)
      .sort((a, b) => Math.hypot(a.pos.x - prev.x, a.pos.y - prev.y) - Math.hypot(b.pos.x - prev.x, b.pos.y - prev.y))
    for (const { it } of hits) {
      s.cut.set(it.id, now)
      if (it.bomb) {
        s.score -= this.bombPenalty
        s.bombs += 1
        s.combo = 0
        res.bomb = true
        continue
      }
      s.combo = now - s.lastCutAt <= COMBO_WINDOW && s.combo > 0 ? s.combo + 1 : 1
      s.lastCutAt = now
      s.bestCombo = Math.max(s.bestCombo, s.combo)
      const points = 1 + Math.min(s.combo - 1, MAX_BONUS)
      s.score += points
      s.fruits += 1
      res.cuts.push({ item: it, points, combo: s.combo })
    }
    return res
  }

  /** 斷線：收刀 */
  release(id: string) {
    const s = this.slicers.get(id)
    if (s) {
      s.last = null
      s.combo = 0
    }
  }

  isOver(now: number) {
    return now >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.slicers.forEach((s, id) => (out[id] = s.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.slicers.forEach(
      (s, id) => (out[id] = `${s.score} 分（切 ${s.fruits} 顆${s.bombs ? `、炸 ${s.bombs} 次` : ''}，最高 ${s.bestCombo} 連）`),
    )
    return out
  }
}
