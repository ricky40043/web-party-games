import { physics } from '@/sdk'

/** 跑道幾何常數（1920×1080 畫布座標） */
export const CX = 960
export const CY = 570
export const STRAIGHT_HALF = 430
export const LX = CX - STRAIGHT_HALF // 530
export const RX = CX + STRAIGHT_HALF // 1390
export const TRACK_R = 295
export const TRACK_HALF_W = 112 // 總柏油路寬 224px
export const GRASS_BAND = 58
export const INNER_WALL_R = TRACK_R - TRACK_HALF_W - GRASS_BAND // 125
export const OUTER_WALL_R = TRACK_R + TRACK_HALF_W + GRASS_BAND // 465

export const L_STRAIGHT = STRAIGHT_HALF * 2 // 860
export const L_ARC = Math.PI * TRACK_R
export const PERIMETER = 2 * L_STRAIGHT + 2 * L_ARC

export const KART_R = 22
export const TOTAL_LAPS = 3

/** 速度與操控參數 */
export const BASE_SPEED = 375
export const MAX_SPEED = 515
export const BRAKE_SPEED = 165
export const BOOST_BONUS = 205
export const BOOST_DURATION = 1.25
export const BOOST_RETRIGGER_CD = 0.35
export const GRASS_SPEED_MULT = 0.56
export const TURN_RATE = 2.85
export const BRAKE_TURN_BONUS = 0.55

export interface BoostPad {
  id: number
  /** 中心線進度 0..1 */
  s: number
  /** 相對中心線法向偏移（正=往外、負=往內） */
  offset: number
  x: number
  y: number
  /** 加速帶朝向弧度（沿賽道順時針切線） */
  angle: number
  /** 碰撞觸發半徑 */
  radius: number
}

export interface TrackProjection {
  /** 賽道中心線上的投影點 */
  px: number
  py: number
  /** 中心線往外的單位法向量 */
  nx: number
  ny: number
  /** 沿順時針方向的單位切向量 */
  tx: number
  ty: number
  /** 與中軸線段的距離 */
  dist: number
  /** 與中心線的有號距離（正=往外、負=往內） */
  signedDist: number
  /** 順時針弧長進度 [0, 1) */
  progress: number
  /** 是否在柏油路面上 */
  onTrack: boolean
  /** 是否在草地減速區 */
  onGrass: boolean
}

export interface KartState extends physics.Body {
  id: string
  /** 車頭朝向弧度（0 朝右，順時針為正） */
  heading: number
  /** 當前標量速率 */
  speed: number
  /** 剩餘加速帶時間（秒） */
  boostTimer: number
  /** 加速帶重觸發冷卻（秒） */
  boostCd: number
  /** 是否踩在草地 */
  onGrass: boolean
  /** 是否逆向 */
  wrongWay: boolean
  /** 已完成圈數（0..TOTAL_LAPS） */
  laps: number
  /** 檢查點階段 0..3（防逆向作弊） */
  checkpoint: number
  /** 前一幀的賽道原始進度 0..1 */
  prevProgress: number
  /** 經過檢查點校準後的當前圈進度 [0, 1) */
  lapProgress: number
  /** 完賽時間（秒），未完賽為 null */
  finishedAt: number | null
  /** 完賽名次（1-based），未完賽為 null */
  finishRank: number | null
  /** 玩家當前的輸入 */
  tiltX: number
  tiltY: number
  controlMode?: 'tilt' | 'joystick'
}

export interface BumpEvent {
  a: string
  b: string
  x: number
  y: number
  impact: number
}

export interface BoostEvent {
  playerId: string
  padId: number
  x: number
  y: number
}

export interface LapEvent {
  playerId: string
  lap: number
}

export interface FinishEvent {
  playerId: string
  time: number
  rank: number
}

export interface StepEvents {
  bumps: BumpEvent[]
  boosts: BoostEvent[]
  laps: LapEvent[]
  finishes: FinishEvent[]
}

