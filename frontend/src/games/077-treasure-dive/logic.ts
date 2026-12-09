import { physics } from '@/sdk'

/** 海域邏輯座標（主畫面 1920×1080） */
export const SEA = {
  left: 48,
  top: 104,
  right: 1872,
  bottom: 1042,
} as const

/** 水面氧氣補給區下緣（y <= SURFACE_LINE 即快速補滿氧氣） */
export const SURFACE_LINE = 215
/** 深海沉船區上緣（y > DEEP_LINE 進入深海，氧氣消耗加速） */
export const DEEP_LINE = 630

export const DIVER_RADIUS = 32
export const DIVER_ACCEL = 1850
export const DIVER_MAX_SPEED = 410
export const DIVER_FRICTION = 3.2

/** 氧氣系統常數（單位：%，範圍 0..100） */
export const OXYGEN_MAX = 100
export const OXYGEN_REFILL_RATE = 160 // 水面快速補滿（約 0.63 秒從 0 到 100）
export const OXYGEN_DRAIN_SHALLOW = 6.5 // 中層淺海消耗速率（%/秒）
export const OXYGEN_DRAIN_DEEP = 12.5 // 深海沉船區消耗速率（%/秒）
export const OXYGEN_EMPTY_PENALTY = 20 // 氧氣歸零扣分（最低 0）
export const EMERGENCY_RISE_SPEED = 680 // 緊急上浮速度（px/s）
export const SURFACE_RECOVERY_INVULN = 0.8

/** 寶藏分數與尺寸 */
export const SHELL_VALUE = 15
export const CHEST_VALUE = 35
export const CROWN_VALUE = 60

export const SHELL_RADIUS = 26
export const CHEST_RADIUS = 31
export const CROWN_RADIUS = 34

export const CROWN_SPAWN_INTERVAL = 7.5
export const CROWN_LIFETIME = 11.0
export const MAX_CROWNS = 2

/** 發光水母常數 */
export const JELLY_RADIUS = 34
export const JELLY_OXYGEN_LOSS = 18 // 碰到扣 18% 氧氣
export const JELLY_KNOCKBACK = 430
export const JELLY_STUN_SEC = 0.45
export const JELLY_INVULN_SEC = 1.1

export type TreasureKind = 'shell' | 'chest' | 'crown'
export type DepthZone = 'surface' | 'shallow' | 'deep'

export interface Diver {
  id: string
  body: physics.Body
  score: number
  oxygen: number
  /** 正在氧氣歸零緊急上浮中 */
  surfacing: boolean
  /** 被水母電到短暫麻痺直到此時間（秒） */
  stunUntil: number
  /** 短暫無敵直到此時間（秒） */
  invulnUntil: number
  /** 朝向單位向量（繪製潛水鏡與氣泡用） */
  facingX: number
  facingY: number
  /** 最後撿到寶藏時間（彈跳視覺） */
  lastPickupAt: number
  /** 統計 */
  shells: number
  chests: number
  crowns: number
  emergencies: number
}

export interface Treasure {
  id: number
  kind: TreasureKind
  x: number
  y: number
  r: number
  value: number
  spawnedAt: number
  expiresAt: number | null
}

export interface Jellyfish {
  id: number
  x: number
  y: number
  baseY: number
  vx: number
  r: number
  phase: number
  bobAmp: number
  bobFreq: number
}

export interface CollectedEvent {
  playerId: string
  treasure: Treasure
}

export interface JellyHitEvent {
  playerId: string
  jellyId: number
  x: number
  y: number
  oxygenLoss: number
}

export interface EmergencyEvent {
  playerId: string
  x: number
  y: number
  lost: number
}

export interface SurfaceRecoveredEvent {
  playerId: string
  x: number
  y: number
}

export interface PlayerHitEvent {
  a: string
  b: string
  x: number
  y: number
  impact: number
}

export interface StepEvents {
  collected: CollectedEvent[]
  jellyHits: JellyHitEvent[]
  emergencies: EmergencyEvent[]
  recovered: SurfaceRecoveredEvent[]
  crownSpawned: Treasure[]
  playerHits: PlayerHitEvent[]
}

export function getDepthZone(y: number): DepthZone {
  if (y <= SURFACE_LINE) return 'surface'
  if (y <= DEEP_LINE) return 'shallow'
  return 'deep'
}

export class TreasureDiveLogic {
  readonly divers = new Map<string, Diver>()
  readonly stick = new physics.StickState()
  treasures: Treasure[] = []
  jellies: Jellyfish[] = []

