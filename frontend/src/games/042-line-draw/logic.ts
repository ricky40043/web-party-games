/**
 * 042 一筆畫：純規則，不碰畫面。
 * - 共 ROUNDS 題，每題給一個目標圖形（點列定義），限時 DRAW_TIME 秒，之後公布 REVEAL_TIME 秒
 * - 手指按下到放開為一筆（tap / drag down=1 開始，drag down=0 結束）；可重畫，以最後一筆有效筆畫為準
 * - 評分：兩條路徑重新取樣成 SAMPLES 點、平移到重心、依外框縮放，算對應點平均距離，換成 0～100 分
 *   （正反方向都試；封閉圖形再試不同起點，所以從哪裡開始畫、往哪個方向畫都可以）
 * - 連續輸入合併成 25Hz，點很稀：取樣用線性內插，不依賴點的密度
 * - 原始分數 = 各題分數總和
 */
export const ROUNDS = 4
export const DRAW_TIME = 8
export const REVEAL_TIME = 1.5
export const SAMPLES = 64
/** 筆畫總長（0..1 座標）短於這個值視為誤觸，不取代上一筆 */
export const MIN_STROKE_LEN = 0.08
/** 按著卻超過這麼久沒有任何輸入（心跳每 250ms 一次）→ 視為放開 */
export const STALE_SEC = 1

export interface Pt {
  x: number
  y: number
}

export interface ShapeDef {
  id: string
  name: string
  emoji: string
  closed: boolean
  points: Pt[]
}

function poly(arr: number[][]): Pt[] {
  return arr.map(([x, y]) => ({ x, y }))
}

function sampleFn(n: number, f: (t: number) => Pt): Pt[] {
  return Array.from({ length: n }, (_, i) => f(i / (n - 1)))
}

const starPts = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5
  const r = i % 2 ? 0.2 : 0.5
  return { x: 0.5 + Math.cos(a) * r, y: 0.53 + Math.sin(a) * r }
})

export const SHAPES: ShapeDef[] = [
  { id: 'star', name: '星星', emoji: '⭐', closed: true, points: starPts },
  {
    id: 'heart',
    name: '愛心',
    emoji: '❤️',
    closed: true,
    points: sampleFn(48, (t) => {
      const a = t * Math.PI * 2
      const x = 16 * Math.sin(a) ** 3
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)
      return { x: 0.5 + x / 34, y: 0.45 - y / 34 }
    }).slice(0, -1),
  },
  {
    id: 'spiral',
    name: '螺旋',
    emoji: '🌀',
    closed: false,
    points: sampleFn(80, (t) => {
      const a = t * Math.PI * 2 * 2.5
      const r = 0.04 + t * 0.46
      return { x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r }
    }),
  },
  { id: 'bolt', name: '閃電', emoji: '⚡', closed: false, points: poly([[0.7, 0], [0.25, 0.5], [0.65, 0.5], [0.3, 1]]) },
  { id: 'triangle', name: '三角形', emoji: '🔺', closed: true, points: poly([[0.5, 0.05], [0.95, 0.9], [0.05, 0.9]]) },
  {
    id: 'wave',
    name: '波浪',
    emoji: '🌊',
    closed: false,
    points: sampleFn(60, (t) => ({ x: t, y: 0.5 - Math.sin(t * Math.PI * 4) * 0.25 })),
  },
  { id: 'mountain', name: '山峰', emoji: '⛰️', closed: false, points: poly([[0, 0.9], [0.25, 0.1], [0.5, 0.65], [0.75, 0.1], [1, 0.9]]) },
  {
    id: 'circle',
    name: '圓圈',
    emoji: '⭕',
    closed: true,
    points: sampleFn(41, (t) => ({ x: 0.5 + Math.cos(t * Math.PI * 2) * 0.45, y: 0.5 + Math.sin(t * Math.PI * 2) * 0.45 })).slice(0, -1),
  },
]

// ── 路徑幾何 ──

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

export function pathLength(pts: Pt[]) {
  let L = 0
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i])
  return L
}

