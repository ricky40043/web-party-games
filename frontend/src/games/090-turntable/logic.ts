import { physics, teams as teamsSdk } from '@/sdk'

/**
 * 旋轉盤收集：兩隊共用一個會轉的大圓盤（角速度隨時間慢慢變化，還會反轉），
 * 盤上冒出寶物，撿起來送回盤邊自己隊的基地才算分。撞到人（衝擊夠大）手上的寶物會掉出來。
 * 純邏輯，不碰 DOM。座標為主畫面 1920×1080。
 */

export const CX = 960
export const CY = 590
export const DISC_R = 430
export const PLAYER_R = 32
export const ITEM_R = 22

export const ACCEL = 2400
export const MAX_SPEED = 400
export const FRICTION = 6

/** 基地中心角度：紅隊在左、藍隊在右（固定在畫面上，不跟著盤子轉） */
export const BASE_ANGLES = [Math.PI, 0]
/** 基地涵蓋的半角寬 */
export const BASE_HALF = 0.34
/** 離中心多遠以上算碰到盤邊 */
export const BASE_REACH = DISC_R - PLAYER_R - 18

export const CARRY_MAX = 3
export const STAR_VALUE = 1
export const GEM_VALUE = 3
export const GEM_CHANCE = 0.2
export const DROP_IMPACT = 150
export const DROP_LOCK = 1
export const SHIELD_TIME = 1.2

export type ItemKind = 'star' | 'gem'

export interface Item {
  id: number
  x: number
  y: number
  kind: ItemKind
  value: number
  /** 掉落後原主人暫時撿不回 */
  lockOwner: string | null
  lockUntil: number
  spawnedAt: number
}

export interface Runner {
  id: string
  team: number
  body: physics.Body
  carry: Item[]
  delivered: number
  shieldUntil: number
  lastDropAt: number
}

export interface StepEvents {
  picks: { playerId: string; item: Item }[]
  delivers: { playerId: string; team: number; value: number; count: number }[]
  drops: { playerId: string; count: number; x: number; y: number }[]
  hits: { x: number; y: number }[]
}

/** 角速度（rad/s）：在 -0.24～0.6 之間緩慢變化，中途會反轉方向 */
export function omegaAt(t: number, phase: number) {
  return 0.18 + 0.42 * Math.sin(0.11 * t + phase)
}

/** 兩個角度的最小差（0..π） */
export function angleDiff(a: number, b: number) {
  let d = (a - b) % (Math.PI * 2)
  if (d < 0) d += Math.PI * 2
  return d > Math.PI ? Math.PI * 2 - d : d
}

/** 把點繞盤心旋轉 theta */
export function rotateAround(p: { x: number; y: number }, theta: number) {
  const c = Math.cos(theta)
  const s = Math.sin(theta)
  const dx = p.x - CX
  const dy = p.y - CY
  p.x = CX + dx * c - dy * s
  p.y = CY + dx * s + dy * c
}

