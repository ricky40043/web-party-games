import { physics, type GameResult } from '@/sdk'

type Body = physics.Body

export const ARENA_CX = 960
export const ARENA_CY = 575
export const ARENA_R = 450
export const TOWER_R = 72
export const PLAYER_R = 30
export const SPAWN_R = 290

export const ARM_HALF_WIDTH = 12
export const ARM_WARMUP = 1.2
export const SECOND_ARM_WARN = 22
export const SECOND_ARM_TIME = 25

export const JUMP_DURATION = 0.55
export const JUMP_COOLDOWN = 0.85

export const SURVIVOR_BONUS = 10

export const BASE_ARM1_SPEED = 0.85
export const ARM1_ACCEL = 0.032
export const BASE_ARM2_SPEED = 0.65
export const ARM2_ACCEL = 0.025

export interface SpinPlayer {
  id: string
  body: Body
  alive: boolean
  eliminatedAt: number | null
  /** 剩餘滯空時間（秒），> 0 代表在空中可越過橫臂 */
  jumpLeft: number
  /** 距離下次可跳躍的冷卻時間（秒） */
  jumpCooldown: number
  /** 跳躍過橫臂次數（純趣味統計/特效用） */
  dodges: number
  /** 淘汰時的飛出動畫速度 */
  knockVx: number
  knockVy: number
}

export interface SpinArm {
  id: 1 | 2
  angle: number
  /** +1 順時針（Canvas 座標角度增加），-1 逆時針 */
  dir: 1 | -1
  speed: number
  /** 是否已通電造成淘汰 */
  active: boolean
  /** 是否在預警階段（尚未通電，顯示虛線與箭頭） */
  warning: boolean
}

export interface StepEvent {
  type: 'eliminated' | 'dodged' | 'arm2-warn' | 'arm2-active' | 'arm1-active'
  playerId?: string
  armId?: 1 | 2
  x?: number
  y?: number
}

export function roundTenth(v: number): number {
  return Math.round(v * 10) / 10
}

/** 計算點 (px, py) 到線段 (ax, ay)-(bx, by) 的最短距離 */
export function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax
  const vy = by - ay
  const lenSq = vx * vx + vy * vy
  if (lenSq < 1e-9) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq))
  const nx = ax + vx * t
  const ny = ay + vy * t
  return Math.hypot(px - nx, py - ny)
}

/** 將角度差正規化到 (-PI, PI] */
export function normalizeAngleDiff(diff: number): number {
  let d = diff % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d <= -Math.PI) d += Math.PI * 2
  return d
}

export class SpinDodgeLogic {
  readonly players: SpinPlayer[]
  readonly arms: SpinArm[]
  readonly duration: number
  readonly stick = new physics.StickState()

  now = 0
  ended = false
  endTime = 0

  private arm1Notified = false
  private arm2WarnNotified = false
  private arm2ActiveNotified = false
  /** 記錄某玩家在本次跳躍中已經閃過哪幾根臂，避免同一跳重複觸發 dodged 事件 */
  private dodgedThisJump = new Map<string, Set<number>>()

  constructor(playerIds: string[], duration = 60, rng: () => number = Math.random, readonly armSpeed = BASE_ARM1_SPEED) {
    this.duration = duration
    const spawns = physics.spawnRing(playerIds.length, ARENA_CX, ARENA_CY, SPAWN_R)
    this.players = playerIds.map((id, i) => ({
      id,
      body: { x: spawns[i].x, y: spawns[i].y, vx: 0, vy: 0, r: PLAYER_R, m: 1 },
      alive: true,
      eliminatedAt: null,
      jumpLeft: 0,
      jumpCooldown: 0,
      dodges: 0,
      knockVx: 0,
      knockVy: 0,
    }))

    const dir1: 1 | -1 = rng() < 0.5 ? 1 : -1
    // 起始角度避開正上方第一個出生點（-PI/2），選在正下方或斜角讓開局公平
    const startAngle1 = Math.PI / 2 + (rng() - 0.5) * 0.4
    this.arms = [
      {
        id: 1,
        angle: startAngle1,
        dir: dir1,
        speed: this.armSpeed,
        active: false,
        warning: true,
      },
      {
        id: 2,
        angle: startAngle1 + Math.PI,
        dir: dir1 === 1 ? -1 : 1,
        speed: BASE_ARM2_SPEED,
        active: false,
        warning: false,
      },
    ]
  }

