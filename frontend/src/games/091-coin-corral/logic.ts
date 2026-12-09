import { physics, teams as teamsSdk } from '@/sdk'

/**
 * 牧場圍幣：兩隊各有一個圍欄（紅隊在左、藍隊在右），場上的金幣會滾來滾去。
 * 每位玩家是一塊大圓形推板（傾斜手機移動），把金幣推進自己隊的圍欄，進欄就鎖定。
 * 個人貢獻：該金幣「最後一個碰到它的己隊隊員」得分；隊伍總分＝隊員相加，人少的隊伍套用 handicap。
 * 純邏輯，不碰 DOM。座標為主畫面 1920×1080。
 */

export const FIELD = { left: 40, top: 120, right: 1880, bottom: 1060 } as const
export const PEN_DEPTH = 270
export const PEN_TOP = 400
export const PEN_BOTTOM = 800
export const FENCE = 20

export const PUSHER_R = 62
export const PUSHER_M = 5
export const COIN_R = 24
export const BIG_COIN_R = 34
export const BIG_VALUE = 3
export const BIG_CHANCE = 0.12

export const ACCEL = 2500
export const MAX_SPEED = 480
export const FRICTION = 5
/** 金幣滾動的阻力（越小滾越遠） */
export const COIN_FRICTION = 0.7
export const COIN_MAX_SPEED = 900

export const START_COINS = 18
export const FIELD_MIN_COINS = 12
export const SPAWN_INTERVAL = 1.2

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Pen {
  team: number
  /** 圍欄內部（金幣中心進到這裡就鎖定） */
  inner: Rect
  fences: Rect[]
  /** 開口中心（畫面用） */
  mouthX: number
}

export function makePens(): Pen[] {
  const h = PEN_BOTTOM - PEN_TOP
  const left: Pen = {
    team: 0,
    inner: { x: FIELD.left, y: PEN_TOP, w: PEN_DEPTH, h },
    fences: [
      { x: FIELD.left, y: PEN_TOP - FENCE, w: PEN_DEPTH + FENCE, h: FENCE },
      { x: FIELD.left, y: PEN_BOTTOM, w: PEN_DEPTH + FENCE, h: FENCE },
    ],
    mouthX: FIELD.left + PEN_DEPTH,
  }
  const right: Pen = {
    team: 1,
    inner: { x: FIELD.right - PEN_DEPTH, y: PEN_TOP, w: PEN_DEPTH, h },
    fences: [
      { x: FIELD.right - PEN_DEPTH - FENCE, y: PEN_TOP - FENCE, w: PEN_DEPTH + FENCE, h: FENCE },
      { x: FIELD.right - PEN_DEPTH - FENCE, y: PEN_BOTTOM, w: PEN_DEPTH + FENCE, h: FENCE },
    ],
    mouthX: FIELD.right - PEN_DEPTH,
  }
  return [left, right]
}

export const PENS = makePens()

export interface Coin {
  id: number
  body: physics.Body
  value: number
  /** 各隊最後一個碰到它的隊員：teamIndex → playerId */
  lastByTeam: (string | null)[]
  lastToucher: string | null
  spawnedAt: number
}

export interface LockedCoin {
  id: number
  value: number
  team: number
  creditTo: string | null
  at: number
}

export interface Pusher {
  id: string
  team: number
  body: physics.Body
  /** 已記在自己名下的金幣分 */
  credited: number
}

export interface StepEvents {
  locks: { coin: Coin; team: number; creditTo: string | null }[]
  spawned: Coin[]
  bumps: number
}