/** 依順時針進度 s ∈ [0, 1) 與法向偏移 offset 求畫布座標與切線角 */
export function sampleTrack(s: number, offset = 0): { x: number; y: number; angle: number; nx: number; ny: number } {
  const norm = ((s % 1) + 1) % 1
  const arc = norm * PERIMETER
  const r = TRACK_R + offset

  if (arc <= STRAIGHT_HALF) {
    // 上方直道後半（從 CX 到 RX）
    return { x: CX + arc, y: CY - r, angle: 0, nx: 0, ny: -1 }
  }
  if (arc <= STRAIGHT_HALF + L_ARC) {
    // 右半圓（-π/2 到 +π/2）
    const theta = -Math.PI / 2 + (arc - STRAIGHT_HALF) / TRACK_R
    const nx = Math.cos(theta)
    const ny = Math.sin(theta)
    return { x: RX + nx * r, y: CY + ny * r, angle: theta + Math.PI / 2, nx, ny }
  }
  if (arc <= STRAIGHT_HALF + L_ARC + L_STRAIGHT) {
    // 下方直道（從 RX 到 LX）
    const d = arc - (STRAIGHT_HALF + L_ARC)
    return { x: RX - d, y: CY + r, angle: Math.PI, nx: 0, ny: 1 }
  }
  if (arc <= STRAIGHT_HALF + 2 * L_ARC + L_STRAIGHT) {
    // 左半圓（+π/2 到 3π/2）
    const theta = Math.PI / 2 + (arc - (STRAIGHT_HALF + L_ARC + L_STRAIGHT)) / TRACK_R
    const nx = Math.cos(theta)
    const ny = Math.sin(theta)
    return { x: LX + nx * r, y: CY + ny * r, angle: theta + Math.PI / 2, nx, ny }
  }
  // 上方直道前半（從 LX 到 CX）
  const rem = PERIMETER - arc
  return { x: CX - rem, y: CY - r, angle: 0, nx: 0, ny: -1 }
}

/** 將畫布上任意點投影到跑道中心線 */
export function projectToTrack(x: number, y: number): TrackProjection {
  const ax = Math.max(LX, Math.min(RX, x))
  const dx = x - ax
  const dy = y - CY
  const dist = Math.hypot(dx, dy)
  const nx = dist > 1e-6 ? dx / dist : 0
  const ny = dist > 1e-6 ? dy / dist : -1
  const tx = -ny
  const ty = nx
  const signedDist = dist - TRACK_R

  let arcLen: number
  if (x > RX) {
    const theta = Math.atan2(y - CY, x - RX)
    arcLen = STRAIGHT_HALF + (theta + Math.PI / 2) * TRACK_R
  } else if (x < LX) {
    const raw = Math.atan2(y - CY, x - LX)
    const theta = raw < 0 ? raw + Math.PI * 2 : raw
    arcLen = STRAIGHT_HALF + L_ARC + L_STRAIGHT + (theta - Math.PI / 2) * TRACK_R
  } else if (y <= CY) {
    arcLen = x >= CX ? x - CX : PERIMETER - (CX - x)
  } else {
    arcLen = STRAIGHT_HALF + L_ARC + (RX - x)
  }

  const progress = (((arcLen % PERIMETER) + PERIMETER) % PERIMETER) / PERIMETER
  const absDist = Math.abs(signedDist)
  return {
    px: ax + nx * TRACK_R,
    py: CY + ny * TRACK_R,
    nx,
    ny,
    tx,
    ty,
    dist,
    signedDist,
    progress,
    onTrack: absDist <= TRACK_HALF_W,
    onGrass: absDist > TRACK_HALF_W,
  }
}

/** 固定配置的 4 條金色加速帶 */
export function createBoostPads(): BoostPad[] {
  const specs: Array<{ s: number; offset: number }> = [
    { s: 0.085, offset: 0 },
    { s: 0.34, offset: -28 },
    { s: 0.56, offset: 26 },
    { s: 0.84, offset: -24 },
  ]
  return specs.map((sp, id) => {
    const p = sampleTrack(sp.s, sp.offset)
    return {
      id,
      s: sp.s,
      offset: sp.offset,
      x: p.x,
      y: p.y,
      angle: p.angle,
      radius: 42,
    }
  })
}

