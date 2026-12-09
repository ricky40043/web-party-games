import { physics } from '@/sdk'

/** 邏輯場地尺寸（寬高比約 1.39，適配 2～8 人 draw.grid） */
export const WORLD_W = 100
export const WORLD_H = 72

export const SHIP_R = 4.2
export const PAD_R = 9.5
export const DOCK_ZONE_R = 8.2 // 飛船中心需進入此半徑內才算穩穩停在對接坪上

/** 太空低阻力慣性與推進參數 */
export const THRUST_ACCEL = 58
export const DRAG = 0.72
export const MAX_SPEED = 56
export const SAFE_DOCK_SPEED = 14
export const DOCK_HOLD_TIME = 0.45

export const WALL_BOUNCE = 0.55
export const ASTEROID_BOUNCE = 0.65
export const PAD_FAST_BOUNCE = 0.62
export const FAST_BOUNCE_COOLDOWN = 0.28

export const STAGE_COUNT = 3
export const STAGE_CLEAR_POINTS = 100
export const REMAINING_SEC_BONUS = 10
export const MAX_PROGRESS_POINTS = 60

export const WIND_ACCEL = 8.5

export interface Vec2 {
  x: number
  y: number
}

export interface Asteroid {
  x: number
  y: number
  r: number
  /** 視覺用隨機旋轉種子與多邊形頂點偏移 */
  angle: number
  spin: number
  lobes: number[]
}

export interface StageConfig {
  index: number // 0, 1, 2
  name: string
  start: Vec2
  pad: Vec2
  startDist: number
  asteroids: Asteroid[]
  wind: Vec2
}

export interface ShipState {
  id: string
  stageIndex: number // 0, 1, 2；全通後為 3
  x: number
  y: number
  vx: number
  vy: number
  /** 飛船視覺朝向角度（弧度） */
  heading: number
  /** 推進器當前輸入（已限制在單位圓內，y 往上為正） */
  tx: number
  ty: number
  /** 在對接坪低速停留累積秒數 */
  dockTimer: number
  /** 高速彈開冷卻 */
  padBounceCooldown: number
  /** 全通時間（秒），未全通為 null */
  clearedAt: number | null
  /** 撞擊震動計時器（秒） */
  shakeTimer: number
  /** 提示浮動文字與倒數 */
  toast: string
  toastColor: string
  toastTimer: number
  /** 過關閃光倒數 */
  clearFlashTimer: number
}

export interface HitEvent {
  playerId: string
  x: number
  y: number
  kind: 'wall' | 'asteroid' | 'fast-pad'
  impact: number
}

export interface StageClearEvent {
  playerId: string
  stageIndex: number // 剛完成的關卡（0, 1, 2）
  allCleared: boolean
  clearedAt: number
}

