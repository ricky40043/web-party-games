/**
 * 104 相撲魔王：純邏輯模組（不碰 DOM）。
 * - 圓形土俵，全員合作把原創的巨大相撲力士「山嵐大關」推出圈外。
 * - 魔王質量大、會自己往土俵中央站穩（質量依人數縮放 = 魔王的「血量」）。
 * - 魔王體力隨時間下降（站穩力道 100% → 60%），越到後面越推得動。
 * - 魔王會蓄力衝撞：先預告方向 0.8 秒，再高速衝過去把玩家撞飛；衝完喘息 0.8 秒是反攻好時機。
 * - 玩家被推出圈外，2 秒後從出圈處的土俵邊緣重生（1 秒無敵）。
 * - 魔王中心出圈 = 勝利（1.5 秒後結束，全員 +150）。
 * - 個人分數 = 對魔王的累計碰撞衝量（換算成點數）− 出圈次數 × 20。
 */
import { physics } from '@/sdk'

export const CX = 960
export const CY = 600
export const RING_R = 420
export const PLAYER_R = 38
export const ACCEL = 2600
export const MAX_SPEED = 520
export const FRICTION = 6

export const BOSS_R = 100
export const BOSS_MASS_BASE = 1.5
export const BOSS_MASS_PER = 1.0
/** 魔王回到中央的加速度（距離越遠越用力） */
export const HOME_ACCEL = 1150
/** 魔王體力：時間越久越累，站穩的力道從 100% 降到 FATIGUE_MIN */
export const FATIGUE_MIN = 0.6
export const BOSS_FRICTION = 4
export const BOSS_MAX_SPEED = 380

export const IDLE_MIN = 2.6
export const IDLE_MAX = 4.0
export const WINDUP_TIME = 0.8
export const CHARGE_TIME = 0.55
export const CHARGE_SPEED = 950
export const CHARGE_KNOCK = 900
export const CHARGE_BRAKE_R = RING_R * 0.7
export const RECOVER_TIME = 0.8
export const DAZE_TIME = 0.6

export const RESPAWN_DELAY = 2
export const RESPAWN_INSET = 60
export const INVULN_TIME = 1

export const PLAYER_RESTITUTION = 0.6
export const BOSS_RESTITUTION = 0.25
/** 衝量換算成 1 點貢獻 */
export const PUSH_UNIT = 200
export const OUT_PENALTY = 20
export const WIN_BONUS = 150
export const END_DELAY = 1.5

export type BossState = 'idle' | 'windup' | 'charge' | 'recover' | 'out'

export interface SumoBoss extends physics.Body {
  state: BossState
  t: number
  dur: number
  dirX: number
  dirY: number
  targetId: string | null
}

export interface Wrestler extends physics.Body {
  id: string
  out: boolean
  respawn: number
  invuln: number
  daze: number
  /** 累計對魔王的碰撞衝量 */
  push: number
  outs: number
}

export interface StepEvents {
  bumps: { id: string; x: number; y: number; impulse: number }[]
  slams: { id: string; x: number; y: number }[]
  outs: { id: string; x: number; y: number }[]
  respawns: { id: string }[]
  windup: boolean
  charge: boolean
  win: boolean
}

export function bossMass(n: number) {
  return BOSS_MASS_BASE + BOSS_MASS_PER * Math.max(1, n)
}

export class SumoBossLogic {
  readonly wrestlers = new Map<string, Wrestler>()
  readonly stick = new physics.StickState()
  readonly boss: SumoBoss
  ended = false
  wonAt: number | null = null

  constructor(
    readonly ids: string[],
    readonly duration: number,
    private random: () => number = Math.random,
    readonly outPenalty = OUT_PENALTY,
  ) {
    const spots = physics.spawnRing(ids.length, CX, CY, RING_R * 0.72, Math.PI / 2)
    ids.forEach((id, i) => {
      this.wrestlers.set(id, {
        id,
        x: spots[i].x,
        y: spots[i].y,
        vx: 0,
        vy: 0,
        r: PLAYER_R,
        m: 1,
        out: false,
        respawn: 0,
        invuln: 0,
        daze: 0,
        push: 0,
        outs: 0,
      })
    })
    this.boss = {
      x: CX,
      y: CY,
      vx: 0,
      vy: 0,
      r: BOSS_R,
      m: bossMass(ids.length),
      state: 'idle',
      t: 0,
      dur: IDLE_MAX,
      dirX: 0,
      dirY: 1,
      targetId: null,
    }
  }