/** 計算經檢查點校準後的誠實當前圈進度 [0, 1) */
export function computeCalibratedProgress(checkpoint: number, rawProgress: number): number {
  if (checkpoint === 0) {
    // 還沒過第一個檢查點：若位於起跑線後方（>0.5）一律視為 0
    if (rawProgress > 0.5) return 0
    return Math.min(rawProgress, 0.3)
  }
  if (checkpoint === 1) {
    if (rawProgress < 0.15) return 0.15
    if (rawProgress > 0.65) return 0.25
    return Math.min(rawProgress, 0.55)
  }
  if (checkpoint === 2) {
    if (rawProgress < 0.4) return 0.4
    if (rawProgress > 0.9) return 0.5
    return Math.min(rawProgress, 0.8)
  }
  // checkpoint === 3
  if (rawProgress < 0.65) return 0.65
  return Math.min(rawProgress, 0.995)
}

export class KartDashLogic {
  readonly karts = new Map<string, KartState>()
  readonly order: string[]
  readonly boostPads: BoostPad[]
  private finishCount = 0
  private ended = false

  constructor(
    playerIds: string[],
    public readonly duration = 60,
    public readonly random: () => number = Math.random,
    readonly lapCount = TOTAL_LAPS,
  ) {
    this.order = [...playerIds]
    this.boostPads = createBoostPads()
    this.spawnGrid(playerIds)
  }

  /** 依 F1 交錯起跑格排列在起跑線後方 */
  private spawnGrid(ids: string[]) {
    const startY = CY - TRACK_R
    ids.forEach((id, i) => {
      const row = Math.floor(i / 2)
      const col = i % 2
      const x = CX - 48 - row * 64 - col * 24
      const y = startY + (col === 0 ? -42 : 42)
      const proj = projectToTrack(x, y)
      this.karts.set(id, {
        id,
        x,
        y,
        vx: 0,
        vy: 0,
        r: KART_R,
        m: 1,
        heading: 0,
        speed: 0,
        boostTimer: 0,
        boostCd: 0,
        onGrass: false,
        wrongWay: false,
        laps: 0,
        checkpoint: 0,
        prevProgress: proj.progress,
        lapProgress: 0,
        finishedAt: null,
        finishRank: null,
        tiltX: 0,
        tiltY: 0,
      })
    })
  }

  setTilt(playerId: string, x: number, y: number) {
    const k = this.karts.get(playerId)
    if (!k) return
    const nx = Number(x) || 0
    const ny = Number(y) || 0
    k.controlMode = 'tilt'
    k.tiltX = Math.max(-1, Math.min(1, nx))
    k.tiltY = Math.max(-1, Math.min(1, ny))
  }

  /** 圓形搖桿／方向鍵「指哪開哪」絕對方向控制：x 右為正、y 上為正 */
  setJoystick(playerId: string, x: number, y: number) {
    const k = this.karts.get(playerId)
    if (!k) return
    const nx = Number(x) || 0
    const ny = Number(y) || 0
    k.controlMode = 'joystick'
    k.tiltX = Math.max(-1, Math.min(1, nx))
    k.tiltY = Math.max(-1, Math.min(1, ny))
  }

  clearInput(playerId: string) {
    const k = this.karts.get(playerId)
    if (!k) return
    k.tiltX = 0
    k.tiltY = 0
  }

