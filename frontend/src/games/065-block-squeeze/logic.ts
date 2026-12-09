import { physics } from '@/sdk'

type Body = physics.Body
type Vec = physics.Vec

export const ARENA_LEFT = 320
export const ARENA_TOP = 130
export const ARENA_RIGHT = 1600
export const ARENA_BOTTOM = 1010
export const ARENA_W = ARENA_RIGHT - ARENA_LEFT // 1280
export const ARENA_H = ARENA_BOTTOM - ARENA_TOP // 880
export const ARENA_CX = (ARENA_LEFT + ARENA_RIGHT) / 2 // 960
export const ARENA_CY = (ARENA_TOP + ARENA_BOTTOM) / 2 // 570

export const PLAYER_RADIUS = 32
export const SURVIVOR_BONUS = 10

/** 兩側石牆在安全缺口處各自向內退縮的深度（合攏時安全槽寬度 = 2 * NOTCH_HALF_DEPTH） */
export const NOTCH_HALF_DEPTH = 68

export const INITIAL_REST = 0.8
export const WARN_WALL_PEEK = 0.06
export const CLAMPED_DURATION = 0.72
export const RETRACT_DURATION = 0.52

export type SqueezeAxis = 'horizontal' | 'vertical'
export type WavePhase = 'rest' | 'warn' | 'closing' | 'clamped' | 'retracting'