export class TurntableLogic {
  readonly teams: teamsSdk.Team[]
  readonly runners = new Map<string, Runner>()
  readonly stick = new physics.StickState()
  readonly teamScore: number[]
  items: Item[] = []
  /** 盤子累計轉過的角度（畫面用） */
  angle = 0
  omega = 0
  readonly phase: number
  private nextId = 1

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private random: () => number,
    readonly starPoints = STAR_VALUE,
  ) {
    this.teams = teamsSdk.makeTeams(ids, 2, random)
    this.teamScore = this.teams.map(() => 0)
    this.phase = random() * 0.6
    this.omega = omegaAt(0, this.phase)
    this.teams.forEach((t, ti) => {
      const base = BASE_ANGLES[ti]
      t.members.forEach((id, k) => {
        const spread = (k - (t.members.length - 1) / 2) * 0.32
        const a = base + spread
        const r = DISC_R - 110
        this.runners.set(id, {
          id,
          team: ti,
          body: { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r, vx: 0, vy: 0, r: PLAYER_R },
          carry: [],
          delivered: 0,
          shieldUntil: 0,
          lastDropAt: -10,
        })
      })
    })
    while (this.items.length < this.itemTarget()) this.spawnItem(0)
  }

  itemTarget() {
    return 3 + this.ids.length
  }

  spawnItem(now: number): Item {
    const a = this.random() * Math.PI * 2
    const r = 70 + Math.sqrt(this.random()) * (DISC_R - 150)
    const gem = this.random() < GEM_CHANCE
    const item: Item = {
      id: this.nextId++,
      x: CX + Math.cos(a) * r,
      y: CY + Math.sin(a) * r,
      kind: gem ? 'gem' : 'star',
      value: gem ? GEM_VALUE : this.starPoints,
      lockOwner: null,
      lockUntil: 0,
      spawnedAt: now,
    }
    this.items.push(item)
    return item
  }

  setStick(id: string, x: number, y: number) {
    this.stick.set(id, x, y)
  }

  onDisconnected(id: string) {
    this.stick.clear(id)
  }

  teamOf(id: string) {
    return this.runners.get(id)?.team ?? -1
  }

  /** 在這位玩家隊伍的基地範圍內嗎 */
  atBase(r: Runner) {
    const dx = r.body.x - CX
    const dy = r.body.y - CY
    if (Math.hypot(dx, dy) < BASE_REACH) return false
    return angleDiff(Math.atan2(dy, dx), BASE_ANGLES[r.team]) <= BASE_HALF
  }

  /** 讓玩家把手上的寶物掉在附近 */
  drop(r: Runner, now: number): Item[] {
    const out = r.carry
    r.carry = []
    out.forEach((it, k) => {
      const a = this.random() * Math.PI * 2 + k
      const d = PLAYER_R + ITEM_R + 14 + this.random() * 30
      it.x = r.body.x + Math.cos(a) * d
      it.y = r.body.y + Math.sin(a) * d
      const dx = it.x - CX
      const dy = it.y - CY
      const dist = Math.hypot(dx, dy)
      const max = DISC_R - ITEM_R - 8
      if (dist > max) {
        it.x = CX + (dx / dist) * max
        it.y = CY + (dy / dist) * max
      }
      it.lockOwner = r.id
      it.lockUntil = now + DROP_LOCK
      this.items.push(it)
    })
    r.shieldUntil = now + SHIELD_TIME
    r.lastDropAt = now
    return out
  }

  step(dt: number, now: number): StepEvents {
    const ev: StepEvents = { picks: [], delivers: [], drops: [], hits: [] }
    if (dt <= 0) return ev
    this.omega = omegaAt(now, this.phase)
    const theta = this.omega * dt
    this.angle += theta

    const list = [...this.runners.values()]
    for (const r of list) {
      const s = this.stick.get(r.id)
      physics.steer(r.body, s.x, s.y, dt, ACCEL, MAX_SPEED, FRICTION)
      physics.integrate(r.body, dt)
      // 盤子轉動把人一起帶著走
      rotateAround(r.body, theta)
    }
    for (const it of this.items) rotateAround(it, theta)

    physics.collideAll(
      list.map((r) => r.body),
      0.9,
      (a, b, impact) => {
        const ra = list[a]
        const rb = list[b]
        ev.hits.push({ x: (ra.body.x + rb.body.x) / 2, y: (ra.body.y + rb.body.y) / 2 })
        if (impact < DROP_IMPACT) return
        for (const r of [ra, rb]) {
          if (r.carry.length === 0 || now < r.shieldUntil) continue
          const lost = this.drop(r, now)
          ev.drops.push({ playerId: r.id, count: lost.length, x: r.body.x, y: r.body.y })
        }
      },
    )

    for (const r of list) {
      // 不會掉出盤子：貼著盤邊
      const dx = r.body.x - CX
      const dy = r.body.y - CY
      const d = Math.hypot(dx, dy)
      const max = DISC_R - PLAYER_R
      if (d > max) {
        const nx = dx / d
        const ny = dy / d
        r.body.x = CX + nx * max
        r.body.y = CY + ny * max
        const vn = r.body.vx * nx + r.body.vy * ny
        if (vn > 0) {
          r.body.vx -= vn * nx
          r.body.vy -= vn * ny
        }
      }

      // 撿寶物
      if (r.carry.length < CARRY_MAX) {
        for (let i = 0; i < this.items.length && r.carry.length < CARRY_MAX; i++) {
          const it = this.items[i]
          if (it.lockOwner === r.id && now < it.lockUntil) continue
          if (!physics.circlesOverlap(r.body.x, r.body.y, PLAYER_R, it.x, it.y, ITEM_R)) continue
          this.items.splice(i, 1)
          i--
          r.carry.push(it)
          ev.picks.push({ playerId: r.id, item: it })
        }
      }

      // 送回基地
      if (r.carry.length > 0 && this.atBase(r)) {
        const value = r.carry.reduce((s, it) => s + it.value, 0)
        const count = r.carry.length
        r.carry = []
        r.delivered += value
        this.teamScore[r.team] += value
        ev.delivers.push({ playerId: r.id, team: r.team, value, count })
      }
    }

    // 補寶物（場上 + 手上的總數維持目標）
    const carried = list.reduce((s, r) => s + r.carry.length, 0)
    let missing = this.itemTarget() - this.items.length - carried
    while (missing-- > 0) this.spawnItem(now)
    return ev
  }

  isOver(now: number) {
    return now >= this.duration
  }

  /** 人少的隊伍補正後的隊伍總分（顯示用） */
  adjustedTeamScores(): number[] {
    const h = teamsSdk.handicap(this.teams)
    return this.teams.map((t, i) => Math.round(this.teamScore[i] * h[t.id] * 10) / 10)
  }

  /** 個人分數 = 自己送回的分數 × 隊伍補正係數 */
  scores(): Record<string, number> {
    const h = teamsSdk.handicap(this.teams)
    const out: Record<string, number> = {}
    for (const r of this.runners.values()) out[r.id] = r.delivered * h[this.teams[r.team].id]
    return out
  }

  teamMap() {
    return teamsSdk.teamMap(this.teams)
  }

  details(): Record<string, string> {
    const adj = this.adjustedTeamScores()
    const h = teamsSdk.handicap(this.teams)
    const out: Record<string, string> = {}
    for (const r of this.runners.values()) {
      const t = this.teams[r.team]
      const bonus = h[t.id] > 1 ? `（人少補正 ×${h[t.id].toFixed(2)}）` : ''
      out[r.id] = `${t.name} ${adj[r.team]} 分${bonus}・個人送回 ${r.delivered} 分`
    }
    return out
  }
}
