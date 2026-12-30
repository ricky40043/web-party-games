import { physics, type GameResult } from '@/sdk'

export const ARENA_LEFT = 70
export const ARENA_RIGHT = 1850
export const ARENA_TOP = 150
export const FLOOR_Y = 985

export const PLAYER_RADIUS = 34
export const GRAVITY = 2100
export const MAX_FALL_SPEED = 1150
export const MOVE_ACCEL_GROUND = 3600
export const MOVE_ACCEL_AIR = 2500
export const MAX_MOVE_SPEED = 540
export const FRICTION_GROUND = 9.5
export const FRICTION_AIR = 2.6
export const JUMP_SPEED = 960
export const STOMP_BOUNCE_SPEED = 990

export const STICK_JUMP_THRESHOLD = 0.7
export const STICK_DROP_THRESHOLD = -0.75
export const JUMP_BUFFER_SEC = 0.12
export const COYOTE_TIME_SEC = 0.1
export const DROP_THROUGH_SEC = 0.18

export const STOMP_BASE_POINTS = 25
export const STOMP_COMBO_BONUS = 15
export const STUN_DURATION = 1.0
export const INVULN_DURATION = 1.6

export interface Platform {
  id: string
  x: number
  y: number
  w: number
  h: number
  tier: 'floor' | 'mid' | 'high'
  oneWay: boolean
}

export const PLATFORMS: readonly Platform[] = [
  // 寬敞底層地板
  { id: 'floor', x: ARENA_LEFT, y: FLOOR_Y, w: ARENA_RIGHT - ARENA_LEFT, h: 95, tier: 'floor', oneWay: false },
  // 3 座中層跳台（左、中、右）
  { id: 'mid-left', x: 170, y: 805, w: 360, h: 26, tier: 'mid', oneWay: true },
  { id: 'mid-center', x: 770, y: 785, w: 380, h: 26, tier: 'mid', oneWay: true },
  { id: 'mid-right', x: 1390, y: 805, w: 360, h: 26, tier: 'mid', oneWay: true },
  // 1 座高空跳台
  { id: 'high-center', x: 710, y: 610, w: 500, h: 28, tier: 'high', oneWay: true },
]

export interface FighterState {
  id: string
  x: number
  y: number
  prevY: number
  vx: number
  vy: number
  r: number
  facing: 1 | -1
  onGround: boolean
  groundPlatformId: string | null
  coyoteTimer: number
  jumpBufferTimer: number
  dropThroughTimer: number
  stickJumpLatch: boolean
  stunTimer: number
  invulnTimer: number
  squashAmount: number // 0..1，被踩變扁的視覺量
  score: number
  stomps: number
  stompedCount: number
  airCombo: number
  maxCombo: number
  airStompedIds: Set<string>
  walkPhase: number
  disconnected: boolean
}

export type StompEvent =
  | { type: 'jump'; playerId: string; x: number; y: number }
  | {
      type: 'stomp'
      attackerId: string
      victimId: string
      x: number
      y: number
      points: number
      isCombo: boolean
      comboCount: number
    }
  | { type: 'land'; playerId: string; x: number; y: number }

export class StompBattleLogic {
  readonly fighters: FighterState[]
  private readonly fighterMap = new Map<string, FighterState>()
  readonly sticks = new physics.StickState()
  readonly platforms: readonly Platform[] = PLATFORMS
  elapsed = 0
  ended = false