  private nextTreasureId = 1
  private nextJellyId = 1
  private shellRespawnAt = 0
  private chestRespawnAt = 0
  private nextCrownAt = 4.5
  private readonly targetShells: number
  private readonly targetChests: number

  constructor(
    readonly playerIds: string[],
    readonly duration = 50,
    private readonly rng: () => number = Math.random,
    readonly oxygenPenalty = OXYGEN_EMPTY_PENALTY,
  ) {
    const n = playerIds.length
    this.targetShells = Math.min(12, Math.max(6, 5 + n))
    this.targetChests = Math.min(6, Math.max(3, 2 + Math.ceil(n / 2)))

    // 均勻排在水面氧氣補給區起跑
    const spanLeft = SEA.left + 210
    const spanRight = SEA.right - 210
    playerIds.forEach((id, i) => {
      const t = n <= 1 ? 0.5 : i / (n - 1)
      const x = spanLeft + (spanRight - spanLeft) * t
      const y = SURFACE_LINE - 44
      this.divers.set(id, {
        id,
        body: { x, y, vx: 0, vy: 0, r: DIVER_RADIUS, m: 1 },
        score: 0,
        oxygen: OXYGEN_MAX,
        surfacing: false,
        stunUntil: -1,
        invulnUntil: -1,
        facingX: 0,
        facingY: 1,
        lastPickupAt: -10,
        shells: 0,
        chests: 0,
        crowns: 0,
        emergencies: 0,
      })
    })

    // 初始生成珍珠貝與深海寶箱
    for (let i = 0; i < this.targetShells; i++) {
      this.spawnTreasure('shell', 0)
    }
    for (let i = 0; i < this.targetChests; i++) {
      this.spawnTreasure('chest', 0)
    }

    // 初始生成慢速飄動的發光水母（分佈在淺海中下段與深海）
    const jellyCount = Math.min(7, Math.max(4, 3 + Math.floor(n / 2)))
    this.initJellies(jellyCount)
  }

  private initJellies(count: number) {
    const minX = SEA.left + 140
    const maxX = SEA.right - 140
    const laneH = (SEA.bottom - 90 - (SURFACE_LINE + 115)) / Math.max(1, count)
    for (let i = 0; i < count; i++) {
      const baseY = SURFACE_LINE + 115 + laneH * (i + 0.5) + (this.rng() - 0.5) * 35
      const x = minX + ((i + 0.5) / count) * (maxX - minX) + (this.rng() - 0.5) * 140
      const clampedX = Math.max(minX, Math.min(maxX, x))
      const dir = i % 2 === 0 ? 1 : -1
      const speed = 58 + this.rng() * 44
      this.jellies.push({
        id: this.nextJellyId++,
        x: clampedX,
        y: baseY,
        baseY,
        vx: dir * speed,
        r: JELLY_RADIUS,
        phase: this.rng() * Math.PI * 2,
        bobAmp: 24 + this.rng() * 20,
        bobFreq: 1.15 + this.rng() * 0.55,
      })
    }
  }

  setStick(playerId: string, x: number, y: number) {
    if (!this.divers.has(playerId)) return
    this.stick.set(playerId, x, y)
  }

  onDisconnected(playerId: string) {
    this.stick.clear(playerId)
  }

  isStunned(playerId: string, now: number): boolean {
    const d = this.divers.get(playerId)
    return !!d && now < d.stunUntil
  }

  isInvuln(playerId: string, now: number): boolean {
    const d = this.divers.get(playerId)
    return !!d && now < d.invulnUntil
  }

  private spawnTreasure(kind: TreasureKind, now: number): Treasure {
    const r = kind === 'crown' ? CROWN_RADIUS : kind === 'chest' ? CHEST_RADIUS : SHELL_RADIUS
    const value = kind === 'crown' ? CROWN_VALUE : kind === 'chest' ? CHEST_VALUE : SHELL_VALUE
    const padX = r + 70
    const minX = SEA.left + padX
    const maxX = SEA.right - padX

    let minY: number
    let maxY: number
    if (kind === 'shell') {
      minY = SURFACE_LINE + 65
      maxY = DEEP_LINE - 45
    } else if (kind === 'chest') {
      minY = DEEP_LINE + 55
      maxY = SEA.bottom - 55
    } else {
      minY = DEEP_LINE + 155
      maxY = SEA.bottom - 52
    }

    let x = minX + this.rng() * (maxX - minX)
    let y = minY + this.rng() * (maxY - minY)

    // 盡量避開玩家與既有寶藏
    for (let attempt = 0; attempt < 18; attempt++) {
      const cx = minX + this.rng() * (maxX - minX)
      const cy = minY + this.rng() * (maxY - minY)
      let ok = true
      for (const d of this.divers.values()) {
        if (Math.hypot(cx - d.body.x, cy - d.body.y) < 130) {
          ok = false
          break
        }
      }
      if (ok) {
        for (const t of this.treasures) {
          if (Math.hypot(cx - t.x, cy - t.y) < 95) {
            ok = false
            break
          }
        }
      }
      if (ok) {
        x = cx
        y = cy
        break
      }
    }

    const t: Treasure = {
      id: this.nextTreasureId++,
      kind,
      x,
      y,
      r,
      value,
      spawnedAt: now,
      expiresAt: kind === 'crown' ? now + CROWN_LIFETIME : null,
    }
    this.treasures.push(t)
    return t
  }