/** 沿路徑等距取 n 點（線性內插，點再稀也可以） */
export function resample(pts: Pt[], n: number): Pt[] {
  if (pts.length === 0) return []
  const L = pathLength(pts)
  if (pts.length === 1 || L === 0) return Array.from({ length: n }, () => ({ ...pts[0] }))
  const step = L / (n - 1)
  const out: Pt[] = [{ ...pts[0] }]
  let acc = 0
  let i = 1
  let prev = pts[0]
  while (i < pts.length && out.length < n) {
    const cur = pts[i]
    const d = dist(prev, cur)
    if (acc + d >= step && d > 0) {
      const t = (step - acc) / d
      const q = { x: prev.x + t * (cur.x - prev.x), y: prev.y + t * (cur.y - prev.y) }
      out.push(q)
      prev = q
      acc = 0
    } else {
      acc += d
      prev = cur
      i++
    }
  }
  while (out.length < n) out.push({ ...pts[pts.length - 1] })
  return out
}

/** 平移到重心，依外框縮放（兩軸各自縮放，抵消手機觸控板的長寬比；過扁的軸不會被放大成雜訊） */
export function normalize(pts: Pt[]): Pt[] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let cx = 0
  let cy = 0
  for (const p of pts) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
    cx += p.x
    cy += p.y
  }
  cx /= pts.length
  cy /= pts.length
  const w = maxX - minX
  const h = maxY - minY
  const big = Math.max(w, h, 1e-6)
  const sx = Math.max(w, big * 0.3)
  const sy = Math.max(h, big * 0.3)
  return pts.map((p) => ({ x: (p.x - cx) / sx, y: (p.y - cy) / sy }))
}

function meanDist(a: Pt[], b: Pt[]) {
  let s = 0
  for (let i = 0; i < a.length; i++) s += dist(a[i], b[i])
  return s / a.length
}

/** 目標圖形取樣（封閉圖形含回到起點那一段） */
export function shapeSamples(shape: ShapeDef): Pt[] {
  const pts = shape.closed ? [...shape.points, shape.points[0]] : shape.points
  return resample(pts, SAMPLES)
}

/** 兩條路徑的平均距離（越小越像）：正反方向都試，封閉圖形再試不同起點 */
export function shapeDistance(stroke: Pt[], shape: ShapeDef): number {
  const a = normalize(resample(stroke, SAMPLES))
  const base = shapeSamples(shape)
  const candidates: Pt[][] = []
  if (shape.closed) {
    const loop = base.slice(0, -1) // 去掉重複的終點
    const m = loop.length
    for (let k = 0; k < m; k += 2) {
      const rot = [...loop.slice(k), ...loop.slice(0, k)]
      rot.push(rot[0])
      candidates.push(resample(rot, SAMPLES))
    }
  } else {
    candidates.push(base)
  }
  let best = Infinity
  for (const c of candidates) {
    const n = normalize(c)
    best = Math.min(best, meanDist(a, n), meanDist(a, [...n].reverse()))
  }
  return best
}

/** 平均距離 → 0～100 分：PERFECT 以內滿分，ZERO 以上 0 分，中間線性 */
export const PERFECT = 0.04
export const ZERO = 0.32
export function similarityScore(stroke: Pt[], shape: ShapeDef): number {
  if (stroke.length < 2 || pathLength(stroke) < MIN_STROKE_LEN) return 0
  const d = shapeDistance(stroke, shape)
  const s = 1 - (d - PERFECT) / (ZERO - PERFECT)
  return Math.round(Math.max(0, Math.min(1, s)) * 100)
}

// ── 遊戲狀態 ──

export interface Drawer {
  current: Pt[] | null // 正在畫的一筆
  last: Pt[] | null // 本題最後一筆有效筆畫
  roundScore: number | null // 本題目前分數（最後一筆）
  total: number
  lastInputAt: number // 遊戲時間（秒）
  history: number[] // 每題分數
}

export type Phase = 'draw' | 'reveal' | 'over'
export type AdvanceEvent = 'none' | 'reveal' | 'next' | 'over'

export class LineDrawLogic {
  drawers = new Map<string, Drawer>()
  shapes: ShapeDef[]
  round = 0
  phase: Phase = 'draw'
  phaseStart = 0