  constructor(
    playerIds: string[],
    readonly duration: number,
    readonly stompPoints = STOMP_BASE_POINTS,
  ) {
    const n = Math.max(1, playerIds.length)
    const span = ARENA_RIGHT - ARENA_LEFT - 240
    const startX = ARENA_LEFT + 120

    this.fighters = playerIds.map((id, i) => {
      const x = n === 1 ? (ARENA_LEFT + ARENA_RIGHT) / 2 : startX + ((i + 0.5) / n) * span
      const y = FLOOR_Y - PLAYER_RADIUS
      const f: FighterState = {
        id,
        x,
        y,
        prevY: y,
        vx: 0,
        vy: 0,
        r: PLAYER_RADIUS,
        facing: i < n / 2 ? 1 : -1,
        onGround: true,
        groundPlatformId: 'floor',
        coyoteTimer: COYOTE_TIME_SEC,
        jumpBufferTimer: 0,
        dropThroughTimer: 0,
        stickJumpLatch: false,
        stunTimer: 0,
        invulnTimer: 0,
        squashAmount: 0,
        score: 0,
        stomps: 0,
        stompedCount: 0,
        airCombo: 0,
        maxCombo: 0,
        airStompedIds: new Set<string>(),
        walkPhase: 0,
        disconnected: false,
      }
      this.fighterMap.set(id, f)
      return f
    })
  }

  getFighter(id: string): FighterState | undefined {
    return this.fighterMap.get(id)
  }

  setAxis(playerId: string, x: number, y: number) {
    const f = this.fighterMap.get(playerId)
    if (!f || this.ended) return
    this.sticks.set(playerId, x, y)
    const s = this.sticks.get(playerId)

    // 搖桿 y > 0.7 輔助躍起（需先回落或落地後再次觸發，或在地面時觸發）
    if (s.y > STICK_JUMP_THRESHOLD) {
      if (!f.stickJumpLatch) {
        f.jumpBufferTimer = JUMP_BUFFER_SEC
        f.stickJumpLatch = true
      }
    } else if (s.y < STICK_JUMP_THRESHOLD * 0.6) {
      f.stickJumpLatch = false
    }

    // 搖桿大幅向下時可從單向跳台快速下穿
    if (s.y < STICK_DROP_THRESHOLD && f.onGround && f.groundPlatformId && f.groundPlatformId !== 'floor') {
      f.dropThroughTimer = DROP_THROUGH_SEC
      f.onGround = false
      f.groundPlatformId = null
      f.coyoteTimer = 0
      f.y += 4
    }
  }

  pressJump(playerId: string) {
    const f = this.fighterMap.get(playerId)
    if (!f || this.ended) return
    f.jumpBufferTimer = JUMP_BUFFER_SEC
  }

  setDisconnected(playerId: string) {
    this.sticks.clear(playerId)
    const f = this.fighterMap.get(playerId)
    if (!f) return
    f.disconnected = true
    f.jumpBufferTimer = 0
    f.stickJumpLatch = false
  }

  setReconnected(playerId: string) {
    const f = this.fighterMap.get(playerId)
    if (!f) return
    f.disconnected = false
  }

