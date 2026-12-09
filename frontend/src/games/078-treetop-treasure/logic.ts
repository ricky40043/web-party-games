import { physics } from '@/sdk'

/** 畫布內的樹冠遊戲區域（1920×1080，頂部留給計分板與倒數條） */
export const ARENA = {
  left: 48,
  top: 112,
  right: 1872,
  bottom: 1020,
} as const

export const GROUND_Y = 1005
export const PLAYER_R = 28

/** 移動與跳躍物理常數 */
export const GRAVITY = 2100
export const MAX_FALL_SPEED = 1150
export const JUMP_VY = -880
export const DOUBLE_JUMP_VY = -800
export const MAX_JUMPS = 2
export const COYOTE_TIME = 0.1

export const MOVE_ACCEL = 3200
export const AIR_ACCEL = 2400
export const MAX_MOVE_SPEED = 520
export const GROUND_FRICTION = 12
export const AIR_FRICTION = 4.5
export const STICK_DEADZONE = 0.08
/** 搖桿上推輔助起跳門檻（邊緣觸發，需回落至 RESET 以下才再次觸發） */
export const UP_JUMP_THRESHOLD = 0.65
export const UP_JUMP_RESET = 0.45

/** 寶物分數與半徑 */
export const WOOD_VALUE = 15
export const GOLD_VALUE = 35
export const CROWN_VALUE = 60

export const WOOD_R = 25
export const GOLD_R = 28
export const CROWN_R = 32

export const WOOD_TARGET = 5
export const GOLD_TARGET = 2
export const RUSH_WOOD_TARGET = 6
export const RUSH_GOLD_TARGET = 3
export const RUSH_TIME = 12

export const CROWN_FIRST_AT = 8
export const CROWN_INTERVAL = 11
export const CROWN_RUSH_INTERVAL = 7
export const CROWN_LIFETIME = 11

export interface Platform {
  id: string
  /** 0 = 地面草坪，1..4 = 由下往上的 4 層樹枝 */
  tier: number
  x: number
  y: number
  w: number
  isGround?: boolean
  /** 頂端中央樹冠王座台 */
  isCrownPerch?: boolean
}

/** 地面草坪 + 4 層交錯排列的單向可穿透樹枝平台 */
export const PLATFORMS: readonly Platform[] = [
  // Tier 0：地面草坪
  { id: 'ground', tier: 0, x: ARENA.left, y: GROUND_Y, w: ARENA.right - ARENA.left, isGround: true },

  // Tier 1（y = 845，距地面 160px）
  { id: 't1-left', tier: 1, x: 120, y: 845, w: 440 },
  { id: 't1-mid', tier: 1, x: 740, y: 845, w: 440 },
  { id: 't1-right', tier: 1, x: 1360, y: 845, w: 440 },

  // Tier 2（y = 685，交錯填補第 1 層空隙）
  { id: 't2-far-left', tier: 2, x: 70, y: 685, w: 230 },
  { id: 't2-left', tier: 2, x: 430, y: 685, w: 440 },
  { id: 't2-right', tier: 2, x: 1050, y: 685, w: 440 },
  { id: 't2-far-right', tier: 2, x: 1620, y: 685, w: 230 },

  // Tier 3（y = 525）
  { id: 't3-left', tier: 3, x: 180, y: 525, w: 410 },
  { id: 't3-mid', tier: 3, x: 755, y: 525, w: 410 },
  { id: 't3-right', tier: 3, x: 1330, y: 525, w: 410 },

  // Tier 4（樹冠頂端：左右高枝 + 中央樹冠王座台）
  { id: 't4-left', tier: 4, x: 330, y: 375, w: 340 },
  { id: 't4-crown', tier: 4, x: 780, y: 315, w: 360, isCrownPerch: true },
  { id: 't4-right', tier: 4, x: 1250, y: 375, w: 340 },
]

export type TreasureKind = 'wood' | 'gold' | 'crown'

export interface Treasure {
  id: number
  kind: TreasureKind
  x: number
  y: number
  r: number
  value: number
  platformId: string
  spawnedAt: number
  expiresAt: number | null
}

export interface Climber {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  r: number
  facing: 1 | -1
  grounded: boolean
  platformId: string | null
  jumpsLeft: number
  coyoteUntil: number
  upJumpArmed: boolean
  score: number
  woodCount: number
  goldCount: number
  crownCount: number
  lastCollectAt: number
  lastJumpAt: number
}

export interface JumpEvent {
  playerId: string
  x: number
  y: number
  isDouble: boolean
}

export interface CollectEvent {
  playerId: string
  treasure: Treasure
  value: number
}

export interface StepEvents {
  jumps: JumpEvent[]
  collects: CollectEvent[]
  crownsSpawned: Treasure[]
  rushStarted: boolean
}