export interface Gap {
  /** 沿合攏線的起點座標（horizontal 時為 y，vertical 時為 x） */
  start: number
  /** 沿合攏線的終點座標 */
  end: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface PlayerState {
  id: string
  body: Body
  alive: boolean
  eliminatedAt: number | null
}

export interface StepEvent {
  type: 'phase' | 'eliminated' | 'bump' | 'impact'
  phase?: WavePhase
  wave?: number
  axis?: SqueezeAxis
  playerId?: string
  x?: number
  y?: number
  impact?: number
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10
}

/** 第 wave 波（從 1 開始）的夾擊方向：奇數波左右夾擊、偶數波上下夾擊 */
export function axisForWave(wave: number): SqueezeAxis {
  return Math.max(1, wave) % 2 === 1 ? 'horizontal' : 'vertical'
}

/** 第 wave 波的預警時間：2.1s 隨波次遞減至最低 1.05s */
export function warnDurationForWave(wave: number): number {
  return Math.max(1.05, round1(2.1 - (Math.max(1, wave) - 1) * 0.13))
}

/** 第 wave 波的石牆合攏時間（越短速度越快）：1.55s 隨波次遞減至最低 0.72s */
export function closeDurationForWave(wave: number): number {
  return Math.max(0.72, round1(1.55 - (Math.max(1, wave) - 1) * 0.11))
}

/** 第 wave 波後的休息時間：0.65s 隨波次微縮至最低 0.4s */
export function restDurationForWave(wave: number): number {
  return Math.max(0.4, round1(0.65 - (Math.max(1, wave) - 1) * 0.03))
}

/** 第 wave 波的安全缺口數量（1～2 個）：前 3 波固定 2 個，第 4 波起漸漸出現單缺口 */
export function gapCountForWave(wave: number, rng: () => number): number {
  const w = Math.max(1, wave)
  if (w <= 3) return 2
  if (w <= 6) return rng() < 0.5 ? 1 : 2
  return rng() < 0.75 ? 1 : 2
}

/** 第 wave 波每個安全缺口的寬度（沿合攏線方向）：隨波次漸窄 */
export function gapWidthForWave(wave: number, gapCount: number): number {
  const w = Math.max(1, wave)
  if (gapCount <= 1) {
    return Math.max(150, Math.round(256 - (w - 1) * 14))
  }
  return Math.max(126, Math.round(216 - (w - 1) * 13))
}

/** 依方向、波次與 RNG 產生不重疊的安全缺口列表（已依 start 升冪排序） */
export function generateGaps(axis: SqueezeAxis, wave: number, rng: () => number): Gap[] {
  const count = gapCountForWave(wave, rng)
  const width = gapWidthForWave(wave, count)
  const margin = 44
  const spanMin = (axis === 'horizontal' ? ARENA_TOP : ARENA_LEFT) + margin
  const spanMax = (axis === 'horizontal' ? ARENA_BOTTOM : ARENA_RIGHT) - margin
  const totalSpan = spanMax - spanMin

  if (count === 1 || width * 2 + 100 > totalSpan) {
    const maxStart = Math.max(spanMin, spanMax - width)
    const start = spanMin + rng() * (maxStart - spanMin)
    return [{ start, end: start + width }]
  }

  // 2 個缺口：將區間分為兩半，各自隨機取位並保留中央最小間距
  const minSep = 96
  const mid = (spanMin + spanMax) / 2
  const firstMax = Math.max(spanMin, mid - minSep / 2 - width)
  const firstStart = spanMin + rng() * Math.max(0, firstMax - spanMin)

  const secondMin = Math.min(spanMax - width, Math.max(mid + minSep / 2, firstStart + width + minSep))
  const secondMax = Math.max(secondMin, spanMax - width)
  const secondStart = secondMin + rng() * Math.max(0, secondMax - secondMin)

  return [
    { start: firstStart, end: firstStart + width },
    { start: secondStart, end: secondStart + width },
  ]
}

/** 取得某缺口在合攏時的矩形區域 */
export function gapRect(axis: SqueezeAxis, gap: Gap): Rect {
  if (axis === 'horizontal') {
    return {
      x: ARENA_CX - NOTCH_HALF_DEPTH,
      y: gap.start,
      w: NOTCH_HALF_DEPTH * 2,
      h: gap.end - gap.start,
    }
  }
  return {
    x: gap.start,
    y: ARENA_CY - NOTCH_HALF_DEPTH,
    w: gap.end - gap.start,
    h: NOTCH_HALF_DEPTH * 2,
  }
}

/** 計算目前 progress（0..1）下兩側石牆的實心前沿座標 */
export function wallFronts(axis: SqueezeAxis, progress: number): { a: number; b: number } {
  const p = Math.max(0, Math.min(1, progress))
  if (axis === 'horizontal') {
    return {
      a: ARENA_LEFT + p * (ARENA_CX - ARENA_LEFT),
      b: ARENA_RIGHT - p * (ARENA_RIGHT - ARENA_CX),
    }
  }
  return {
    a: ARENA_TOP + p * (ARENA_CY - ARENA_TOP),
    b: ARENA_BOTTOM - p * (ARENA_BOTTOM - ARENA_CY),
  }
}

/** 檢查座標點 (x, y) 是否位於任一安全缺口內；若在內則回傳該缺口，否則 null */
export function findContainingGap(axis: SqueezeAxis, gaps: Gap[], x: number, y: number): Gap | null {
  if (axis === 'horizontal') {
    if (Math.abs(x - ARENA_CX) > NOTCH_HALF_DEPTH) return null
    for (const g of gaps) {
      if (y >= g.start && y <= g.end) return g
    }
    return null
  }
  if (Math.abs(y - ARENA_CY) > NOTCH_HALF_DEPTH) return null
  for (const g of gaps) {
    if (x >= g.start && x <= g.end) return g
  }
  return null
}

/** 取得在合攏方向上的實心矩形清單（供渲染與碰撞參考） */
export function solidSegments(axis: SqueezeAxis, gaps: Gap[]): Array<{ start: number; end: number }> {
  const lo = axis === 'horizontal' ? ARENA_TOP : ARENA_LEFT
  const hi = axis === 'horizontal' ? ARENA_BOTTOM : ARENA_RIGHT
  const segs: Array<{ start: number; end: number }> = []
  let cursor = lo
  for (const g of gaps) {
    if (g.start > cursor) segs.push({ start: cursor, end: g.start })
    cursor = Math.max(cursor, g.end)
  }
  if (cursor < hi) segs.push({ start: cursor, end: hi })
  return segs
}

export class BlockSqueezeLogic {
  readonly players: PlayerState[]
  readonly playerMap: Map<string, PlayerState>