  step(dt: number, now: number): StepEvents {
    const events: StepEvents = { bumps: [], boosts: [], laps: [], finishes: [] }
    if (this.ended || dt <= 0) return events

    const activeBodies: KartState[] = []

    for (const id of this.order) {
      const k = this.karts.get(id)!

      if (k.finishedAt !== null) {
        // 已完賽的小車平順減速滑行，不擋路
        const decay = Math.exp(-3.5 * dt)
        k.vx *= decay
        k.vy *= decay
        k.speed = Math.hypot(k.vx, k.vy)
        physics.integrate(k, dt)
        this.constrainToWalls(k)
        continue
      }

      if (k.boostTimer > 0) k.boostTimer = Math.max(0, k.boostTimer - dt)
      if (k.boostCd > 0) k.boostCd = Math.max(0, k.boostCd - dt)

      // 先判斷當前路面狀況
      const curProj = projectToTrack(k.x, k.y)
      k.onGrass = curProj.onGrass

      // 轉向與目標速度
      let targetSpeed: number
      if (k.controlMode === 'joystick') {
        const mag = Math.min(1, Math.hypot(k.tiltX, k.tiltY))
        if (mag > 0.12) {
          // 螢幕絕對方向導引：搖桿 y 上為正對應賽道座標 y 負方向
          const desiredHeading = Math.atan2(-k.tiltY, k.tiltX)
          let diff = desiredHeading - k.heading
          while (diff > Math.PI) diff -= Math.PI * 2
          while (diff < -Math.PI) diff += Math.PI * 2
          const maxTurn = TURN_RATE * 2.25 * (k.onGrass ? 0.88 : 1) * dt
          k.heading += Math.max(-maxTurn, Math.min(maxTurn, diff))
          // 直線推滿達極速，大急彎微收油門讓過彎更穩不飛出草地
          const turnSlowdown = Math.min(0.28, (Math.abs(diff) / Math.PI) * 0.35)
          targetSpeed = (BASE_SPEED + (MAX_SPEED - BASE_SPEED) * mag) * (1 - turnSlowdown)
        } else {
          // 放開搖桿：保持目前方向平順巡航
          targetSpeed = BASE_SPEED * 0.85
        }
      } else {
        // 轉向：煞車過彎時轉向略微更靈活
        const brakeFactor = k.tiltY < 0 ? -k.tiltY : 0
        const turnRate = (TURN_RATE + brakeFactor * BRAKE_TURN_BONUS) * (k.onGrass ? 0.85 : 1)
        k.heading += k.tiltX * turnRate * dt

        // 目標速度：基礎巡航 + 前傾加速 / 後傾煞車
        if (k.tiltY >= 0) {
          targetSpeed = BASE_SPEED + (MAX_SPEED - BASE_SPEED) * k.tiltY
        } else {
          targetSpeed = BASE_SPEED + (BASE_SPEED - BRAKE_SPEED) * k.tiltY
        }
      }

      if (k.boostTimer > 0) {
        targetSpeed += BOOST_BONUS
      } else if (k.onGrass) {
        targetSpeed *= GRASS_SPEED_MULT
      }

      // 朝車頭方向平滑加速並保留少許過彎側滑與碰撞慣性
      const fx = Math.cos(k.heading)
      const fy = Math.sin(k.heading)
      const desiredVx = fx * targetSpeed
      const desiredVy = fy * targetSpeed
      const grip = k.onGrass ? 4.5 : 7.5
      const blend = 1 - Math.exp(-grip * dt)
      k.vx += (desiredVx - k.vx) * blend
      k.vy += (desiredVy - k.vy) * blend
      k.speed = Math.hypot(k.vx, k.vy)

      physics.integrate(k, dt)
      this.constrainToWalls(k)
      activeBodies.push(k)
    }

    // 未完賽小車之間輕微擦撞
    if (activeBodies.length >= 2) {
      physics.collideAll(activeBodies, 0.55, (ia, ib, impact) => {
        const a = activeBodies[ia]
        const b = activeBodies[ib]
        this.constrainToWalls(a)
        this.constrainToWalls(b)
        if (impact > 45) {
          events.bumps.push({
            a: a.id,
            b: b.id,
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
            impact,
          })
        }
      })
    }

    // 更新加速帶、檢查點、圈數與完賽判定
    for (const k of activeBodies) {
      // 金色加速帶判定
      if (k.boostCd <= 0) {
        for (const pad of this.boostPads) {
          if (physics.circlesOverlap(k.x, k.y, k.r, pad.x, pad.y, pad.radius)) {
            k.boostTimer = BOOST_DURATION
            k.boostCd = BOOST_RETRIGGER_CD
            // 立刻給予沿車頭的推力
            const boostSp = Math.max(k.speed, MAX_SPEED + BOOST_BONUS * 0.8)
            k.vx = Math.cos(k.heading) * boostSp
            k.vy = Math.sin(k.heading) * boostSp
            k.speed = boostSp
            events.boosts.push({ playerId: k.id, padId: pad.id, x: pad.x, y: pad.y })
            break
          }
        }
      }

      const proj = projectToTrack(k.x, k.y)
      k.onGrass = proj.onGrass
      const dot = Math.cos(k.heading) * proj.tx + Math.sin(k.heading) * proj.ty
      k.wrongWay = dot < -0.35

      const p = proj.progress
      const prev = k.prevProgress

      // 依序通過 3 個賽道檢查點（防止逆向刷圈）
      if (k.checkpoint === 0 && p >= 0.2 && p <= 0.45) {
        k.checkpoint = 1
      } else if (k.checkpoint === 1 && p >= 0.45 && p <= 0.7) {
        k.checkpoint = 2
      } else if (k.checkpoint === 2 && p >= 0.7 && p <= 0.95) {
        k.checkpoint = 3
      } else if (k.checkpoint === 3 && prev > 0.75 && p < 0.25) {
        // 順向衝過起跑線！完成一圈
        k.laps += 1
        k.checkpoint = 0
        events.laps.push({ playerId: k.id, lap: k.laps })

        if (k.laps >= this.lapCount) {
          k.finishedAt = now
          this.finishCount += 1
          k.finishRank = this.finishCount
          k.lapProgress = 1
          events.finishes.push({ playerId: k.id, time: now, rank: k.finishRank })
        }
      }

      k.prevProgress = p
      if (k.finishedAt === null) {
        k.lapProgress = computeCalibratedProgress(k.checkpoint, p)
      }
    }

    if (this.isOver(now)) {
      this.ended = true
    }

    return events
  }

