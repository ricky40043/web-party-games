export type Team = 'red' | 'blue'
export const HALF_X = 15, HALF_Y = 9, STUN = 1.2
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const range = (p: number) => 3 + 15 * p
/** 已取消丟雪球冷卻時間，放開即可立即連發 */
export const reload = (_p = 0) => 0

export interface Obstacle {
  id: string
  kind: 'fort' | 'rock' | 'tree'
  x: number
  y: number
  /** 碰撞半徑（世界單位） */
  r: number
  /** 遮擋高度（低於此高度的雪球會被擋下，高拋雪球可越過矮雪堡） */
  h: number
}

export const SNOW_OBSTACLES: readonly Obstacle[] = [
  { id: 'center-fort', kind: 'fort', x: 0, y: 0, r: 1.55, h: 1.45 },
  { id: 'north-tree', kind: 'tree', x: 0, y: -5.2, r: 1.2, h: 2.8 },
  { id: 'south-tree', kind: 'tree', x: 0, y: 5.2, r: 1.2, h: 2.8 },
  { id: 'west-rock', kind: 'rock', x: -4.8, y: -2.8, r: 1.15, h: 1.65 },
  { id: 'west-fort', kind: 'fort', x: -4.8, y: 2.8, r: 1.15, h: 1.35 },
  { id: 'east-fort', kind: 'fort', x: 4.8, y: -2.8, r: 1.15, h: 1.35 },
  { id: 'east-rock', kind: 'rock', x: 4.8, y: 2.8, r: 1.15, h: 1.65 },
]

export interface Fighter {
  id: string
  team: Team
  bot: boolean
  x: number
  y: number
  hp: number
  stunUntil: number
  readyAt: number
  lastAxis: number
  vx: number
  vy: number
  face: number
  thrownAt: number
  thinkAt: number
  hits: number
}

export interface Shot {
  id: number
  owner: string
  team: Team
  x: number
  y: number
  dx: number
  dy: number
  distance: number
  traveled: number
  speed: number
  height: number
}

export interface Hit {
  id: string
  x: number
  y: number
  out: boolean
  obstacle?: boolean
}

export class SnowLogic {
  readonly fighters: Fighter[] = []
  readonly obstacles: readonly Obstacle[] = SNOW_OBSTACLES
  shots: Shot[] = []
  now = 0
  finished = false
  private serial = 0

  constructor(ids: readonly string[], readonly duration: number, private random: () => number, readonly size = 10) {
    const shuffled = [...ids]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    for (const team of ['red', 'blue'] as const) {
      const members = shuffled.filter((_, i) => i % 2 === (team === 'red' ? 0 : 1))
      for (let i = 0; i < size; i++) {
        const bot = i >= members.length
        let id = members[i] ?? 'cpu-' + team + '-' + i
        while (bot && (ids.includes(id) || this.fighters.some((f) => f.id === id))) id += '-'
        this.fighters.push({
          id,
          team,
          bot,
          x: (team === 'red' ? -1 : 1) * (8.5 + Math.floor(i / 5) * 3),
          y: ((i % 5) - 2) * 3.2,
          hp: 3,
          stunUntil: 0,
          readyAt: 0,
          lastAxis: -99,
          vx: 0,
          vy: 0,
          face: team === 'red' ? Math.PI / 2 : -Math.PI / 2,
          thrownAt: -99,
          thinkAt: 0.3 + this.random() * 1.3,
          hits: 0,
        })
      }
    }
  }

  fighter(id: string) {
    return this.fighters.find((f) => f.id === id)
  }

  counts() {
    return {
      red: this.fighters.filter((f) => f.team === 'red' && f.hp > 0).length,
      blue: this.fighters.filter((f) => f.team === 'blue' && f.hp > 0).length,
    }
  }

  winner(): Team | null {
    const c = this.counts()
    return c.red === c.blue ? null : c.red > c.blue ? 'red' : 'blue'
  }

  clear(id: string) {
    const f = this.fighter(id)
    if (f) {
      f.vx = 0
      f.vy = 0
      f.lastAxis = -99
    }
  }