  constructor(
    ids: string[],
    rnd: () => number,
    readonly duration: number,
    readonly rounds: number = ROUNDS,
  ) {
    ids.forEach((id) =>
      this.drawers.set(id, { current: null, last: null, roundScore: null, total: 0, lastInputAt: 0, history: [] }),
    )
    const pool = [...SHAPES]
    this.shapes = []
    for (let i = 0; i < this.rounds; i++) {
      const k = Math.min(pool.length - 1, Math.floor(rnd() * pool.length))
      this.shapes.push(pool.splice(k, 1)[0])
    }
  }

  get shape() {
    return this.shapes[Math.min(this.round, this.rounds - 1)]
  }

  private accepting(now: number) {
    return this.phase === 'draw' && now < this.duration
  }

  /** 手指按下（tap）：開始新的一筆 */
  penDown(id: string, p: Pt, now: number) {
    const d = this.drawers.get(id)
    if (!d || !this.accepting(now)) return false
    d.current = [{ x: p.x, y: p.y }]
    d.lastInputAt = now
    return true
  }

  /** drag：down=1 加點（沒在畫就開新的一筆），down=0 結束這一筆並評分。回傳結束時的分數（沒結束則 null） */
  penMove(id: string, p: Pt, down: boolean, now: number): number | null {
    const d = this.drawers.get(id)
    if (!d || !this.accepting(now)) return null
    d.lastInputAt = now
    if (down) {
      if (!d.current) d.current = []
      const prev = d.current[d.current.length - 1]
      if (!prev || prev.x !== p.x || prev.y !== p.y) d.current.push({ x: p.x, y: p.y })
      return null
    }
    if (!d.current) return null
    const prev = d.current[d.current.length - 1]
    if (!prev || prev.x !== p.x || prev.y !== p.y) d.current.push({ x: p.x, y: p.y })
    return this.finish(id)
  }

  /** 結束這一筆：夠長才算數並取代上一筆。回傳本題目前分數（誤觸則 null） */
  finish(id: string): number | null {
    const d = this.drawers.get(id)
    if (!d || !d.current) return null
    const stroke = d.current
    d.current = null
    if (stroke.length < 2 || pathLength(stroke) < MIN_STROKE_LEN) return null
    d.last = stroke
    d.roundScore = similarityScore(stroke, this.shape)
    return d.roundScore
  }

  /** 斷線：當作放開 */
  release(id: string) {
    this.finish(id)
  }

  /** 每 frame 呼叫；回傳這一刻發生的階段變化。stale：本 frame 因太久沒輸入而自動結束筆畫的玩家 */
  advance(now: number): { ev: AdvanceEvent; stale: string[] } {
    const stale: string[] = []
    if (this.phase === 'over') return { ev: 'none', stale }
    if (this.phase === 'draw') {
      this.drawers.forEach((d, id) => {
        if (d.current && now - d.lastInputAt > STALE_SEC) {
          this.finish(id)
          stale.push(id)
        }
      })
    }
    if (now >= this.duration) {
      if (this.phase === 'draw') this.closeRound()
      this.phase = 'over'
      return { ev: 'over', stale }
    }
    if (this.phase === 'draw' && now - this.phaseStart >= DRAW_TIME) {
      this.closeRound()
      this.phase = 'reveal'
      this.phaseStart = now
      return { ev: 'reveal', stale }
    }
    if (this.phase === 'reveal' && now - this.phaseStart >= REVEAL_TIME) {
      this.round += 1
      if (this.round >= this.rounds) {
        this.phase = 'over'
        return { ev: 'over', stale }
      }
      this.phase = 'draw'
      this.phaseStart = now
      this.drawers.forEach((d) => {
        d.current = null
        d.last = null
        d.roundScore = null
      })
      return { ev: 'next', stale }
    }
    return { ev: 'none', stale }
  }

  /** 收題：還在畫的筆畫當作放開，分數加進總分 */
  private closeRound() {
    this.drawers.forEach((d, id) => {
      if (d.current) this.finish(id)
      const s = d.roundScore ?? 0
      d.history.push(s)
      d.total += s
    })
  }

  isOver() {
    return this.phase === 'over'
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.drawers.forEach((d, id) => (out[id] = d.total))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.drawers.forEach((d, id) => (out[id] = `${d.total} 分（${d.history.join(' / ') || '—'}）`))
    return out
  }
}