  wave = 0
  axis: SqueezeAxis = 'horizontal'
  phase: WavePhase = 'rest'
  phaseElapsed = 0
  phaseDuration = INITIAL_REST
  gaps: Gap[] = []
  /** 石牆推進進度 0（完全敞開）～ 1（完全合攏） */
  wallProgress = 0

  finished = false
  finishTime = 0
  now = 0

  constructor(
    playerIds: string[],
    readonly duration: number,
    private rng: () => number,
    readonly survivorBonus = SURVIVOR_BONUS,
  ) {
    const spawns = physics.spawnRing(playerIds.length, ARENA_CX, ARENA_CY, 210)
    this.players = playerIds.map((id, i) => ({
      id,
      body: { x: spawns[i].x, y: spawns[i].y, vx: 0, vy: 0, r: PLAYER_RADIUS, m: 1 },
      alive: true,
      eliminatedAt: null,
    }))
    this.playerMap = new Map(this.players.map((p) => [p.id, p]))
  }

  get alivePlayers(): PlayerState[] {
    return this.players.filter((p) => p.alive)
  }

  get aliveCount(): number {
    let n = 0
    for (const p of this.players) if (p.alive) n++
    return n
  }

  get phaseRemaining(): number {
    return Math.max(0, this.phaseDuration - this.phaseElapsed)
  }

  /** 將玩家推離移動中的實心石牆（尚未完全合攏時不直接淘汰，而是順著牆面推擠） */
  private pushFromWalls(p: PlayerState) {
    if (this.wallProgress <= 0.001) return
    const b = p.body
    const { a, b: bFront } = wallFronts(this.axis, this.wallProgress)

    if (this.phase === 'clamped') {
      const gap = findContainingGap(this.axis, this.gaps, b.x, b.y)
      if (gap) {
        const r = gapRect(this.axis, gap)
        physics.keepInRect(b, r.x, r.y, r.x + r.w, r.y + r.h, 0.25)
      }
      return
    }

    // 依玩家是否正對安全缺口，決定該處牆壁前沿（缺口處凹進 NOTCH_HALF_DEPTH）
    const along = this.axis === 'horizontal' ? b.y : b.x
    const alignedGap = this.gaps.find((g) => along >= g.start && along <= g.end)
    const notchOffset = alignedGap ? NOTCH_HALF_DEPTH : 0

    if (this.axis === 'horizontal') {
      const leftWall = Math.max(ARENA_LEFT, a - notchOffset)
      const rightWall = Math.min(ARENA_RIGHT, bFront + notchOffset)
      if (rightWall - leftWall >= b.r * 2) {
        if (b.x - b.r < leftWall) {
          b.x = leftWall + b.r
          if (b.vx < 0) b.vx = 0
        }
        if (b.x + b.r > rightWall) {
          b.x = rightWall - b.r
          if (b.vx > 0) b.vx = 0
        }
      } else {
        // 實心牆即將把玩家夾扁，先將其居中在合攏線附近等待夾合判定
        b.x = (leftWall + rightWall) / 2
        b.vx = 0
      }
    } else {
      const topWall = Math.max(ARENA_TOP, a - notchOffset)
      const bottomWall = Math.min(ARENA_BOTTOM, bFront + notchOffset)
      if (bottomWall - topWall >= b.r * 2) {
        if (b.y - b.r < topWall) {
          b.y = topWall + b.r
          if (b.vy < 0) b.vy = 0
        }
        if (b.y + b.r > bottomWall) {
          b.y = bottomWall - b.r
          if (b.vy > 0) b.vy = 0
        }
      } else {
        b.y = (topWall + bottomWall) / 2
        b.vy = 0
      }
    }
  }

