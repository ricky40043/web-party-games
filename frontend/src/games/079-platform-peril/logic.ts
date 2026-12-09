import { physics } from '@/sdk'

export const ARENA_LEFT = 70
export const ARENA_RIGHT = 1850
export const ARENA_TOP = 115
export const ARENA_BOTTOM = 930
export const ARENA_CX = 960
export const ARENA_CY = 522

export const PLAYER_RADIUS = 28
export const PLAYER_ACCEL = 2600
export const PLAYER_MAX_SPEED = 460
export const PLAYER_AIR_MAX_SPEED = 510
export const PLAYER_FRICTION = 6.2
export const PLAYER_AIR_FRICTION = 2.8

export const JUMP_DURATION = 0.55
export const JUMP_COOLDOWN = 0.7
export const WARNING_DURATION = 1.8
export const GONE_DURATION = 3.0
export const CENTER_SAFE_TIME = 6.0
export const SURVIVOR_BONUS = 10
export const FOOT_MARGIN = 10
export const MAX_UNSTABLE_PLATFORMS = 4

export type PlatformState = 'solid' | 'warning' | 'gone'

export interface Platform {
  id: number
  isCenter: boolean
  x: number
  y: number
  w: number
  h: number
  vx: number
  vy: number
  baseX: number
  baseY: number
  ampX: number
  ampY: number
  freqX: number
  freqY: number
  phaseX: number
  phaseY: number
  colorTop: string
  colorSide: string
  state: PlatformState
  stateTimer: number
  goneAt: number | null
  reappearedAt: number | null
}

export interface PlayerState {
  id: string
  body: physics.Body
  alive: boolean
  eliminatedAt: number | null
  jumpTimer: number
  jumpCooldown: number
  standingPlatformId: number | null
  facingAngle: number
}

export interface CollisionEvent {
  x: number
  y: number
  impact: number
}

export interface StepEvents {
  warned: number[]
  vanished: number[]
  reappeared: number[]
  landed: string[]
  eliminated: string[]
  collisions: CollisionEvent[]
  justFinished: boolean
}

interface PlatformBlueprint {
  isCenter: boolean
  baseX: number
  baseY: number
  w: number
  h: number
  ampX: number
  ampY: number
  freqX: number
  freqY: number
  phaseX: number
  phaseY: number
  colorTop: string
  colorSide: string
  initialWait: number
}

const PLATFORM_BLUEPRINTS: PlatformBlueprint[] = [
  // P0: 中央主平台（初期安全起跳）
  {
    isCenter: true,
    baseX: ARENA_CX,
    baseY: ARENA_CY,
    w: 320,
    h: 220,
    ampX: 85,
    ampY: 42,
    freqX: 0.42,
    freqY: 0.55,
    phaseX: 0,
    phaseY: 0,
    colorTop: '#fff3b0',
    colorSide: '#d4a72c',
    initialWait: CENTER_SAFE_TIME + 3.5,
  },
  // P1: 上方水平滑動平台
  {
    isCenter: false,
    baseX: ARENA_CX,
    baseY: 238,
    w: 260,
    h: 150,
    ampX: 235,
    ampY: 20,
    freqX: 0.62,
    freqY: 1.0,
    phaseX: 0.3,
    phaseY: 0,
    colorTop: '#74d3ff',
    colorSide: '#2b8cc4',
    initialWait: 2.6,
  },
  // P2: 下方水平滑動平台
  {
    isCenter: false,
    baseX: ARENA_CX,
    baseY: 806,
    w: 260,
    h: 150,
    ampX: 235,
    ampY: 20,
    freqX: 0.62,
    freqY: 1.0,
    phaseX: Math.PI + 0.3,
    phaseY: Math.PI,
    colorTop: '#6ee7b7',
    colorSide: '#1f9d74',
    initialWait: 5.2,
  },
  // P3: 左側垂直滑動平台
  {
    isCenter: false,
    baseX: 350,
    baseY: ARENA_CY,
    w: 220,
    h: 180,
    ampX: 48,
    ampY: 180,
    freqX: 0.85,
    freqY: 0.58,
    phaseX: 0,
    phaseY: 0.4,
    colorTop: '#ff9ebb',
    colorSide: '#c94c76',
    initialWait: 3.8,
  },
  // P4: 右側垂直滑動平台
  {
    isCenter: false,
    baseX: 1570,
    baseY: ARENA_CY,
    w: 220,
    h: 180,
    ampX: 48,
    ampY: 180,
    freqX: 0.85,
    freqY: 0.58,
    phaseX: Math.PI,
    phaseY: Math.PI + 0.4,
    colorTop: '#c4b5fd',
    colorSide: '#7c5fd6',
    initialWait: 6.4,
  },
  // P5: 左上橢圓軌道平台
  {
    isCenter: false,
    baseX: 545,
    baseY: 286,
    w: 235,
    h: 155,
    ampX: 145,
    ampY: 64,
    freqX: 0.68,
    freqY: 0.68,
    phaseX: 0.6,
    phaseY: 0.6 + Math.PI / 2,
    colorTop: '#fdba74',
    colorSide: '#c96f28',
    initialWait: 7.5,
  },
  // P6: 右上橢圓軌道平台
  {
    isCenter: false,
    baseX: 1375,
    baseY: 286,
    w: 235,
    h: 155,
    ampX: 145,
    ampY: 64,
    freqX: 0.68,
    freqY: 0.68,
    phaseX: 2.2,
    phaseY: 2.2 - Math.PI / 2,
    colorTop: '#fde047',
    colorSide: '#bfa119',
    initialWait: 4.5,
  },
  // P7: 左下橢圓軌道平台
  {
    isCenter: false,
    baseX: 545,
    baseY: 758,
    w: 235,
    h: 155,
    ampX: 145,
    ampY: 64,
    freqX: 0.68,
    freqY: 0.68,
    phaseX: 3.7,
    phaseY: 3.7 - Math.PI / 2,
    colorTop: '#a3e635',
    colorSide: '#5f9416',
    initialWait: 8.6,
  },
  // P8: 右下橢圓軌道平台
  {
    isCenter: false,
    baseX: 1375,
    baseY: 758,
    w: 235,
    h: 155,
    ampX: 145,
    ampY: 64,
    freqX: 0.68,
    freqY: 0.68,
    phaseX: 5.1,
    phaseY: 5.1 + Math.PI / 2,
    colorTop: '#fca5a5',
    colorSide: '#c94a4a',
    initialWait: 9.4,
  },
]