export interface StepEvents {
  hits: HitEvent[]
  clears: StageClearEvent[]
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

function makeAsteroid(x: number, y: number, r: number, rng: () => number): Asteroid {
  const lobes: number[] = []
  const vertices = 9
  for (let i = 0; i < vertices; i++) {
    lobes.push(0.84 + rng() * 0.26)
  }
  return {
    x,
    y,
    r,
    angle: rng() * Math.PI * 2,
    spin: (rng() < 0.5 ? -1 : 1) * (0.25 + rng() * 0.35),
    lobes,
  }
}

/** 產生全員共用的 3 關難度遞增地形 */
export function generateStages(rng: () => number): StageConfig[] {
  const stages: StageConfig[] = []

  // 第 1 關：空曠練習（左到右或右到左隨機，無障礙無太陽風）
  {
    const flip = rng() < 0.5
    const sx = flip ? 78 + rng() * 8 : 14 + rng() * 8
    const sy = 20 + rng() * 32
    const px = flip ? 16 + rng() * 8 : 76 + rng() * 8
    const py = 18 + rng() * 36
    const start = { x: sx, y: sy }
    const pad = { x: px, y: py }
    stages.push({
      index: 0,
      name: '空曠練習',
      start,
      pad,
      startDist: Math.hypot(pad.x - start.x, pad.y - start.y),
      asteroids: [],
      wind: { x: 0, y: 0 },
    })
  }

  // 第 2 關：單顆小行星障礙（擋在航道中段附近，上下皆可繞道）
  {
    const flip = rng() < 0.5
    const startHigh = rng() < 0.5
    const sx = flip ? 80 + rng() * 6 : 14 + rng() * 6
    const sy = startHigh ? 16 + rng() * 12 : 44 + rng() * 12
    const px = flip ? 16 + rng() * 6 : 78 + rng() * 6
    const py = startHigh ? 44 + rng() * 12 : 16 + rng() * 12
    const start = { x: sx, y: sy }
    const pad = { x: px, y: py }
    const r = 8.8 + rng() * 1.6
    // 置於起點與對接坪中點附近，並確保距離上下邊界至少留出寬敞通道
    const mx = (sx + px) / 2 + (rng() - 0.5) * 8
    const my = clamp((sy + py) / 2 + (rng() - 0.5) * 10, r + 15, WORLD_H - r - 15)
    stages.push({
      index: 1,
      name: '小行星帶',
      start,
      pad,
      startDist: Math.hypot(pad.x - start.x, pad.y - start.y),
      asteroids: [makeAsteroid(mx, my, r, rng)],
      wind: { x: 0, y: 0 },
    })
  }

  // 第 3 關：雙小行星＋微弱太陽風
  {
    const flip = rng() < 0.5
    const sx = flip ? 82 + rng() * 5 : 13 + rng() * 5
    const sy = 26 + rng() * 20
    const px = flip ? 15 + rng() * 5 : 80 + rng() * 5
    const py = 24 + rng() * 24
    const start = { x: sx, y: sy }
    const pad = { x: px, y: py }

    const r1 = 7.6 + rng() * 1.4
    const r2 = 7.6 + rng() * 1.4
    // 一顆偏上、一顆偏下交錯，確保中間與兩側都能讓飛船通過
    const x1 = flip ? 60 + (rng() - 0.5) * 5 : 40 + (rng() - 0.5) * 5
    const y1 = 19 + rng() * 7
    const x2 = flip ? 39 + (rng() - 0.5) * 5 : 61 + (rng() - 0.5) * 5
    const y2 = WORLD_H - 19 - rng() * 7

    // 太陽風方向：偏垂直或斜向，既有體感又不會完全逆風卡關
    const baseAngle = (rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2) + (rng() - 0.5) * 1.1
    const wind = {
      x: Math.cos(baseAngle) * WIND_ACCEL,
      y: Math.sin(baseAngle) * WIND_ACCEL,
    }

    stages.push({
      index: 2,
      name: '太陽風暴',
      start,
      pad,
      startDist: Math.hypot(pad.x - start.x, pad.y - start.y),
      asteroids: [makeAsteroid(x1, y1, r1, rng), makeAsteroid(x2, y2, r2, rng)],
      wind,
    })
  }

  return stages
}

export class ShuttleDockLogic {
  readonly stages: StageConfig[]
  readonly ships = new Map<string, ShipState>()
  readonly stick = new physics.StickState()
  readonly playerIds: string[]
  readonly duration: number

  constructor(playerIds: string[], duration: number, rng: () => number, customStages?: StageConfig[], readonly stageCount = STAGE_COUNT) {
    this.playerIds = [...playerIds]
    this.duration = duration
    this.stages = customStages ?? generateStages(rng)

    const s0 = this.stages[0]
    const initHeading = Math.atan2(s0.pad.y - s0.start.y, s0.pad.x - s0.start.x)
    for (const id of playerIds) {
      this.ships.set(id, {
        id,
        stageIndex: 0,
        x: s0.start.x,
        y: s0.start.y,
        vx: 0,
        vy: 0,
        heading: initHeading,
        tx: 0,
        ty: 0,
        dockTimer: 0,
        padBounceCooldown: 0,
        clearedAt: null,
        shakeTimer: 0,
        toast: '',
        toastColor: '#ffffff',
        toastTimer: 0,
        clearFlashTimer: 0,
      })
    }
  }