  private triggerEmergency(d: Diver, now: number, events: StepEvents) {
    d.oxygen = 0
    d.surfacing = true
    d.stunUntil = -1
    const lost = Math.min(d.score, this.oxygenPenalty)
    d.score -= lost
    d.emergencies += 1
    d.body.vx *= 0.25
    d.body.vy = -EMERGENCY_RISE_SPEED
    events.emergencies.push({
      playerId: d.id,
      x: d.body.x,
      y: d.body.y,
      lost,
    })
    void now
  }

  step(dt: number, now: number): StepEvents {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1)
    const events: StepEvents = {
      collected: [],
      jellyHits: [],
      emergencies: [],
      recovered: [],
      crownSpawned: [],
      playerHits: [],
    }

    const diverList = [...this.divers.values()]

    // 1. 推進發光水母（水平漂移 + 垂直正弦浮沉）
    const jellyMinX = SEA.left + JELLY_RADIUS + 24
    const jellyMaxX = SEA.right - JELLY_RADIUS - 24
    for (const j of this.jellies) {
      j.x += j.vx * clampedDt
      if (j.x < jellyMinX) {
        j.x = jellyMinX
        j.vx = Math.abs(j.vx)
      } else if (j.x > jellyMaxX) {
        j.x = jellyMaxX
        j.vx = -Math.abs(j.vx)
      }
      j.y = j.baseY + Math.sin(now * j.bobFreq + j.phase) * j.bobAmp
    }

    // 2. 推進潛水員移動與氧氣系統
    for (const d of diverList) {
      if (d.surfacing) {
        // 氧氣歸零緊急上浮：筆直加速衝回水面
        d.body.vx *= Math.exp(-5 * clampedDt)
        d.body.vy = -EMERGENCY_RISE_SPEED
        d.facingX = 0
        d.facingY = -1
        physics.integrate(d.body, clampedDt)
        physics.keepInRect(d.body, SEA.left, SEA.top + 26, SEA.right, SEA.bottom, 0.2)

        if (d.body.y <= SURFACE_LINE - 12) {
          d.surfacing = false
          d.oxygen = OXYGEN_MAX
          d.body.vy = 0
          d.invulnUntil = now + SURFACE_RECOVERY_INVULN
          events.recovered.push({ playerId: d.id, x: d.body.x, y: d.body.y })
        }
        continue
      }

      const stunned = now < d.stunUntil
      if (stunned) {
        // 麻痺期間僅靠水中阻力減速
        const f = Math.exp(-2.8 * clampedDt)
        d.body.vx *= f
        d.body.vy *= f
      } else {
        const s = this.stick.get(d.id)
        physics.steer(d.body, s.x, s.y, clampedDt, DIVER_ACCEL, DIVER_MAX_SPEED, DIVER_FRICTION)
        if (Math.hypot(s.x, s.y) > 0.15) {
          const l = Math.hypot(s.x, s.y)
          d.facingX = s.x / l
          d.facingY = -s.y / l
        }
      }

      physics.integrate(d.body, clampedDt)
      physics.keepInRect(d.body, SEA.left, SEA.top + 26, SEA.right, SEA.bottom, 0.25)

      // 依深度更新氧氣
      const zone = getDepthZone(d.body.y)
      if (zone === 'surface') {
        d.oxygen = Math.min(OXYGEN_MAX, d.oxygen + OXYGEN_REFILL_RATE * clampedDt)
      } else {
        const drain = zone === 'deep' ? OXYGEN_DRAIN_DEEP : OXYGEN_DRAIN_SHALLOW
        d.oxygen = Math.max(0, d.oxygen - drain * clampedDt)
        if (d.oxygen <= 0) {
          this.triggerEmergency(d, now, events)
        }
      }
    }