export class TreetopTreasureLogic {
  readonly players = new Map<string, Climber>()
  readonly order: string[]
  readonly stick = new physics.StickState()
  treasures: Treasure[] = []
  rush = false

  private nextTreasureId = 1
  private nextCrownAt: number
  private pendingJumps = new Set<string>()

  constructor(
    playerIds: string[],
    readonly duration: number,
    private rng: () => number = Math.random,
    readonly maxJumps = MAX_JUMPS,
  ) {
    this.order = [...playerIds]
    const n = Math.max(1, playerIds.length)
    const spanLeft = 240
    const spanRight = 1680
    playerIds.forEach((id, i) => {
      const x = n === 1 ? (spanLeft + spanRight) / 2 : spanLeft + ((spanRight - spanLeft) * i) / (n - 1)
      this.players.set(id, {
        id,
        x,
        y: GROUND_Y - PLAYER_R,
        vx: 0,
        vy: 0,
        r: PLAYER_R,
        facing: x > (ARENA.left + ARENA.right) / 2 ? -1 : 1,
        grounded: true,
        platformId: 'ground',
        jumpsLeft: this.maxJumps,
        coyoteUntil: 0,
        upJumpArmed: true,
        score: 0,
        woodCount: 0,
        goldCount: 0,
        crownCount: 0,
        lastCollectAt: -9,
        lastJumpAt: -9,
      })
    })
    this.nextCrownAt = Math.min(CROWN_FIRST_AT, Math.max(2, duration * 0.2))
    this.refillChests(0)
  }

  isRush(now: number): boolean {
    return this.duration - now <= RUSH_TIME
  }

  woodTarget(now: number): number {
    return this.isRush(now) ? RUSH_WOOD_TARGET : WOOD_TARGET
  }

  goldTarget(now: number): number {
    return this.isRush(now) ? RUSH_GOLD_TARGET : GOLD_TARGET
  }

  /** 更新搖桿輸入；若 y > 0.65 且處於可觸發狀態則排入一次輔助起跳 */
  setStick(id: string, x: number, y: number, allowJump = true) {
    const p = this.players.get(id)
    if (!p) return
    this.stick.set(id, x, y)
    const s = this.stick.get(id)
    if (s.y <= UP_JUMP_RESET) {
      p.upJumpArmed = true
    } else if (allowJump && p.upJumpArmed && s.y > UP_JUMP_THRESHOLD) {
      p.upJumpArmed = false
      this.pendingJumps.add(id)
    }
  }

  /** 按下「跳！」按鈕 */
  requestJump(id: string) {
    if (!this.players.has(id)) return
    this.pendingJumps.add(id)
  }

  onDisconnected(id: string) {
    this.stick.clear(id)
    this.pendingJumps.delete(id)
    const p = this.players.get(id)
    if (p) p.upJumpArmed = true
  }

  /** 立即執行一次跳躍（一段跳或二段跳）；回傳事件或 null */
  private tryJump(p: Climber, now: number): JumpEvent | null {
    const canFirstJump = p.grounded || now <= p.coyoteUntil
    if (canFirstJump) {
      p.vy = JUMP_VY
      p.grounded = false
      p.platformId = null
      p.coyoteUntil = -1
      p.jumpsLeft = this.maxJumps - 1
      p.lastJumpAt = now
      return { playerId: p.id, x: p.x, y: p.y + p.r, isDouble: false }
    }
    if (p.jumpsLeft > 0) {
      p.vy = DOUBLE_JUMP_VY
      p.jumpsLeft -= 1
      p.lastJumpAt = now
      return { playerId: p.id, x: p.x, y: p.y + p.r, isDouble: true }
    }
    return null
  }

  private candidatePlatforms(kind: TreasureKind): Platform[] {
    if (kind === 'crown') {
      return PLATFORMS.filter((pl) => pl.tier === 4)
    }
    if (kind === 'gold') {
      return PLATFORMS.filter((pl) => pl.tier >= 2)
    }
    return PLATFORMS.filter((pl) => pl.tier <= 3)
  }