  /** 將小車限制在內外紅白護欄之間 */
  private constrainToWalls(k: KartState) {
    const ax = Math.max(LX, Math.min(RX, k.x))
    const dx = k.x - ax
    const dy = k.y - CY
    const dist = Math.hypot(dx, dy)
    const nx = dist > 1e-6 ? dx / dist : 0
    const ny = dist > 1e-6 ? dy / dist : -1

    const maxDist = OUTER_WALL_R - k.r
    const minDist = INNER_WALL_R + k.r

    if (dist > maxDist) {
      k.x = ax + nx * maxDist
      k.y = CY + ny * maxDist
      const vn = k.vx * nx + k.vy * ny
      if (vn > 0) {
        k.vx -= 1.35 * vn * nx
        k.vy -= 1.35 * vn * ny
        k.vx *= 0.85
        k.vy *= 0.85
      }
    } else if (dist < minDist) {
      k.x = ax + nx * minDist
      k.y = CY + ny * minDist
      const vn = k.vx * nx + k.vy * ny
      if (vn < 0) {
        k.vx -= 1.35 * vn * nx
        k.vy -= 1.35 * vn * ny
        k.vx *= 0.85
        k.vy *= 0.85
      }
    }
  }

  allFinished(): boolean {
    if (this.order.length === 0) return false
    for (const id of this.order) {
      if (this.karts.get(id)!.finishedAt === null) return false
    }
    return true
  }

  finishedCount(): number {
    let n = 0
    for (const id of this.order) {
      if (this.karts.get(id)!.finishedAt !== null) n++
    }
    return n
  }

  isOver(now: number): boolean {
    return now >= this.duration || this.allFinished()
  }

  /** 依即時名次排序（已完賽看名次，未完賽看總進度） */
  rankings(): KartState[] {
    return this.order
      .map((id) => this.karts.get(id)!)
      .sort((a, b) => {
        if (a.finishedAt !== null && b.finishedAt !== null) {
          return a.finishedAt - b.finishedAt
        }
        if (a.finishedAt !== null) return -1
        if (b.finishedAt !== null) return 1
        return b.laps + b.lapProgress - (a.laps + a.lapProgress)
      })
  }

  /**
   * 計分規則：
   * - 完賽（3 圈）：3000 + Math.round(剩餘秒數 * 20)
   * - 未完賽：Math.round(已完成圈數 * 1000 + 當前圈進度比例 * 950)
   */
  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.order) {
      const k = this.karts.get(id)!
      if (k.finishedAt !== null) {
        const remaining = Math.max(0, this.duration - k.finishedAt)
        out[id] = 3000 + Math.round(remaining * 20)
      } else {
        out[id] = Math.round(k.laps * 1000 + k.lapProgress * 950)
      }
    }
    return out
  }

  /** 計分以 0.05 秒為一格；顯示的完賽時間也用同一格，並列的人才不會寫著不同秒數 */
  shownFinish(finishedAt: number) {
    return this.duration - Math.round(Math.max(0, this.duration - finishedAt) * 20) / 20
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.order) {
      const k = this.karts.get(id)!
      if (k.finishedAt !== null) {
        out[id] = `🏁 ${this.lapCount} 圈（${this.shownFinish(k.finishedAt).toFixed(2)}s）`
      } else {
        out[id] = `第 ${k.laps}/${this.lapCount} 圈（${(k.lapProgress * 100).toFixed(1)}%）`
      }
    }
    return out
  }
}
