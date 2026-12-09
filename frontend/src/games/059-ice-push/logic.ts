/**
 * 059 冰原推推樂：純邏輯模組（不碰 DOM）。
 * - 2～8 人在共用圓形浮冰台上互相推擠（physics.spawnRing 出生）
 * - 冰面低摩擦（friction = 2.2）滑溜帶慣性
 * - 按「衝撞」鍵朝目前移動／搖桿方向爆發加速衝刺（冷卻 2.5 秒）
 * - physics.collideAll 高彈性互撞擊退
 * - 冰台半徑隨時間緩慢縮小，中心超出冰台半徑即落水淘汰
 * - 生存制計分：淘汰者記錄存活秒數（精確到 0.1 秒），最後存活者滿分 duration + 10；
 *   每次成功撞落對手額外 +2 分。只剩 ≤1 人存活（多人局）或時間到結束。
 */
import { physics } from '@/sdk'

export const CX = 960
export const CY = 565
export const START_R = 440
export const MIN_R = 135
export const WARN_BAND = 55
export const SHRINK_DELAY = 4
export const SPAWN_R = 230
export const PLAYER_R = 38

export const FRICTION = 2.2
export const ACCEL = 1150
export const MAX_SPEED = 460

export const DASH_SPEED = 860
export const DASH_MAX_SPEED = 960
export const DASH_DURATION = 0.28
export const DASH_COOLDOWN = 2.5
export const DASH_MASS = 1.65

export const RESTITUTION = 1.2
export const DASH_HIT_BONUS = 240
export const KNOCKOUT_WINDOW = 4.0
export const KO_BONUS = 2
export const SURVIVOR_BONUS = 10

export interface IcePlayer extends physics.Body {
  id: string
  alive: boolean
  /** 淘汰時的存活秒數（存活中為 null） */
  eliminatedAt: number | null
  /** 朝向（單位向量），無輸入無速度時作為衝撞方向 */
  dirX: number
  dirY: number
  /** 剩餘衝撞爆發時間（秒） */
  dashTimer: number
  /** 剩餘衝撞冷卻時間（秒） */
  dashCd: number
  /** 最後一次被誰撞到 */
  lastHitBy: string | null
  lastHitAt: number
  /** 成功撞落對手次數 */
  knockouts: number
}

export interface HitEvent {
  a: string
  b: string
  x: number
  y: number
  impact: number
  dashed: boolean
}

export interface FallEvent {
  playerId: string
  x: number
  y: number
  killerId: string | null
  survived: number
}

export interface StepResult {
  hits: HitEvent[]
  falls: FallEvent[]
  ended: boolean
}

export class IcePushLogic {
  readonly players = new Map<string, IcePlayer>()
  readonly stick = new physics.StickState()
  iceRadius = START_R
  lastNow = 0
  ended = false
  endedAt: number | null = null

  constructor(
    readonly ids: string[],
    readonly duration: number,
    _random: () => number = Math.random,
    readonly dashCooldownMs = DASH_COOLDOWN,
  ) {
    const spots = physics.spawnRing(ids.length, CX, CY, SPAWN_R)
    ids.forEach((id, i) => {
      const sp = spots[i]
      // 預設朝向圓心
      const toCenterLen = Math.hypot(CX - sp.x, CY - sp.y) || 1
      this.players.set(id, {
        id,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        r: PLAYER_R,
        m: 1,
        alive: true,
        eliminatedAt: null,
        dirX: (CX - sp.x) / toCenterLen,
        dirY: (CY - sp.y) / toCenterLen,
        dashTimer: 0,
        dashCd: 0,
        lastHitBy: null,
        lastHitAt: -Infinity,
        knockouts: 0,
      })
    })
  }

  /** 設定玩家搖桿輸入（-1..1，y 往上為正） */
  setStick(id: string, x: number, y: number) {
    if (!this.players.has(id)) return
    this.stick.set(id, x, y)
  }

  /** 斷線時歸零輸入 */
  clearInput(id: string) {
    this.stick.clear(id)
  }

  /** 觸發衝撞；成功回傳 true，冷卻中或已淘汰回傳 false */
  dash(id: string): boolean {
    if (this.ended) return false
    const p = this.players.get(id)
    if (!p || !p.alive || p.dashCd > 0) return false

    const s = this.stick.get(id)
    const sLen = physics.len(s.x, s.y)
    let dx = p.dirX
    let dy = p.dirY
    if (sLen > 0.15) {
      dx = s.x / sLen
      dy = -s.y / sLen // 搖桿 y 往上為正 → Canvas y 往下為正
    } else {
      const vLen = physics.len(p.vx, p.vy)
      if (vLen > 25) {
        dx = p.vx / vLen
        dy = p.vy / vLen
      }
    }

    p.dirX = dx
    p.dirY = dy
    // 沿衝刺方向爆發加速，保留部分原速度分量
    const proj = p.vx * dx + p.vy * dy
    const targetSpeed = Math.min(DASH_MAX_SPEED, Math.max(DASH_SPEED, proj + DASH_SPEED * 0.55))
    p.vx = dx * targetSpeed
    p.vy = dy * targetSpeed
    p.dashTimer = DASH_DURATION
    p.dashCd = this.dashCooldownMs
    p.m = DASH_MASS
    return true
  }

