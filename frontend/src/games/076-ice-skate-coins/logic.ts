import { physics } from '@/sdk'

export const ARENA = {
  left: 80,
  top: 112,
  right: 1840,
  bottom: 1036,
} as const

export const ARENA_W = ARENA.right - ARENA.left
export const ARENA_H = ARENA.bottom - ARENA.top
export const ARENA_CX = (ARENA.left + ARENA.right) / 2
export const ARENA_CY = (ARENA.top + ARENA.bottom) / 2
export const ARENA_CORNER_R = 110

export const SKATER_RADIUS = 32
export const SKATE_ACCEL = 1150
export const SKATE_MAX_SPEED = 540
export const SKATE_FRICTION = 1.35
export const WALL_BOUNCE = 0.65
export const PLAYER_RESTITUTION = 0.72

export const COIN_VALUE = 10
export const COIN_RADIUS = 24
export const DIAMOND_VALUE = 25
export const DIAMOND_RADIUS = 28
export const DIAMOND_LIFETIME = 9.0
export const DIAMOND_INTERVAL = 4.5
export const COIN_RESPAWN_DELAY = 0.35

export const SNOWBALL_RADIUS = 44
export const SNOWBALL_MIN_SPEED = 160
export const SNOWBALL_MAX_SPEED = 225
export const SNOWBALL_PENALTY = 5
export const SNOWBALL_KNOCKBACK = 340
export const STUN_DURATION = 0.6
export const INVULN_DURATION = 1.2

export type PickupKind = 'coin' | 'diamond'

export interface Pickup {
  id: number
  kind: PickupKind
  x: number
  y: number
  r: number
  value: number
  spawnedAt: number
  expiresAt: number | null
}

export interface Snowball {
  id: number
  body: physics.Body
  spin: number
}

export interface Skater {
  id: string
  body: physics.Body
  score: number
  coins: number
  diamonds: number
  hits: number
  facingX: number
  facingY: number
  stunnedUntil: number
  invulnUntil: number
  lastPickupAt: number
}

export interface CollectEvent {
  playerId: string
  pickup: Pickup
}

export interface SnowballHitEvent {
  playerId: string
  x: number
  y: number
  lost: number
}

export interface PlayerHitEvent {
  a: string
  b: string
  x: number
  y: number
  impact: number
}

export interface StepEvents {
  collected: CollectEvent[]
  snowballHits: SnowballHitEvent[]
  playerHits: PlayerHitEvent[]
  diamondSpawned: Pickup[]
}

export class IceSkateCoinsLogic {
  readonly skaters = new Map<string, Skater>()
  readonly order: string[]
  readonly duration: number
  pickups: Pickup[] = []
  snowballs: Snowball[] = []

  private sticks = new physics.StickState()
  private rng: () => number
  private nextPickupId = 1
  private nextCoinAt = 0
  private nextDiamondAt = DIAMOND_INTERVAL

  readonly targetCoins: number
  readonly targetDiamonds: number

  constructor(playerIds: string[], duration = 45, rng: () => number = Math.random, readonly snowballPenalty = SNOWBALL_PENALTY) {
    this.order = [...playerIds]
    this.duration = duration
    this.rng = rng

    const n = playerIds.length
    this.targetCoins = Math.min(11, Math.max(6, 4 + n))
    this.targetDiamonds = n >= 5 ? 2 : 1

    const ringRadius = Math.min(270, 155 + n * 16)
    const spawns = physics.spawnRing(Math.max(1, n), ARENA_CX, ARENA_CY, ringRadius)

    playerIds.forEach((id, i) => {
      const sp = spawns[i]
      // 出生面向場中央
      const dx = ARENA_CX - sp.x
      const dy = ARENA_CY - sp.y
      const d = Math.hypot(dx, dy) || 1
      this.skaters.set(id, {
        id,
        body: { x: sp.x, y: sp.y, vx: 0, vy: 0, r: SKATER_RADIUS, m: 1 },
        score: 0,
        coins: 0,
        diamonds: 0,
        hits: 0,
        facingX: dx / d,
        facingY: dy / d,
        stunnedUntil: -1,
        invulnUntil: -1,
        lastPickupAt: -10,
      })
    })

    // 2～3 顆慢速彈跳雪球障礙
    const snowballCount = n >= 5 ? 3 : 2
    const sbAnchors: [number, number, number][] = [
      [ARENA.left + 170, ARENA.top + 150, 0.58],
      [ARENA.right - 170, ARENA.bottom - 150, -2.52],
      [ARENA.right - 180, ARENA.top + 160, 2.38],
    ]
    for (let i = 0; i < snowballCount; i++) {
      const [ax, ay, baseAngle] = sbAnchors[i]
      const angle = baseAngle + (this.rng() - 0.5) * 0.35
      const speed = SNOWBALL_MIN_SPEED + this.rng() * (SNOWBALL_MAX_SPEED - SNOWBALL_MIN_SPEED) * 0.65
      this.snowballs.push({
        id: i + 1,
        body: {
          x: ax,
          y: ay,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r: SNOWBALL_RADIUS,
          m: 2.5,
        },
        spin: this.rng() * Math.PI * 2,
      })
    }

    // 開場場中央放一顆閃耀冰鑽，吸引開局衝刺！
    this.pickups.push({
      id: this.nextPickupId++,
      kind: 'diamond',
      x: ARENA_CX,
      y: ARENA_CY,
      r: DIAMOND_RADIUS,
      value: DIAMOND_VALUE,
      spawnedAt: 0,
      expiresAt: DIAMOND_LIFETIME,
    })

    // 開場初始金幣
    for (let i = 0; i < this.targetCoins; i++) {
      this.spawnPickup('coin', 0)
    }
  }

