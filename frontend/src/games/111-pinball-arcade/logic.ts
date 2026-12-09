/**
 * 111 彈珠台：純規則與簡化 2D 彈珠物理（不碰畫面）。
 * - 每人一台桌子，桌面座標 TW×TH（y 往下），主畫面再縮放畫進格子裡
 * - 物理以固定子步 SUB_DT（1/240 秒）推進：重力、牆、斜導軌、圓形保險桿、目標燈、兩片擋板
 * - 手機只送 press，所以「按一下擋板揮動 SWING_SEC 秒」再自動放下
 * - 球速上限 MAX_SPEED，確保每個子步的位移遠小於球半徑＋擋板厚度，不會穿過擋板或牆
 * - 擊中保險桿 +10；目標燈全亮 +100（隨後重置）；掉出底部扣一顆球，3 顆用完該台結束
 */

export const TW = 500
export const TH = 800
export const BALL_R = 12
export const GRAVITY = 900
export const SUB_DT = 1 / 240
export const MAX_SPEED = 1500
export const LIVES = 3
export const SWING_SEC = 0.25
export const FLIP_UP_SPEED = 16 // rad/s
export const FLIP_DOWN_SPEED = 9
export const FLIP_LEN = 80
export const FLIP_THICK = 9
export const WALL_THICK = 4
export const BUMPER_POINTS = 10
export const TARGET_BONUS = 100
export const BUMPER_KICK = 620
export const RESPAWN_SEC = 1.0
export const TARGETS_RESET_SEC = 0.6

export type Rnd = () => number

export interface Seg {
  ax: number
  ay: number
  bx: number
  by: number
}

export interface Ball {
  x: number
  y: number
  vx: number
  vy: number
}

export interface Bumper {
  x: number
  y: number
  r: number
  lastHit: number
}

export interface Target {
  x: number
  y: number
  r: number
  lit: boolean
}

export interface Flipper {
  side: 'L' | 'R'
  px: number
  py: number
  rest: number
  up: number
  angle: number
  omega: number
  upUntil: number
}

/** 固定的牆與導軌（外框左右上靠夾限處理，這裡是斜角與底部導軌） */
export const WALLS: Seg[] = [
  { ax: 0, ay: 110, bx: 110, by: 0 }, // 左上斜角
  { ax: 390, ay: 0, bx: 500, by: 110 }, // 右上斜角
  { ax: 0, ay: 590, bx: 150, by: 680 }, // 左下導軌 → 左擋板軸
  { ax: 500, ay: 590, bx: 350, by: 680 }, // 右下導軌 → 右擋板軸
]

export const FLIPPER_DEF = {
  L: { px: 150, py: 680, rest: 0.52, up: -0.45 },
  R: { px: 350, py: 680, rest: Math.PI - 0.52, up: Math.PI + 0.45 },
}

export const BUMPER_DEF = [
  { x: 165, y: 250, r: 32 },
  { x: 335, y: 250, r: 32 },
  { x: 250, y: 385, r: 32 },
]

export const TARGET_DEF = [
  { x: 60, y: 320, r: 14 },
  { x: 440, y: 320, r: 14 },
  { x: 105, y: 480, r: 14 },
  { x: 395, y: 480, r: 14 },
]

export function flipperTip(f: Flipper) {
  return { x: f.px + Math.cos(f.angle) * FLIP_LEN, y: f.py + Math.sin(f.angle) * FLIP_LEN }
}

/** 圓與線段（有厚度）碰撞；surface 給線段上某點的表面速度（擋板揮動用）。回傳是否碰到 */
export function collideSegment(
  b: Ball,
  s: Seg,
  thick: number,
  restitution: number,
  surface?: (x: number, y: number) => { vx: number; vy: number },
): boolean {
  const ex = s.bx - s.ax
  const ey = s.by - s.ay
  const l2 = ex * ex + ey * ey
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((b.x - s.ax) * ex + (b.y - s.ay) * ey) / l2)) : 0
  const px = s.ax + ex * t
  const py = s.ay + ey * t
  let dx = b.x - px
  let dy = b.y - py
  let d = Math.hypot(dx, dy)
  const min = BALL_R + thick
  if (d >= min) return false
  if (d < 1e-6) {
    // 正好在線上：往線段法向量（朝上）推
    dx = ey
    dy = -ex
    d = Math.hypot(dx, dy) || 1
    if (dy > 0) {
      dx = -dx
      dy = -dy
    }
  }
  const nx = dx / d
  const ny = dy / d
  b.x = px + nx * min
  b.y = py + ny * min
  const sv = surface ? surface(px, py) : { vx: 0, vy: 0 }
  const rvx = b.vx - sv.vx
  const rvy = b.vy - sv.vy
  const rel = rvx * nx + rvy * ny
  if (rel < 0) {
    b.vx -= (1 + restitution) * rel * nx
    b.vy -= (1 + restitution) * rel * ny
    // 一點點切向摩擦
    const tvx = rvx - rel * nx
    const tvy = rvy - rel * ny
    b.vx -= tvx * 0.02
    b.vy -= tvy * 0.02
  }
  return true
}

