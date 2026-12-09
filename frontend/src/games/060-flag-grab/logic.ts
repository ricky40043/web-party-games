import { physics } from '@/sdk'

/** 競技場邏輯座標（1920×1080 畫布內） */
export const ARENA = {
  left: 60,
  top: 122,
  right: 1860,
  bottom: 1044,
} as const

export const ARENA_CX = (ARENA.left + ARENA.right) / 2
export const ARENA_CY = (ARENA.top + ARENA.bottom) / 2

export const PLAYER_R = 32
export const FLAG_R = 26
export const GOLDEN_R = 32
export const FLAG_MARGIN = 76

export const BASE_ACCEL = 2600
export const BASE_MAX_SPEED = 470
export const DASH_ACCEL = 4800
export const DASH_MAX_SPEED = 860
export const DASH_BURST_SPEED = 820
export const FRICTION = 6

export const DASH_DURATION = 0.45
export const DASH_COOLDOWN = 3.0

export const NORMAL_FLAG_TARGET = 4
export const FEVER_TIME = 15
export const GOLDEN_FIRST_AT = 8
export const GOLDEN_INTERVAL = 10
export const GOLDEN_FEVER_INTERVAL = 5
export const GOLDEN_LIFETIME = 9

export const NORMAL_POINTS = 1
export const GOLDEN_POINTS = 3

export type FlagKind = 'normal' | 'golden'

export interface Flag {
  id: number
  kind: FlagKind
  x: number
  y: number
  r: number
  points: number
  spawnedAt: number
  expiresAt: number | null
}

export interface Runner {
  id: string
  body: physics.Body
  facingX: number
  facingY: number
  score: number
  normalCount: number
  goldenCount: number
  dashUntil: number
  dashReadyAt: number
  lastGrabAt: number
}

export interface GrabEvent {
  playerId: string
  flag: Flag
  points: number
}

export interface HitEvent {
  a: string
  b: string
  x: number
  y: number
  impact: number
}

export interface StepEvents {
  grabs: GrabEvent[]
  goldenSpawned: Flag[]
  feverStarted: boolean
  hits: HitEvent[]
}

export class FlagGrabLogic {
  readonly runners = new Map<string, Runner>()
  readonly order: string[]
  readonly stick = new physics.StickState()
  flags: Flag[] = []
  fever = false

  private nextFlagId = 1
  private nextGoldenAt: number

  constructor(
    playerIds: string[],
    readonly duration: number,
    private rng: () => number = Math.random,
    readonly flagCount = NORMAL_FLAG_TARGET,
  ) {
    this.order = [...playerIds]
    const spawns = physics.spawnRing(playerIds.length, ARENA_CX, ARENA_CY, 260)
    playerIds.forEach((id, i) => {
      const sp = spawns[i]
      // 面向競技場中心
      const dx = ARENA_CX - sp.x
      const dy = ARENA_CY - sp.y
      const d = Math.hypot(dx, dy) || 1
      this.runners.set(id, {
        id,
        body: { x: sp.x, y: sp.y, vx: 0, vy: 0, r: PLAYER_R, m: 1 },
        facingX: dx / d,
        facingY: dy / d,
        score: 0,
        normalCount: 0,
        goldenCount: 0,
        dashUntil: -1,
        dashReadyAt: 0,
        lastGrabAt: -9,
      })
    })
    this.nextGoldenAt = Math.min(GOLDEN_FIRST_AT, Math.max(2, duration * 0.2))
    this.refillNormalFlags(0)
  }

  /** 目前目標普通旗幟數量（最後 15 秒雙倍） */
  normalTarget(now: number): number {
    return this.isFever(now) ? this.flagCount * 2 : this.flagCount
  }

  isFever(now: number): boolean {
    return this.duration - now <= FEVER_TIME
  }

  setStick(id: string, x: number, y: number) {
    if (!this.runners.has(id)) return
    this.stick.set(id, x, y)
  }

