import { physics } from '@/sdk'

export const COLS = 14
export const ROWS = 4
export const PLANK_W = 114
export const PLANK_H = 128
export const BRIDGE_W = COLS * PLANK_W // 1596
export const BRIDGE_H = ROWS * PLANK_H // 512
export const BRIDGE_X = (1920 - BRIDGE_W) / 2 // 162
export const BRIDGE_Y = 264 // 264..776

export const PLAYER_RADIUS = 28
export const PLAYER_ACCEL = 2600
export const PLAYER_MAX_SPEED = 490
export const PLAYER_FRICTION = 5.5
export const PLAYER_RESTITUTION = 0.9

export const EDGE_WARN_DURATION = 1.4
export const SPARK_WARN_DURATION = 1.3
export const SURVIVOR_BONUS = 10

/** 左右對稱邊緣蔓延時間表（秒）：共 6 波，依序燒毀 (0,13), (1,12), (2,11), (3,10), (4,9), (5,8)，保留中央 (6,7) */
export const EDGE_WAVE_TIMES = [4.0, 11.5, 19.0, 27.0, 35.5, 44.5] as const
export const CENTER_COLS = [6, 7] as const
/** 最後衝刺開始前，中央兩列至少保留的安全木板數量 */
export const MIN_CENTER_SAFE = 4
/** 最後衝刺時間點（距離結束剩 8 秒） */
export const FINAL_SPRINT_REMAINING = 8

export type PlankState = 'intact' | 'warning' | 'burned'
export type WarnSource = 'edge' | 'spark' | null

export interface Plank {
  col: number
  row: number
  state: PlankState
  warnSource: WarnSource
  warnTimer: number
  warnDuration: number
  burnedAt: number | null
}

export interface PlayerState {
  id: string
  body: physics.Body
  alive: boolean
  eliminatedAt: number | null
  eliminatedReason: 'hole' | 'edge' | null
}

export interface CollisionEvent {
  x: number
  y: number
  impact: number
}

export interface StepEvents {
  edgeWaveTriggered: number[] // 觸發的波次索引
  sparkIgnited: Plank[]
  burned: Plank[]
  eliminated: string[]
  collisions: CollisionEvent[]
  justFinished: boolean
}

export class BurningBridgeLogic {
  readonly planks: Plank[] = []
  readonly players: PlayerState[] = []
  readonly stick = new physics.StickState()
  readonly duration: number
  private readonly rng: () => number

  nextEdgeWave = 0
  nextSparkAt = 2.6
  finished = false
  finishedAt = 0

