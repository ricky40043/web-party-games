/**
 * 038 平衡托盤（生存）：純規則與物理，不碰畫面。
 * - 每人一個圓形托盤（俯視，半徑 1），傾斜 x/y 決定托盤角度（會平滑追上，最大 MAX_ANGLE）
 * - 杯子加速度 = G × sin(角度)（往低的一邊滑）＋ 陣風；有摩擦；杯子之間互相推開
 * - 杯子中心滑出托盤邊緣就掉落；每 CUP_EVERY 秒多放一個杯子（位置所有人相同）
 * - 陣風：同一回合所有人同一序列（由 ctx.random 產生）
 * - 分數 = 每秒累加「當下托盤上的杯數」；杯子全掉光就出局（不再得分，也不再補杯）
 * 座標：x 往右、y 往畫面下方；傾斜 y 往前（遠離自己）為正 → 托盤上方變低，杯子往上滑
 */
export const TRAY_R = 1
export const CUP_R = 0.13
export const MAX_ANGLE = 0.35 // 約 20°
export const ANGLE_FOLLOW = 7 // 托盤角度追上輸入的速度（每秒）
export const G = 3.2
export const FRICTION = 0.9
export const CUP_EVERY = 8
export const START_CUPS = 1

export interface Gust {
  at: number // 開始時間（秒）
  dur: number
  ax: number // 加速度向量
  ay: number
}

export interface Cup {
  x: number
  y: number
  vx: number
  vy: number
}

export interface Fallen {
  x: number
  y: number
  vx: number
  vy: number
  at: number
}

/** 陣風序列：第 4 秒起每 3～6 秒一陣，持續 0.8～1.6 秒，力道逐漸加大 */
export function makeGusts(random: () => number, duration: number): Gust[] {
  const out: Gust[] = []
  let t = 4 + random() * 2
  while (t < duration) {
    const dir = random() * Math.PI * 2
    const strength = 0.5 + random() * 0.35 + (t / duration) * 0.45
    const dur = 0.8 + random() * 0.8
    out.push({ at: t, dur, ax: Math.cos(dir) * strength, ay: Math.sin(dir) * strength })
    t += dur + 3 + random() * 3
  }
  return out
}

/** 新杯子的落點（所有人相同）：離中心 0.35 以內 */
export function makeDrops(random: () => number, duration: number, cupInterval = CUP_EVERY): { at: number; x: number; y: number }[] {
  const out: { at: number; x: number; y: number }[] = []
  for (let t = cupInterval; t < duration; t += cupInterval) {
    const a = random() * Math.PI * 2
    const r = random() * 0.35
    out.push({ at: t, x: Math.cos(a) * r, y: Math.sin(a) * r })
  }
  return out
}

export interface Tray {
  tx: number // 最新的傾斜輸入
  ty: number
  angX: number // 托盤目前角度（弧度）
  angY: number
  cups: Cup[]
  fallen: Fallen[]
  score: number
  outAt: number | null
  nextDrop: number
}

const clamp1 = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0
}