/** 圓推出矩形，碰到時去掉往矩形內的速度並依 bounce 反彈 */
export function pushOutOfRect(b: physics.Body, r: Rect, bounce = 0.5) {
  const nx = Math.max(r.x, Math.min(b.x, r.x + r.w))
  const ny = Math.max(r.y, Math.min(b.y, r.y + r.h))
  const dx = b.x - nx
  const dy = b.y - ny
  const d2 = dx * dx + dy * dy
  if (d2 >= b.r * b.r) return false
  let ux: number
  let uy: number
  const d = Math.sqrt(d2)
  if (d > 1e-6) {
    ux = dx / d
    uy = dy / d
    b.x = nx + ux * b.r
    b.y = ny + uy * b.r
  } else {
    // 中心在矩形內：往最近的邊推出去
    const opts = [
      { m: b.x - r.x, ux: -1, uy: 0 },
      { m: r.x + r.w - b.x, ux: 1, uy: 0 },
      { m: b.y - r.y, ux: 0, uy: -1 },
      { m: r.y + r.h - b.y, ux: 0, uy: 1 },
    ].sort((a, c) => a.m - c.m)[0]
    ux = opts.ux
    uy = opts.uy
    if (ux) b.x = ux < 0 ? r.x - b.r : r.x + r.w + b.r
    else b.y = uy < 0 ? r.y - b.r : r.y + r.h + b.r
  }
  const vn = b.vx * ux + b.vy * uy
  if (vn < 0) {
    b.vx -= (1 + bounce) * vn * ux
    b.vy -= (1 + bounce) * vn * uy
  }
  return true
}

export function inRect(x: number, y: number, r: Rect) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
}