  getPlayer(id: string): SpinPlayer | undefined {
    return this.players.find((p) => p.id === id)
  }

  aliveCount(): number {
    let c = 0
    for (const p of this.players) if (p.alive) c++
    return c
  }

  setStick(id: string, x: number, y: number) {
    this.stick.set(id, x, y)
  }

  clearStick(id: string) {
    this.stick.clear(id)
  }

  /** 嘗試跳躍；成功回傳 true */
  tryJump(id: string): boolean {
    if (this.ended) return false
    const p = this.getPlayer(id)
    if (!p || !p.alive) return false
    if (p.jumpLeft > 0 || p.jumpCooldown > 0) return false
    p.jumpLeft = JUMP_DURATION
    p.jumpCooldown = JUMP_COOLDOWN
    this.dodgedThisJump.set(id, new Set())
    return true
  }

  /** 推進一個模擬步長（dt 秒） */
  step(dt: number): StepEvent[] {
    const events: StepEvent[] = []
    if (this.ended || dt <= 0) return events

    const clampedDt = Math.min(dt, 0.05)
    this.now += clampedDt

    // 1. 更新橫臂狀態與旋轉
    const arm1 = this.arms[0]
    const arm2 = this.arms[1]

    arm1.speed = this.armSpeed + this.now * ARM1_ACCEL
    if (this.now >= ARM_WARMUP) {
      if (!this.arm1Notified) {
        this.arm1Notified = true
        events.push({ type: 'arm1-active', armId: 1 })
      }
      arm1.active = true
      arm1.warning = false
      arm1.angle += arm1.dir * arm1.speed * clampedDt
    } else {
      arm1.active = false
      arm1.warning = true
      // 預熱期間微幅轉動提示方向
      arm1.angle += arm1.dir * arm1.speed * 0.25 * clampedDt
    }

    if (this.now >= SECOND_ARM_TIME) {
      if (!this.arm2ActiveNotified) {
        this.arm2ActiveNotified = true
        events.push({ type: 'arm2-active', armId: 2 })
      }
      arm2.active = true
      arm2.warning = false
      arm2.speed = BASE_ARM2_SPEED + (this.now - SECOND_ARM_TIME) * ARM2_ACCEL
      arm2.angle += arm2.dir * arm2.speed * clampedDt
    } else if (this.now >= SECOND_ARM_WARN) {
      if (!this.arm2WarnNotified) {
        this.arm2WarnNotified = true
        arm2.angle = arm1.angle + Math.PI
        events.push({ type: 'arm2-warn', armId: 2 })
      }
      arm2.active = false
      arm2.warning = true
      // 預警階段緩慢對準並提示反向旋轉方向
      arm2.angle += arm2.dir * BASE_ARM2_SPEED * 0.2 * clampedDt
    } else {
      arm2.active = false
      arm2.warning = false
    }

    // 2. 更新玩家跳躍計時與移動物理
    const groundedBodies: Body[] = []
    for (const p of this.players) {
      if (!p.alive) continue
      if (p.jumpLeft > 0) {
        p.jumpLeft = Math.max(0, p.jumpLeft - clampedDt)
        if (p.jumpLeft === 0) {
          this.dodgedThisJump.delete(p.id)
        }
      }
      if (p.jumpCooldown > 0) {
        p.jumpCooldown = Math.max(0, p.jumpCooldown - clampedDt)
      }

      const s = this.stick.get(p.id)
      physics.steer(p.body, s.x, s.y, clampedDt, 2400, 440, 6.5)
      physics.integrate(p.body, clampedDt)
      this.constrainToArena(p.body)

      if (p.jumpLeft <= 0) {
        groundedBodies.push(p.body)
      }
    }

    // 3. 地面玩家互撞（跳起來的人可以越過別人）
    if (groundedBodies.length > 1) {
      physics.collideAll(groundedBodies, 0.65)
      for (const b of groundedBodies) {
        this.constrainToArena(b)
      }
    }

    // 4. 檢查橫臂與玩家的碰撞（或跳躍閃避）
    const hitThreshold = PLAYER_R * 0.78 + ARM_HALF_WIDTH
    for (const arm of this.arms) {
      if (!arm.active) continue
      const cos = Math.cos(arm.angle)
      const sin = Math.sin(arm.angle)
      const ax = ARENA_CX + cos * TOWER_R
      const ay = ARENA_CY + sin * TOWER_R
      const bx = ARENA_CX + cos * (ARENA_R - 8)
      const by = ARENA_CY + sin * (ARENA_R - 8)

      for (const p of this.players) {
        if (!p.alive) continue
        const dist = pointToSegmentDist(p.body.x, p.body.y, ax, ay, bx, by)
        if (dist < hitThreshold) {
          if (p.jumpLeft > 0) {
            // 跳躍中越過橫臂！
            let set = this.dodgedThisJump.get(p.id)
            if (!set) {
              set = new Set()
              this.dodgedThisJump.set(p.id, set)
            }
            if (!set.has(arm.id)) {
              set.add(arm.id)
              p.dodges++
              events.push({ type: 'dodged', playerId: p.id, armId: arm.id, x: p.body.x, y: p.body.y })
            }
          } else {
            // 沒跳起來被掃中 → 淘汰！
            p.alive = false
            p.eliminatedAt = Math.min(this.now, this.duration)
            // 計算沿橫臂切線方向的擊飛向量
            const tangentX = -sin * arm.dir
            const tangentY = cos * arm.dir
            p.knockVx = tangentX * 650 + cos * 220
            p.knockVy = tangentY * 650 + sin * 220
            events.push({ type: 'eliminated', playerId: p.id, armId: arm.id, x: p.body.x, y: p.body.y })
          }
        }
      }
    }

    // 5. 檢查結束條件
    const alive = this.aliveCount()
    const minSurvivorsToContinue = this.players.length >= 2 ? 2 : 1
    if (alive < minSurvivorsToContinue || this.now >= this.duration) {
      this.ended = true
      this.endTime = Math.min(this.now, this.duration)
    }

    return events
  }

