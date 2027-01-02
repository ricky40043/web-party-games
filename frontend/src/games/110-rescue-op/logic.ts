import { physics } from '@/sdk'
import type { GameResult } from '@/sdk'

export const ARENA = { left: 48, top: 108, right: 1872, bottom: 1044 } as const
export const HIGHLAND = { x: 560, y: 260, w: 800, h: 460 } as const
export const HIGHLAND_CENTER = { x: HIGHLAND.x + HIGHLAND.w / 2, y: HIGHLAND.y + HIGHLAND.h / 2 } as const

export const PLAYER_R = 28
export const BASE_MAX_SPEED = 480
export const BASE_ACCEL = 2500
export const CARRY_SPEED_MULT = 0.85
export const FRICTION = 6.5

export const PICKUP_RADIUS = 74
export const ITEM_R = 22

export const SCORE_ANIMAL = 30
export const SCORE_SUPPLY = 15
export const TEAM_BONUS = 100
export const GOAL_PER_PLAYER = 90
export const FLOOD_WARN_SEC = 3

export const ANIMAL_EMOJIS = ['🐶', '🐱', '🐰', '🦊'] as const
export const SUPPLY_EMOJI = '📦'

export interface DropZone {
  id: 'helipad' | 'shelter'
  accepts: ItemKind
  x: number
  y: number
  r: number
  label: string
  emoji: string
}

export const DROP_ZONES: readonly DropZone[] = [
  { id: 'helipad', accepts: 'animal', x: 760, y: 440, r: 92, label: '直升機坪', emoji: '🚁' },
  { id: 'shelter', accepts: 'supply', x: 1160, y: 440, r: 92, label: '物資避難所', emoji: '⛺' },
]

export type ItemKind = 'animal' | 'supply'
export type ItemState = 'ground' | 'carried' | 'rescued'

export interface RescueItem {
  id: number
  kind: ItemKind
  emoji: string
  x: number
  y: number
  state: ItemState
  carrierId: string | null
  bobPhase: number
}

export type FloodPhase = 'dry' | 'warning' | 'flooded'

export interface FloodZone {
  id: string
  label: string
  x: number
  y: number
  w: number
  h: number
  warnAt: number
  floodAt: number
  phase: FloodPhase
}

export interface Rescuer extends physics.Body {
  id: string
  score: number
  animalsRescued: number
  suppliesRescued: number
  carryingId: number | null
  washedAt: number
}

export type RescueEvent =
  | { type: 'pickup'; playerId: string; itemId: number; kind: ItemKind; emoji: string; x: number; y: number }
  | { type: 'drop'; playerId: string; itemId: number; x: number; y: number }
  | { type: 'deliver'; playerId: string; itemId: number; kind: ItemKind; emoji: string; points: number; x: number; y: number }
  | { type: 'washed'; playerId: string; droppedItemId: number | null; x: number; y: number }
  | { type: 'floodWarn'; zoneId: string; label: string }
  | { type: 'floodStart'; zoneId: string; label: string }
  | { type: 'teamBonus'; bonus: number; teamScore: number; teamGoal: number }
  | { type: 'allCleared' }

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

function pointInRect(px: number, py: number, r: Rect, pad = 0): boolean {
  return px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad
}