  axis(id: string, x: number, y: number) {
    const f = this.fighter(id)
    if (!f || f.bot || !Number.isFinite(x) || !Number.isFinite(y)) return
    if (this.finished || f.hp === 0 || this.now < f.stunUntil) {
      this.clear(id)
      return
    }
    const n = Math.max(1, Math.hypot(x, y))
    f.vx = x / n
    f.vy = y / n
    f.lastAxis = this.now
    if (Math.hypot(x, y) > 0.1) f.face = Math.atan2(x, y)
  }

  throw(id: string, x: number, y: number, p: number) {
    const f = this.fighter(id)
    const len = Math.hypot(x, y)
    if (!f || this.finished || !f.hp || this.now < f.stunUntil || !Number.isFinite(len) || len < 0.01 || !Number.isFinite(p) || p < 0.08 || p > 1) {
      return false
    }
    const dx = x / len
    const dy = y / len
    f.face = Math.atan2(dx, dy)
    f.readyAt = this.now + reload(p)
    f.thrownAt = this.now
    this.shots.push({
      id: ++this.serial,
      owner: id,
      team: f.team,
      x: f.x + dx * 0.65,
      y: f.y + dy * 0.65,
      dx,
      dy,
      distance: range(p),
      traveled: 0,
      speed: 11 + 10 * p,
      height: 1.1,
    })
    return true
  }

  private resolveObstacles(f: Fighter) {
    const bodyR = 0.52
    for (const ob of this.obstacles) {
      const dx = f.x - ob.x
      const dy = f.y - ob.y
      const dist = Math.hypot(dx, dy)
      const minD = ob.r + bodyR
      if (dist < minD) {
        const nx = dist > 1e-5 ? dx / dist : f.team === 'red' ? -1 : 1
        const ny = dist > 1e-5 ? dy / dist : 0
        f.x = clamp(ob.x + nx * minD, -HALF_X + 0.5, HALF_X - 0.5)
        f.y = clamp(ob.y + ny * minD, -HALF_Y + 0.5, HALF_Y - 0.5)
      }
    }
  }

