/**
 * 102 巨蜂踩踏：純邏輯模組（不碰 DOM）。
 * - 俯視場地，全員合作對抗原創的巨大蜜蜂魔王「嗡嗡女王」。
 * - 魔王循環：盤旋（放射毒針）→ 鎖定（地上紅圈預告 1 秒）→ 俯衝 → 降落喘氣 2 秒 → 起飛。
 * - 玩家搖桿移動、按 a 跳躍（0.6 秒滯空、空中無敵）。
 * - 魔王喘氣時「落地瞬間與魔王重疊」= 踩踏，造成 1 點傷害。
 * - 被毒針或俯衝擊中：暈 1.5 秒（之後 0.8 秒無敵避免連續被打）。
 * - 魔王血量依人數縮放；打倒後 1.5 秒結束，全員各 +200。
 * - 個人分數 = 踩踏次數 × 100 + 存活加成（被擊中越少越多，最多 +50）。
 */
import { physics } from '@/sdk'

export const FIELD = { left: 80, top: 150, right: 1840, bottom: 1040 }
export const PLAYER_R = 34
export const ACCEL = 2600
export const MAX_SPEED = 470
export const FRICTION = 6

export const JUMP_TIME = 0.6
export const STUN_TIME = 1.5
export const INVULN_AFTER_STUN = 0.8

export const BOSS_R = 120
/** 踩踏判定：落地時與魔王中心距離 < BOSS_R + PLAYER_R * STOMP_SLACK */
export const STOMP_SLACK = 0.4
export const HOVER_SPEED = 380

export const HOVER_MIN = 2.2
export const HOVER_MAX = 3.0
export const WARN_TIME = 1.0
export const DIVE_TIME = 0.25
export const REST_TIME = 2.0
export const TAKEOFF_TIME = 0.5
export const DIVE_RADIUS = 170
export const DIVE_KNOCKBACK = 620

export const NEEDLE_SPEED = 520
export const NEEDLE_R = 12
export const NEEDLE_COUNT = 10
export const NEEDLE_COUNT_ENRAGED = 14

export const HP_PER_PLAYER = 7
export const HP_BASE = 5

export const STOMP_POINTS = 100
export const SURVIVAL_STEPS = 5
export const SURVIVAL_STEP_POINTS = 10
export const DEFEAT_BONUS = 200
export const END_DELAY = 1.5

export type BossState = 'hover' | 'warn' | 'dive' | 'rest' | 'takeoff' | 'defeated'

export interface Boss {
  x: number
  y: number
  state: BossState
  /** 目前狀態已經過的秒數 */
  t: number
  /** 目前狀態長度（秒） */
  dur: number
  /** 俯衝目標 */
  tx: number
  ty: number
  /** 盤旋時的移動目標 */
  wx: number
  wy: number
  hp: number
  maxHp: number
  volleys: number
  /** 面向（弧度），畫圖用 */
  facing: number
}

export interface Hero extends physics.Body {
  id: string
  /** 剩餘滯空秒數（> 0 = 空中） */
  air: number
  stun: number
  invuln: number
  stomps: number
  hits: number
  /** 本次跳躍起跳時魔王是否在喘氣（顯示用） */
  lastJumpAt: number
}

export interface Needle {
  x: number
  y: number
  vx: number
  vy: number
}

export interface StepEvents {
  stomps: { id: string; x: number; y: number }[]
  hits: { id: string; cause: 'needle' | 'dive'; x: number; y: number }[]
  volley: boolean
  diveImpact: { x: number; y: number } | null
  warnStart: boolean
  restStart: boolean
  defeated: boolean
}

export function bossHp(n: number) {
  return HP_PER_PLAYER * Math.max(1, n) + HP_BASE
}

export function survivalBonus(hits: number) {
  return Math.max(0, SURVIVAL_STEPS - hits) * SURVIVAL_STEP_POINTS
}