export class CoinCorralLogic {
  readonly teams: teamsSdk.Team[]
  readonly pushers = new Map<string, Pusher>()
  readonly stick = new physics.StickState()
  coins: Coin[] = []
  locked: LockedCoin[] = []
  private nextId = 1
  private nextSpawnAt = SPAWN_INTERVAL

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private random: () => number,
    readonly startCoins: number = START_COINS,
  ) {
    this.teams = teamsSdk.makeTeams(ids, 2, random)
    this.teams.forEach((t, ti) => {
      const x = ti === 0 ? 640 : FIELD.right - (640 - FIELD.left)
      t.members.forEach((id, k) => {
        const n = t.members.length
        const y = FIELD.top + ((k + 1) / (n + 1)) * (FIELD.bottom - FIELD.top)
        this.pushers.set(id, {
          id,
          team: ti,
          body: { x, y, vx: 0, vy: 0, r: PUSHER_R, m: PUSHER_M },
          credited: 0,
        })
      })
    })
    for (let i = 0; i < this.startCoins; i++) {
      const x = 760 + this.random() * 400
      const y = FIELD.top + 80 + this.random() * (FIELD.bottom - FIELD.top - 160)
      this.addCoin(x, y, (this.random() - 0.5) * 160, (this.random() - 0.5) * 160, 0)
    }
  }

  addCoin(x: number, y: number, vx: number, vy: number, now: number): Coin {
    const big = this.random() < BIG_CHANCE
    const coin: Coin = {
      id: this.nextId++,
      body: { x, y, vx, vy, r: big ? BIG_COIN_R : COIN_R, m: big ? 1.6 : 1 },
      value: big ? BIG_VALUE : 1,
      lastByTeam: this.teams.map(() => null),
      lastToucher: null,
      spawnedAt: now,
    }
    this.coins.push(coin)
    return coin
  }

  setTilt(id: string, x: number, y: number) {
    this.stick.set(id, x, y)
  }

  onDisconnected(id: string) {
    this.stick.clear(id)
  }

  teamOf(id: string) {
    return this.pushers.get(id)?.team ?? -1
  }

  /** 推板碰到金幣：記下最後碰到的人 */
  touch(coin: Coin, p: Pusher) {
    coin.lastToucher = p.id
    coin.lastByTeam[p.team] = p.id
  }

  step(dt: number, now: number): StepEvents {
    const ev: StepEvents = { locks: [], spawned: [], bumps: 0 }
    if (dt <= 0) return ev
    const pushers = [...this.pushers.values()]

    for (const p of pushers) {
      const s = this.stick.get(p.id)
      physics.steer(p.body, s.x, s.y, dt, ACCEL, MAX_SPEED, FRICTION)
      physics.integrate(p.body, dt)
    }
    const cf = Math.exp(-COIN_FRICTION * dt)
    for (const c of this.coins) {
      c.body.vx *= cf
      c.body.vy *= cf
      const sp = Math.hypot(c.body.vx, c.body.vy)
      if (sp > COIN_MAX_SPEED) {
        c.body.vx *= COIN_MAX_SPEED / sp
        c.body.vy *= COIN_MAX_SPEED / sp
      }
      physics.integrate(c.body, dt)
    }

    // 推板互撞
    physics.collideAll(
      pushers.map((p) => p.body),
      0.6,
      () => ev.bumps++,
    )
    // 推板推金幣
    for (const p of pushers) {
      for (const c of this.coins) {
        const r = physics.collide(p.body, c.body, 0.7)
        if (r.hit) this.touch(c, p)
      }
    }
    // 金幣互撞
    physics.collideAll(
      this.coins.map((c) => c.body),
      0.8,
    )

    // 牆與圍欄
    const all = [...pushers.map((p) => p.body), ...this.coins.map((c) => c.body)]
    for (const b of all) {
      for (const pen of PENS) for (const f of pen.fences) pushOutOfRect(b, f, b.r === PUSHER_R ? 0.2 : 0.6)
      physics.keepInRect(b, FIELD.left, FIELD.top, FIELD.right, FIELD.bottom, b.r === PUSHER_R ? 0.3 : 0.7)
    }

    // 進欄鎖定
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i]
      const pen = PENS.find((pn) => pn.team < this.teams.length && inRect(c.body.x, c.body.y, pn.inner))
      if (!pen) continue
      this.coins.splice(i, 1)
      i--
      const creditTo = c.lastByTeam[pen.team] ?? null
      if (creditTo) {
        const p = this.pushers.get(creditTo)
        if (p) p.credited += c.value
      }
      this.locked.push({ id: c.id, value: c.value, team: pen.team, creditTo, at: now })
      ev.locks.push({ coin: c, team: pen.team, creditTo })
    }

    // 中央噴泉補金幣
    if (now >= this.nextSpawnAt) {
      this.nextSpawnAt = now + SPAWN_INTERVAL
      if (this.coins.length < FIELD_MIN_COINS) {
        const a = this.random() * Math.PI * 2
        const sp = 220 + this.random() * 200
        const cx = (FIELD.left + FIELD.right) / 2
        const cy = (FIELD.top + FIELD.bottom) / 2
        ev.spawned.push(this.addCoin(cx, cy, Math.cos(a) * sp, Math.sin(a) * sp, now))
      }
    }
    return ev
  }

  isOver(now: number) {
    return now >= this.duration
  }

  /** 各隊圈到的原始金幣分 */
  rawTeamScores(): number[] {
    const out = this.teams.map(() => 0)
    for (const l of this.locked) out[l.team] += l.value
    return out
  }

  /** 補正後的隊伍分（顯示用，四捨五入到 0.1） */
  adjustedTeamScores(): number[] {
    const h = teamsSdk.handicap(this.teams)
    const raw = this.rawTeamScores()
    return this.teams.map((t, i) => Math.round(raw[i] * h[t.id] * 10) / 10)
  }

  /**
   * 個人分數：自己最後碰到而進欄的金幣分；沒有己隊隊員碰過就自己滾進去的金幣，由全隊平分。
   * 再乘上人少隊伍的補正，讓伺服器相加得到的隊伍總分公平。
   */
  scores(): Record<string, number> {
    const h = teamsSdk.handicap(this.teams)
    const pool = this.teams.map(() => 0)
    for (const l of this.locked) if (!l.creditTo) pool[l.team] += l.value
    const out: Record<string, number> = {}
    for (const p of this.pushers.values()) {
      const t = this.teams[p.team]
      const share = pool[p.team] / Math.max(1, t.members.length)
      out[p.id] = (p.credited + share) * h[t.id]
    }
    return out
  }

  teamMap() {
    return teamsSdk.teamMap(this.teams)
  }

  details(): Record<string, string> {
    const h = teamsSdk.handicap(this.teams)
    const adj = this.adjustedTeamScores()
    const out: Record<string, string> = {}
    for (const p of this.pushers.values()) {
      const t = this.teams[p.team]
      const bonus = h[t.id] > 1 ? `（人少補正 ×${h[t.id].toFixed(2)}）` : ''
      out[p.id] = `${t.name} ${adj[p.team]} 分${bonus}・個人趕進 ${p.credited} 分`
    }
    return out
  }
}
