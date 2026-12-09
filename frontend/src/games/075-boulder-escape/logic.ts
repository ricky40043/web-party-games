import { physics } from '@/sdk'

export const TRACK_TOP = 186
export const TRACK_BOTTOM = 894
export const TRACK_H = TRACK_BOTTOM - TRACK_TOP // 708
export const TRACK_RIGHT = 1840
export const LANE_COUNT = 5
export const LANE_H = TRACK_H / LANE_COUNT

export const PLAYER_RADIUS = 28
export const PLAYER_ACCEL = 3200
export const PLAYER_MAX_SPEED = 560
export const PLAYER_FRICTION = 5.8
export const PLAYER_RESTITUTION = 0.45

export const BASE_SCROLL_SPEED = 270
export const MAX_SCROLL_SPEED = 470

export const MUD_SPEED_FACTOR = 0.55 // 踩中泥潭降速 45%
export const BOOST_SPEED_FACTOR = 1.38
export const BOOST_DURATION = 0.85

export const BOULDER_RADIUS = TRACK_H / 2 // 354，佔滿跑道高度
export const BOULDER_CY = (TRACK_TOP + TRACK_BOTTOM) / 2 // 540
export const BOULDER_START_FRONT_X = 250
export const BOULDER_MAX_FRONT_X = 420

export const SURVIVOR_BONUS = 10

export type ItemKind = 'crate' | 'mud' | 'boost'

export interface TrackItem {
  id: number
  kind: ItemKind
  x: number
  y: number
  w: number
  h: number
  /** 加速墊已觸發過的玩家，避免同塊加速墊重複觸發 */
  triggeredBy: Set<string>
}

export interface PlayerState {
  id: string
  body: physics.Body
  alive: boolean
  eliminatedAt: number | null
  inMud: boolean
  boostTimer: number
}

export interface CollisionEvent {
  x: number
  y: number
  impact: number
}

export interface StepEvents {
  eliminated: string[]
  boosted: { playerId: string; x: number; y: number }[]
  mudEntered: { playerId: string; x: number; y: number }[]
  crateHits: { playerId: string; x: number; y: number }[]
  collisions: CollisionEvent[]
  justFinished: boolean
}

export class BoulderEscapeLogic {
  readonly players: PlayerState[] = []
  readonly items: TrackItem[] = []
  readonly stick = new physics.StickState()
  readonly duration: number
  private readonly rng: () => number

  scrollOffset = 0
  boulderAngle = 0
  boulderFrontX = BOULDER_START_FRONT_X
  finished = false
  finishedAt = 0

  private nextItemId = 1
  private distSinceLastWave = 0
  private lastOpenLanes: number[] = [1, 2, 3]

  constructor(playerIds: string[], duration = 50, rng: () => number = Math.random, readonly survivorBonus = SURVIVOR_BONUS) {
    this.duration = duration
    this.rng = rng

    // 2~8 人均勻出生在跑道中段，避開左側巨石與右側邊界
    const n = playerIds.length
    const cols = n <= 4 ? 1 : 2
    const rowsPerCol = Math.ceil(n / cols)
    const padY = 92
    const usableH = TRACK_H - padY * 2

    playerIds.forEach((id, i) => {
      const col = Math.floor(i / rowsPerCol)
      const row = i % rowsPerCol
      const countInCol = col === cols - 1 ? n - col * rowsPerCol : rowsPerCol
      const x = cols === 1 ? 840 : col === 0 ? 780 : 940
      const y =
        countInCol === 1
          ? BOULDER_CY
          : TRACK_TOP + padY + (row / (countInCol - 1)) * usableH

      this.players.push({
        id,
        body: { x, y, vx: 0, vy: 0, r: PLAYER_RADIUS, m: 1 },
        alive: true,
        eliminatedAt: null,
        inMud: false,
        boostTimer: 0,
      })
    })

    // 預鋪 2 組初期物件，讓玩家開局就有明確的視覺與互動目標
    this.spawnInitialItems()
  }

  private spawnInitialItems() {
    this.spawnWaveAt(1340, 0)
    this.spawnWaveAt(1840, 0)
  }

  /** 目前跑道捲動速度（隨時間略微加快） */
  scrollSpeed(now: number): number {
    const t = Math.max(0, Math.min(1, now / Math.max(1, this.duration)))
    return BASE_SCROLL_SPEED + (MAX_SCROLL_SPEED - BASE_SCROLL_SPEED) * t
  }