  onDisconnected(id: string) {
    this.stick.clear(id)
  }

  /** 按下衝刺：冷卻結束才能觸發，回傳是否成功 */
  dash(id: string, now: number): boolean {
    const r = this.runners.get(id)
    if (!r) return false
    if (now < r.dashReadyAt) return false

    r.dashUntil = now + DASH_DURATION
    r.dashReadyAt = now + DASH_COOLDOWN

    const s = this.stick.get(id)
    const sl = Math.hypot(s.x, s.y)
    let dx = r.facingX
    let dy = r.facingY
    if (sl > 0.15) {
      dx = s.x / sl
      dy = -s.y / sl // 搖桿 y 往上為正，轉換成畫面座標
    } else {
      const vl = Math.hypot(r.body.vx, r.body.vy)
      if (vl > 30) {
        dx = r.body.vx / vl
        dy = r.body.vy / vl
      }
    }
    r.facingX = dx
    r.facingY = dy
    r.body.vx = dx * DASH_BURST_SPEED
    r.body.vy = dy * DASH_BURST_SPEED
    return true
  }

  dashCooldownRemaining(id: string, now: number): number {
    const r = this.runners.get(id)
    if (!r) return 0
    return Math.max(0, r.dashReadyAt - now)
  }

  isDashing(id: string, now: number): boolean {
    const r = this.runners.get(id)
    if (!r) return false
    return now < r.dashUntil
  }

  /** 挑選遠離玩家與現存旗幟的再生座標 */
  private pickSpawnPos(radius: number): { x: number; y: number } {
    const minX = ARENA.left + Math.max(FLAG_MARGIN, radius + 24)
    const maxX = ARENA.right - Math.max(FLAG_MARGIN, radius + 24)
    const minY = ARENA.top + Math.max(FLAG_MARGIN, radius + 24)
    const maxY = ARENA.bottom - Math.max(FLAG_MARGIN, radius + 24)

    let bestX = ARENA_CX
    let bestY = ARENA_CY
    let bestScore = -1

    for (let attempt = 0; attempt < 24; attempt++) {
      const x = minX + this.rng() * (maxX - minX)
      const y = minY + this.rng() * (maxY - minY)

      let minPlayerDist = Infinity
      for (const r of this.runners.values()) {
        const d = Math.hypot(x - r.body.x, y - r.body.y)
        if (d < minPlayerDist) minPlayerDist = d
      }
      let minFlagDist = Infinity
      for (const f of this.flags) {
        const d = Math.hypot(x - f.x, y - f.y)
        if (d < minFlagDist) minFlagDist = d
      }

      if (minPlayerDist >= 170 && minFlagDist >= 130) {
        return { x, y }
      }
      const score = Math.min(minPlayerDist, minFlagDist * 1.2)
      if (score > bestScore) {
        bestScore = score
        bestX = x
        bestY = y
      }
    }
    return { x: bestX, y: bestY }
  }

  private spawnFlag(kind: FlagKind, now: number): Flag {
    const r = kind === 'golden' ? GOLDEN_R : FLAG_R
    const pos = this.pickSpawnPos(r)
    const flag: Flag = {
      id: this.nextFlagId++,
      kind,
      x: pos.x,
      y: pos.y,
      r,
      points: kind === 'golden' ? GOLDEN_POINTS : NORMAL_POINTS,
      spawnedAt: now,
      expiresAt: kind === 'golden' ? now + GOLDEN_LIFETIME : null,
    }
    this.flags.push(flag)
    return flag
  }

  private refillNormalFlags(now: number) {
    const target = this.normalTarget(now)
    let count = this.flags.filter((f) => f.kind === 'normal').length
    while (count < target) {
      this.spawnFlag('normal', now)
      count++
    }
  }