  step(dt: number): StompEvent[] {
    if (this.ended || dt <= 0) return []

    const clampedDt = Math.min(dt, 0.05)
    this.elapsed += clampedDt
    const events: StompEvent[] = []

    // 1. 更新計時器、移動、跳躍與跳台碰撞
    for (const f of this.fighters) {
      f.prevY = f.y

      if (f.stunTimer > 0) f.stunTimer = Math.max(0, f.stunTimer - clampedDt)
      if (f.invulnTimer > 0) f.invulnTimer = Math.max(0, f.invulnTimer - clampedDt)
      if (f.jumpBufferTimer > 0) f.jumpBufferTimer = Math.max(0, f.jumpBufferTimer - clampedDt)
      if (f.dropThroughTimer > 0) f.dropThroughTimer = Math.max(0, f.dropThroughTimer - clampedDt)

      // 變扁視覺量：暈眩期間維持扁平，解除後平滑回彈
      const targetSquash = f.stunTimer > 0 ? 1 : 0
      f.squashAmount += (targetSquash - f.squashAmount) * Math.min(1, clampedDt * 14)

      if (f.onGround) {
        f.coyoteTimer = COYOTE_TIME_SEC
      } else if (f.coyoteTimer > 0) {
        f.coyoteTimer = Math.max(0, f.coyoteTimer - clampedDt)
      }

      const stick = f.disconnected ? { x: 0, y: 0 } : this.sticks.get(f.id)
      const canControl = f.stunTimer <= 0 && !f.disconnected

      // 若玩家在地面持續向上推搖桿，允許連續起跳
      if (canControl && f.onGround && stick.y > STICK_JUMP_THRESHOLD) {
        f.jumpBufferTimer = JUMP_BUFFER_SEC
      }

      // 水平加速度與阻力
      if (canControl) {
        const accel = f.onGround ? MOVE_ACCEL_GROUND : MOVE_ACCEL_AIR
        f.vx += stick.x * accel * clampedDt
        if (Math.abs(stick.x) > 0.12) {
          f.facing = stick.x > 0 ? 1 : -1
        }
      }

      const friction = f.onGround ? FRICTION_GROUND : FRICTION_AIR
      f.vx *= Math.exp(-friction * clampedDt)
      if (Math.abs(f.vx) < 4) f.vx = 0
      if (Math.abs(f.vx) > MAX_MOVE_SPEED) {
        f.vx = Math.sign(f.vx) * MAX_MOVE_SPEED
      }

      // 跳躍觸發
      if (canControl && f.jumpBufferTimer > 0 && (f.onGround || f.coyoteTimer > 0)) {
        f.vy = -JUMP_SPEED
        f.onGround = false
        f.groundPlatformId = null
        f.coyoteTimer = 0
        f.jumpBufferTimer = 0
        events.push({ type: 'jump', playerId: f.id, x: f.x, y: f.y + f.r })
      }

      // 重力
      f.vy = Math.min(MAX_FALL_SPEED, f.vy + GRAVITY * clampedDt)

      // 積分位置
      f.x += f.vx * clampedDt
      f.y += f.vy * clampedDt

      // 左右邊界與天花板限制
      if (f.x - f.r < ARENA_LEFT) {
        f.x = ARENA_LEFT + f.r
        if (f.vx < 0) f.vx = 0
      } else if (f.x + f.r > ARENA_RIGHT) {
        f.x = ARENA_RIGHT - f.r
        if (f.vx > 0) f.vx = 0
      }
      if (f.y - f.r < ARENA_TOP) {
        f.y = ARENA_TOP + f.r
        if (f.vy < 0) f.vy = 0
      }

      // 跳台與地板落地判定
      const wasOnGround = f.onGround
      f.onGround = false
      f.groundPlatformId = null

      const prevBottom = f.prevY + f.r
      const curBottom = f.y + f.r

      if (f.vy >= 0) {
        let landedPlatform: Platform | null = null
        for (const plat of this.platforms) {
          if (plat.oneWay && f.dropThroughTimer > 0) continue
          // 水平範圍重疊（允許腳尖略探出邊緣一點點）
          const withinX = f.x + f.r * 0.55 > plat.x && f.x - f.r * 0.55 < plat.x + plat.w
          if (!withinX) continue

          if (!plat.oneWay) {
            if (curBottom >= plat.y) {
              if (!landedPlatform || plat.y < landedPlatform.y) {
                landedPlatform = plat
              }
            }
          } else {
            // 單向跳台：上一幀腳底在表面上方（含些許容差），本幀穿過或到達表面
            if (prevBottom <= plat.y + 8 && curBottom >= plat.y) {
              if (!landedPlatform || plat.y < landedPlatform.y) {
                landedPlatform = plat
              }
            }
          }
        }

        if (landedPlatform) {
          f.y = landedPlatform.y - f.r
          f.vy = 0
          f.onGround = true
          f.groundPlatformId = landedPlatform.id
          // 落地重置空中連踩紀錄
          f.airCombo = 0
          f.airStompedIds.clear()
          if (!wasOnGround) {
            events.push({ type: 'land', playerId: f.id, x: f.x, y: landedPlatform.y })
          }
        }
      }

      // 走路動畫相位
      if (f.onGround && Math.abs(f.vx) > 25) {
        f.walkPhase += (Math.abs(f.vx) / 140) * clampedDt * Math.PI * 2
      }
    }

    // 2. 踩頭判定（優先於側面推開）
    this.resolveStomps(events)

    // 3. 一般側面碰撞輕推（避免角色彼此完全疊住）
    this.resolveSideBumps()

    // 4. 時間結束檢查
    if (this.elapsed >= this.duration) {
      this.ended = true
    }

    return events
  }