function roundTenth(v: number): number {
  return Math.round(v * 10) / 10
}

export class PlatformPerilLogic {
  readonly players: PlayerState[]
  readonly platforms: Platform[]
  readonly stick = new physics.StickState()
  readonly duration: number
  private readonly rng: () => number
  finished = false
  finishedAt = 0

  constructor(playerIds: string[], duration = 50, rng: () => number = Math.random, readonly unstablePlatforms = MAX_UNSTABLE_PLATFORMS) {
    this.duration = duration
    this.rng = rng

    this.platforms = PLATFORM_BLUEPRINTS.map((bp, id) => {
      const x = bp.isCenter ? bp.baseX : bp.baseX + Math.sin(bp.phaseX) * bp.ampX
      const y = bp.isCenter ? bp.baseY : bp.baseY + Math.sin(bp.phaseY) * bp.ampY
      return {
        id,
        isCenter: bp.isCenter,
        x,
        y,
        w: bp.w,
        h: bp.h,
        vx: 0,
        vy: 0,
        baseX: bp.baseX,
        baseY: bp.baseY,
        ampX: bp.ampX,
        ampY: bp.ampY,
        freqX: bp.freqX,
        freqY: bp.freqY,
        phaseX: bp.phaseX,
        phaseY: bp.phaseY,
        colorTop: bp.colorTop,
        colorSide: bp.colorSide,
        state: 'solid',
        stateTimer: bp.initialWait,
        goneAt: null,
        reappearedAt: null,
      }
    })

    const n = playerIds.length
    const spawnRadius = n <= 1 ? 0 : n <= 2 ? 56 : n <= 4 ? 68 : 76
    const spawns = physics.spawnRing(Math.max(1, n), ARENA_CX, ARENA_CY, spawnRadius)
    this.players = playerIds.map((id, i) => ({
      id,
      body: {
        x: spawns[i].x,
        y: spawns[i].y,
        vx: 0,
        vy: 0,
        r: PLAYER_RADIUS,
        m: 1,
      },
      alive: true,
      eliminatedAt: null,
      jumpTimer: 0,
      jumpCooldown: 0,
      standingPlatformId: 0,
      facingAngle: 0,
    }))
  }

  setInput(playerId: string, x: number, y: number) {
    this.stick.set(playerId, x, y)
  }

  clearInput(playerId: string) {
    this.stick.clear(playerId)
  }

  /** 觸發跳躍；成功回傳 true，冷卻中、已在空中、已淘汰或遊戲已結束回傳 false */
  triggerJump(playerId: string): boolean {
    if (this.finished) return false
    const ps = this.players.find((p) => p.id === playerId)
    if (!ps || !ps.alive) return false
    if (ps.jumpTimer > 0 || ps.jumpCooldown > 0) return false
    ps.jumpTimer = JUMP_DURATION
    ps.jumpCooldown = JUMP_COOLDOWN
    ps.standingPlatformId = null
    return true
  }