  /** 目前巨石前沿 X 座標（隨時間緩慢壓近，並帶有輕微滾動節奏） */
  computeBoulderFrontX(now: number): number {
    const t = Math.max(0, Math.min(1, now / Math.max(1, this.duration)))
    const base = BOULDER_START_FRONT_X + (BOULDER_MAX_FRONT_X - BOULDER_START_FRONT_X) * t
    const wobble = Math.sin(now * 2.4) * 10
    return base + wobble
  }

  /** 巨石圓心 X 座標 */
  boulderCenterX(): number {
    return this.boulderFrontX - BOULDER_RADIUS
  }

  /** 波次間距（隨時間由 520 縮減至 390 px） */
  waveSpacing(now: number): number {
    const t = Math.max(0, Math.min(1, now / Math.max(1, this.duration)))
    return 520 - 130 * t
  }

  setInput(playerId: string, x: number, y: number) {
    this.stick.set(playerId, x, y)
  }

  clearInput(playerId: string) {
    this.stick.clear(playerId)
  }

  aliveCount(): number {
    let c = 0
    for (const p of this.players) {
      if (p.alive) c++
    }
    return c
  }

  survivedSeconds(p: PlayerState, refTime: number): number {
    if (p.alive) return Math.min(refTime, this.duration)
    return Math.min(p.eliminatedAt ?? 0, this.duration)
  }