  setStick(playerId: string, x: number, y: number) {
    if (!this.skaters.has(playerId)) return
    this.sticks.set(playerId, x, y)
  }

  onDisconnected(playerId: string) {
    this.sticks.clear(playerId)
  }

  isStunned(playerId: string, now: number): boolean {
    const s = this.skaters.get(playerId)
    return !!s && now < s.stunnedUntil
  }

  isInvuln(playerId: string, now: number): boolean {
    const s = this.skaters.get(playerId)
    return !!s && now < s.invulnUntil
  }

  isOver(now: number): boolean {
    return now >= this.duration
  }

  step(dt: number, now: number): StepEvents {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1)
    const events: StepEvents = {
      collected: [],
      snowballHits: [],
      playerHits: [],
      diamondSpawned: [],
    }

    if (clampedDt <= 0) return events

    // 1. 推進所有玩家（超低摩擦溜冰慣性）
    const skaterList = this.order.map((id) => this.skaters.get(id)!)
    for (const s of skaterList) {
      const stunned = now < s.stunnedUntil
      const stick = stunned ? { x: 0, y: 0 } : this.sticks.get(s.id)
      physics.steer(s.body, stick.x, stick.y, clampedDt, SKATE_ACCEL, SKATE_MAX_SPEED, SKATE_FRICTION)
      physics.integrate(s.body, clampedDt)
      physics.keepInRect(s.body, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, WALL_BOUNCE)

      const sp = Math.hypot(s.body.vx, s.body.vy)
      if (sp > 20) {
        s.facingX = s.body.vx / sp
        s.facingY = s.body.vy / sp
      }
    }

    // 2. 玩家彼此輕微互撞
    const bodies = skaterList.map((s) => s.body)
    physics.collideAll(bodies, PLAYER_RESTITUTION, (ai, bi, impact) => {
      if (impact > 90) {
        const a = skaterList[ai]
        const b = skaterList[bi]
        events.playerHits.push({
          a: a.id,
          b: b.id,
          x: (a.body.x + b.body.x) / 2,
          y: (a.body.y + b.body.y) / 2,
          impact,
        })
      }
    })
    for (const s of skaterList) {
      physics.keepInRect(s.body, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, WALL_BOUNCE)
    }

    // 3. 雪球障礙滑行與邊界/彼此反彈
    for (const sb of this.snowballs) {
      physics.integrate(sb.body, clampedDt)
      physics.keepInRect(sb.body, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 1.0)
    }
    physics.collideAll(
      this.snowballs.map((sb) => sb.body),
      1.0,
    )
    for (const sb of this.snowballs) {
      physics.keepInRect(sb.body, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 1.0)
      const sp = Math.hypot(sb.body.vx, sb.body.vy)
      if (sp < 1e-4) {
        sb.body.vx = SNOWBALL_MIN_SPEED
        sb.body.vy = 0
      } else if (sp < SNOWBALL_MIN_SPEED) {
        sb.body.vx = (sb.body.vx / sp) * SNOWBALL_MIN_SPEED
        sb.body.vy = (sb.body.vy / sp) * SNOWBALL_MIN_SPEED
      } else if (sp > SNOWBALL_MAX_SPEED) {
        sb.body.vx = (sb.body.vx / sp) * SNOWBALL_MAX_SPEED
        sb.body.vy = (sb.body.vy / sp) * SNOWBALL_MAX_SPEED
      }
      sb.spin += (Math.hypot(sb.body.vx, sb.body.vy) * clampedDt) / sb.body.r
    }