  private eliminateCrushedPlayers(events: StepEvent[]) {
    for (const p of this.players) {
      if (!p.alive) continue
      const safe = findContainingGap(this.axis, this.gaps, p.body.x, p.body.y)
      if (!safe) {
        p.alive = false
        p.eliminatedAt = this.now
        events.push({ type: 'eliminated', playerId: p.id, x: p.body.x, y: p.body.y })
      } else {
        // 確保安全躲進缺口的玩家被平整留在缺口內
        const r = gapRect(this.axis, safe)
        physics.keepInRect(p.body, r.x, r.y, r.x + r.w, r.y + r.h, 0.2)
      }
    }
  }

  private updateWallProgress() {
    const ratio = this.phaseDuration > 0 ? Math.max(0, Math.min(1, this.phaseElapsed / this.phaseDuration)) : 1
    if (this.phase === 'rest') {
      this.wallProgress = 0
    } else if (this.phase === 'warn') {
      // 預警階段牆壁先微微露頭
      this.wallProgress = WARN_WALL_PEEK * Math.min(1, ratio * 3)
    } else if (this.phase === 'closing') {
      // 緩加速合攏，越接近合攏越具壓迫感
      const eased = ratio * ratio * 0.45 + ratio * 0.55
      this.wallProgress = WARN_WALL_PEEK + (1 - WARN_WALL_PEEK) * eased
    } else if (this.phase === 'clamped') {
      this.wallProgress = 1
    } else {
      // retracting：退回牆邊
      this.wallProgress = 1 - ratio
    }
  }

  private advancePhase(events: StepEvent[]) {
    if (this.phase === 'rest') {
      this.wave += 1
      this.axis = axisForWave(this.wave)
      this.gaps = generateGaps(this.axis, this.wave, this.rng)
      this.phase = 'warn'
      this.phaseElapsed = 0
      this.phaseDuration = warnDurationForWave(this.wave)
      this.wallProgress = 0
      events.push({ type: 'phase', phase: 'warn', wave: this.wave, axis: this.axis })
    } else if (this.phase === 'warn') {
      this.phase = 'closing'
      this.phaseElapsed = 0
      this.phaseDuration = closeDurationForWave(this.wave)
      this.wallProgress = WARN_WALL_PEEK
      events.push({ type: 'phase', phase: 'closing', wave: this.wave, axis: this.axis })
    } else if (this.phase === 'closing') {
      this.phase = 'clamped'
      this.phaseElapsed = 0
      this.phaseDuration = CLAMPED_DURATION
      this.wallProgress = 1
      events.push({ type: 'impact', wave: this.wave, axis: this.axis })
      events.push({ type: 'phase', phase: 'clamped', wave: this.wave, axis: this.axis })
      this.eliminateCrushedPlayers(events)
    } else if (this.phase === 'clamped') {
      this.phase = 'retracting'
      this.phaseElapsed = 0
      this.phaseDuration = RETRACT_DURATION
      this.wallProgress = 1
      events.push({ type: 'phase', phase: 'retracting', wave: this.wave, axis: this.axis })
    } else {
      this.phase = 'rest'
      this.phaseElapsed = 0
      this.phaseDuration = restDurationForWave(this.wave)
      this.wallProgress = 0
      this.gaps = []
      events.push({ type: 'phase', phase: 'rest', wave: this.wave, axis: this.axis })
    }
  }