  private pickSpawnSpot(kind: TreasureKind, avoidX?: number, avoidY?: number): { x: number; y: number; platformId: string } {
    const r = kind === 'crown' ? CROWN_R : kind === 'gold' ? GOLD_R : WOOD_R
    const yOffset = kind === 'crown' ? r + 14 : r + 2
    const pool = this.candidatePlatforms(kind)

    // 王冠優先出現在頂端中央樹冠王座台
    if (kind === 'crown') {
      const perch = pool.find((pl) => pl.isCrownPerch) ?? pool[0]
      const chosen = this.rng() < 0.72 ? perch : pool[Math.floor(this.rng() * pool.length)]
      const pad = Math.min(64, chosen.w * 0.25)
      const x =
        chosen.isCrownPerch
          ? chosen.x + chosen.w / 2 + (this.rng() - 0.5) * 90
          : chosen.x + pad + this.rng() * Math.max(1, chosen.w - pad * 2)
      return { x, y: chosen.y - yOffset, platformId: chosen.id }
    }

    let best = { x: 960, y: 845 - yOffset, platformId: 't1-mid' }
    let bestScore = -1

    for (let attempt = 0; attempt < 26; attempt++) {
      // 讓木寶箱有較高機率出現在樹枝上而非地面，鼓勵攀爬
      let pl: Platform
      if (kind === 'wood' && this.rng() < 0.82) {
        const branches = pool.filter((p) => !p.isGround)
        pl = branches[Math.floor(this.rng() * branches.length)]
      } else {
        pl = pool[Math.floor(this.rng() * pool.length)]
      }
      const pad = Math.min(48, pl.w * 0.22)
      const x = pl.x + pad + this.rng() * Math.max(1, pl.w - pad * 2)
      const y = pl.y - yOffset

      let minPlayerDist = Infinity
      for (const p of this.players.values()) {
        const d = Math.hypot(x - p.x, y - p.y)
        if (d < minPlayerDist) minPlayerDist = d
      }
      let minTreasureDist = Infinity
      for (const t of this.treasures) {
        const d = Math.hypot(x - t.x, y - t.y)
        if (d < minTreasureDist) minTreasureDist = d
      }
      const avoidDist = avoidX !== undefined && avoidY !== undefined ? Math.hypot(x - avoidX, y - avoidY) : Infinity

      if (minPlayerDist >= 160 && minTreasureDist >= 130 && avoidDist >= 160) {
        return { x, y, platformId: pl.id }
      }
      const score = Math.min(minPlayerDist, minTreasureDist * 1.15, avoidDist)
      if (score > bestScore) {
        bestScore = score
        best = { x, y, platformId: pl.id }
      }
    }
    return best
  }

  private spawnTreasure(kind: TreasureKind, now: number, avoidX?: number, avoidY?: number): Treasure {
    const spot = this.pickSpawnSpot(kind, avoidX, avoidY)
    const r = kind === 'crown' ? CROWN_R : kind === 'gold' ? GOLD_R : WOOD_R
    const value = kind === 'crown' ? CROWN_VALUE : kind === 'gold' ? GOLD_VALUE : WOOD_VALUE
    const t: Treasure = {
      id: this.nextTreasureId++,
      kind,
      x: spot.x,
      y: spot.y,
      r,
      value,
      platformId: spot.platformId,
      spawnedAt: now,
      expiresAt: kind === 'crown' ? now + CROWN_LIFETIME : null,
    }
    this.treasures.push(t)
    return t
  }

  private refillChests(now: number, avoid?: { kind: TreasureKind; x: number; y: number }[]) {
    const woodWant = this.woodTarget(now)
    const goldWant = this.goldTarget(now)
    let woodCount = this.treasures.filter((t) => t.kind === 'wood').length
    let goldCount = this.treasures.filter((t) => t.kind === 'gold').length

    const woodAvoid = avoid?.find((a) => a.kind === 'wood')
    while (woodCount < woodWant) {
      this.spawnTreasure('wood', now, woodAvoid?.x, woodAvoid?.y)
      woodCount++
    }
    const goldAvoid = avoid?.find((a) => a.kind === 'gold')
    while (goldCount < goldWant) {
      this.spawnTreasure('gold', now, goldAvoid?.x, goldAvoid?.y)
      goldCount++
    }
  }