    // 4. 玩家與雪球碰撞（打滑暈眩 0.6s 並扣 5 分，最低 0）
    for (const s of skaterList) {
      for (const sb of this.snowballs) {
        if (!physics.circlesOverlap(s.body.x, s.body.y, s.body.r, sb.body.x, sb.body.y, sb.body.r)) {
          continue
        }
        const dx = s.body.x - sb.body.x
        const dy = s.body.y - sb.body.y
        const dist = Math.hypot(dx, dy)
        const nx = dist > 1e-6 ? dx / dist : 1
        const ny = dist > 1e-6 ? dy / dist : 0
        const minDist = s.body.r + sb.body.r
        if (dist < minDist) {
          s.body.x = sb.body.x + nx * (minDist + 1)
          s.body.y = sb.body.y + ny * (minDist + 1)
        }
        physics.keepInRect(s.body, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, WALL_BOUNCE)

        if (now >= s.invulnUntil) {
          s.body.vx = nx * SNOWBALL_KNOCKBACK
          s.body.vy = ny * SNOWBALL_KNOCKBACK
          s.stunnedUntil = now + STUN_DURATION
          s.invulnUntil = now + INVULN_DURATION
          const prev = s.score
          s.score = Math.max(0, s.score - this.snowballPenalty)
          s.hits += 1
          events.snowballHits.push({
            playerId: s.id,
            x: s.body.x,
            y: s.body.y,
            lost: prev - s.score,
          })
        } else {
          // 無敵期間僅輕微推開，避免重疊卡住
          const dot = s.body.vx * nx + s.body.vy * ny
          if (dot < 120) {
            s.body.vx += nx * (120 - dot)
            s.body.vy += ny * (120 - dot)
          }
        }
      }
    }

    // 5. 移除過期的冰鑽
    this.pickups = this.pickups.filter((p) => p.expiresAt === null || now < p.expiresAt)

    // 6. 撿取金幣與冰鑽（暈眩中無法撿取）
    const remainingPickups: Pickup[] = []
    for (const p of this.pickups) {
      let winner: Skater | null = null
      let bestDistSq = Infinity
      for (const s of skaterList) {
        if (now < s.stunnedUntil) continue
        const dx = s.body.x - p.x
        const dy = s.body.y - p.y
        const rSum = s.body.r + p.r
        const dSq = dx * dx + dy * dy
        if (dSq < rSum * rSum && dSq < bestDistSq) {
          bestDistSq = dSq
          winner = s
        }
      }

      if (winner) {
        winner.score += p.value
        if (p.kind === 'diamond') winner.diamonds += 1
        else winner.coins += 1
        winner.lastPickupAt = now
        events.collected.push({ playerId: winner.id, pickup: p })
      } else {
        remainingPickups.push(p)
      }
    }
    this.pickups = remainingPickups

    // 7. 補充金幣與閃耀冰鑽
    let coinCount = 0
    let diamondCount = 0
    for (const p of this.pickups) {
      if (p.kind === 'diamond') diamondCount++
      else coinCount++
    }

    if (coinCount < this.targetCoins && now >= this.nextCoinAt) {
      this.spawnPickup('coin', now)
      this.nextCoinAt = now + COIN_RESPAWN_DELAY
    }

    if (diamondCount < this.targetDiamonds && now >= this.nextDiamondAt) {
      const d = this.spawnPickup('diamond', now)
      if (d) events.diamondSpawned.push(d)
      this.nextDiamondAt = now + DIAMOND_INTERVAL
    }

    return events
  }

  private spawnPickup(kind: PickupKind, now: number): Pickup | null {
    const r = kind === 'diamond' ? DIAMOND_RADIUS : COIN_RADIUS
    const pad = 76
    let bestX = ARENA_CX
    let bestY = ARENA_CY
    let bestClearance = -1

    for (let attempt = 0; attempt < 24; attempt++) {
      const x = ARENA.left + pad + this.rng() * (ARENA_W - pad * 2)
      const y = ARENA.top + pad + this.rng() * (ARENA_H - pad * 2)

      let minDist = Infinity
      for (const s of this.skaters.values()) {
        const d = Math.hypot(s.body.x - x, s.body.y - y) - s.body.r - r
        if (d < minDist) minDist = d
      }
      for (const sb of this.snowballs) {
        const d = Math.hypot(sb.body.x - x, sb.body.y - y) - sb.body.r - r
        if (d < minDist) minDist = d
      }
      for (const p of this.pickups) {
        const d = Math.hypot(p.x - x, p.y - y) - p.r - r
        if (d < minDist) minDist = d
      }

      if (minDist >= 75) {
        bestX = x
        bestY = y
        bestClearance = minDist
        break
      }
      if (minDist > bestClearance) {
        bestClearance = minDist
        bestX = x
        bestY = y
      }
    }

    const pickup: Pickup = {
      id: this.nextPickupId++,
      kind,
      x: bestX,
      y: bestY,
      r,
      value: kind === 'diamond' ? DIAMOND_VALUE : COIN_VALUE,
      spawnedAt: now,
      expiresAt: kind === 'diamond' ? now + DIAMOND_LIFETIME : null,
    }
    this.pickups.push(pickup)
    return pickup
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.order) {
      out[id] = this.skaters.get(id)?.score ?? 0
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.order) {
      const s = this.skaters.get(id)
      if (!s) continue
      out[id] = `${s.score} 分（🪙×${s.coins} 💎×${s.diamonds}）`
    }
    return out
  }
}