  step(rawDt: number, now: number): StepEvents {
    const dt = Math.max(0, Math.min(0.05, rawDt))
    const events: StepEvents = {
      grabs: [],
      goldenSpawned: [],
      feverStarted: false,
      hits: [],
    }

    // 1. 檢查是否進入狂熱搶旗（最後 15 秒）
    if (!this.fever && this.isFever(now)) {
      this.fever = true
      events.feverStarted = true
      this.refillNormalFlags(now)
      if (this.nextGoldenAt > now + 1) {
        this.nextGoldenAt = now + 1
      }
    }

    // 2. 更新每位玩家物理
    const list: Runner[] = []
    for (const id of this.order) {
      const r = this.runners.get(id)!
      const s = this.stick.get(id)
      const dashing = now < r.dashUntil
      r.body.m = dashing ? 1.6 : 1.0
      physics.steer(
        r.body,
        s.x,
        s.y,
        dt,
        dashing ? DASH_ACCEL : BASE_ACCEL,
        dashing ? DASH_MAX_SPEED : BASE_MAX_SPEED,
        dashing ? 3.2 : FRICTION,
      )
      physics.integrate(r.body, dt)
      const speed = Math.hypot(r.body.vx, r.body.vy)
      if (speed > 25) {
        r.facingX = r.body.vx / speed
        r.facingY = r.body.vy / speed
      }
      list.push(r)
    }

    // 3. 玩家互撞
    const bodies = list.map((r) => r.body)
    physics.collideAll(bodies, 0.85, (i, j, impact) => {
      if (impact > 180) {
        const a = list[i]
        const b = list[j]
        events.hits.push({
          a: a.id,
          b: b.id,
          x: (a.body.x + b.body.x) / 2,
          y: (a.body.y + b.body.y) / 2,
          impact,
        })
      }
    })

    // 4. 邊界限制
    for (const r of list) {
      physics.keepInRect(r.body, ARENA.left, ARENA.top, ARENA.right, ARENA.bottom, 0.45)
    }

    // 5. 移除過期的金色大旗
    this.flags = this.flags.filter((f) => f.expiresAt === null || now < f.expiresAt)

    // 6. 定時生成金色大旗
    const maxGolden = this.fever ? 2 : 1
    const goldenCount = this.flags.filter((f) => f.kind === 'golden').length
    if (now >= this.nextGoldenAt) {
      if (goldenCount < maxGolden) {
        events.goldenSpawned.push(this.spawnFlag('golden', now))
      }
      this.nextGoldenAt = now + (this.fever ? GOLDEN_FEVER_INTERVAL : GOLDEN_INTERVAL)
    }

    // 7. 搶旗判定（若同幀多人重疊同一面旗，距離最近者獲勝）
    const remainingFlags: Flag[] = []
    for (const flag of this.flags) {
      let winner: Runner | null = null
      let bestDistSq = Infinity
      for (const r of list) {
        if (physics.circlesOverlap(r.body.x, r.body.y, r.body.r, flag.x, flag.y, flag.r)) {
          const dSq = (r.body.x - flag.x) ** 2 + (r.body.y - flag.y) ** 2
          if (dSq < bestDistSq) {
            bestDistSq = dSq
            winner = r
          }
        }
      }
      if (winner) {
        winner.score += flag.points
        if (flag.kind === 'golden') winner.goldenCount++
        else winner.normalCount++
        winner.lastGrabAt = now
        events.grabs.push({ playerId: winner.id, flag, points: flag.points })
      } else {
        remainingFlags.push(flag)
      }
    }
    this.flags = remainingFlags

    // 8. 補足普通旗幟
    this.refillNormalFlags(now)

    return events
  }

  isOver(now: number): boolean {
    return now >= this.duration
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.order) {
      out[id] = this.runners.get(id)?.score ?? 0
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.order) {
      const r = this.runners.get(id)
      if (!r) {
        out[id] = '0 分'
      } else if (r.goldenCount > 0) {
        out[id] = `${r.score} 分（🚩${r.normalCount} 🏆${r.goldenCount}）`
      } else {
        out[id] = `${r.score} 分（🚩${r.normalCount}）`
      }
    }
    return out
  }
}