export class StingerStompLogic {
  readonly heroes = new Map<string, Hero>()
  readonly stick = new physics.StickState()
  readonly boss: Boss
  needles: Needle[] = []
  ended = false
  defeatedAt: number | null = null

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private random: () => number = Math.random,
    readonly victoryBonus = DEFEAT_BONUS,
  ) {
    const spots = physics.spawnRing(ids.length, 960, 700, 300, Math.PI / 2)
    ids.forEach((id, i) => {
      this.heroes.set(id, {
        id,
        x: spots[i].x,
        y: spots[i].y,
        vx: 0,
        vy: 0,
        r: PLAYER_R,
        air: 0,
        stun: 0,
        invuln: 0,
        stomps: 0,
        hits: 0,
        lastJumpAt: -Infinity,
      })
    })
    const hp = bossHp(ids.length)
    this.boss = {
      x: 960,
      y: 380,
      state: 'hover',
      t: 0,
      dur: HOVER_MAX,
      tx: 960,
      ty: 600,
      wx: 960,
      wy: 380,
      hp,
      maxHp: hp,
      volleys: 0,
      facing: Math.PI / 2,
    }
  }

  get enraged() {
    return this.boss.hp <= this.boss.maxHp / 2
  }

  setStick(id: string, x: number, y: number) {
    if (!this.heroes.has(id)) return
    this.stick.set(id, x, y)
  }

  clearInput(id: string) {
    this.stick.clear(id)
  }

  /** 按 a 跳躍；成功回傳 true */
  jump(id: string, now: number): boolean {
    if (this.ended || this.defeatedAt !== null) return false
    const h = this.heroes.get(id)
    if (!h || h.air > 0 || h.stun > 0) return false
    h.air = JUMP_TIME
    h.lastJumpAt = now
    return true
  }

  isOver(now: number) {
    return this.ended || now >= this.duration
  }

  private setState(s: BossState, dur: number) {
    this.boss.state = s
    this.boss.t = 0
    this.boss.dur = dur
  }

  private pickWaypoint() {
    const m = BOSS_R + 60
    this.boss.wx = FIELD.left + m + this.random() * (FIELD.right - FIELD.left - 2 * m)
    this.boss.wy = FIELD.top + m + this.random() * (FIELD.bottom - FIELD.top - 2 * m)
  }

  private fireVolley() {
    const b = this.boss
    const count = this.enraged ? NEEDLE_COUNT_ENRAGED : NEEDLE_COUNT
    const off = this.random() * Math.PI * 2
    for (let i = 0; i < count; i++) {
      const a = off + (i / count) * Math.PI * 2
      this.needles.push({
        x: b.x + Math.cos(a) * BOSS_R * 0.6,
        y: b.y + Math.sin(a) * BOSS_R * 0.6,
        vx: Math.cos(a) * NEEDLE_SPEED,
        vy: Math.sin(a) * NEEDLE_SPEED,
      })
    }
    b.volleys++
  }

  private canBeHit(h: Hero) {
    return h.air <= 0 && h.stun <= 0 && h.invuln <= 0
  }

  private stunHero(h: Hero) {
    h.stun = STUN_TIME
    h.invuln = STUN_TIME + INVULN_AFTER_STUN
    h.hits++
  }

  step(dt: number, now: number): StepEvents {
    const ev: StepEvents = {
      stomps: [],
      hits: [],
      volley: false,
      diveImpact: null,
      warnStart: false,
      restStart: false,
      defeated: false,
    }
    if (this.ended) return ev
    if (now >= this.duration || (this.defeatedAt !== null && now >= this.defeatedAt + END_DELAY)) {
      this.ended = true
      return ev
    }
    if (dt <= 0) return ev
    dt = Math.min(dt, 0.1)
    const b = this.boss

    // 玩家移動、滯空、落地踩踏
    for (const id of this.ids) {
      const h = this.heroes.get(id)!
      if (h.stun > 0) h.stun = Math.max(0, h.stun - dt)
      if (h.invuln > 0) h.invuln = Math.max(0, h.invuln - dt)
      const s = h.stun > 0 ? { x: 0, y: 0 } : this.stick.get(id)
      physics.steer(h, s.x, s.y, dt, ACCEL, MAX_SPEED, FRICTION)
      physics.integrate(h, dt)
      physics.keepInRect(h, FIELD.left, FIELD.top, FIELD.right, FIELD.bottom, 0.3)
      if (h.air > 0) {
        h.air = Math.max(0, h.air - dt)
        if (h.air === 0 && b.state === 'rest' && this.defeatedAt === null) {
          const d = Math.hypot(h.x - b.x, h.y - b.y)
          if (d < BOSS_R + PLAYER_R * STOMP_SLACK) {
            h.stomps++
            b.hp = Math.max(0, b.hp - 1)
            ev.stomps.push({ id, x: h.x, y: h.y })
            if (b.hp === 0) {
              this.defeatedAt = now
              this.setState('defeated', Infinity)
              this.needles = []
              ev.defeated = true
            }
          }
        }
      }
    }

    // 魔王狀態機
    b.t += dt
    switch (b.state) {
      case 'hover': {
        const dx = b.wx - b.x
        const dy = b.wy - b.y
        const d = Math.hypot(dx, dy)
        if (d < 30) this.pickWaypoint()
        else {
          const sp = Math.min(d, HOVER_SPEED * dt)
          b.x += (dx / d) * sp
          b.y += (dy / d) * sp
          b.facing = Math.atan2(dy, dx)
        }
        const volleyTimes = this.enraged ? [0.7, 1.8] : [1.0]
        const prev = b.t - dt
        for (const vt of volleyTimes) {
          if (prev < vt && b.t >= vt) {
            this.fireVolley()
            ev.volley = true
          }
        }
        if (b.t >= b.dur) {
          // 鎖定一位玩家的位置當俯衝點
          const alive = this.ids.map((i) => this.heroes.get(i)!)
          const target = alive[Math.floor(this.random() * alive.length) % alive.length]
          const m = BOSS_R * 0.6
          b.tx = Math.min(FIELD.right - m, Math.max(FIELD.left + m, target.x))
          b.ty = Math.min(FIELD.bottom - m, Math.max(FIELD.top + m, target.y))
          this.setState('warn', WARN_TIME)
          ev.warnStart = true
        }
        break
      }
      case 'warn': {
        // 往目標上空移動（影子跟過去）
        const k = 1 - Math.exp(-6 * dt)
        b.x += (b.tx - b.x) * k
        b.y += (b.ty - b.y) * k
        b.facing = Math.PI / 2
        if (b.t >= b.dur) {
          b.x = b.tx
          b.y = b.ty
          this.setState('dive', DIVE_TIME)
        }
        break
      }
      case 'dive': {
        if (b.t >= b.dur) {
          ev.diveImpact = { x: b.tx, y: b.ty }
          for (const id of this.ids) {
            const h = this.heroes.get(id)!
            const dx = h.x - b.tx
            const dy = h.y - b.ty
            const d = Math.hypot(dx, dy)
            if (d < DIVE_RADIUS + PLAYER_R * 0.5 && this.canBeHit(h)) {
              this.stunHero(h)
              const nx = d > 1 ? dx / d : 1
              const ny = d > 1 ? dy / d : 0
              h.vx = nx * DIVE_KNOCKBACK
              h.vy = ny * DIVE_KNOCKBACK
              ev.hits.push({ id, cause: 'dive', x: h.x, y: h.y })
            }
          }
          this.setState('rest', REST_TIME)
          ev.restStart = true
        }
        break
      }
      case 'rest': {
        if (b.t >= b.dur) this.setState('takeoff', TAKEOFF_TIME)
        break
      }
      case 'takeoff': {
        if (b.t >= b.dur) {
          this.pickWaypoint()
          this.setState('hover', HOVER_MIN + this.random() * (HOVER_MAX - HOVER_MIN))
        }
        break
      }
      case 'defeated':
        break
    }

    // 毒針
    const keep: Needle[] = []
    for (const n of this.needles) {
      n.x += n.vx * dt
      n.y += n.vy * dt
      if (n.x < FIELD.left - 60 || n.x > FIELD.right + 60 || n.y < FIELD.top - 60 || n.y > FIELD.bottom + 60) continue
      let hit = false
      for (const id of this.ids) {
        const h = this.heroes.get(id)!
        if (!this.canBeHit(h)) continue
        if (physics.circlesOverlap(n.x, n.y, NEEDLE_R, h.x, h.y, PLAYER_R * 0.85)) {
          this.stunHero(h)
          ev.hits.push({ id, cause: 'needle', x: h.x, y: h.y })
          hit = true
          break
        }
      }
      if (!hit) keep.push(n)
    }
    this.needles = keep
    return ev
  }

  /** 0..1：俯衝落下的高度（1 = 盤旋高度、0 = 地面） */
  altitude(): number {
    const b = this.boss
    switch (b.state) {
      case 'hover':
        return 1
      case 'warn':
        return 1 + 0.3 * Math.min(1, b.t / b.dur)
      case 'dive':
        return 1.3 * (1 - Math.min(1, b.t / b.dur))
      case 'rest':
      case 'defeated':
        return 0
      case 'takeoff':
        return Math.min(1, b.t / b.dur)
    }
  }

  scoreOf(id: string): number {
    const h = this.heroes.get(id)!
    return h.stomps * STOMP_POINTS + survivalBonus(h.hits) + (this.defeatedAt !== null ? this.victoryBonus : 0)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.ids) out[id] = this.scoreOf(id)
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.ids) {
      const h = this.heroes.get(id)!
      const parts = [`🦶 踩踏 ${h.stomps}`, `💫 被擊中 ${h.hits}`]
      if (this.defeatedAt !== null) parts.push('🏆 擊敗魔王')
      out[id] = parts.join(' · ')
    }
    return out
  }
}
