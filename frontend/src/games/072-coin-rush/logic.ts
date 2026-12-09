import { physics } from '@/sdk'

/** 寶藏廣場邏輯座標（1920×1080 畫布內） */
export const ARENA = {
  left: 60,
  top: 122,
  right: 1860,
  bottom: 1044,
} as const

export const ARENA_CX = (ARENA.left + ARENA.right) / 2
export const ARENA_CY = (ARENA.top + ARENA.bottom) / 2

export const PLAYER_R = 32
export const COIN_R = 22
export const GEM_R = 30
export const SPAWN_MARGIN = 76

export const BASE_ACCEL = 2600
export const BASE_MAX_SPEED = 470
export const DASH_ACCEL = 5000
export const DASH_MAX_SPEED = 880
export const DASH_BURST_SPEED = 840
export const FRICTION = 6

export const DASH_DURATION = 0.42
export const DASH_COOLDOWN = 2.8

export const COIN_VALUE = 10
export const GEM_VALUE = 30

export const NORMAL_COIN_TARGET = 10
export const RUSH_COIN_TARGET = 15
export const RUSH_TIME = 12

export const GEM_FIRST_AT = 7
export const GEM_INTERVAL = 9
export const GEM_RUSH_INTERVAL = 5
export const GEM_LIFETIME = 10

/** 互撞噴出金幣的最低衝擊速度 */
export const DROP_IMPACT_THRESHOLD = 260
/** 每次被撞噴出的金幣上限 */
export const DROP_COUNT = 2
/** 掉落金幣禁止原主人撿回的秒數 */
export const DROP_LOCK_DURATION = 0.8
/** 同一玩家連續被撞噴幣的保護冷卻（秒） */
export const DROP_HIT_COOLDOWN = 0.6
/** 掉落金幣的阻尼係數 */
export const DROPPED_COIN_FRICTION = 5.2

export type LootKind = 'coin' | 'gem' | 'dropped'

export interface Loot {
  id: number
  kind: LootKind
  body: physics.Body
  value: number
  spawnedAt: number
  expiresAt: number | null
  /** 掉落金幣的原主人 id；在 ownerLockedUntil 前不可被原主人撿回 */
  ownerId: string | null
  ownerLockedUntil: number
}

export interface Collector {
  id: string
  body: physics.Body
  facingX: number
  facingY: number
  score: number
  coinsCollected: number
  gemsCollected: number
  dashUntil: number
  dashReadyAt: number
  lastCollectAt: number
  lastDropAt: number
}

export interface CollectEvent {
  playerId: string
  loot: Loot
  value: number
}

export interface DropEvent {
  victimId: string
  attackerId: string
  count: number
  lostValue: number
  x: number
  y: number
}

export interface HitEvent {
  a: string
  b: string
  x: number
  y: number
  impact: number
}

export interface StepEvents {
  collects: CollectEvent[]
  gemsSpawned: Loot[]
  drops: DropEvent[]
  hits: HitEvent[]
  rushStarted: boolean
}

export class CoinRushLogic {
  readonly players = new Map<string, Collector>()
  readonly order: string[]
  readonly stick = new physics.StickState()
  loots: Loot[] = []
  rush = false

  private nextLootId = 1
  private nextGemAt: number

  constructor(
    playerIds: string[],
    readonly duration: number,
    private rng: () => number = Math.random,
    readonly droppedCoins = DROP_COUNT,
  ) {
    this.order = [...playerIds]
    const spawns = physics.spawnRing(playerIds.length, ARENA_CX, ARENA_CY, 260)
    playerIds.forEach((id, i) => {
      const sp = spawns[i]
      const dx = ARENA_CX - sp.x
      const dy = ARENA_CY - sp.y
      const d = Math.hypot(dx, dy) || 1
      this.players.set(id, {
        id,
        body: { x: sp.x, y: sp.y, vx: 0, vy: 0, r: PLAYER_R, m: 1 },
        facingX: dx / d,
        facingY: dy / d,
        score: 0,
        coinsCollected: 0,
        gemsCollected: 0,
        dashUntil: -1,
        dashReadyAt: 0,
        lastCollectAt: -9,
        lastDropAt: -9,
      })
    })
    this.nextGemAt = Math.min(GEM_FIRST_AT, Math.max(2, duration * 0.2))
    this.refillNormalCoins(0)
  }