  step(rawDt: number, now: number): StepEvents {
    const dt = Math.max(0, Math.min(0.05, rawDt))
    const events: StepEvents = {
      jumps: [],
      collects: [],
      crownsSpawned: [],
      rushStarted: false,
    }

    // 1. 檢查最後 12 秒樹冠狂潮
    if (!this.rush && this.isRush(now)) {
      this.rush = true
      events.rushStarted = true
      this.refillChests(now)
      if (this.nextCrownAt > now + 1) {
        this.nextCrownAt = now + 1
      }
    }

    // 2. 更新所有玩家的移動、跳躍與單向樹枝平台碰撞
    const list: Climber[] = []
    for (const id of this.order) {
      const p = this.players.get(id)!
      const s = this.stick.get(id)

      // 處理排隊中的跳躍請求
      if (this.pendingJumps.has(id)) {
        this.pendingJumps.delete(id)
        const je = this.tryJump(p, now)
        if (je) events.jumps.push(je)
      }

      // 水平移動
      const inputX = Math.abs(s.x) > STICK_DEADZONE ? s.x : 0
      const accel = p.grounded ? MOVE_ACCEL : AIR_ACCEL
      if (inputX !== 0) {
        p.vx += inputX * accel * dt
        p.facing = inputX > 0 ? 1 : -1
      } else {
        const fric = p.grounded ? GROUND_FRICTION : AIR_FRICTION
        p.vx *= Math.exp(-fric * dt)
        if (Math.abs(p.vx) < 6) p.vx = 0
      }
      if (p.vx > MAX_MOVE_SPEED) p.vx = MAX_MOVE_SPEED
      if (p.vx < -MAX_MOVE_SPEED) p.vx = -MAX_MOVE_SPEED

      // 垂直重力
      const prevBottom = p.y + p.r
      const wasGrounded = p.grounded
      p.vy = Math.min(MAX_FALL_SPEED, p.vy + GRAVITY * dt)

      p.x += p.vx * dt
      p.y += p.vy * dt

      // 左右邊界與天花板限制
      if (p.x - p.r < ARENA.left) {
        p.x = ARENA.left + p.r
        p.vx = 0
      } else if (p.x + p.r > ARENA.right) {
        p.x = ARENA.right - p.r
        p.vx = 0
      }
      if (p.y - p.r < ARENA.top) {
        p.y = ARENA.top + p.r
        if (p.vy < 0) p.vy = 0
      }

      // 單向平台與地面落地判定（僅下落時觸發，往上跳可完全穿透樹枝）
      p.grounded = false
      p.platformId = null
      const newBottom = p.y + p.r

      if (p.vy >= 0) {
        let landed: Platform | null = null
        for (const pl of PLATFORMS) {
          if (pl.isGround) continue
          const margin = p.r * 0.55
          if (p.x < pl.x - margin || p.x > pl.x + pl.w + margin) continue
          if (prevBottom <= pl.y + 8 && newBottom >= pl.y) {
            if (!landed || pl.y < landed.y) {
              landed = pl
            }
          }
        }
        if (landed) {
          p.y = landed.y - p.r
          p.vy = 0
          p.grounded = true
          p.platformId = landed.id
          p.jumpsLeft = this.maxJumps
        } else if (newBottom >= GROUND_Y) {
          p.y = GROUND_Y - p.r
          p.vy = 0
          p.grounded = true
          p.platformId = 'ground'
          p.jumpsLeft = this.maxJumps
        }
      }

      // 剛走離平台邊緣時給予短暫土狼時間
      if (wasGrounded && !p.grounded && p.vy >= 0) {
        p.coyoteUntil = now + COYOTE_TIME
      }

      list.push(p)
    }

    // 3. 移除過期的樹冠王冠
    this.treasures = this.treasures.filter((t) => t.expiresAt === null || now < t.expiresAt)

    // 4. 定時於頂端生成閃耀樹冠王冠
    const hasCrown = this.treasures.some((t) => t.kind === 'crown')
    if (now >= this.nextCrownAt) {
      if (!hasCrown) {
        events.crownsSpawned.push(this.spawnTreasure('crown', now))
      }
      this.nextCrownAt = now + (this.rush ? CROWN_RUSH_INTERVAL : CROWN_INTERVAL)
    }

    // 5. 開啟寶箱判定（同幀多人重疊時距離最近者得分）
    const remaining: Treasure[] = []
    const collectedAvoid: { kind: TreasureKind; x: number; y: number }[] = []
    for (const tr of this.treasures) {
      let winner: Climber | null = null
      let bestDistSq = Infinity
      for (const p of list) {
        if (physics.circlesOverlap(p.x, p.y, p.r, tr.x, tr.y, tr.r)) {
          const dSq = (p.x - tr.x) ** 2 + (p.y - tr.y) ** 2
          if (dSq < bestDistSq) {
            bestDistSq = dSq
            winner = p
          }
        }
      }
      if (winner) {
        winner.score += tr.value
        if (tr.kind === 'wood') winner.woodCount++
        else if (tr.kind === 'gold') winner.goldCount++
        else winner.crownCount++
        winner.lastCollectAt = now
        events.collects.push({ playerId: winner.id, treasure: tr, value: tr.value })
        collectedAvoid.push({ kind: tr.kind, x: tr.x, y: tr.y })
      } else {
        remaining.push(tr)
      }
    }
    this.treasures = remaining

    // 6. 補足木寶箱與金寶箱於他處再生
    this.refillChests(now, collectedAvoid)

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
      } else {
        const parts: string[] = []
        if (p.woodCount > 0) parts.push(`📦${p.woodCount}`)
        if (p.goldCount > 0) parts.push(`🎁${p.goldCount}`)
        if (p.crownCount > 0) parts.push(`👑${p.crownCount}`)
        out[id] = parts.length > 0 ? `${p.score} 分（${parts.join(' ')}）` : '0 分'
      }
    }
    return out
  }
}
