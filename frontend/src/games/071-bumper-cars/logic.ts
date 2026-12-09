/**
 * 071 碰碰車：純邏輯模組（不碰 DOM）。
 * - 2～8 人共用遊樂園圓形碰碰車舞台（physics.spawnRing 出生，physics.collideAll 高彈性互撞）
 * - 按「衝刺」爆發加速 0.45 秒（冷卻 2.5 秒）
 * - 高速撞擊對手（衝擊速度達門檻且自身較快）得 +15 分（對同一對手有 0.6 秒防連刷冷卻）
 * - 把對手撞出舞台邊界，最後撞擊者額外得 +40 分，被撞出場者扣 20 分（最低 0 分）
 *   並於 1.5 秒後在中央無敵閃爍重生（1.2 秒無敵保護）
 * - 累積撞擊與擊飛淨分（高分勝），60 秒時間到結束。
 */
import { physics } from '@/sdk'

export const CX = 960
export const CY = 565
export const ARENA_R = 445
export const WARN_BAND = 54
export const SPAWN_R = 230
export const CAR_R = 42

export const ACCEL = 1650
export const MAX_SPEED = 500
export const FRICTION = 3.2

export const DASH_SPEED = 880
export const DASH_MAX_SPEED = 980
export const DASH_DURATION = 0.45
export const DASH_COOLDOWN = 2.5
export const DASH_MASS = 1.55
export const DASH_HIT_BONUS = 220

export const RESTITUTION = 1.25
export const HIT_IMPACT_THRESHOLD = 260
export const HIT_SCORE = 15
export const HIT_PAIR_COOLDOWN = 0.6

export const KO_WINDOW = 4.0
export const KO_SCORE = 40
export const FALL_PENALTY = 20
export const RESPAWN_DELAY = 1.5
export const INVINCIBLE_DURATION = 1.2
export const RESPAWN_SPREAD = 40

export type CarState = 'active' | 'respawning'

export interface BumperCar extends physics.Body {
  id: string
  state: CarState
  /** 車頭朝向（單位向量） */
  dirX: number
  dirY: number
  /** 剩餘衝刺爆發時間（秒） */
  dashTimer: number
  /** 剩餘衝刺冷卻時間（秒） */
  dashCd: number
  /** 剩餘重生倒數（秒，僅 respawning 時 > 0） */
  respawnTimer: number
  /** 剩餘無敵保護時間（秒，> 0 時閃爍且不參與碰撞） */
  invincibleTimer: number
  /** 最後一次被誰撞到 */
  lastHitBy: string | null
  lastHitAt: number
  /** 淨分（最低 0） */
  score: number
  /** 高速撞擊得分次數 */
  hitsLanded: number
  /** 成功擊飛對手次數 */
  knockouts: number
  /** 出界次數 */
  falls: number
  /** 出界瞬間位置與速度（供飛落視覺動畫用） */
  fallX: number
  fallY: number
  fallVx: number
  fallVy: number
}

export interface CollisionEvent {
  a: string
  b: string
  x: number
  y: number
  impact: number
  dashed: boolean
  /** 若本次高速撞擊觸發 +15 得分，記錄得分者與被撞者 */
  scorerId: string | null
  victimId: string | null
}

export interface RingOutEvent {
  playerId: string
  x: number
  y: number
  killerId: string | null
  penaltyApplied: number
}

export interface RespawnEvent {
  playerId: string
  x: number
  y: number
}

export interface StepResult {
  collisions: CollisionEvent[]
  ringOuts: RingOutEvent[]
  respawns: RespawnEvent[]
  ended: boolean
}