  /** 跳躍高度比例（0=地面，1=最高點） */
  jumpHeight(ps: PlayerState): number {
    if (ps.jumpTimer <= 0) return 0
    const progress = 1 - ps.jumpTimer / JUMP_DURATION
    return Math.sin(Math.max(0, Math.min(1, progress)) * Math.PI)
  }

  /** 隨時間遞增的平台速度倍率（1.0x → 1.9x） */
  speedMultiplier(now: number): number {
    const t = Math.max(0, Math.min(1, now / Math.max(1, this.duration)))
    return 1 + 0.9 * t
  }

  aliveCount(): number {
    let c = 0
    for (const p of this.players) if (p.alive) c++
    return c
  }

  solidPlatformCount(): number {
    let c = 0
    for (const pl of this.platforms) if (pl.state !== 'gone') c++
    return c
  }

  /** 尋找某座標腳下可站立的實體平台（非 gone）；若多座重疊，取中心最近的一座 */
  findStandingPlatform(x: number, y: number): Platform | null {
    let best: Platform | null = null
    let bestDistSq = Infinity
    for (const pl of this.platforms) {
      if (pl.state === 'gone') continue
      const halfW = pl.w / 2 + FOOT_MARGIN
      const halfH = pl.h / 2 + FOOT_MARGIN
      if (Math.abs(x - pl.x) <= halfW && Math.abs(y - pl.y) <= halfH) {
        const dx = x - pl.x
        const dy = y - pl.y
        const d2 = dx * dx + dy * dy
        if (d2 < bestDistSq) {
          bestDistSq = d2
          best = pl
        }
      }
    }
    return best
  }

  private unstableCount(): number {
    let c = 0
    for (const pl of this.platforms) {
      if (pl.state === 'warning' || pl.state === 'gone') c++
    }
    return c
  }