function clampToHighlandSide(x: number, y: number, zone: Rect, margin: number): { x: number; y: number } {
  // 推向最接近高地中心的該區塊邊緣外側
  const leftDist = Math.abs(x - zone.x)
  const rightDist = Math.abs(zone.x + zone.w - x)
  const topDist = Math.abs(y - zone.y)
  const bottomDist = Math.abs(zone.y + zone.h - y)

  // 依照區塊相對於高地中心的方位決定往哪一側推
  const zcx = zone.x + zone.w / 2
  const zcy = zone.y + zone.h / 2
  const dx = HIGHLAND_CENTER.x - zcx
  const dy = HIGHLAND_CENTER.y - zcy

  if (Math.abs(dy) >= Math.abs(dx)) {
    // 南北向區塊
    if (dy < 0) {
      // 區塊在南邊 → 往上推
      return { x: Math.max(ARENA.left + margin, Math.min(ARENA.right - margin, x)), y: zone.y - margin }
    }
    // 區塊在北邊 → 往下推
    return { x: Math.max(ARENA.left + margin, Math.min(ARENA.right - margin, x)), y: zone.y + zone.h + margin }
  }
  // 東西向區塊
  if (dx > 0) {
    // 區塊在西邊 → 往右推
    return { x: zone.x + zone.w + margin, y: Math.max(ARENA.top + margin, Math.min(ARENA.bottom - margin, y)) }
  }
  // 區塊在東邊 → 往左推
  // 若邊緣重疊檢查仍有需要，fallback 用最近邊
  void leftDist
  void rightDist
  void topDist
  void bottomDist
  return { x: zone.x - margin, y: Math.max(ARENA.top + margin, Math.min(ARENA.bottom - margin, y)) }
}

export class RescueOpLogic {
  readonly players: Rescuer[]
  readonly items: RescueItem[] = []
  readonly floodZones: FloodZone[]
  readonly duration: number
  readonly teamGoal: number
  readonly totalItems: number

  teamScore = 0
  bonusAwarded = false
  rescuedCount = 0
  over = false
  allCleared = false

  private stick = new physics.StickState()
  private nextItemId = 1
  private pendingKinds: ItemKind[] = []
  private rng: () => number