  /** 設定玩家傾斜 / 搖桿輸入（y 往上為正） */
  setInput(playerId: string, x: number, y: number) {
    if (!this.ships.has(playerId)) return
    this.stick.set(playerId, x, y)
  }

  /** 玩家斷線：立即歸零推進輸入 */
  clearInput(playerId: string) {
    this.stick.clear(playerId)
    const ship = this.ships.get(playerId)
    if (ship) {
      ship.tx = 0
      ship.ty = 0
    }
  }

  /** 取得玩家目前所在關卡；全通者回傳最後一關 */
  currentStage(ship: ShipState): StageConfig {
    return this.stages[Math.min(ship.stageIndex, this.stages.length - 1)]
  }

  step(dt: number, now: number): StepEvents {
    const safeDt = clamp(dt, 0, 0.1)
    const events: StepEvents = { hits: [], clears: [] }

    // 旋轉小行星視覺角度
    for (const st of this.stages) {
      for (const a of st.asteroids) {
        a.angle += a.spin * safeDt
      }
    }

    for (const ship of this.ships.values()) {
      // 更新計時器
      if (ship.shakeTimer > 0) ship.shakeTimer = Math.max(0, ship.shakeTimer - safeDt)
      if (ship.toastTimer > 0) ship.toastTimer = Math.max(0, ship.toastTimer - safeDt)
      if (ship.clearFlashTimer > 0) ship.clearFlashTimer = Math.max(0, ship.clearFlashTimer - safeDt)
      if (ship.padBounceCooldown > 0) ship.padBounceCooldown = Math.max(0, ship.padBounceCooldown - safeDt)

      if (ship.clearedAt !== null) {
        ship.tx = 0
        ship.ty = 0
        continue
      }

      const stage = this.stages[ship.stageIndex]
      const inp = this.stick.get(ship.id)
      ship.tx = inp.x
      ship.ty = inp.y

      // 1. 推進力（y 翻轉成畫面座標）＋ 太陽風 ＋ 太空低阻力慣性
      const ax = inp.x * THRUST_ACCEL + stage.wind.x
      const ay = -inp.y * THRUST_ACCEL + stage.wind.y
      ship.vx += ax * safeDt
      ship.vy += ay * safeDt

      const damp = Math.exp(-DRAG * safeDt)
      ship.vx *= damp
      ship.vy *= damp

      const speed = Math.hypot(ship.vx, ship.vy)
      if (speed > MAX_SPEED) {
        ship.vx = (ship.vx / speed) * MAX_SPEED
        ship.vy = (ship.vy / speed) * MAX_SPEED
      }

      // 更新飛船朝向：有明顯推進輸入時朝向推進方向，否則依速度方向緩慢轉向
      const thrustMag = Math.hypot(inp.x, inp.y)
      if (thrustMag > 0.12) {
        ship.heading = Math.atan2(-inp.y, inp.x)
      } else if (speed > 2) {
        ship.heading = Math.atan2(ship.vy, ship.vx)
      }

      // 2. 位移積分
      ship.x += ship.vx * safeDt
      ship.y += ship.vy * safeDt

      // 3. 外牆碰撞反彈
      let wallImpact = 0
      if (ship.x - SHIP_R < 0) {
        ship.x = SHIP_R
        wallImpact = Math.max(wallImpact, Math.abs(ship.vx))
        ship.vx = Math.abs(ship.vx) * WALL_BOUNCE
      } else if (ship.x + SHIP_R > WORLD_W) {
        ship.x = WORLD_W - SHIP_R
        wallImpact = Math.max(wallImpact, Math.abs(ship.vx))
        ship.vx = -Math.abs(ship.vx) * WALL_BOUNCE
      }
      if (ship.y - SHIP_R < 0) {
        ship.y = SHIP_R
        wallImpact = Math.max(wallImpact, Math.abs(ship.vy))
        ship.vy = Math.abs(ship.vy) * WALL_BOUNCE
      } else if (ship.y + SHIP_R > WORLD_H) {
        ship.y = WORLD_H - SHIP_R
        wallImpact = Math.max(wallImpact, Math.abs(ship.vy))
        ship.vy = -Math.abs(ship.vy) * WALL_BOUNCE
      }
      if (wallImpact > 5) {
        ship.shakeTimer = Math.max(ship.shakeTimer, 0.22)
        ship.dockTimer = 0
        events.hits.push({ playerId: ship.id, x: ship.x, y: ship.y, kind: 'wall', impact: wallImpact })
      }

      // 4. 小行星碰撞反彈（小行星靜止、無限質量）
      for (const ast of stage.asteroids) {
        const dx = ship.x - ast.x
        const dy = ship.y - ast.y
        const dist = Math.hypot(dx, dy)
        const minDist = SHIP_R + ast.r
        if (dist < minDist) {
          const nx = dist > 1e-6 ? dx / dist : 1
          const ny = dist > 1e-6 ? dy / dist : 0
          ship.x = ast.x + nx * minDist
          ship.y = ast.y + ny * minDist
          const vn = ship.vx * nx + ship.vy * ny
          if (vn < 0) {
            const impact = -vn
            ship.vx -= (1 + ASTEROID_BOUNCE) * vn * nx
            ship.vy -= (1 + ASTEROID_BOUNCE) * vn * ny
            if (impact > 3) {
              ship.shakeTimer = Math.max(ship.shakeTimer, 0.28)
              ship.dockTimer = 0
              ship.toast = '💥 撞到小行星！'
              ship.toastColor = '#ff7b54'
              ship.toastTimer = 0.85
              events.hits.push({ playerId: ship.id, x: ship.x, y: ship.y, kind: 'asteroid', impact })
            }
          }
        }
      }

      // 5. 對接坪判定（低速停靠 vs 高速彈開）
      const pdx = ship.x - stage.pad.x
      const pdy = ship.y - stage.pad.y
      const padDist = Math.hypot(pdx, pdy)
      const curSpeed = Math.hypot(ship.vx, ship.vy)

      if (padDist <= PAD_R) {
        if (curSpeed > SAFE_DOCK_SPEED) {
          // 高速撞擊對接坪：彈開並提醒減速
          ship.dockTimer = 0
          if (ship.padBounceCooldown <= 0) {
            const nx = padDist > 1e-6 ? pdx / padDist : -ship.vx / (curSpeed || 1)
            const ny = padDist > 1e-6 ? pdy / padDist : -ship.vy / (curSpeed || 1)
            const vn = ship.vx * nx + ship.vy * ny
            if (vn < 0 || padDist <= DOCK_ZONE_R) {
              // 往坪外反彈
              const outSpeed = Math.max(12, curSpeed * PAD_FAST_BOUNCE)
              ship.vx = nx * outSpeed
              ship.vy = ny * outSpeed
              // 稍微推回邊緣外一點，讓視覺與體感清楚
              ship.x = stage.pad.x + nx * (PAD_R + 0.6)
              ship.y = stage.pad.y + ny * (PAD_R + 0.6)
              ship.padBounceCooldown = FAST_BOUNCE_COOLDOWN
              ship.shakeTimer = Math.max(ship.shakeTimer, 0.26)
              ship.toast = '⚠️ 太快了！減速停靠'
              ship.toastColor = '#ffc12e'
              ship.toastTimer = 1.0
              events.hits.push({ playerId: ship.id, x: ship.x, y: ship.y, kind: 'fast-pad', impact: curSpeed })
            }
          }
        } else if (padDist <= DOCK_ZONE_R) {
          // 低速且穩穩位於對接區內：累積停靠時間
          ship.dockTimer += safeDt
          if (ship.dockTimer >= DOCK_HOLD_TIME) {
            const clearedStage = ship.stageIndex
            ship.stageIndex += 1
            ship.dockTimer = 0
            ship.clearFlashTimer = 0.75

            if (ship.stageIndex >= this.stageCount) {
              ship.clearedAt = now
              ship.vx = 0
              ship.vy = 0
              ship.tx = 0
              ship.ty = 0
              ship.toast = '🚀 全關接駁完成！'
              ship.toastColor = '#3ddc84'
              ship.toastTimer = 2.0
              events.clears.push({ playerId: ship.id, stageIndex: clearedStage, allCleared: true, clearedAt: now })
            } else {
              const nextStage = this.stages[ship.stageIndex]
              ship.x = nextStage.start.x
              ship.y = nextStage.start.y
              ship.vx = 0
              ship.vy = 0
              ship.heading = Math.atan2(nextStage.pad.y - nextStage.start.y, nextStage.pad.x - nextStage.start.x)
              ship.toast = `✨ 進入第 ${ship.stageIndex + 1} 關！`
              ship.toastColor = '#3ddc84'
              ship.toastTimer = 1.1
              events.clears.push({ playerId: ship.id, stageIndex: clearedStage, allCleared: false, clearedAt: now })
            }
          }
        } else {
          // 在外緣但未進核心對接區
          ship.dockTimer = Math.max(0, ship.dockTimer - safeDt * 2)
        }
      } else {
        ship.dockTimer = 0
      }
    }

    return events
  }