  constructor(playerIds: string[], duration = 60, rng: () => number = Math.random, readonly survivorBonus = SURVIVOR_BONUS) {
    this.duration = duration
    this.rng = rng

    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        this.planks.push({
          col,
          row,
          state: 'intact',
          warnSource: null,
          warnTimer: 0,
          warnDuration: 0,
          burnedAt: null,
        })
      }
    }

    // 2~8 人均勻出生在橋中央區域（避開最外兩側），確保不重疊
    const cx = BRIDGE_X + BRIDGE_W / 2
    const cy = BRIDGE_Y + BRIDGE_H / 2
    const n = playerIds.length
    const rx = n <= 2 ? 150 : n <= 4 ? 210 : 270
    const ry = n <= 2 ? 0 : 120
    const startAngle = n <= 2 ? 0 : -Math.PI / 2

    playerIds.forEach((id, i) => {
      const a = startAngle + (i / Math.max(1, n)) * Math.PI * 2
      const x = cx + Math.cos(a) * rx
      const y = cy + Math.sin(a) * ry
      this.players.push({
        id,
        body: { x, y, vx: 0, vy: 0, r: PLAYER_RADIUS, m: 1 },
        alive: true,
        eliminatedAt: null,
        eliminatedReason: null,
      })
    })
  }

  setInput(playerId: string, x: number, y: number) {
    this.stick.set(playerId, x, y)
  }

  clearInput(playerId: string) {
    this.stick.clear(playerId)
  }

  plankAt(col: number, row: number): Plank | null {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return null
    return this.planks[row * COLS + col]
  }

  plankAtPos(x: number, y: number): Plank | null {
    if (x < BRIDGE_X || x >= BRIDGE_X + BRIDGE_W || y < BRIDGE_Y || y >= BRIDGE_Y + BRIDGE_H) {
      return null
    }
    const col = Math.floor((x - BRIDGE_X) / PLANK_W)
    const row = Math.floor((y - BRIDGE_Y) / PLANK_H)
    return this.plankAt(col, row)
  }

  aliveCount(): number {
    let n = 0
    for (const p of this.players) {
      if (p.alive) n++
    }
    return n
  }

  safePlankCount(): number {
    let n = 0
    for (const p of this.planks) {
      if (p.state !== 'burned') n++
    }
    return n
  }

  centerIntactCount(): number {
    let n = 0
    for (const col of CENTER_COLS) {
      for (let row = 0; row < ROWS; row++) {
        const pl = this.plankAt(col, row)
        if (pl && pl.state === 'intact') n++
      }
    }
    return n
  }

  isFinalSprint(now: number): boolean {
    return now >= Math.max(0, this.duration - FINAL_SPRINT_REMAINING)
  }

  survivedSeconds(p: PlayerState, now: number): number {
    const t = p.alive ? Math.min(now, this.duration) : (p.eliminatedAt ?? 0)
    return Math.round(Math.max(0, t) * 10) / 10
  }

  private ignitePlank(plank: Plank, source: 'edge' | 'spark') {
    if (plank.state === 'burned') return
    const dur = source === 'edge' ? EDGE_WARN_DURATION : SPARK_WARN_DURATION
    if (plank.state === 'warning') {
      // 若已在預警中，取較短的剩餘時間
      if (dur < plank.warnTimer) {
        plank.warnTimer = dur
        plank.warnDuration = dur
        plank.warnSource = source
      }
      return
    }
    plank.state = 'warning'
    plank.warnSource = source
    plank.warnTimer = dur
    plank.warnDuration = dur
  }

  private triggerEdgeWave(waveIndex: number) {
    const leftCol = waveIndex
    const rightCol = COLS - 1 - waveIndex
    for (let row = 0; row < ROWS; row++) {
      const lp = this.plankAt(leftCol, row)
      const rp = this.plankAt(rightCol, row)
      if (lp) this.ignitePlank(lp, 'edge')
      if (rp) this.ignitePlank(rp, 'edge')
    }
  }

  private pickSparkTarget(now: number): Plank | null {
    const finalSprint = this.isFinalSprint(now)
    const minSafe = finalSprint ? 1 : MIN_CENTER_SAFE
    const centerSafe = this.centerIntactCount()

    // 候選木板：目前 intact 且非即將被邊緣立刻燒毀的已燒列
    const candidates: Plank[] = []
    for (const p of this.planks) {
      if (p.state !== 'intact') continue
      const isCenter = p.col === CENTER_COLS[0] || p.col === CENTER_COLS[1]
      if (isCenter && centerSafe <= minSafe) continue
      candidates.push(p)
    }

    if (candidates.length === 0) return null
    const idx = Math.floor(this.rng() * candidates.length)
    return candidates[Math.min(idx, candidates.length - 1)]
  }

  step(dt: number, now: number): StepEvents {
    const events: StepEvents = {
      edgeWaveTriggered: [],
      sparkIgnited: [],
      burned: [],
      eliminated: [],
      collisions: [],
      justFinished: false,
    }

    if (this.finished) return events

    const clampedDt = Math.min(Math.max(dt, 0), 0.1)

    // 1. 觸發左右邊緣火焰蔓延波次（依 duration 比例調整，預設 60 秒時原樣套用）
    const timeScale = this.duration / 60
    while (this.nextEdgeWave < EDGE_WAVE_TIMES.length) {
      const triggerAt = EDGE_WAVE_TIMES[this.nextEdgeWave] * timeScale
      if (now < triggerAt) break
      this.triggerEdgeWave(this.nextEdgeWave)
      events.edgeWaveTriggered.push(this.nextEdgeWave)
      this.nextEdgeWave++
    }

    // 2. 觸發隨機火星點燃個別木板
    if (now >= this.nextSparkAt) {
      const target = this.pickSparkTarget(now)
      if (target) {
        this.ignitePlank(target, 'spark')
        events.sparkIgnited.push(target)
      }
      const progress = Math.min(1, Math.max(0, now / Math.max(1, this.duration)))
      const interval = this.isFinalSprint(now) ? 0.9 : 2.1 - progress * 0.95
      this.nextSparkAt = now + interval
    }

    // 3. 推進所有預警中木板的燃燒倒數
    for (const plank of this.planks) {
      if (plank.state === 'warning') {
        plank.warnTimer -= clampedDt
        if (plank.warnTimer <= 0) {
          plank.warnTimer = 0
          plank.state = 'burned'
          plank.burnedAt = now
          events.burned.push(plank)
        }
      }
    }

    // 4. 存活玩家移動
    const alivePlayers = this.players.filter((p) => p.alive)
    for (const p of alivePlayers) {
      const s = this.stick.get(p.id)
      physics.steer(p.body, s.x, s.y, clampedDt, PLAYER_ACCEL, PLAYER_MAX_SPEED, PLAYER_FRICTION)
      physics.integrate(p.body, clampedDt)
    }

    // 5. 存活玩家彼此碰撞互推
    const bodies = alivePlayers.map((p) => p.body)
    physics.collideAll(bodies, PLAYER_RESTITUTION, (i, j, impact) => {
      const a = bodies[i]
      const b = bodies[j]
      events.collisions.push({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        impact,
      })
    })

    // 6. 淘汰判定：掉出橋外或踩上已燒斷破洞
    for (const p of alivePlayers) {
      const plank = this.plankAtPos(p.body.x, p.body.y)
      if (!plank) {
        p.alive = false
        p.eliminatedAt = now
        p.eliminatedReason = 'edge'
        this.stick.clear(p.id)
        events.eliminated.push(p.id)
      } else if (plank.state === 'burned') {
        p.alive = false
        p.eliminatedAt = now
        p.eliminatedReason = 'hole'
        this.stick.clear(p.id)
        events.eliminated.push(p.id)
      }
    }

    // 7. 結束條件：時間到，或（多人局只剩 <=1 人 / 單人局 0 人）
    const alive = this.aliveCount()
    const timeUp = now >= this.duration
    const lmsEnded = this.players.length > 1 ? alive <= 1 : alive === 0
    if (timeUp || lmsEnded) {
      this.finished = true
      this.finishedAt = Math.min(now, this.duration)
      events.justFinished = true
    }

    return events
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    const refTime = this.finished ? this.finishedAt : this.duration
    for (const p of this.players) {
      const base = this.survivedSeconds(p, refTime)
      const bonus = p.alive ? this.survivorBonus : 0
      out[p.id] = Math.round((base + bonus) * 10) / 10
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    const refTime = this.finished ? this.finishedAt : this.duration
    for (const p of this.players) {
      const sec = this.survivedSeconds(p, refTime).toFixed(1)
      out[p.id] = p.alive ? `存活 ${sec} 秒 (+${this.survivorBonus})` : `存活 ${sec} 秒`
    }
    return out
  }
}