export class BalanceTrayLogic {
  trays = new Map<string, Tray>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly gusts: Gust[],
    readonly drops: { at: number; x: number; y: number }[],
  ) {
    ids.forEach((id) =>
      this.trays.set(id, {
        tx: 0,
        ty: 0,
        angX: 0,
        angY: 0,
        cups: Array.from({ length: START_CUPS }, () => ({ x: 0, y: 0, vx: 0, vy: 0 })),
        fallen: [],
        score: 0,
        outAt: null,
        nextDrop: 0,
      }),
    )
  }

  tilt(id: string, x: unknown, y: unknown) {
    const t = this.trays.get(id)
    if (!t) return
    t.tx = clamp1(x)
    t.ty = clamp1(y)
  }

  release(id: string) {
    this.tilt(id, 0, 0)
  }

  /** 目前的陣風加速度 */
  gustAt(now: number): { ax: number; ay: number; active: boolean } {
    const g = this.gusts.find((g) => now >= g.at && now < g.at + g.dur)
    if (!g) return { ax: 0, ay: 0, active: false }
    // 前後漸入漸出
    const k = Math.sin(((now - g.at) / g.dur) * Math.PI)
    return { ax: g.ax * k, ay: g.ay * k, active: true }
  }

  /** 前進 dt 秒；回傳這一步掉杯、出局、補杯的玩家 */
  step(dt: number, now: number): { dropped: string[]; out: string[]; added: string[] } {
    const res = { dropped: [] as string[], out: [] as string[], added: [] as string[] }
    if (this.isOver(now - dt)) return res
    const end = Math.min(now, this.duration)
    const h0 = Math.max(0, Math.min(0.1, end - (now - dt)))
    const sub = Math.max(1, Math.ceil(h0 / 0.01))
    const h = h0 / sub
    const gust = this.gustAt(now)
    this.trays.forEach((t, id) => {
      if (t.outAt !== null) return
      // 補杯
      while (t.nextDrop < this.drops.length && this.drops[t.nextDrop].at <= now) {
        const d = this.drops[t.nextDrop++]
        t.cups.push({ x: d.x, y: d.y, vx: 0, vy: 0 })
        res.added.push(id)
      }
      let lost = 0
      for (let k = 0; k < sub; k++) {
        const follow = 1 - Math.exp(-ANGLE_FOLLOW * h)
        t.angX += (t.tx * MAX_ANGLE - t.angX) * follow
        t.angY += (t.ty * MAX_ANGLE - t.angY) * follow
        const ax = G * Math.sin(t.angX) + gust.ax
        const ay = -G * Math.sin(t.angY) + gust.ay
        const damp = Math.exp(-FRICTION * h)
        for (const c of t.cups) {
          c.vx = (c.vx + ax * h) * damp
          c.vy = (c.vy + ay * h) * damp
          c.x += c.vx * h
          c.y += c.vy * h
        }
        // 杯子互相推開（簡單位置修正＋速度平均）
        for (let a = 0; a < t.cups.length; a++)
          for (let b = a + 1; b < t.cups.length; b++) {
            const p = t.cups[a]
            const q = t.cups[b]
            const dx = q.x - p.x
            const dy = q.y - p.y
            const d = Math.hypot(dx, dy)
            if (d >= CUP_R * 2) continue
            const nx = d > 1e-6 ? dx / d : 1
            const ny = d > 1e-6 ? dy / d : 0
            const push = (CUP_R * 2 - d) / 2
            p.x -= nx * push
            p.y -= ny * push
            q.x += nx * push
            q.y += ny * push
            const rel = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny
            if (rel < 0) {
              p.vx += rel * nx * 0.5
              p.vy += rel * ny * 0.5
              q.vx -= rel * nx * 0.5
              q.vy -= rel * ny * 0.5
            }
          }
        // 滑出邊緣
        const before = t.cups.length
        t.cups = t.cups.filter((c) => {
          if (Math.hypot(c.x, c.y) <= TRAY_R) return true
          t.fallen.push({ x: c.x, y: c.y, vx: c.vx, vy: c.vy, at: now })
          return false
        })
        lost += before - t.cups.length
        t.score += t.cups.length * h
      }
      if (lost) res.dropped.push(id)
      if (!t.cups.length) {
        t.outAt = now
        res.out.push(id)
      }
    })
    return res
  }

  /** 目前還在場上的人數 */
  alive() {
    return [...this.trays.values()].filter((t) => t.outAt === null).length
  }

  isOver(now: number) {
    if (now >= this.duration) return true
    return this.alive() === 0
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.trays.forEach((t, id) => (out[id] = Math.round(t.score * 10) / 10))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.trays.forEach((t, id) => {
      out[id] = t.outAt !== null ? `${t.score.toFixed(1)} 分（${t.outAt.toFixed(1)} 秒出局）` : `${t.score.toFixed(1)} 分（剩 ${t.cups.length} 杯）`
    })
    return out
  }
}