  setStick(id: string, x: number, y: number) {
    if (!this.wrestlers.has(id)) return
    this.stick.set(id, x, y)
  }

  clearInput(id: string) {
    this.stick.clear(id)
  }

  isOver(now: number) {
    return this.ended || now >= this.duration
  }

  /** 魔王體力（1 → FATIGUE_MIN），越到後面越推得動 */
  stamina(now: number) {
    const t = Math.min(1, Math.max(0, now / this.duration))
    return 1 - (1 - FATIGUE_MIN) * t
  }

  /** 魔王離中心的比例（1 = 圈邊） */
  danger() {
    return Math.min(1, Math.hypot(this.boss.x - CX, this.boss.y - CY) / RING_R)
  }

  private setState(s: BossState, dur: number) {
    this.boss.state = s
    this.boss.t = 0
    this.boss.dur = dur
  }

  step(dt: number, now: number): StepEvents {
    const ev: StepEvents = { bumps: [], slams: [], outs: [], respawns: [], windup: false, charge: false, win: false }
    if (this.ended) return ev
    if (now >= this.duration || (this.wonAt !== null && now >= this.wonAt + END_DELAY)) {
      this.ended = true
      return ev
    }
    if (dt <= 0) return ev
    dt = Math.min(dt, 0.05)
    const b = this.boss
    const bossOut = b.state === 'out'

    // 玩家移動
    const active: Wrestler[] = []
    for (const id of this.ids) {
      const w = this.wrestlers.get(id)!
      if (w.out) {
        w.respawn = Math.max(0, w.respawn - dt)
        if (w.respawn === 0) this.respawn(w, ev)
        continue
      }
      if (w.invuln > 0) w.invuln = Math.max(0, w.invuln - dt)
      if (w.daze > 0) w.daze = Math.max(0, w.daze - dt)
      const s = w.daze > 0 ? { x: 0, y: 0 } : this.stick.get(id)
      const sp = Math.hypot(w.vx, w.vy)
      // 被撞飛時保留高速再慢慢衰減
      physics.steer(w, s.x, s.y, dt, ACCEL, Math.max(MAX_SPEED, sp * Math.exp(-FRICTION * dt)), FRICTION)
      physics.integrate(w, dt)
      active.push(w)
    }

    // 魔王
    b.t += dt
    if (!bossOut) {
      const dx = CX - b.x
      const dy = CY - b.y
      const d = Math.hypot(dx, dy)
      const home = (k: number) => {
        if (d > 1) {
          const a = HOME_ACCEL * k * this.stamina(now) * (0.35 + 0.65 * (d / RING_R))
          b.vx += (dx / d) * a * dt
          b.vy += (dy / d) * a * dt
        }
        const f = Math.exp(-BOSS_FRICTION * dt)
        b.vx *= f
        b.vy *= f
        const sp = Math.hypot(b.vx, b.vy)
        if (sp > BOSS_MAX_SPEED) {
          b.vx = (b.vx / sp) * BOSS_MAX_SPEED
          b.vy = (b.vy / sp) * BOSS_MAX_SPEED
        }
      }
      switch (b.state) {
        case 'idle':
          home(1)
          if (b.t >= b.dur) {
            const targets = active.filter((w) => w.invuln <= 0)
            const pool = targets.length ? targets : active
            if (pool.length) {
              const t = pool[Math.floor(this.random() * pool.length) % pool.length]
              const tx = t.x - b.x
              const ty = t.y - b.y
              const tl = Math.hypot(tx, ty) || 1
              b.dirX = tx / tl
              b.dirY = ty / tl
              b.targetId = t.id
              this.setState('windup', WINDUP_TIME)
              ev.windup = true
            } else {
              b.t = 0
            }
          }
          break
        case 'windup':
          // 站穩蓄力：比平常更難推
          home(1.6)
          b.vx *= Math.exp(-6 * dt)
          b.vy *= Math.exp(-6 * dt)
          if (b.t >= b.dur) {
            this.setState('charge', CHARGE_TIME)
            b.vx = b.dirX * CHARGE_SPEED
            b.vy = b.dirY * CHARGE_SPEED
            ev.charge = true
          }
          break
        case 'charge': {
          const fromC = Math.hypot(b.x - CX, b.y - CY)
          const outward = ((b.x - CX) * b.dirX + (b.y - CY) * b.dirY) / (fromC || 1)
          if (b.t >= b.dur || (fromC > CHARGE_BRAKE_R && outward > 0)) {
            b.vx *= 0.15
            b.vy *= 0.15
            this.setState('recover', RECOVER_TIME)
          }
          break
        }
        case 'recover':
          home(0.45)
          if (b.t >= b.dur) this.setState('idle', IDLE_MIN + this.random() * (IDLE_MAX - IDLE_MIN))
          break
      }
      physics.integrate(b, dt)
    } else {
      // 出圈後滑行減速
      b.vx *= Math.exp(-3 * dt)
      b.vy *= Math.exp(-3 * dt)
      physics.integrate(b, dt)
    }

    // 玩家互撞
    physics.collideAll(active, PLAYER_RESTITUTION)

    // 玩家撞魔王
    if (!bossOut) {
      for (const w of active) {
        if (w.invuln > 0 && b.state !== 'charge') {
          // 重生無敵時穿過魔王（不互推）
          continue
        }
        const charging = b.state === 'charge'
        const r = physics.collide(w, b, BOSS_RESTITUTION)
        if (!r.hit) continue
        if (charging) {
          if (w.invuln > 0) continue
          const dx = w.x - b.x
          const dy = w.y - b.y
          const d = Math.hypot(dx, dy) || 1
          w.vx = (dx / d) * CHARGE_KNOCK + b.vx * 0.4
          w.vy = (dy / d) * CHARGE_KNOCK + b.vy * 0.4
          w.daze = DAZE_TIME
          w.invuln = 0.3
          ev.slams.push({ id: w.id, x: w.x, y: w.y })
        } else if (r.impact > 0) {
          const j = ((1 + BOSS_RESTITUTION) * r.impact) / (1 / (w.m ?? 1) + 1 / (b.m ?? 1))
          w.push += j
          ev.bumps.push({ id: w.id, x: (w.x + b.x) / 2, y: (w.y + b.y) / 2, impulse: j })
        }
      }
    }

    // 出圈判定
    for (const w of active) {
      if (Math.hypot(w.x - CX, w.y - CY) > RING_R) {
        w.out = true
        w.respawn = RESPAWN_DELAY
        w.outs++
        w.daze = 0
        ev.outs.push({ id: w.id, x: w.x, y: w.y })
      }
    }
    if (!bossOut && this.wonAt === null && Math.hypot(b.x - CX, b.y - CY) > RING_R) {
      this.setState('out', Infinity)
      this.wonAt = now
      ev.win = true
    }
    return ev
  }