  isRush(now: number): boolean {
    return this.duration - now <= RUSH_TIME
  }

  normalCoinTarget(now: number): number {
    return this.isRush(now) ? RUSH_COIN_TARGET : NORMAL_COIN_TARGET
  }

  setStick(id: string, x: number, y: number) {
    if (!this.players.has(id)) return
    this.stick.set(id, x, y)
  }

  onDisconnected(id: string) {
    this.stick.clear(id)
  }

  /** 按下衝刺：冷卻 2.8 秒結束才可觸發 */
  dash(id: string, now: number): boolean {
    const p = this.players.get(id)
    if (!p) return false
    if (now < p.dashReadyAt) return false

    p.dashUntil = now + DASH_DURATION
    p.dashReadyAt = now + DASH_COOLDOWN

    const s = this.stick.get(id)
    const sl = Math.hypot(s.x, s.y)
    let dx = p.facingX
    let dy = p.facingY
    if (sl > 0.15) {
      dx = s.x / sl
      dy = -s.y / sl // 搖桿 y 往上為正，畫面 y 往下為正
    } else {
      const vl = Math.hypot(p.body.vx, p.body.vy)
      if (vl > 30) {
        dx = p.body.vx / vl
        dy = p.body.vy / vl
      }
    }
    p.facingX = dx
    p.facingY = dy
    p.body.vx = dx * DASH_BURST_SPEED
    p.body.vy = dy * DASH_BURST_SPEED
    return true
  }

  dashCooldownRemaining(id: string, now: number): number {
    const p = this.players.get(id)
    if (!p) return 0
    return Math.max(0, p.dashReadyAt - now)
  }

  isDashing(id: string, now: number): boolean {
    const p = this.players.get(id)
    if (!p) return false
    return now < p.dashUntil
  }

  canCollect(playerId: string, loot: Loot, now: number): boolean {
    if (loot.ownerId === playerId && now < loot.ownerLockedUntil) {
      return false
    }
    return true
  }

  private pickSpawnPos(radius: number): { x: number; y: number } {
    const margin = Math.max(SPAWN_MARGIN, radius + 24)
    const minX = ARENA.left + margin
    const maxX = ARENA.right - margin
    const minY = ARENA.top + margin
    const maxY = ARENA.bottom - margin

    let bestX = ARENA_CX
    let bestY = ARENA_CY
    let bestScore = -1

    for (let attempt = 0; attempt < 24; attempt++) {
      const x = minX + this.rng() * (maxX - minX)
      const y = minY + this.rng() * (maxY - minY)

      let minPlayerDist = Infinity
      for (const p of this.players.values()) {
        const d = Math.hypot(x - p.body.x, y - p.body.y)
        if (d < minPlayerDist) minPlayerDist = d
      }
      let minLootDist = Infinity
      for (const l of this.loots) {
        const d = Math.hypot(x - l.body.x, y - l.body.y)
        if (d < minLootDist) minLootDist = d
      }

      if (minPlayerDist >= 150 && minLootDist >= 100) {
        return { x, y }
      }
      const score = Math.min(minPlayerDist, minLootDist * 1.2)
      if (score > bestScore) {
        bestScore = score
        bestX = x
        bestY = y
      }
    }
    return { x: bestX, y: bestY }
  }

  private spawnLoot(kind: 'coin' | 'gem', now: number): Loot {
    const r = kind === 'gem' ? GEM_R : COIN_R
    const pos = this.pickSpawnPos(r)
    const loot: Loot = {
      id: this.nextLootId++,
      kind,
      body: { x: pos.x, y: pos.y, vx: 0, vy: 0, r, m: 0.5 },
      value: kind === 'gem' ? GEM_VALUE : COIN_VALUE,
      spawnedAt: now,
      expiresAt: kind === 'gem' ? now + GEM_LIFETIME : null,
      ownerId: null,
      ownerLockedUntil: -1,
    }
    this.loots.push(loot)
    return loot
  }