  /** 計算時間 now 時的冰台半徑 */
  radiusAt(now: number): number {
    if (now <= SHRINK_DELAY) return START_R
    const span = Math.max(1, this.duration - SHRINK_DELAY)
    const t = Math.min(1, Math.max(0, (now - SHRINK_DELAY) / span))
    return START_R + (MIN_R - START_R) * t
  }

  aliveCount(): number {
    let count = 0
    this.players.forEach((p) => {
      if (p.alive) count++
    })
    return count
  }

  isOver(now: number): boolean {
    if (this.ended) return true
    if (now >= this.duration) return true
    if (this.ids.length >= 2 && this.aliveCount() <= 1) return true
    if (this.ids.length === 1 && this.aliveCount() === 0) return true
    return false
  }

  step(dt: number, now: number): StepResult {
    const hits: HitEvent[] = []
    const falls: FallEvent[] = []

    if (this.ended) {
      this.lastNow = now
      return { hits, falls, ended: true }
    }
    if (now >= this.duration) {
      this.ended = true
      this.endedAt = this.duration
      this.lastNow = now
      this.iceRadius = this.radiusAt(this.duration)
      return { hits, falls, ended: true }
    }
    if (dt <= 0) {
      this.lastNow = now
      return { hits, falls, ended: false }
    }

    dt = Math.min(dt, 0.1)
    this.lastNow = now
    this.iceRadius = this.radiusAt(now)

    const aliveList: IcePlayer[] = []
    for (const id of this.ids) {
      const p = this.players.get(id)!
      if (!p.alive) continue

      if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt)
      if (p.dashTimer > 0) {
        p.dashTimer = Math.max(0, p.dashTimer - dt)
        if (p.dashTimer === 0) p.m = 1
      }

      const s = this.stick.get(id)
      const sLen = physics.len(s.x, s.y)
      if (sLen > 0.15) {
        p.dirX = s.x / sLen
        p.dirY = -s.y / sLen
      }

      if (p.dashTimer > 0) {
        // 衝刺期間保持高最高速與低阻力，讓衝撞有明顯爆發動量
        physics.steer(p, s.x, s.y, dt, ACCEL * 0.65, DASH_MAX_SPEED, FRICTION * 0.55)
      } else {
        // 若剛被大力撞飛，允許速度自然滑行衰減而非瞬間截斷
        const curSp = physics.len(p.vx, p.vy)
        const cap = Math.max(MAX_SPEED, curSp * Math.exp(-FRICTION * dt))
        physics.steer(p, s.x, s.y, dt, ACCEL, Math.min(DASH_MAX_SPEED, cap), FRICTION)
      }

      physics.integrate(p, dt)

      const sp = physics.len(p.vx, p.vy)
      if (sLen <= 0.15 && sp > 35) {
        p.dirX = p.vx / sp
        p.dirY = p.vy / sp
      }

      aliveList.push(p)
    }

    // 存活者兩兩高彈性互撞
    physics.collideAll(aliveList, RESTITUTION, (i, j, impact) => {
      const a = aliveList[i]
      const b = aliveList[j]
      const aDash = a.dashTimer > 0
      const bDash = b.dashTimer > 0

      // 衝撞方對對手施加額外擊退衝量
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

      // 限速避免極端疊加
      for (const p of [a, b]) {
        const sp = physics.len(p.vx, p.vy)
        if (sp > DASH_MAX_SPEED * 1.15) {
          const k = (DASH_MAX_SPEED * 1.15) / sp
          p.vx *= k
          p.vy *= k
        }
      }

      if (impact > 20 || aDash || bDash) {
        a.lastHitBy = b.id
        a.lastHitAt = now
        b.lastHitBy = a.id
        b.lastHitAt = now
        hits.push({
          a: a.id,
          b: b.id,
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          impact: impact + (aDash || bDash ? DASH_HIT_BONUS : 0),
          dashed: aDash || bDash,
        })
      }
    })

    // 落水判定：中心超出冰台半徑即淘汰
    for (const p of aliveList) {
      const dist = Math.hypot(p.x - CX, p.y - CY)
      if (dist > this.iceRadius) {
        p.alive = false
        p.eliminatedAt = round1(now)
        p.dashTimer = 0
        p.m = 1

        let killerId: string | null = null
        if (p.lastHitBy && p.lastHitBy !== p.id && now - p.lastHitAt <= KNOCKOUT_WINDOW) {
          const killer = this.players.get(p.lastHitBy)
          if (killer) {
            killer.knockouts += 1
            killerId = killer.id
          }
        }
        falls.push({
          playerId: p.id,
          x: p.x,
          y: p.y,
          killerId,
          survived: p.eliminatedAt,
        })
      }
    }

    if (this.isOver(now)) {
      this.ended = true
      this.endedAt = now
    }

    return { hits, falls, ended: this.ended }
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.ids) {
      const p = this.players.get(id)!
      const base = p.alive ? this.duration + SURVIVOR_BONUS : (p.eliminatedAt ?? 0)
      out[id] = round1(base + p.knockouts * KO_BONUS)
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.ids) {
      const p = this.players.get(id)!
      const ko = p.knockouts > 0 ? ` · 💥×${p.knockouts}` : ''
      out[id] = p.alive ? `🏆 存活${ko}` : `⏱ ${(p.eliminatedAt ?? 0).toFixed(1)}秒${ko}`
    }
    return out
  }
}

function round1(v: number) {
  return Math.round(v * 10) / 10
}