  /** 計算玩家目前在當關的距離進度比例（0..1） */
  stageProgress(playerId: string): number {
    const ship = this.ships.get(playerId)
    if (!ship) return 0
    if (ship.clearedAt !== null) return 1
    const stage = this.stages[ship.stageIndex]
    const dist = Math.hypot(stage.pad.x - ship.x, stage.pad.y - ship.y)
    const effectiveDist = Math.max(0, dist - DOCK_ZONE_R * 0.5)
    const denom = Math.max(1, stage.startDist - DOCK_ZONE_R * 0.5)
    return clamp(1 - effectiveDist / denom, 0, 1)
  }

  /** 計算單一玩家目前分數 */
  scoreOf(playerId: string): number {
    const ship = this.ships.get(playerId)
    if (!ship) return 0
    if (ship.clearedAt !== null) {
      const remaining = Math.max(0, this.duration - ship.clearedAt)
      return this.stageCount * STAGE_CLEAR_POINTS + Math.round(remaining * REMAINING_SEC_BONUS)
    }
    const base = ship.stageIndex * STAGE_CLEAR_POINTS
    const progressBonus = Math.round(this.stageProgress(playerId) * MAX_PROGRESS_POINTS)
    return base + progressBonus
  }

  /** 是否全部玩家已全通或時間到 */
  isOver(now: number): boolean {
    if (now >= this.duration) return true
    if (this.ships.size === 0) return true
    for (const ship of this.ships.values()) {
      if (ship.clearedAt === null) return false
    }
    return true
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const id of this.playerIds) {
      out[id] = this.scoreOf(id)
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of this.playerIds) {
      const ship = this.ships.get(id)
      if (!ship) continue
      if (ship.clearedAt !== null) {
        const remaining = Math.max(0, this.duration - ship.clearedAt)
        out[id] = `全通 ${ship.clearedAt.toFixed(1)}s (+${Math.round(remaining * REMAINING_SEC_BONUS)})`
      } else {
        const pct = Math.round(this.stageProgress(id) * 100)
        out[id] = `${ship.stageIndex}/${this.stageCount} 關・進度 ${pct}%`
      }
    }
    return out
  }
}