export class BumperCarsLogic {
  readonly cars = new Map<string, BumperCar>()
  readonly stick = new physics.StickState()
  /** key: `${attackerId}->${victimId}` → 上次得分時間 */
  private hitPairLastAt = new Map<string, number>()
  lastNow = 0
  ended = false
  endedAt: number | null = null

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private random: () => number = Math.random,
    readonly knockoutPoints = KO_SCORE,
  ) {
    const spots = physics.spawnRing(ids.length, CX, CY, SPAWN_R)
    ids.forEach((id, i) => {
      const sp = spots[i]
      const toCenter = Math.hypot(CX - sp.x, CY - sp.y) || 1
      this.cars.set(id, {
        id,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        r: CAR_R,
        m: 1,
        state: 'active',
        dirX: (CX - sp.x) / toCenter,
        dirY: (CY - sp.y) / toCenter,
        dashTimer: 0,
        dashCd: 0,
        respawnTimer: 0,
        invincibleTimer: 0,
        lastHitBy: null,
        lastHitAt: -Infinity,
        score: 0,
        hitsLanded: 0,
        knockouts: 0,
        falls: 0,
        fallX: sp.x,
        fallY: sp.y,
        fallVx: 0,
        fallVy: 0,
      })
    })
  }

  /** 設定玩家搖桿輸入（-1..1，y 往上為正） */
  setStick(id: string, x: number, y: number) {
    if (!this.cars.has(id)) return
    this.stick.set(id, x, y)
  }

  /** 斷線時歸零輸入 */
  clearInput(id: string) {
    this.stick.clear(id)
  }

  /** 觸發衝刺；成功回傳 true，冷卻中、重生中或已結束回傳 false */
  dash(id: string): boolean {
    if (this.ended) return false
    const c = this.cars.get(id)
    if (!c || c.state !== 'active' || c.dashCd > 0) return false

    const s = this.stick.get(id)
    const sLen = physics.len(s.x, s.y)
    let dx = c.dirX
    let dy = c.dirY
    if (sLen > 0.15) {
      dx = s.x / sLen
      dy = -s.y / sLen // 搖桿 y 往上為正 → Canvas y 往下為正
    } else {
      const vLen = physics.len(c.vx, c.vy)
      if (vLen > 25) {
        dx = c.vx / vLen
        dy = c.vy / vLen
      }
    }

    c.dirX = dx
    c.dirY = dy
    const proj = c.vx * dx + c.vy * dy
    const targetSpeed = Math.min(DASH_MAX_SPEED, Math.max(DASH_SPEED, proj + DASH_SPEED * 0.5))
    c.vx = dx * targetSpeed
    c.vy = dy * targetSpeed
    c.dashTimer = DASH_DURATION
    c.dashCd = DASH_COOLDOWN
    c.m = DASH_MASS
    return true
  }

  isOver(now: number): boolean {
    return this.ended || now >= this.duration
  }

  step(dt: number, now: number): StepResult {
    const collisions: CollisionEvent[] = []
    const ringOuts: RingOutEvent[] = []
    const respawns: RespawnEvent[] = []

    if (this.ended) {
      this.lastNow = now
      return { collisions, ringOuts, respawns, ended: true }
    }
    if (now >= this.duration) {
      this.ended = true
      this.endedAt = this.duration
      this.lastNow = now
      return { collisions, ringOuts, respawns, ended: true }
    }
    if (dt <= 0) {
      this.lastNow = now
      return { collisions, ringOuts, respawns, ended: false }
    }

    dt = Math.min(dt, 0.1)
    this.lastNow = now

    const activeCars: BumperCar[] = []

    for (const id of this.ids) {
      const c = this.cars.get(id)!

      if (c.state === 'respawning') {
        c.respawnTimer = Math.max(0, c.respawnTimer - dt)
        if (c.respawnTimer === 0) {
          this.respawnCar(c)
          respawns.push({ playerId: c.id, x: c.x, y: c.y })
        }
        continue
      }

      // 冷卻與計時器更新
      if (c.dashCd > 0) c.dashCd = Math.max(0, c.dashCd - dt)
      if (c.invincibleTimer > 0) c.invincibleTimer = Math.max(0, c.invincibleTimer - dt)
      if (c.dashTimer > 0) {
        c.dashTimer = Math.max(0, c.dashTimer - dt)
        if (c.dashTimer === 0) c.m = 1
      }

      const s = this.stick.get(id)
      const sLen = physics.len(s.x, s.y)
      if (sLen > 0.15) {
        c.dirX = s.x / sLen
        c.dirY = -s.y / sLen
      }

      if (c.dashTimer > 0) {
        physics.steer(c, s.x, s.y, dt, ACCEL * 0.7, DASH_MAX_SPEED, FRICTION * 0.45)
      } else {
        // 被撞飛時允許超出一般上限的高速自然衰減，不瞬間截斷
        const curSp = physics.len(c.vx, c.vy)
        const cap = Math.max(MAX_SPEED, curSp * Math.exp(-FRICTION * dt))
        physics.steer(c, s.x, s.y, dt, ACCEL, Math.min(DASH_MAX_SPEED, cap), FRICTION)
      }

      physics.integrate(c, dt)

      const sp = physics.len(c.vx, c.vy)
      if (sLen <= 0.15 && sp > 35) {
        c.dirX = c.vx / sp
        c.dirY = c.vy / sp
      }

      activeCars.push(c)
    }

    // 僅讓「非無敵」的場上車輛參與互撞，確保重生無敵保護安全不卡死
    const collidable = activeCars.filter((c) => c.invincibleTimer <= 0)
    const preSpeed = new Map<string, number>()
    for (const c of collidable) {
      preSpeed.set(c.id, physics.len(c.vx, c.vy))
    }

    physics.collideAll(collidable, RESTITUTION, (i, j, impact) => {
      const a = collidable[i]
      const b = collidable[j]
      const aDash = a.dashTimer > 0
      const bDash = b.dashTimer > 0
      const spA = preSpeed.get(a.id) ?? 0
      const spB = preSpeed.get(b.id) ?? 0

      // 衝刺方施加額外擊退衝量
      if (aDash !== bDash) {
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy) || 1
        const nx = dx / d
        const ny = dy / d
        if (aDash) {
          b.vx += nx * DASH_HIT_BONUS
          b.vy += ny * DASH_HIT_BONUS
        } else {
          a.vx -= nx * DASH_HIT_BONUS
          a.vy -= ny * DASH_HIT_BONUS
        }
      }

      // 限速避免極端速度疊加
      const maxVel = DASH_MAX_SPEED * 1.2
      for (const car of [a, b]) {
        const sp = physics.len(car.vx, car.vy)
        if (sp > maxVel) {
          const k = maxVel / sp
          car.vx *= k
          car.vy *= k
        }
      }

      const effectiveImpact = impact + (aDash || bDash ? DASH_HIT_BONUS : 0)

      if (impact > 20 || aDash || bDash) {
        a.lastHitBy = b.id
        a.lastHitAt = now
        b.lastHitBy = a.id
        b.lastHitAt = now

        // 高速撞擊判定：衝擊速度達門檻且自身撞擊前速率較快
        let scorerId: string | null = null
        let victimId: string | null = null
        if (effectiveImpact >= HIT_IMPACT_THRESHOLD && spA !== spB) {
          const attacker = spA > spB ? a : b
          const victim = spA > spB ? b : a
          const pairKey = `${attacker.id}->${victim.id}`
          const lastScoreAt = this.hitPairLastAt.get(pairKey) ?? -Infinity
          if (now - lastScoreAt >= HIT_PAIR_COOLDOWN) {
            this.hitPairLastAt.set(pairKey, now)
            attacker.score += HIT_SCORE
            attacker.hitsLanded += 1
            scorerId = attacker.id
            victimId = victim.id
          }
        }

        collisions.push({
          a: a.id,
          b: b.id,
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          impact: effectiveImpact,
          dashed: aDash || bDash,
          scorerId,
          victimId,
        })
      }
    })

    // 出界判定：中心超出舞台半徑即飛出場
    for (const c of activeCars) {
      const dist = Math.hypot(c.x - CX, c.y - CY)
      if (dist > ARENA_R) {
        c.fallX = c.x
        c.fallY = c.y
        c.fallVx = c.vx
        c.fallVy = c.vy
        c.state = 'respawning'
        c.respawnTimer = RESPAWN_DELAY
        c.invincibleTimer = 0
        c.dashTimer = 0
        c.m = 1
        c.vx = 0
        c.vy = 0
        c.falls += 1

        const before = c.score
        c.score = Math.max(0, c.score - FALL_PENALTY)
        const penaltyApplied = before - c.score

        let killerId: string | null = null
        if (c.lastHitBy && c.lastHitBy !== c.id && now - c.lastHitAt <= KO_WINDOW) {
          const killer = this.cars.get(c.lastHitBy)
          if (killer) {
            killer.score += this.knockoutPoints
            killer.knockouts += 1
            killerId = killer.id
          }
        }
        c.lastHitBy = null
        c.lastHitAt = -Infinity

        ringOuts.push({
          playerId: c.id,
          x: c.fallX,
          y: c.fallY,
          killerId,
          penaltyApplied,
        })
      }
    }

    return { collisions, ringOuts, respawns, ended: this.ended }
  }

  private respawnCar(c: BumperCar) {
    const angle = this.random() * Math.PI * 2
    const offset = this.random() * RESPAWN_SPREAD
    c.x = CX + Math.cos(angle) * offset
    c.y = CY + Math.sin(angle) * offset
    c.vx = 0
    c.vy = 0
    c.dirX = Math.cos(angle)
    c.dirY = Math.sin(angle)
    c.state = 'active'
    c.respawnTimer = 0
    c.invincibleTimer = INVINCIBLE_DURATION
    c.dashTimer = 0
    c.dashCd = 0
    c.m = 1
    c.lastHitBy = null
    c.lastHitAt = -Infinity
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.ids) {
      out[id] = this.cars.get(id)!.score
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.ids) {
      const c = this.cars.get(id)!
      const parts = [`💥 撞擊 ${c.hitsLanded}`, `🚀 擊飛 ${c.knockouts}`]
      if (c.falls > 0) parts.push(`💫 出界 ${c.falls}`)
      out[id] = parts.join(' · ')
    }
    return out
  }
}