  private constrainToArena(b: Body) {
    const dx = b.x - ARENA_CX
    const dy = b.y - ARENA_CY
    const dist = Math.hypot(dx, dy)
    const maxR = ARENA_R - b.r
    const minR = TOWER_R + b.r

    if (dist > maxR && dist > 1e-6) {
      const nx = dx / dist
      const ny = dy / dist
      b.x = ARENA_CX + nx * maxR
      b.y = ARENA_CY + ny * maxR
      const radial = b.vx * nx + b.vy * ny
      if (radial > 0) {
        b.vx -= 1.4 * radial * nx
        b.vy -= 1.4 * radial * ny
      }
    } else if (dist < minR) {
      const nx = dist > 1e-6 ? dx / dist : 1
      const ny = dist > 1e-6 ? dy / dist : 0
      b.x = ARENA_CX + nx * minR
      b.y = ARENA_CY + ny * minR
      const radial = b.vx * nx + b.vy * ny
      if (radial < 0) {
        b.vx -= 1.4 * radial * nx
        b.vy -= 1.4 * radial * ny
      }
    }
  }

  getResult(): GameResult | null {
    if (!this.ended) return null
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}

    for (const p of this.players) {
      if (p.alive) {
        const survived = roundTenth(this.endTime)
        scores[p.id] = roundTenth(survived + SURVIVOR_BONUS)
        details[p.id] = `${survived.toFixed(1)} 秒 (+${SURVIVOR_BONUS} 倖存)`
      } else {
        const survived = roundTenth(p.eliminatedAt ?? 0)
        scores[p.id] = survived
        details[p.id] = `${survived.toFixed(1)} 秒`
      }
    }

    return { scores, details }
  }
}