  private resolveStomps(events: StompEvent[]) {
    // 讓位置較高（y 較小）且下落較快的玩家先判定，確保兩人重疊時上方者勝出
    const attackers = [...this.fighters].sort((a, b) => a.y - b.y || b.vy - a.vy)

    for (const a of attackers) {
      if (a.vy <= 0 || a.stunTimer > 0) continue

      const aPrevBottom = a.prevY + a.r
      const aBottom = a.y + a.r

      for (const v of this.fighters) {
        if (v.id === a.id) continue
        if (v.invulnTimer > 0) continue

        const dx = Math.abs(a.x - v.x)
        if (dx >= (a.r + v.r) * 0.92) continue

        const vTop = v.y - v.r
        // 腳底落在受害者頭頂上方區域，且確實是從上方落下來
        const reachedHead = aBottom >= vTop - 6 && aBottom <= v.y + v.r * 0.45
        const cameFromAbove = aPrevBottom <= v.y + 6 || a.y < v.y - v.r * 0.35

        if (reachedHead && cameFromAbove) {
          const isNewVictimInAir = !a.airStompedIds.has(v.id)
          const isCombo = a.airCombo >= 1 && isNewVictimInAir
          const points = this.stompPoints + (isCombo ? STOMP_COMBO_BONUS : 0)

          a.score += points
          a.stomps += 1
          if (isNewVictimInAir) {
            a.airStompedIds.add(v.id)
            a.airCombo += 1
            if (a.airCombo > a.maxCombo) {
              a.maxCombo = a.airCombo
            }
          }

          // 踩人者高高彈起
          a.y = Math.min(a.y, vTop - a.r + 2)
          a.vy = -STOMP_BOUNCE_SPEED
          a.onGround = false
          a.groundPlatformId = null
          a.coyoteTimer = 0

          // 被踩者變扁暈眩 1.0 秒 + 無敵保護 1.6 秒
          v.stunTimer = STUN_DURATION
          v.invulnTimer = INVULN_DURATION
          v.squashAmount = 1
          v.stompedCount += 1
          v.vx *= 0.25
          if (v.vy < 0) v.vy = 0

          events.push({
            type: 'stomp',
            attackerId: a.id,
            victimId: v.id,
            x: (a.x + v.x) / 2,
            y: vTop,
            points,
            isCombo,
            comboCount: a.airCombo,
          })

          // 同一幀踩中一人後已反彈上升，跳出內層迴圈
          break
        }
      }
    }
  }

  private resolveSideBumps() {
    for (let i = 0; i < this.fighters.length; i++) {
      for (let j = i + 1; j < this.fighters.length; j++) {
        const a = this.fighters[i]
        const b = this.fighters[j]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const dist = Math.hypot(dx, dy)
        const minDist = (a.r + b.r) * 0.88
        if (dist >= minDist) continue

        // 只做溫和水平推開，避免干擾跳躍高度與上方踩頭手感
        if (Math.abs(dy) > (a.r + b.r) * 0.72) continue

        const dir = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx)
        const push = (minDist - dist) * 0.5
        a.x = Math.max(ARENA_LEFT + a.r, Math.min(ARENA_RIGHT - a.r, a.x - dir * push))
        b.x = Math.max(ARENA_LEFT + b.r, Math.min(ARENA_RIGHT - b.r, b.x + dir * push))

        const relVx = b.vx - a.vx
        if (relVx * dir < 0) {
          const impulse = -relVx * 0.35
          a.vx -= dir * impulse
          b.vx += dir * impulse
        }
      }
    }
  }

  getResult(): GameResult | null {
    if (!this.ended) return null
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    for (const f of this.fighters) {
      scores[f.id] = f.score
      const comboPart = f.maxCombo >= 2 ? ` · 最高 ${f.maxCombo} 連踩` : ''
      details[f.id] = `踩頭 ${f.stomps} 次${comboPart} · ${f.score} 分`
    }
    return { scores, details }
  }
}