  /** 在指定 X 位置生成一波跑道物件（確保永遠有可通行安全車道） */
  spawnWaveAt(spawnX: number, now: number) {
    const progress = Math.max(0, Math.min(1, now / Math.max(1, this.duration)))
    const allLanes = [0, 1, 2, 3, 4]

    // 至少保留 2 條無木箱通道，且其中至少 1 條與上一波相鄰或相同，避免形成死路
    const anchor = this.lastOpenLanes[Math.floor(this.rng() * this.lastOpenLanes.length)] ?? 2
    const safeLane1 = Math.max(
      0,
      Math.min(LANE_COUNT - 1, anchor + (this.rng() < 0.33 ? -1 : this.rng() < 0.66 ? 0 : 1)),
    )
    const remainingForSafe = allLanes.filter((l) => l !== safeLane1)
    const safeLane2 = remainingForSafe[Math.floor(this.rng() * remainingForSafe.length)]
    const openSet = new Set([safeLane1, safeLane2])

    // 決定本波要放幾個木箱：初期 1~2 個，中後期 2~3 個
    const candidateCrateLanes = allLanes.filter((l) => !openSet.has(l))
    // 洗牌 candidateCrateLanes
    for (let i = candidateCrateLanes.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1))
      const tmp = candidateCrateLanes[i]
      candidateCrateLanes[i] = candidateCrateLanes[j]
      candidateCrateLanes[j] = tmp
    }
    const maxCrates = progress < 0.25 ? 2 : 3
    const minCrates = progress < 0.15 ? 1 : 2
    const crateCount = Math.min(
      candidateCrateLanes.length,
      minCrates + Math.floor(this.rng() * (maxCrates - minCrates + 1)),
    )
    const crateLanes = new Set(candidateCrateLanes.slice(0, crateCount))

    this.lastOpenLanes = allLanes.filter((l) => !crateLanes.has(l))

    // 生成木箱
    for (const lane of crateLanes) {
      const w = 96 + Math.floor(this.rng() * 26)
      const h = 92 + Math.floor(this.rng() * 18)
      const jitterX = (this.rng() - 0.5) * 44
      const laneCy = TRACK_TOP + (lane + 0.5) * LANE_H
      this.items.push({
        id: this.nextItemId++,
        kind: 'crate',
        x: spawnX + jitterX,
        y: laneCy - h / 2,
        w,
        h,
        triggeredBy: new Set(),
      })
    }

    // 在非木箱車道放置泥潭或加速箭頭
    const freeLanes = this.lastOpenLanes.slice()
    for (let i = freeLanes.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1))
      const tmp = freeLanes[i]
      freeLanes[i] = freeLanes[j]
      freeLanes[j] = tmp
    }

    let placedBoost = false
    let placedMud = false

    for (const lane of freeLanes) {
      const laneCy = TRACK_TOP + (lane + 0.5) * LANE_H
      const r = this.rng()
      if (!placedBoost && r < 0.38) {
        const w = 136
        const h = 84
        this.items.push({
          id: this.nextItemId++,
          kind: 'boost',
          x: spawnX + (this.rng() - 0.5) * 50,
          y: laneCy - h / 2,
          w,
          h,
          triggeredBy: new Set(),
        })
        placedBoost = true
      } else if (!placedMud && r < 0.78) {
        const w = 184 + Math.floor(this.rng() * 44)
        const h = 96
        this.items.push({
          id: this.nextItemId++,
          kind: 'mud',
          x: spawnX + (this.rng() - 0.5) * 40,
          y: laneCy - h / 2,
          w,
          h,
          triggeredBy: new Set(),
        })
        placedMud = true
      }
    }
  }

  /** 將圓形玩家推出木箱矩形外，回傳是否發生碰撞 */
  private resolveCrateCollision(b: physics.Body, crate: TrackItem): boolean {
    if (!physics.circleHitsRect(b.x, b.y, b.r, crate.x, crate.y, crate.w, crate.h)) {
      return false
    }

    const nearestX = Math.max(crate.x, Math.min(b.x, crate.x + crate.w))
    const nearestY = Math.max(crate.y, Math.min(b.y, crate.y + crate.h))
    const dx = b.x - nearestX
    const dy = b.y - nearestY
    const dist = Math.hypot(dx, dy)

    if (dist > 1e-6) {
      const nx = dx / dist
      const ny = dy / dist
      const overlap = b.r - dist
      b.x += nx * overlap
      b.y += ny * overlap
      // 只消除朝向木箱內部推進的速度分量，保留沿邊滑動手感
      const vn = b.vx * nx + b.vy * ny
      if (vn < 0) {
        b.vx -= vn * nx
        b.vy -= vn * ny
      }
    } else {
      // 圓心剛好落入矩形內：往最近邊推出
      const dLeft = b.x - crate.x
      const dRight = crate.x + crate.w - b.x
      const dTop = b.y - crate.y
      const dBottom = crate.y + crate.h - b.y
      const minD = Math.min(dLeft, dRight, dTop, dBottom)
      if (minD === dLeft) {
        b.x = crate.x - b.r
        b.vx = Math.min(0, b.vx)
      } else if (minD === dRight) {
        b.x = crate.x + crate.w + b.r
        b.vx = Math.max(0, b.vx)
      } else if (minD === dTop) {
        b.y = crate.y - b.r
        b.vy = Math.min(0, b.vy)
      } else {
        b.y = crate.y + crate.h + b.r
        b.vy = Math.max(0, b.vy)
      }
    }

    return true
  }

  step(dt: number, now: number): StepEvents {
    const events: StepEvents = {
      eliminated: [],
      boosted: [],
      mudEntered: [],
      crateHits: [],
      collisions: [],
      justFinished: false,
    }

    if (this.finished) return events

    const clampedDt = Math.min(Math.max(dt, 0), 0.05)
    const speed = this.scrollSpeed(now)
    const scrollDx = speed * clampedDt

    // 1. 推進捲動與巨石滾動
    this.scrollOffset += scrollDx
    this.boulderAngle += scrollDx / BOULDER_RADIUS
    this.boulderFrontX = this.computeBoulderFrontX(now)

    // 2. 移動跑道物件並清理離開畫面的物件
    for (const item of this.items) {
      item.x -= scrollDx
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      if (this.items[i].x + this.items[i].w < -120) {
        this.items.splice(i, 1)
      }
    }

    // 3. 依捲動距離生成新波次
    this.distSinceLastWave += scrollDx
    const spacing = this.waveSpacing(now)
    if (this.distSinceLastWave >= spacing) {
      this.distSinceLastWave -= spacing
      this.spawnWaveAt(1980, now)
    }

    const alivePlayers = this.players.filter((p) => p.alive)

    // 4. 偵測泥潭 / 加速箭頭並推進玩家物理
    for (const p of alivePlayers) {
      p.boostTimer = Math.max(0, p.boostTimer - clampedDt)

      let touchingMud = false
      for (const item of this.items) {
        if (item.kind === 'mud') {
          if (physics.circleHitsRect(p.body.x, p.body.y, p.body.r * 0.65, item.x, item.y, item.w, item.h)) {
            touchingMud = true
          }
        } else if (item.kind === 'boost') {
          if (
            !item.triggeredBy.has(p.id) &&
            physics.circleHitsRect(p.body.x, p.body.y, p.body.r * 0.85, item.x, item.y, item.w, item.h)
          ) {
            item.triggeredBy.add(p.id)
            p.boostTimer = BOOST_DURATION
            p.body.vx = Math.max(p.body.vx, PLAYER_MAX_SPEED * BOOST_SPEED_FACTOR)
            events.boosted.push({ playerId: p.id, x: p.body.x, y: p.body.y })
          }
        }
      }

      if (touchingMud && !p.inMud && p.boostTimer <= 0) {
        events.mudEntered.push({ playerId: p.id, x: p.body.x, y: p.body.y })
      }
      p.inMud = touchingMud && p.boostTimer <= 0

      const speedMul = p.boostTimer > 0 ? BOOST_SPEED_FACTOR : p.inMud ? MUD_SPEED_FACTOR : 1
      const accelMul = p.boostTimer > 0 ? 1.25 : p.inMud ? 0.6 : 1
      const s = this.stick.get(p.id)

      physics.steer(
        p.body,
        s.x,
        s.y,
        clampedDt,
        PLAYER_ACCEL * accelMul,
        PLAYER_MAX_SPEED * speedMul,
        PLAYER_FRICTION,
      )

      // 加速狀態期間額外維持向前推力
      if (p.boostTimer > 0) {
        p.body.vx = Math.max(p.body.vx, PLAYER_MAX_SPEED * 1.1)
      }

      physics.integrate(p.body, clampedDt)
      // 跑道往左捲動，帶動玩家往左漂移
      p.body.x -= scrollDx
    }

    // 5. 玩家與木箱碰撞解算（第一次）
    const hitCrateIds = new Set<string>()
    for (const p of alivePlayers) {
      for (const item of this.items) {
        if (item.kind !== 'crate') continue
        if (this.resolveCrateCollision(p.body, item)) {
          if (!hitCrateIds.has(p.id)) {
            hitCrateIds.add(p.id)
            events.crateHits.push({ playerId: p.id, x: p.body.x, y: p.body.y })
          }
        }
      }
    }

    // 6. 存活玩家彼此輕微互擠
    const bodies = alivePlayers.map((p) => p.body)
    physics.collideAll(bodies, PLAYER_RESTITUTION, (i, j, impact) => {
      const a = bodies[i]
      const b = bodies[j]
      events.collisions.push({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        impact,
      })
    })

    // 7. 再次解算木箱與上下右邊界，避免互擠穿入木箱或衝出峽谷
    for (const p of alivePlayers) {
      for (const item of this.items) {
        if (item.kind === 'crate') {
          this.resolveCrateCollision(p.body, item)
        }
      }
      physics.keepInRect(p.body, -1000, TRACK_TOP, TRACK_RIGHT, TRACK_BOTTOM, 0.2)
    }

    // 8. 巨石碾壓淘汰判定
    const bcx = this.boulderCenterX()
    for (const p of alivePlayers) {
      const behindBoulder = p.body.x <= bcx
      const crushed = physics.circlesOverlap(
        p.body.x,
        p.body.y,
        p.body.r * 0.78,
        bcx,
        BOULDER_CY,
        BOULDER_RADIUS - 10,
      )
      if (behindBoulder || crushed) {
        p.alive = false
        p.eliminatedAt = Math.min(now, this.duration)
        p.inMud = false
        p.boostTimer = 0
        this.stick.clear(p.id)
        events.eliminated.push(p.id)
      }
    }

    // 9. 結束條件：時間到，或多人局只剩 <= 1 人存活（單人局 0 人存活）
    const alive = this.aliveCount()
    const timeUp = now >= this.duration
    const lmsEnded = this.players.length > 1 ? alive <= 1 : alive === 0
    if (timeUp || lmsEnded) {
      this.finished = true
      this.finishedAt = Math.min(now, this.duration)
      events.justFinished = true
    }

    return events
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const refTime = this.finished ? this.finishedAt : this.duration
    for (const p of this.players) {
      const base = this.survivedSeconds(p, refTime)
      const bonus = p.alive ? this.survivorBonus : 0
      out[p.id] = Math.round((base + bonus) * 10) / 10
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    const refTime = this.finished ? this.finishedAt : this.duration
    for (const p of this.players) {
      const sec = this.survivedSeconds(p, refTime).toFixed(1)
      out[p.id] = p.alive ? `存活 ${sec} 秒 (+${this.survivorBonus})` : `存活 ${sec} 秒`
    }
    return out
  }
}