export interface StepEvents {
  bumpers: number[] // 被擊中的保險桿 index
  targetsLit: number[]
  bonus: boolean
  drained: boolean
  out: boolean
}

export class Table {
  ball: Ball | null = null
  lives: number
  score = 0
  time = 0
  respawnAt = 0
  bumpers: Bumper[] = BUMPER_DEF.map((b) => ({ ...b, lastHit: -9 }))
  targets: Target[] = TARGET_DEF.map((t) => ({ ...t, lit: false }))
  targetsResetAt = -1
  bonusCount = 0
  flippers: Record<'L' | 'R', Flipper>
  private acc = 0
  private slowFor = 0

  constructor(private rnd: Rnd, lives = LIVES) {
    this.lives = lives
    const mk = (side: 'L' | 'R'): Flipper => {
      const d = FLIPPER_DEF[side]
      return { side, ...d, angle: d.rest, omega: 0, upUntil: -1 }
    }
    this.flippers = { L: mk('L'), R: mk('R') }
    this.respawnAt = 0.4
  }

  get out() {
    return this.lives <= 0
  }

  /** 按下擋板：從 pressAt（桌子時間，已扣網路延遲）起揮動 SWING_SEC 秒 */
  flip(side: 'L' | 'R', pressAt = this.time) {
    if (this.out) return false
    const f = this.flippers[side]
    f.upUntil = Math.max(f.upUntil, Math.min(this.time, pressAt) + SWING_SEC)
    return true
  }

  spawnBall() {
    this.ball = { x: TW / 2 + (this.rnd() - 0.5) * 120, y: 70, vx: (this.rnd() < 0.5 ? -1 : 1) * (80 + this.rnd() * 140), vy: 0 }
    this.slowFor = 0
  }

  /** 推進 dt 秒（內部用固定子步） */
  step(dt: number): StepEvents {
    const ev: StepEvents = { bumpers: [], targetsLit: [], bonus: false, drained: false, out: false }
    if (this.out) return ev
    this.acc += Math.min(dt, 0.1)
    while (this.acc >= SUB_DT) {
      this.acc -= SUB_DT
      this.substep(SUB_DT, ev)
      if (this.out) break
    }
    return ev
  }

  private moveFlipper(f: Flipper, h: number) {
    const target = this.time < f.upUntil ? f.up : f.rest
    const diff = target - f.angle
    const goingUp = Math.abs(target - f.up) < 1e-9
    const max = (goingUp ? FLIP_UP_SPEED : FLIP_DOWN_SPEED) * h
    const move = Math.max(-max, Math.min(max, diff))
    f.angle += move
    f.omega = move / h
  }