  step(dt: number, now: number): StepEvents {
    const events: StepEvents = {
      warned: [],
      vanished: [],
      reappeared: [],
      landed: [],
      eliminated: [],
      collisions: [],
      justFinished: false,
    }
    if (this.finished) return events

    const safeDt = Math.max(0, Math.min(dt, 0.05))
    const speedMul = this.speedMultiplier(now)

    // 1. 更新所有浮空平台的位置與閃爍/消失狀態
    for (const pl of this.platforms) {
      const oldX = pl.x
      const oldY = pl.y
      const canMove = !pl.isCenter || now >= CENTER_SAFE_TIME
      if (canMove && safeDt > 0) {
        pl.phaseX += pl.freqX * speedMul * safeDt
        pl.phaseY += pl.freqY * speedMul * safeDt
        pl.x = pl.baseX + Math.sin(pl.phaseX) * pl.ampX
        pl.y = pl.baseY + Math.sin(pl.phaseY) * pl.ampY
        pl.vx = (pl.x - oldX) / safeDt
        pl.vy = (pl.y - oldY) / safeDt
      } else {
        pl.vx = 0
        pl.vy = 0
      }

      // 狀態機：solid -> warning (1.8s) -> gone (3.0s) -> solid
      pl.stateTimer -= safeDt
      if (pl.state === 'solid') {
        if (pl.stateTimer <= 0) {
          if (pl.isCenter && now < CENTER_SAFE_TIME) {
            pl.stateTimer = CENTER_SAFE_TIME - now + 1.5
          } else if (this.unstableCount() >= this.unstablePlatforms) {
            // 確保場上永遠留有足夠的實體平台可落腳
            pl.stateTimer = 0.8 + this.rng() * 0.8
          } else {
            pl.state = 'warning'
            pl.stateTimer = WARNING_DURATION
            events.warned.push(pl.id)
          }
        }
      } else if (pl.state === 'warning') {
        if (pl.stateTimer <= 0) {
          pl.state = 'gone'
          pl.stateTimer = GONE_DURATION
          pl.goneAt = now
          events.vanished.push(pl.id)
        }
      } else if (pl.state === 'gone') {
        if (pl.stateTimer <= 0) {
          pl.state = 'solid'
          const progress = Math.max(0, Math.min(1, now / Math.max(1, this.duration)))
          const minWait = pl.isCenter ? 6.0 - progress * 1.5 : 4.6 - progress * 1.4
          const span = pl.isCenter ? 3.5 : 4.2
          pl.stateTimer = minWait + this.rng() * span
          pl.reappearedAt = now
          events.reappeared.push(pl.id)
        }
      }
    }

    // 2. 更新存活玩家移動、跳躍計時與平台帶動
    const groundedPlayers: PlayerState[] = []
    for (const ps of this.players) {
      if (!ps.alive) continue

      const wasJumping = ps.jumpTimer > 0
      if (ps.jumpCooldown > 0) {
        ps.jumpCooldown = Math.max(0, ps.jumpCooldown - safeDt)
      }
      if (ps.jumpTimer > 0) {
        ps.jumpTimer = Math.max(0, ps.jumpTimer - safeDt)
      }
      const isJumping = ps.jumpTimer > 0

      // 若原本站在某座移動平台上且仍未跳躍，先跟隨該平台位移
      if (!isJumping && ps.standingPlatformId !== null) {
        const plat = this.platforms[ps.standingPlatformId]
        if (plat && plat.state !== 'gone') {
          ps.body.x += plat.vx * safeDt
          ps.body.y += plat.vy * safeDt
        }
      }

      const input = this.stick.get(ps.id)
      const maxSpd = isJumping ? PLAYER_AIR_MAX_SPEED : PLAYER_MAX_SPEED
      const friction = isJumping ? PLAYER_AIR_FRICTION : PLAYER_FRICTION
      physics.steer(ps.body, input.x, input.y, safeDt, PLAYER_ACCEL, maxSpd, friction)
      physics.integrate(ps.body, safeDt)

      // 限制在畫布安全可視區域內（避免飛出螢幕）
      physics.keepInRect(ps.body, ARENA_LEFT, ARENA_TOP, ARENA_RIGHT, ARENA_BOTTOM, 0.25)

      if (Math.hypot(ps.body.vx, ps.body.vy) > 25) {
        ps.facingAngle = Math.atan2(ps.body.vy, ps.body.vx)
      }

      if (wasJumping && !isJumping) {
        events.landed.push(ps.id)
      }
      if (!isJumping) {
        groundedPlayers.push(ps)
      }
    }

    // 3. 地面存活玩家兩兩互撞推擠（空中玩家不與地面玩家碰撞）
    if (groundedPlayers.length > 1) {
      const bodies = groundedPlayers.map((p) => p.body)
      physics.collideAll(bodies, 0.75, (i, j, impact) => {
        const a = groundedPlayers[i].body
        const b = groundedPlayers[j].body
        events.collisions.push({
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          impact,
        })
      })
    }

    // 4. 判定是否墜入雲海（不在跳躍中且腳下沒有任何實體平台）
    for (const ps of this.players) {
      if (!ps.alive) continue
      if (ps.jumpTimer > 0) {
        ps.standingPlatformId = null
        continue
      }
      const plat = this.findStandingPlatform(ps.body.x, ps.body.y)
      if (plat) {
        ps.standingPlatformId = plat.id
      } else {
        ps.alive = false
        ps.eliminatedAt = Math.min(now, this.duration)
        ps.standingPlatformId = null
        this.stick.clear(ps.id)
        events.eliminated.push(ps.id)
      }
    }

    // 5. 檢查結束條件：時間到，或多人局只剩 <= 1 人存活，或單人局陣亡
    const alive = this.aliveCount()
    const multiplayerOver = this.players.length > 1 && alive <= 1
    const soloOver = this.players.length <= 1 && alive === 0
    if (now >= this.duration || multiplayerOver || soloOver) {
      this.finished = true
      this.finishedAt = Math.min(now, this.duration)
      events.justFinished = true
    }

    return events
  }

  survivedSeconds(ps: PlayerState, now: number): number {
    const refTime = this.finished ? this.finishedAt : now
    const raw = ps.alive ? refTime : (ps.eliminatedAt ?? refTime)
    return roundTenth(Math.max(0, Math.min(this.duration, raw)))
  }

  private earnsSurvivorBonus(ps: PlayerState): boolean {
    if (!this.finished || !ps.alive) return false
    const reachedEnd = this.finishedAt >= this.duration - 1e-6
    const lastStanding = this.players.length > 1 && this.aliveCount() === 1
    return reachedEnd || lastStanding
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const ps of this.players) {
      const base = this.survivedSeconds(ps, this.finishedAt)
      const bonus = this.earnsSurvivorBonus(ps) ? SURVIVOR_BONUS : 0
      out[ps.id] = roundTenth(base + bonus)
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const ps of this.players) {
      const sec = this.survivedSeconds(ps, this.finishedAt).toFixed(1)
      if (this.earnsSurvivorBonus(ps)) {
        out[ps.id] = `倖存 ${sec} 秒（+${SURVIVOR_BONUS}）`
      } else {
        out[ps.id] = `存活 ${sec} 秒`
      }
    }
    return out
  }
}