  /** 推進一個物理與波次時間步，回傳本幀事件 */
  step(dt: number, now: number, getStick: (id: string) => Vec): StepEvent[] {
    const events: StepEvent[] = []
    if (this.finished) return events

    const safeDt = Math.max(0, Math.min(dt, 0.1))
    this.now = Math.min(now, this.duration)

    // 1. 推進波次狀態機與石牆位置
    this.phaseElapsed += safeDt
    while (this.phaseElapsed >= this.phaseDuration) {
      const overflow = this.phaseElapsed - this.phaseDuration
      this.advancePhase(events)
      this.phaseElapsed = overflow
    }
    this.updateWallProgress()

    // 2. 移動所有存活玩家
    const alive = this.alivePlayers
    for (const p of alive) {
      const s = getStick(p.id)
      physics.steer(p.body, s.x, s.y, safeDt, 2900, 560, 6.5)
      physics.integrate(p.body, safeDt)
      physics.keepInRect(p.body, ARENA_LEFT, ARENA_TOP, ARENA_RIGHT, ARENA_BOTTOM, 0.35)
      this.pushFromWalls(p)
    }

    // 3. 存活玩家之間互推碰撞
    if (alive.length > 1) {
      const bodies = alive.map((p) => p.body)
      physics.collideAll(bodies, 0.55, (a, b, impact) => {
        if (impact > 170) {
          events.push({
            type: 'bump',
            x: (bodies[a].x + bodies[b].x) / 2,
            y: (bodies[a].y + bodies[b].y) / 2,
            impact,
          })
        }
      })
      for (const p of alive) {
        physics.keepInRect(p.body, ARENA_LEFT, ARENA_TOP, ARENA_RIGHT, ARENA_BOTTOM, 0.35)
        this.pushFromWalls(p)
      }
    }

    // 4. 若處於合攏瞬間，再次確認沒有玩家被擠出安全缺口
    if (this.phase === 'clamped') {
      this.eliminateCrushedPlayers(events)
    }

    // 5. 檢查結束條件：時間到，或（多人局）只剩 ≤1 人存活（單人局則 0 人存活）
    const endThreshold = this.players.length > 1 ? 1 : 0
    if (this.now >= this.duration || this.aliveCount <= endThreshold) {
      this.finished = true
      this.finishTime = this.now
    }

    return events
  }

  /** 查詢單一玩家目前累計存活秒數（精確到 0.1 秒） */
  survivalSeconds(playerId: string): number {
    const p = this.playerMap.get(playerId)
    if (!p) return 0
    if (!p.alive && p.eliminatedAt !== null) return round1(Math.min(p.eliminatedAt, this.duration))
    const t = this.finished ? this.finishTime : this.now
    return round1(Math.min(t, this.duration))
  }

  /**
   * 遊戲結束後的分數表（涵蓋全部玩家）：
   * 存活秒數（精確到 0.1 秒）；最後唯一倖存者或撐到時間結束的存活者額外 +10 分。
   */
  scores(): Record<string, number> {
    const res: Record<string, number> = {}
    const survivors = this.alivePlayers
    const endedByTime = this.finishTime >= this.duration
    const bonusEligible = (p: PlayerState) =>
      p.alive && (survivors.length === 1 || endedByTime)

    for (const p of this.players) {
      const sec = this.survivalSeconds(p.id)
      res[p.id] = bonusEligible(p) ? round1(sec + this.survivorBonus) : sec
    }
    return res
  }

  /** 遊戲結束後的詳細顯示文字 */
  details(): Record<string, string> {
    const res: Record<string, string> = {}
    const survivors = this.alivePlayers
    const endedByTime = this.finishTime >= this.duration

    for (const p of this.players) {
      const sec = this.survivalSeconds(p.id)
      if (p.alive && survivors.length === 1) {
        res[p.id] = `🧱 最後倖存 ${sec.toFixed(1)}s (+${this.survivorBonus})`
      } else if (p.alive && endedByTime) {
        res[p.id] = `🏆 撐到結束 ${sec.toFixed(1)}s (+${this.survivorBonus})`
      } else if (p.alive) {
        res[p.id] = `✅ 存活 ${sec.toFixed(1)}s`
      } else {
        res[p.id] = `${sec.toFixed(1)} 秒`
      }
    }
    return res
  }
}
