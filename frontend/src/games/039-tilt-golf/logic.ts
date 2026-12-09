/**
 * 039 滾球高爾夫：純規則與物理，不碰畫面。
 * - 3 洞，每人一座球場（同一回合地形相同，由 ctx.random 產生坡道與障礙）
 * - 傾斜整個球場：傾斜 x/y → 加速度；坡道區另有固定方向的加速度；有摩擦；撞邊框／障礙反彈
 * - 球速夠慢經過洞口就進洞；靠近洞口會被輕輕吸過去
 * - 桿數 = 該洞花的秒數 ÷ 3 無條件進位（至少 1 桿），進洞那一刻結算
 * - 每洞限時 HOLE_LIMIT 秒，超時 = 限時換算桿數 + 3；進洞或超時後休息 PAUSE 秒再開下一洞
 * - 原始分數 = 三洞總桿數（越少越好）；時間到還沒打完的洞都以超時計
 * 座標：球場 CW×CH，x 往右、y 往畫面下方；傾斜 y 往前（遠離自己）為正 → 球往畫面上方滾
 */
export const CW = 16
export const CH = 9
export const HOLES = 3
export const BALL_R = 0.3
export const CUP_R = 0.42
export const ACCEL = 8
export const FRICTION = 1.1
export const MAX_SPEED = 8
export const BOUNCE = 0.55
export const SINK_SPEED = 5 // 超過這個速度會從洞口滑過去
export const PULL_R = 1.2
export const PULL = 3
export const HOLE_LIMIT = 14
export const PAUSE = 1
export const SEC_PER_STROKE = 3
export const TIMEOUT_PENALTY = 3
const BAND_MARGIN = 0.45

export const strokesFor = (sec: number) => Math.max(1, Math.ceil(sec / SEC_PER_STROKE - 1e-9))
export const TIMEOUT_STROKES = strokesFor(HOLE_LIMIT) + TIMEOUT_PENALTY

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface Slope extends Rect {
  ax: number
  ay: number
}
export interface Course {
  start: { x: number; y: number }
  cup: { x: number; y: number }
  blocks: Rect[]
  slopes: Slope[]
}

/** 產生 3 洞。障礙放在互不重疊的直條帶裡、每塊高度不超過一半，所以一定繞得過去 */
export function makeCourses(random: () => number): Course[] {
  const out: Course[] = []
  for (let h = 0; h < HOLES; h++) {
    const flip = h % 2 === 1 // 第 2 洞從右邊開球
    const sx = 1.2 + random() * 0.8
    const cx = CW - 1.3 - random() * 1.2
    const start = { x: flip ? CW - sx : sx, y: 1.5 + random() * (CH - 3) }
    const cup = { x: flip ? CW - cx : cx, y: 1.5 + random() * (CH - 3) }
    const blocks: Rect[] = []
    const bands = 2 + (h === 2 ? 1 : Math.floor(random() * 2)) // 2～3 塊
    const left = 3.6
    const right = CW - 3.6
    const bw = (right - left) / bands
    for (let b = 0; b < bands; b++) {
      const w = 0.7 + random() * 0.7
      // 每塊離條帶左右邊至少 BAND_MARGIN，相鄰兩塊之間一定留有球過得去的直向通道
      const x = left + b * bw + BAND_MARGIN + random() * (bw - w - BAND_MARGIN * 2)
      const hh = 2.5 + random() * (CH / 2 - 2.5)
      const y = random() * (CH - hh)
      blocks.push({ x, y, w, h: hh })
    }
    const slopes: Slope[] = []
    const ns = 1 + Math.floor(random() * 2)
    for (let s = 0; s < ns; s++) {
      const w = 2.5 + random() * 1.5
      const hh = 2.5 + random() * 1.5
      const x = left + random() * (right - left - w)
      const y = random() * (CH - hh)
      const dir = random() * Math.PI * 2
      const mag = 2 + random() * 1.5
      slopes.push({ x, y, w, h: hh, ax: Math.cos(dir) * mag, ay: Math.sin(dir) * mag })
    }
    out.push({ start, cup, blocks, slopes })
  }
  return out
}