  private refillNormalCoins(now: number) {
    const target = this.normalCoinTarget(now)
    let count = this.loots.filter((l) => l.kind === 'coin').length
    while (count < target) {
      this.spawnLoot('coin', now)
      count++
    }
  }

  /** 讓被撞玩家噴出最多 DROP_COUNT 枚金幣散落四周，0.8 秒內原主人不可撿回 */
  private dropCoinsFrom(victim: Collector, attackerId: string, awayX: number, awayY: number, now: number): DropEvent | null {
    if (now - victim.lastDropAt < DROP_HIT_COOLDOWN) return null
    const affordable = Math.floor(victim.score / COIN_VALUE)
    const count = Math.min(this.droppedCoins, affordable)
    if (count <= 0) return null

    victim.score -= count * COIN_VALUE
    victim.lastDropAt = now

    const baseAngle = Math.atan2(awayY, awayX)
    for (let k = 0; k < count; k++) {
      // 朝散落方向彈開，避免直接疊在一起
      const spread = (k === 0 ? -0.65 : 0.65) + (this.rng() - 0.5) * 0.5
      const angle = baseAngle + spread
      const speed = 360 + this.rng() * 140
      const startDist = victim.body.r + COIN_R + 6
      const body: physics.Body = {
        x: victim.body.x + Math.cos(angle) * startDist,
        y: victim.body.y + Math.sin(angle) * startDist,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: COIN_R,
        m: 0.5,
      }
      physics.keepInRect(body, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0.6)
      this.loots.push({
        id: this.nextLootId++,
        kind: 'dropped',
        body,
        value: COIN_VALUE,
        spawnedAt: now,
        expiresAt: null,
        ownerId: victim.id,
        ownerLockedUntil: now + DROP_LOCK_DURATION,
      })
    }

    return {
      victimId: victim.id,
      attackerId,
      count,
      lostValue: count * COIN_VALUE,
      x: victim.body.x,
      y: victim.body.y,
    }
  }