  private respawn(w: Wrestler, ev: StepEvents) {
    let a = Math.atan2(w.y - CY, w.x - CX)
    // 出圈處被魔王擋住時換到對面
    const px = CX + Math.cos(a) * (RING_R - RESPAWN_INSET)
    const py = CY + Math.sin(a) * (RING_R - RESPAWN_INSET)
    if (Math.hypot(px - this.boss.x, py - this.boss.y) < BOSS_R + PLAYER_R + 10) a += Math.PI
    w.x = CX + Math.cos(a) * (RING_R - RESPAWN_INSET)
    w.y = CY + Math.sin(a) * (RING_R - RESPAWN_INSET)
    w.vx = 0
    w.vy = 0
    w.out = false
    w.respawn = 0
    w.invuln = INVULN_TIME
    ev.respawns.push({ id: w.id })
  }

  pushPoints(id: string) {
    return Math.round(this.wrestlers.get(id)!.push / PUSH_UNIT)
  }

  scoreOf(id: string) {
    const w = this.wrestlers.get(id)!
    return this.pushPoints(id) - w.outs * this.outPenalty + (this.wonAt !== null ? WIN_BONUS : 0)
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.ids) out[id] = this.scoreOf(id)
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.ids) {
      const w = this.wrestlers.get(id)!
      const parts = [`💪 推力 ${this.pushPoints(id)}`, `💫 出圈 ${w.outs}`]
      if (this.wonAt !== null) parts.push('🏆 推出魔王')
      out[id] = parts.join(' · ')
    }
    return out
  }
}