  private ai(f: Fighter) {
    const enemies = this.fighters.filter((e) => e.team !== f.team && e.hp > 0)
    const e = enemies.sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y))[0]
    if (!e) {
      f.vx = f.vy = 0
      return
    }
    const dx = e.x - f.x,
      dy = e.y - f.y,
      d = Math.hypot(dx, dy) || 1
    const strafe = Math.sin(this.now * 1.1 + f.thinkAt) * 0.55
    const approach = d > 8 ? 0.82 : d < 3 ? -0.75 : 0.1
    f.vx = (dx / d) * approach - (dy / d) * strafe
    f.vy = (dy / d) * approach + (dx / d) * strafe

    // 遇到前方障礙物時平滑側向繞開
    for (const ob of this.obstacles) {
      const ox = ob.x - f.x
      const oy = ob.y - f.y
      const od = Math.hypot(ox, oy)
      if (od > 0.01 && od < ob.r + 1.45 && ox * f.vx + oy * f.vy > 0) {
        const side = f.y >= ob.y ? 1 : -1
        f.vx += (-oy / od) * 0.9 * side
        f.vy += (ox / od) * 0.9 * side
      }
    }

    // Dodge nearby approaching enemy projectiles; no perfect aim or reaction.
    const danger = this.shots.find(
      (s) => s.team !== f.team && Math.hypot(s.x - f.x, s.y - f.y) < 3 && (f.x - s.x) * s.dx + (f.y - s.y) * s.dy > 0,
    )
    if (danger) {
      const side = (f.x - danger.x) * -danger.dy + (f.y - danger.y) * danger.dx >= 0 ? 1 : -1
      f.vx = -danger.dy * side
      f.vy = danger.dx * side
    }
    if (this.now >= f.thinkAt) {
      f.thinkAt = this.now + 0.55 + this.random() * 0.85
      if (d < 17 && this.now >= e.stunUntil) {
        const a = Math.atan2(dy, dx) + (this.random() - 0.5) * 0.38,
          p = clamp((d - 2.8) / 15 + 0.07, 0.12, 1)
        this.throw(f.id, Math.cos(a), Math.sin(a), p)
      }
    }
  }

  advance(until: number): Hit[] {
    const hits: Hit[] = []
    if (!Number.isFinite(until)) return hits
    const end = Math.min(this.duration, Math.max(this.now, until))
    while (!this.finished && this.now + 1e-7 < end) {
      const dt = Math.min(1 / 60, end - this.now)
      this.now += dt
      for (const f of this.fighters) {
        if (!f.hp || this.now < f.stunUntil) continue
        if (f.bot) this.ai(f)
        else if (this.now - f.lastAxis > 0.55) this.clear(f.id)
        const n = Math.max(1, Math.hypot(f.vx, f.vy))
        f.x = clamp(f.x + (f.vx / n) * 4.8 * dt, -HALF_X + 0.5, HALF_X - 0.5)
        f.y = clamp(f.y + (f.vy / n) * 4.8 * dt, -HALF_Y + 0.5, HALF_Y - 0.5)
        this.resolveObstacles(f)
      }
      this.shots = this.shots.filter((s) => {
        const travel = Math.min(s.distance - s.traveled, s.speed * dt)
        const ox = s.x,
          oy = s.y
        s.x += s.dx * travel
        s.y += s.dy * travel
        s.traveled += travel
        const progress = s.traveled / s.distance
        s.height = 1.1 * (1 - progress) + Math.sin(Math.PI * progress) * Math.min(2.5, s.distance * 0.13)

        // 先檢查是否撞到障礙物掩體（高拋球高度超過 ob.h 可越過矮雪堡）
        for (const ob of this.obstacles) {
          if (s.height > ob.h) continue
          const t = clamp(((ob.x - ox) * s.dx + (ob.y - oy) * s.dy) / Math.max(travel, 1e-9), 0, 1)
          const px = ox + s.dx * travel * t
          const py = oy + s.dy * travel * t
          if (Math.hypot(ob.x - px, ob.y - py) < ob.r + 0.2) {
            hits.push({ id: ob.id, x: px, y: py, out: false, obstacle: true })
            return false
          }
        }

        if (s.height <= 1.85) {
          let victim: Fighter | undefined,
            first = Infinity
          for (const f of this.fighters) {
            if (f.team === s.team || !f.hp) continue
            const t = clamp(((f.x - ox) * s.dx + (f.y - oy) * s.dy) / Math.max(travel, 1e-9), 0, 1)
            if (Math.hypot(f.x - (ox + s.dx * travel * t), f.y - (oy + s.dy * travel * t)) < 0.62 && t < first) {
              victim = f
              first = t
            }
          }
          if (victim) {
            if (this.now >= victim.stunUntil) {
              victim.hp--
              victim.stunUntil = this.now + STUN
              this.clear(victim.id)
              const owner = this.fighter(s.owner)
              if (owner) owner.hits++
              hits.push({ id: victim.id, x: victim.x, y: victim.y, out: victim.hp === 0 })
            }
            return false
          }
        }
        return s.traveled < s.distance - 1e-7 && Math.abs(s.x) <= HALF_X + 1 && Math.abs(s.y) <= HALF_Y + 1
      })
      const c = this.counts()
      if (!c.red || !c.blue) this.finished = true
    }
    if (this.now >= this.duration - 1e-7) this.finished = true
    return hits
  }

  // Team totals in the platform are sums of human scores. Normalize by humans per
  // team (LCM 1..4 = 12) so AI survivors and odd human rosters count correctly.
  scores() {
    const c = this.counts(),
      out: Record<string, number> = {}
    for (const team of ['red', 'blue'] as const) {
      const humans = this.fighters.filter((f) => !f.bot && f.team === team)
      for (const f of humans) out[f.id] = (c[team] * 12) / humans.length
    }
    return out
  }

  teams() {
    return Object.fromEntries(this.fighters.filter((f) => !f.bot).map((f) => [f.id, f.team]))
  }
}