  substep(h: number, ev: StepEvents) {
    this.time += h
    this.moveFlipper(this.flippers.L, h)
    this.moveFlipper(this.flippers.R, h)
    if (this.targetsResetAt >= 0 && this.time >= this.targetsResetAt) {
      this.targets.forEach((t) => (t.lit = false))
      this.targetsResetAt = -1
    }
    if (!this.ball) {
      if (this.time >= this.respawnAt) this.spawnBall()
      return
    }
    const b = this.ball
    b.vy += GRAVITY * h
    const sp = Math.hypot(b.vx, b.vy)
    if (sp > MAX_SPEED) {
      b.vx = (b.vx / sp) * MAX_SPEED
      b.vy = (b.vy / sp) * MAX_SPEED
    }
    b.x += b.vx * h
    b.y += b.vy * h

    // 保險桿
    this.bumpers.forEach((bp, i) => {
      const dx = b.x - bp.x
      const dy = b.y - bp.y
      const d = Math.hypot(dx, dy)
      const min = BALL_R + bp.r
      if (d >= min) return
      const nx = d > 1e-6 ? dx / d : 0
      const ny = d > 1e-6 ? dy / d : -1
      b.x = bp.x + nx * min
      b.y = bp.y + ny * min
      const rel = b.vx * nx + b.vy * ny
      const out = Math.max(BUMPER_KICK, -rel * 0.9)
      // 去掉法向分量，換成往外彈的速度
      b.vx += (out - rel) * nx
      b.vy += (out - rel) * ny
      if (this.time - bp.lastHit > 0.08) {
        bp.lastHit = this.time
        this.score += BUMPER_POINTS
        ev.bumpers.push(i)
      }
    })

    // 目標燈
    this.targets.forEach((tg, i) => {
      const dx = b.x - tg.x
      const dy = b.y - tg.y
      const d = Math.hypot(dx, dy)
      const min = BALL_R + tg.r
      if (d >= min) return
      const nx = d > 1e-6 ? dx / d : 0
      const ny = d > 1e-6 ? dy / d : -1
      b.x = tg.x + nx * min
      b.y = tg.y + ny * min
      const rel = b.vx * nx + b.vy * ny
      if (rel < 0) {
        b.vx -= 1.7 * rel * nx
        b.vy -= 1.7 * rel * ny
      }
      if (!tg.lit && this.targetsResetAt < 0) {
        tg.lit = true
        ev.targetsLit.push(i)
        if (this.targets.every((t) => t.lit)) {
          this.score += TARGET_BONUS
          this.bonusCount++
          this.targetsResetAt = this.time + TARGETS_RESET_SEC
          ev.bonus = true
        }
      }
    })

    // 斜牆、導軌
    for (const w of WALLS) collideSegment(b, w, WALL_THICK, 0.45)

    // 擋板（表面速度 = ω × r，揮動時給球衝量）
    for (const f of [this.flippers.L, this.flippers.R]) {
      const tip = flipperTip(f)
      collideSegment(b, { ax: f.px, ay: f.py, bx: tip.x, by: tip.y }, FLIP_THICK, 0.35, (x, y) => ({
        vx: -f.omega * (y - f.py),
        vy: f.omega * (x - f.px),
      }))
    }

    // 外框（左右、上方）用夾限，不可能穿出
    if (b.x < BALL_R) {
      b.x = BALL_R
      b.vx = Math.abs(b.vx) * 0.6
    } else if (b.x > TW - BALL_R) {
      b.x = TW - BALL_R
      b.vx = -Math.abs(b.vx) * 0.6
    }
    if (b.y < BALL_R) {
      b.y = BALL_R
      b.vy = Math.abs(b.vy) * 0.6
    }

    // 卡住保護：太久幾乎不動就輕推一下
    if (Math.hypot(b.vx, b.vy) < 25) this.slowFor += h
    else this.slowFor = 0
    if (this.slowFor > 3) {
      b.vx += (this.rnd() - 0.5) * 300
      b.vy -= 250
      this.slowFor = 0
    }

    // 掉出底部
    if (b.y > TH + BALL_R * 2) {
      this.ball = null
      this.lives--
      ev.drained = true
      if (this.lives <= 0) ev.out = true
      else this.respawnAt = this.time + RESPAWN_SEC
    }
  }
}

export class PinballLogic {
  tables = new Map<string, Table>()

  constructor(
    readonly ids: string[],
    readonly duration: number,
    rnd: Rnd,
    readonly lives: number = LIVES,
  ) {
    ids.forEach((id) => this.tables.set(id, new Table(rnd, this.lives)))
  }

  flip(id: string, side: string, lagSec = 0) {
    const t = this.tables.get(id)
    if (!t || (side !== 'L' && side !== 'R')) return false
    return t.flip(side, t.time - Math.max(0, lagSec))
  }

  step(dt: number) {
    const out = new Map<string, StepEvents>()
    this.tables.forEach((t, id) => out.set(id, t.step(dt)))
    return out
  }

  isOver(now: number) {
    return now >= this.duration || [...this.tables.values()].every((t) => t.out)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    this.tables.forEach((t, id) => (out[id] = t.score))
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    this.tables.forEach((t, id) => {
      out[id] = `${t.score} 分${t.bonusCount ? `（全亮 ×${t.bonusCount}）` : ''}`
    })
    return out
  }
}