  step(rawDt: number, now: number): StepEvents {
    const dt = Math.max(0, Math.min(0.05, rawDt))
    const events: StepEvents = {
      collects: [],
      gemsSpawned: [],
      drops: [],
      hits: [],
      rushStarted: false,
    }

    // 1. 檢查是否進入最後 12 秒「尋寶狂潮」
    if (!this.rush && this.isRush(now)) {
      this.rush = true
      events.rushStarted = true
      this.refillNormalCoins(now)
      if (this.nextGemAt > now + 1) {
        this.nextGemAt = now + 1
      }
    }

    // 2. 更新玩家物理
    const list: Collector[] = []
    for (const id of this.order) {
      const p = this.players.get(id)!
      const s = this.stick.get(id)
      const dashing = now < p.dashUntil
      p.body.m = dashing ? 1.6 : 1.0
      physics.steer(
        p.body,
        s.x,
        s.y,
        dt,
        dashing ? DASH_ACCEL : BASE_ACCEL,
        dashing ? DASH_MAX_SPEED : BASE_MAX_SPEED,
        dashing ? 3.2 : FRICTION,
      )
      physics.integrate(p.body, dt)
      const speed = Math.hypot(p.body.vx, p.body.vy)
      if (speed > 25) {
        p.facingX = p.body.vx / speed
        p.facingY = p.body.vy / speed
      }
      list.push(p)
    }

    // 3. 玩家互撞 + 噴出掉落金幣
    const bodies = list.map((p) => p.body)
    physics.collideAll(bodies, 0.85, (i, j, impact) => {
      const a = list[i]
      const b = list[j]
      if (impact > 160) {
        events.hits.push({
          a: a.id,
          b: b.id,
          x: (a.body.x + b.body.x) / 2,
          y: (a.body.y + b.body.y) / 2,
          impact,
        })
      }

      if (impact >= DROP_IMPACT_THRESHOLD) {
        const aDash = now < a.dashUntil
        const bDash = now < b.dashUntil
        const dx = b.body.x - a.body.x
        const dy = b.body.y - a.body.y

        if (aDash && !bDash) {
          // A 衝刺撞 B：B 噴出金幣
          const d = this.dropCoinsFrom(b, a.id, dx, dy, now)
          if (d) events.drops.push(d)
        } else if (bDash && !aDash) {
          // B 衝刺撞 A：A 噴出金幣
          const d = this.dropCoinsFrom(a, b.id, -dx, -dy, now)
          if (d) events.drops.push(d)
        } else {
          // 雙方同速/同衝刺猛撞：雙方都噴出金幣
          const da = this.dropCoinsFrom(a, b.id, -dx, -dy, now)
          if (da) events.drops.push(da)
          const db = this.dropCoinsFrom(b, a.id, dx, dy, now)
          if (db) events.drops.push(db)
        }
      }
    })

    // 4. 玩家邊界限制
    for (const p of list) {
      physics.keepInRect(p.body, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0.45)
    }

    // 5. 更新掉落金幣的滑動與邊界反彈
    const coinDamp = Math.exp(-DROPPED_COIN_FRICTION * dt)
    for (const loot of this.loots) {
      if (loot.kind === 'dropped') {
        physics.integrate(loot.body, dt)
        loot.body.vx *= coinDamp
        loot.body.vy *= coinDamp
        if (Math.hypot(loot.body.vx, loot.body.vy) < 8) {
          loot.body.vx = 0
          loot.body.vy = 0
        }
        physics.keepInRect(loot.body, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0.6)
      }
    }

    // 6. 移除過期的寶石袋
    this.loots = this.loots.filter((l) => l.expiresAt === null || now < l.expiresAt)

    // 7. 定時生成寶石袋
    const maxGems = this.rush ? 2 : 1
    const gemCount = this.loots.filter((l) => l.kind === 'gem').length
    if (now >= this.nextGemAt) {
      if (gemCount < maxGems) {
        events.gemsSpawned.push(this.spawnLoot('gem', now))
      }
      this.nextGemAt = now + (this.rush ? GEM_RUSH_INTERVAL : GEM_INTERVAL)
    }

    // 8. 撿取判定（同幀多人重疊同一金幣/寶石袋，距離最近且未受鎖定者獲勝）
    const remaining: Loot[] = []
    for (const loot of this.loots) {
      let winner: Collector | null = null
      let bestDistSq = Infinity
      for (const p of list) {
        if (!this.canCollect(p.id, loot, now)) continue
        if (physics.circlesOverlap(p.body.x, p.body.y, p.body.r, loot.body.x, loot.body.y, loot.body.r)) {
          const dSq = (p.body.x - loot.body.x) ** 2 + (p.body.y - loot.body.y) ** 2
          if (dSq < bestDistSq) {
            bestDistSq = dSq
            winner = p
          }
        }
      }
      if (winner) {
        winner.score += loot.value
        if (loot.kind === 'gem') winner.gemsCollected++
        else winner.coinsCollected++
        winner.lastCollectAt = now
        events.collects.push({ playerId: winner.id, loot, value: loot.value })
      } else {
        remaining.push(loot)
      }
    }
    this.loots = remaining

    // 9. 補足普通金幣
    this.refillNormalCoins(now)

    return events
  }

  isOver(now: number): boolean {
    return now >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.order) {
      out[id] = this.players.get(id)?.score ?? 0
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.order) {
      const p = this.players.get(id)
      if (!p) {
        out[id] = '0 分'
      } else if (p.gemsCollected > 0) {
        out[id] = `${p.score} 分（🪙${p.coinsCollected} 💎${p.gemsCollected}）`
      } else {
        out[id] = `${p.score} 分（🪙${p.coinsCollected}）`
      }
    }
    return out
  }
}