    // 3. 玩家間輕微碰撞（排除正在緊急上浮的玩家避免卡住）
    const activeDivers = diverList.filter((d) => !d.surfacing)
    if (activeDivers.length >= 2) {
      physics.collideAll(
        activeDivers.map((d) => d.body),
        0.55,
        (ia, ib, impact) => {
          if (impact > 90) {
            const da = activeDivers[ia]
            const db = activeDivers[ib]
            events.playerHits.push({
              a: da.id,
              b: db.id,
              x: (da.body.x + db.body.x) / 2,
              y: (da.body.y + db.body.y) / 2,
              impact,
            })
          }
        },
      )
      for (const d of activeDivers) {
        physics.keepInRect(d.body, SEA.left, SEA.top + 26, SEA.right, SEA.bottom, 0.25)
      }
    }

    // 4. 玩家與發光水母碰撞
    for (const d of diverList) {
      if (d.surfacing || now < d.invulnUntil) continue
      for (const j of this.jellies) {
        if (!physics.circlesOverlap(d.body.x, d.body.y, d.body.r, j.x, j.y, j.r * 0.88)) continue

        const dx = d.body.x - j.x
        const dy = d.body.y - j.y
        const dist = Math.hypot(dx, dy) || 1
        d.body.vx = (dx / dist) * JELLY_KNOCKBACK
        d.body.vy = (dy / dist) * JELLY_KNOCKBACK
        d.stunUntil = now + JELLY_STUN_SEC
        d.invulnUntil = now + JELLY_INVULN_SEC

        const prevOxy = d.oxygen
        d.oxygen = Math.max(0, d.oxygen - JELLY_OXYGEN_LOSS)
        events.jellyHits.push({
          playerId: d.id,
          jellyId: j.id,
          x: d.body.x,
          y: d.body.y,
          oxygenLoss: Math.round(prevOxy - d.oxygen),
        })

        if (d.oxygen <= 0) {
          this.triggerEmergency(d, now, events)
        }
        break
      }
    }

    // 5. 移除過期的黃金皇冠
    this.treasures = this.treasures.filter((t) => t.expiresAt === null || now < t.expiresAt)

    // 6. 玩家收集寶藏（緊急上浮中不可撿取）
    const remainingTreasures: Treasure[] = []
    for (const t of this.treasures) {
      let collector: Diver | null = null
      let bestDist = Infinity
      for (const d of diverList) {
        if (d.surfacing) continue
        if (physics.circlesOverlap(d.body.x, d.body.y, d.body.r, t.x, t.y, t.r)) {
          const dist = Math.hypot(d.body.x - t.x, d.body.y - t.y)
          if (dist < bestDist) {
            bestDist = dist
            collector = d
          }
        }
      }
      if (collector) {
        collector.score += t.value
        collector.lastPickupAt = now
        if (t.kind === 'shell') collector.shells += 1
        else if (t.kind === 'chest') collector.chests += 1
        else collector.crowns += 1
        events.collected.push({ playerId: collector.id, treasure: t })
      } else {
        remainingTreasures.push(t)
      }
    }
    this.treasures = remainingTreasures

    // 7. 補生珍珠貝、寶箱與限時黃金皇冠
    const shellCount = this.treasures.filter((t) => t.kind === 'shell').length
    if (shellCount < this.targetShells && now >= this.shellRespawnAt) {
      this.spawnTreasure('shell', now)
      this.shellRespawnAt = now + 0.65
    }

    const chestCount = this.treasures.filter((t) => t.kind === 'chest').length
    if (chestCount < this.targetChests && now >= this.chestRespawnAt) {
      this.spawnTreasure('chest', now)
      this.chestRespawnAt = now + 1.15
    }

    const crownCount = this.treasures.filter((t) => t.kind === 'crown').length
    if (now >= this.nextCrownAt && crownCount < MAX_CROWNS) {
      const crown = this.spawnTreasure('crown', now)
      events.crownSpawned.push(crown)
      this.nextCrownAt = now + CROWN_SPAWN_INTERVAL
    }

    return events
  }

  isOver(now: number): boolean {
    return now >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.playerIds) {
      out[id] = this.divers.get(id)?.score ?? 0
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.playerIds) {
      const d = this.divers.get(id)
      if (!d) {
        out[id] = '0 分'
        continue
      }
      const parts: string[] = []
      if (d.shells > 0) parts.push(`🐚${d.shells}`)
      if (d.chests > 0) parts.push(`💎${d.chests}`)
      if (d.crowns > 0) parts.push(`👑${d.crowns}`)
      const bag = parts.length > 0 ? ` · ${parts.join(' ')}` : ''
      const emg = d.emergencies > 0 ? ` · 上浮${d.emergencies}次` : ''
      out[id] = `${d.score} 分${bag}${emg}`
    }
    return out
  }
}