export interface Golfer {
  hole: number // 目前第幾洞（0 起算）；= HOLES 表示打完
  holeStart: number // 這一洞開始的遊戲時間
  x: number
  y: number
  vx: number
  vy: number
  tx: number
  ty: number
  strokes: number[]
  seconds: number[] // 每洞花的秒數（超時記 HOLE_LIMIT）
  restUntil: number | null // 進洞／超時後休息到這個時間
  lastEvent: 'sunk' | 'timeout' | null
}

const clamp1 = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0
}

export class TiltGolfLogic {
  golfers = new Map<string, Golfer>()

  constructor(
    ids: string[],
    readonly duration: number,
    readonly courses: Course[],
    readonly holeSeconds = HOLE_LIMIT,
  ) {
    ids.forEach((id) =>
      this.golfers.set(id, {
        hole: 0,
        holeStart: 0,
        x: courses[0].start.x,
        y: courses[0].start.y,
        vx: 0,
        vy: 0,
        tx: 0,
        ty: 0,
        strokes: [],
        seconds: [],
        restUntil: null,
        lastEvent: null,
      }),
    )
  }

  tilt(id: string, x: unknown, y: unknown) {
    const g = this.golfers.get(id)
    if (!g) return
    g.tx = clamp1(x)
    g.ty = clamp1(y)
  }

  release(id: string) {
    this.tilt(id, 0, 0)
  }

  /** 這一洞還剩幾秒 */
  remaining(id: string, now: number) {
    const g = this.golfers.get(id)
    if (!g || g.hole >= HOLES || g.restUntil !== null) return 0
    return Math.max(0, g.holeStart + this.holeSeconds - now)
  }

  private collide(g: Golfer, c: Course) {
    if (g.x < BALL_R) {
      g.x = BALL_R
      if (g.vx < 0) g.vx = -g.vx * BOUNCE
    }
    if (g.x > CW - BALL_R) {
      g.x = CW - BALL_R
      if (g.vx > 0) g.vx = -g.vx * BOUNCE
    }
    if (g.y < BALL_R) {
      g.y = BALL_R
      if (g.vy < 0) g.vy = -g.vy * BOUNCE
    }
    if (g.y > CH - BALL_R) {
      g.y = CH - BALL_R
      if (g.vy > 0) g.vy = -g.vy * BOUNCE
    }
    for (const b of c.blocks) {
      const px = Math.max(b.x, Math.min(b.x + b.w, g.x))
      const py = Math.max(b.y, Math.min(b.y + b.h, g.y))
      let dx = g.x - px
      let dy = g.y - py
      let d = Math.hypot(dx, dy)
      if (d >= BALL_R) continue
      if (d === 0) {
        // 球心跑進方塊裡：往最近的邊推出去
        const pen = [g.x - b.x, b.x + b.w - g.x, g.y - b.y, b.y + b.h - g.y]
        const k = pen.indexOf(Math.min(...pen))
        dx = k === 0 ? -1 : k === 1 ? 1 : 0
        dy = k === 2 ? -1 : k === 3 ? 1 : 0
        d = 1
        g.x = k === 0 ? b.x - BALL_R : k === 1 ? b.x + b.w + BALL_R : g.x
        g.y = k === 2 ? b.y - BALL_R : k === 3 ? b.y + b.h + BALL_R : g.y
      } else {
        g.x = px + (dx / d) * BALL_R
        g.y = py + (dy / d) * BALL_R
      }
      const nx = dx / d
      const ny = dy / d
      const vn = g.vx * nx + g.vy * ny
      if (vn < 0) {
        g.vx -= (1 + BOUNCE) * vn * nx
        g.vy -= (1 + BOUNCE) * vn * ny
      }
    }
  }