  constructor(playerIds: string[], duration = 120, rng: () => number = Math.random, goalPerPlayer = GOAL_PER_PLAYER) {
    this.duration = duration
    this.rng = rng

    const n = Math.max(1, playerIds.length)
    this.teamGoal = n * goalPerPlayer

    const spawns = physics.spawnRing(playerIds.length, HIGHLAND_CENTER.x, HIGHLAND_CENTER.y + 90, Math.min(100, 55 + n * 6))
    this.players = playerIds.map((id, i) => ({
      id,
      x: spawns[i].x,
      y: spawns[i].y,
      vx: 0,
      vy: 0,
      r: PLAYER_R,
      m: 1,
      score: 0,
      animalsRescued: 0,
      suppliesRescued: 0,
      carryingId: null,
      washedAt: -9,
    }))

    // 漲潮波次依 duration 縮放，預設 120s 時於 22s / 47s / 72s / 92s 開始預警，3 秒後淹沒
    const scale = duration / 120
    const warnTimes = [22 * scale, 47 * scale, 72 * scale, 92 * scale]
    const warnDur = Math.min(FLOOD_WARN_SEC, Math.max(1, 3 * scale))

    this.floodZones = [
      {
        id: 'south',
        label: '南岸低窪區',
        x: ARENA.left,
        y: 830,
        w: ARENA.right - ARENA.left,
        h: ARENA.bottom - 830,
        warnAt: warnTimes[0],
        floodAt: warnTimes[0] + warnDur,
        phase: 'dry',
      },
      {
        id: 'west',
        label: '西岸低窪區',
        x: ARENA.left,
        y: ARENA.top,
        w: 300,
        h: ARENA.bottom - ARENA.top,
        warnAt: warnTimes[1],
        floodAt: warnTimes[1] + warnDur,
        phase: 'dry',
      },
      {
        id: 'east',
        label: '東岸低窪區',
        x: ARENA.right - 300,
        y: ARENA.top,
        w: 300,
        h: ARENA.bottom - ARENA.top,
        warnAt: warnTimes[2],
        floodAt: warnTimes[2] + warnDur,
        phase: 'dry',
      },
      {
        id: 'north',
        label: '北岸低窪區',
        x: ARENA.left + 300,
        y: ARENA.top,
        w: ARENA.right - ARENA.left - 600,
        h: 148,
        warnAt: warnTimes[3],
        floodAt: warnTimes[3] + warnDur,
        phase: 'dry',
      },
    ]

    // 總目標數量：每人 4 隻動物 + 4 個補給箱，外加基礎 4+4 件
    const animalCount = n * 4 + 4
    const supplyCount = n * 4 + 4
    this.totalItems = animalCount + supplyCount

    // 建立打散的物品生成清單
    const allKinds: ItemKind[] = [
      ...Array.from({ length: animalCount }, () => 'animal' as const),
      ...Array.from({ length: supplyCount }, () => 'supply' as const),
    ]
    for (let i = allKinds.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1))
      ;[allKinds[i], allKinds[j]] = [allKinds[j], allKinds[i]]
    }

    const initialActive = Math.min(this.totalItems, Math.max(12, n * 4 + 6))
    for (let i = 0; i < initialActive; i++) {
      this.spawnItem(allKinds[i])
    }
    this.pendingKinds = allKinds.slice(initialActive)
  }

  player(id: string): Rescuer | undefined {
    return this.players.find((p) => p.id === id)
  }

  item(id: number): RescueItem | undefined {
    return this.items.find((it) => it.id === id)
  }

  setStick(playerId: string, x: number, y: number) {
    this.stick.set(playerId, x, y)
  }

  disconnect(playerId: string): RescueEvent | null {
    this.stick.clear(playerId)
    const p = this.player(playerId)
    if (!p || p.carryingId === null) return null
    return this.dropCarriedItem(p)
  }

  /** 按下「搬運」鍵：空手時撿起附近物品；搬運中若在對應撤離點則交件，否則放下 */
  pressAction(playerId: string): RescueEvent[] {
    if (this.over) return []
    const p = this.player(playerId)
    if (!p) return []

    if (p.carryingId !== null) {
      const delivered = this.tryDeliver(p)
      if (delivered.length > 0) return delivered
      const dropped = this.dropCarriedItem(p)
      return dropped ? [dropped] : []
    }

    // 尋找距離內最近的地上物品
    let best: RescueItem | null = null
    let bestDist = PICKUP_RADIUS
    for (const it of this.items) {
      if (it.state !== 'ground') continue
      const d = Math.hypot(it.x - p.x, it.y - p.y)
      if (d <= bestDist) {
        bestDist = d
        best = it
      }
    }
    if (!best) return []

    best.state = 'carried'
    best.carrierId = p.id
    best.x = p.x
    best.y = p.y
    p.carryingId = best.id

    return [
      {
        type: 'pickup',
        playerId: p.id,
        itemId: best.id,
        kind: best.kind,
        emoji: best.emoji,
        x: best.x,
        y: best.y,
      },
    ]
  }

  step(dt: number, now: number): RescueEvent[] {
    if (this.over) return []
    const events: RescueEvent[] = []

    // 1. 更新漲潮狀態
    for (const z of this.floodZones) {
      if (z.phase === 'dry' && now >= z.warnAt) {
        z.phase = 'warning'
        events.push({ type: 'floodWarn', zoneId: z.id, label: z.label })
      }
      if (z.phase !== 'flooded' && now >= z.floodAt) {
        z.phase = 'flooded'
        events.push({ type: 'floodStart', zoneId: z.id, label: z.label })
        // 將該區內的地上物品沖往高地側安全岸邊，避免卡死在不可通行深水中
        for (const it of this.items) {
          if (it.state === 'ground' && pointInRect(it.x, it.y, z, ITEM_R)) {
            const safe = this.pushOutOfFlood(it.x, it.y, ITEM_R + 28)
            it.x = safe.x
            it.y = safe.y
          }
        }
      }
    }

    // 2. 玩家移動
    for (const p of this.players) {
      const s = this.stick.get(p.id)
      const carrying = p.carryingId !== null
      const maxSpeed = carrying ? BASE_MAX_SPEED * CARRY_SPEED_MULT : BASE_MAX_SPEED
      const accel = carrying ? BASE_ACCEL * CARRY_SPEED_MULT : BASE_ACCEL
      physics.steer(p, s.x, s.y, dt, accel, maxSpeed, FRICTION)
      physics.integrate(p, dt)
      physics.keepInRect(p, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0.3)
    }

    // 3. 玩家輕微互碰
    physics.collideAll(this.players, 0.35)
    for (const p of this.players) {
      physics.keepInRect(p, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0.2)
    }

    // 4. 洪水區域碰撞檢查（推往高地 + 掉落手上物品）
    for (const p of this.players) {
      const hitZone = this.floodZones.find((z) => z.phase === 'flooded' && pointInRect(p.x, p.y, z, p.r * 0.6))
      if (hitZone) {
        const safe = this.pushOutOfFlood(p.x, p.y, p.r + 16)
        const dx = HIGHLAND_CENTER.x - p.x
        const dy = HIGHLAND_CENTER.y - p.y
        const d = Math.hypot(dx, dy) || 1
        p.x = safe.x
        p.y = safe.y
        p.vx = (dx / d) * 340
        p.vy = (dy / d) * 340
        p.washedAt = now

        let droppedItemId: number | null = null
        if (p.carryingId !== null) {
          const it = this.item(p.carryingId)
          if (it) {
            it.state = 'ground'
            it.carrierId = null
            // 物品掉落在安全岸邊再偏高地一點
            const itemSafe = this.pushOutOfFlood(p.x + (dx / d) * 26, p.y + (dy / d) * 26, ITEM_R + 24)
            it.x = itemSafe.x
            it.y = itemSafe.y
            droppedItemId = it.id
          }
          p.carryingId = null
        }

        events.push({ type: 'washed', playerId: p.id, droppedItemId, x: p.x, y: p.y })
      }
    }

    // 5. 同步搬運中物品位置 & 檢查自動交件
    for (const p of this.players) {
      if (p.carryingId === null) continue
      const it = this.item(p.carryingId)
      if (!it) {
        p.carryingId = null
        continue
      }
      it.x = p.x
      it.y = p.y
      const delivered = this.tryDeliver(p)
      if (delivered.length > 0) events.push(...delivered)
    }

    // 6. 時間到檢查
    if (now >= this.duration) {
      this.over = true
    }

    return events
  }

  isOver(now: number): boolean {
    if (this.over || now >= this.duration || this.allCleared) {
      this.over = true
      return true
    }
    return false
  }

  getResult(): GameResult | null {
    if (!this.over) return null
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const p of this.players) {
      scores[p.id] = p.score
      const base = `動物 ${p.animalsRescued}・補給箱 ${p.suppliesRescued}`
      details[p.id] = this.bonusAwarded ? `${base} ⭐+${TEAM_BONUS}` : base
    }
    return { scores, details }
  }

  private dropCarriedItem(p: Rescuer): RescueEvent | null {
    if (p.carryingId === null) return null
    const it = this.item(p.carryingId)
    p.carryingId = null
    if (!it) return null
    const safe = this.pushOutOfFlood(p.x, p.y, ITEM_R + 18)
    it.state = 'ground'
    it.carrierId = null
    it.x = safe.x
    it.y = safe.y
    return { type: 'drop', playerId: p.id, itemId: it.id, x: it.x, y: it.y }
  }

  private tryDeliver(p: Rescuer): RescueEvent[] {
    if (p.carryingId === null) return []
    const it = this.item(p.carryingId)
    if (!it) {
      p.carryingId = null
      return []
    }
    const zone = DROP_ZONES.find((z) => z.accepts === it.kind)
    if (!zone) return []

    const dist = Math.hypot(p.x - zone.x, p.y - zone.y)
    if (dist > zone.r + p.r * 0.45) return []

    const events: RescueEvent[] = []
    const points = it.kind === 'animal' ? SCORE_ANIMAL : SCORE_SUPPLY

    it.state = 'rescued'
    it.carrierId = null
    it.x = zone.x
    it.y = zone.y
    p.carryingId = null

    p.score += points
    if (it.kind === 'animal') p.animalsRescued += 1
    else p.suppliesRescued += 1

    this.teamScore += points
    this.rescuedCount += 1

    events.push({
      type: 'deliver',
      playerId: p.id,
      itemId: it.id,
      kind: it.kind,
      emoji: it.emoji,
      points,
      x: zone.x,
      y: zone.y,
    })

    // 若佇列還有待出現物件，補出 1 件到尚未淹沒區域
    if (this.pendingKinds.length > 0) {
      const nextKind = this.pendingKinds.shift()!
      this.spawnItem(nextKind)
    }

    // 檢查全隊目標達標獎勵
    if (!this.bonusAwarded && this.teamScore >= this.teamGoal) {
      this.bonusAwarded = true
      for (const pl of this.players) {
        pl.score += TEAM_BONUS
      }
      events.push({
        type: 'teamBonus',
        bonus: TEAM_BONUS,
        teamScore: this.teamScore,
        teamGoal: this.teamGoal,
      })
    }

    // 檢查是否全部目標清空
    if (this.rescuedCount >= this.totalItems) {
      this.allCleared = true
      this.over = true
      events.push({ type: 'allCleared' })
    }

    return events
  }

  private pushOutOfFlood(x: number, y: number, margin: number): { x: number; y: number } {
    let px = Math.max(ARENA.left + margin, Math.min(ARENA.right - margin, x))
    let py = Math.max(ARENA.top + margin, Math.min(ARENA.bottom - margin, y))
    for (let pass = 0; pass < 3; pass++) {
      let moved = false
      for (const z of this.floodZones) {
        if (z.phase !== 'flooded') continue
        if (pointInRect(px, py, z, margin * 0.7)) {
          const next = clampToHighlandSide(px, py, z, margin)
          px = next.x
          py = next.y
          moved = true
        }
      }
      if (!moved) break
    }
    return {
      x: Math.max(ARENA.left + margin, Math.min(ARENA.right - margin, px)),
      y: Math.max(ARENA.top + margin, Math.min(ARENA.bottom - margin, py)),
    }
  }

  private spawnItem(kind: ItemKind) {
    const emoji = kind === 'animal' ? ANIMAL_EMOJIS[Math.floor(this.rng() * ANIMAL_EMOJIS.length)] : SUPPLY_EMOJI
    const pos = this.pickSpawnPoint()
    this.items.push({
      id: this.nextItemId++,
      kind,
      emoji,
      x: pos.x,
      y: pos.y,
      state: 'ground',
      carrierId: null,
      bobPhase: this.rng() * Math.PI * 2,
    })
  }

  private pickSpawnPoint(): { x: number; y: number } {
    const pad = 64
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = ARENA.left + pad + this.rng() * (ARENA.right - ARENA.left - pad * 2)
      const y = ARENA.top + pad + this.rng() * (ARENA.bottom - ARENA.top - pad * 2)

      // 避開兩個撤離點
      if (DROP_ZONES.some((z) => Math.hypot(x - z.x, y - z.y) < z.r + 75)) continue
      // 避開已淹沒區域
      if (this.floodZones.some((z) => z.phase === 'flooded' && pointInRect(x, y, z, ITEM_R + 18))) continue
      // 前 25 次嘗試優先放在高地外圍（低窪與中環），增加路線規劃感
      if (attempt < 25 && pointInRect(x, y, HIGHLAND, -20)) continue
      // 盡量不與現有地上物品重疊
      if (this.items.some((it) => it.state === 'ground' && Math.hypot(it.x - x, it.y - y) < 68)) continue
      return { x, y }
    }
    // 保底：放在高地安全空地
    return {
      x: HIGHLAND.x + 120 + this.rng() * (HIGHLAND.w - 240),
      y: HIGHLAND.y + HIGHLAND.h - 70 - this.rng() * 60,
    }
  }
}