  private finishHole(g: Golfer, now: number, sunk: boolean) {
    const sec = sunk ? now - g.holeStart : this.holeSeconds
    g.seconds.push(sec)
    g.strokes.push(sunk ? strokesFor(sec) : strokesFor(this.holeSeconds) + TIMEOUT_PENALTY)
    g.lastEvent = sunk ? 'sunk' : 'timeout'
    g.vx = 0
    g.vy = 0
    if (g.strokes.length >= HOLES) {
      g.hole = HOLES
      g.restUntil = null
    } else {
      g.restUntil = now + PAUSE
    }
  }

  /** 前進 dt 秒；回傳這一步進洞、超時的玩家 */
  step(dt: number, now: number): { sunk: string[]; timeout: string[] } {
    const res = { sunk: [] as string[], timeout: [] as string[] }
    if (this.isOver(now)) return res
    const dtc = Math.min(0.1, Math.max(0, dt))
    this.golfers.forEach((g, id) => {
      if (g.hole >= HOLES) return
      if (g.restUntil !== null) {
        if (now < g.restUntil) return
        g.hole += 1
        const c = this.courses[g.hole]
        g.holeStart = g.restUntil
        g.restUntil = null
        g.lastEvent = null
        g.x = c.start.x
        g.y = c.start.y
      }
      const c = this.courses[g.hole]
      if (now - g.holeStart >= this.holeSeconds) {
        this.finishHole(g, now, false)
        res.timeout.push(id)
        return
      }
      const sub = Math.max(1, Math.ceil((dtc * MAX_SPEED) / 0.08))
      const h = dtc / sub
      for (let k = 0; k < sub; k++) {
        let ax = g.tx * ACCEL
        let ay = -g.ty * ACCEL
        for (const s of c.slopes) {
          if (g.x >= s.x && g.x <= s.x + s.w && g.y >= s.y && g.y <= s.y + s.h) {
            ax += s.ax
            ay += s.ay
          }
        }
        const cdx = c.cup.x - g.x
        const cdy = c.cup.y - g.y
        const cd = Math.hypot(cdx, cdy)
        if (cd < PULL_R && cd > 1e-6) {
          ax += (cdx / cd) * PULL
          ay += (cdy / cd) * PULL
        }
        const damp = Math.exp(-FRICTION * h)
        g.vx = (g.vx + ax * h) * damp
        g.vy = (g.vy + ay * h) * damp
        const sp = Math.hypot(g.vx, g.vy)
        if (sp > MAX_SPEED) {
          g.vx *= MAX_SPEED / sp
          g.vy *= MAX_SPEED / sp
        }
        g.x += g.vx * h
        g.y += g.vy * h
        this.collide(g, c)
        if (Math.hypot(c.cup.x - g.x, c.cup.y - g.y) < CUP_R && Math.hypot(g.vx, g.vy) < SINK_SPEED) {
          g.x = c.cup.x
          g.y = c.cup.y
          this.finishHole(g, now, true)
          res.sunk.push(id)
          return
        }
      }
    })
    return res
  }

  /** 總桿數；沒打完的洞（含時間到時正在打的）都算超時 */
  total(id: string) {
    const g = this.golfers.get(id)
    if (!g) return HOLES * TIMEOUT_STROKES
    return g.strokes.reduce((a, b) => a + b, 0) + (HOLES - g.strokes.length) * TIMEOUT_STROKES
  }

  isOver(now: number) {
    if (now >= this.duration) return true
    return [...this.golfers.values()].every((g) => g.hole >= HOLES)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.golfers.forEach((_, id) => (out[id] = this.total(id)))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.golfers.forEach((g, id) => {
      const per = Array.from({ length: HOLES }, (_, k) => g.strokes[k] ?? TIMEOUT_STROKES)
      out[id] = `${this.total(id)} 桿（${per.join('+')}）`
    })
    return out
  }
}
