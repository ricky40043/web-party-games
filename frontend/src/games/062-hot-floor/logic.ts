import { physics } from '@/sdk'

type Body = physics.Body
type Vec = physics.Vec

export const COLS = 6
export const ROWS = 4
export const TILE_COUNT = COLS * ROWS
export const TILE_SIZE = 210

export const BOARD_LEFT = 330
export const BOARD_TOP = 170
export const BOARD_RIGHT = BOARD_LEFT + COLS * TILE_SIZE
export const BOARD_BOTTOM = BOARD_TOP + ROWS * TILE_SIZE
export const BOARD_CX = (BOARD_LEFT + BOARD_RIGHT) / 2
export const BOARD_CY = (BOARD_TOP + BOARD_BOTTOM) / 2

export const PLAYER_RADIUS = 34
export const SURVIVOR_BONUS = 10
export const LAVA_DURATION = 1.1
export const INITIAL_REST = 0.8
export const MIN_SAFE_TILES = 3

export type WavePhase = 'rest' | 'warn' | 'lava'
export type TileState = 'safe' | 'warn' | 'lava'

export interface PlayerState {
  id: string
  body: Body
  alive: boolean
  eliminatedAt: number | null
  /** 最近一次被淘汰時所在的格子索引（供視覺特效用） */
  eliminatedTile: number | null
}

export interface StepEvent {
  type: 'phase' | 'eliminated' | 'bump'
  phase?: WavePhase
  wave?: number
  playerId?: string
  x?: number
  y?: number
  impact?: number
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10
}

/** 第 wave 波（從 1 開始）的預警時間：2.0s 隨波次線性縮短至最低 1.0s */
export function warnDurationForWave(wave: number): number {
  return Math.max(1.0, round1(2.0 - (Math.max(1, wave) - 1) * 0.12))
}

/** 第 wave 波後的休息時間：0.85s 隨波次微縮至最低 0.55s */
export function restDurationForWave(wave: number): number {
  return Math.max(0.55, round1(0.85 - (Math.max(1, wave) - 1) * 0.04))
}

/**
 * 第 wave 波的熔岩格數：隨波次遞增，保證至少留下 3～4 個安全格。
 * 總共 24 格：第 1 波 6 格，逐波增加到第 9 波 20 格（留 4 格）、第 10 波起 21 格（留 3 格）。
 */
export function lavaCountForWave(wave: number): number {
  const w = Math.max(1, wave)
  const raw = 6 + Math.floor((w - 1) * 1.8)
  return Math.min(TILE_COUNT - MIN_SAFE_TILES, raw)
}

/** 座標對應的格子索引（0..23），超出邊界時會夾回棋盤內 */
export function tileIndexAt(x: number, y: number): number {
  const col = Math.max(0, Math.min(COLS - 1, Math.floor((x - BOARD_LEFT) / TILE_SIZE)))
  const row = Math.max(0, Math.min(ROWS - 1, Math.floor((y - BOARD_TOP) / TILE_SIZE)))
  return row * COLS + col
}

/** 格子索引對應的左上角與中心座標 */
export function tileRect(index: number) {
  const col = index % COLS
  const row = Math.floor(index / COLS)
  const x = BOARD_LEFT + col * TILE_SIZE
  const y = BOARD_TOP + row * TILE_SIZE
  return { col, row, x, y, w: TILE_SIZE, h: TILE_SIZE, cx: x + TILE_SIZE / 2, cy: y + TILE_SIZE / 2 }
}

/** 用傳入 RNG 做 Fisher-Yates 洗牌選出 count 個不重複格子 */
export function pickLavaTiles(count: number, rng: () => number): number[] {
  const clamped = Math.max(0, Math.min(TILE_COUNT - MIN_SAFE_TILES, count))
  const indices = Array.from({ length: TILE_COUNT }, (_, i) => i)
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = indices[i]
    indices[i] = indices[j]
    indices[j] = tmp
  }
  return indices.slice(0, clamped)
}

export class HotFloorLogic {
  readonly players: PlayerState[]
  readonly playerMap: Map<string, PlayerState>
  readonly tiles: TileState[] = Array.from({ length: TILE_COUNT }, () => 'safe')

  wave = 0
  phase: WavePhase = 'rest'
  phaseElapsed = 0
  phaseDuration = INITIAL_REST
  lavaTiles: number[] = []

  finished = false
  finishTime = 0
  now = 0

  constructor(
    playerIds: string[],
    readonly duration: number,
    private rng: () => number,
    readonly survivorBonus = SURVIVOR_BONUS,
  ) {
    const spawns = physics.spawnRing(playerIds.length, BOARD_CX, BOARD_CY, 230)
    this.players = playerIds.map((id, i) => ({
      id,
      body: { x: spawns[i].x, y: spawns[i].y, vx: 0, vy: 0, r: PLAYER_RADIUS, m: 1 },
      alive: true,
      eliminatedAt: null,
      eliminatedTile: null,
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

  get safeTileCount(): number {
    if (this.phase === 'rest') return TILE_COUNT
    return TILE_COUNT - this.lavaTiles.length
  }

  get phaseRemaining(): number {
    return Math.max(0, this.phaseDuration - this.phaseElapsed)
  }

  private setTiles(state: TileState, indices?: number[]) {
    for (let i = 0; i < TILE_COUNT; i++) this.tiles[i] = 'safe'
    if (indices && state !== 'safe') {
      for (const idx of indices) {
        if (idx >= 0 && idx < TILE_COUNT) this.tiles[idx] = state
      }
    }
  }

  private advancePhase(events: StepEvent[]) {
    if (this.phase === 'rest') {
      this.wave += 1
      this.phase = 'warn'
      this.phaseElapsed = 0
      this.phaseDuration = warnDurationForWave(this.wave)
      this.lavaTiles = pickLavaTiles(lavaCountForWave(this.wave), this.rng)
      this.setTiles('warn', this.lavaTiles)
      events.push({ type: 'phase', phase: 'warn', wave: this.wave })
    } else if (this.phase === 'warn') {
      this.phase = 'lava'
      this.phaseElapsed = 0
      this.phaseDuration = LAVA_DURATION
      this.setTiles('lava', this.lavaTiles)
      events.push({ type: 'phase', phase: 'lava', wave: this.wave })
    } else {
      this.phase = 'rest'
      this.phaseElapsed = 0
      this.phaseDuration = restDurationForWave(this.wave)
      this.lavaTiles = []
      this.setTiles('safe')
      events.push({ type: 'phase', phase: 'rest', wave: this.wave })
    }
  }

  /** 推進一個物理與波次時間步，回傳本幀事件 */
  step(dt: number, now: number, getStick: (id: string) => Vec): StepEvent[] {
    const events: StepEvent[] = []
    if (this.finished) return events

    const safeDt = Math.max(0, Math.min(dt, 0.1))
    this.now = Math.min(now, this.duration)

    // 1. 移動所有存活玩家
    const alive = this.alivePlayers
    for (const p of alive) {
      const s = getStick(p.id)
      physics.steer(p.body, s.x, s.y, safeDt, 2900, 560, 6.5)
      physics.integrate(p.body, safeDt)
      physics.keepInRect(p.body, BOARD_LEFT, BOARD_TOP, BOARD_RIGHT, BOARD_BOTTOM, 0.35)
    }

    // 2. 存活玩家之間輕微互推
    if (alive.length > 1) {
      const bodies = alive.map((p) => p.body)
      physics.collideAll(bodies, 0.55, (a, b, impact) => {
        if (impact > 180) {
          events.push({
            type: 'bump',
            x: (bodies[a].x + bodies[b].x) / 2,
            y: (bodies[a].y + bodies[b].y) / 2,
            impact,
          })
        }
      })
      for (const p of alive) {
        physics.keepInRect(p.body, BOARD_LEFT, BOARD_TOP, BOARD_RIGHT, BOARD_BOTTOM, 0.35)
      }
    }

    // 3. 推進波次狀態機
    this.phaseElapsed += safeDt
    while (this.phaseElapsed >= this.phaseDuration) {
      const overflow = this.phaseElapsed - this.phaseDuration
      this.advancePhase(events)
      this.phaseElapsed = overflow
    }

    // 4. 熔岩期間判定淘汰
    if (this.phase === 'lava') {
      for (const p of this.players) {
        if (!p.alive) continue
        const tile = tileIndexAt(p.body.x, p.body.y)
        if (this.tiles[tile] === 'lava') {
          p.alive = false
          p.eliminatedAt = this.now
          p.eliminatedTile = tile
          events.push({ type: 'eliminated', playerId: p.id, x: p.body.x, y: p.body.y })
        }
      }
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

  /** 遊戲結束後的分數表（涵蓋全部玩家） */
  scores(): Record<string, number> {
    const res: Record<string, number> = {}
    const survivors = this.alivePlayers
    const soleSurvivorId = survivors.length === 1 ? survivors[0].id : null
    for (const p of this.players) {
      const sec = this.survivalSeconds(p.id)
      res[p.id] = p.id === soleSurvivorId ? round1(sec + this.survivorBonus) : sec
    }
    return res
  }

  /** 遊戲結束後的詳細顯示文字 */
  details(): Record<string, string> {
    const res: Record<string, string> = {}
    const survivors = this.alivePlayers
    const soleSurvivorId = survivors.length === 1 ? survivors[0].id : null
    for (const p of this.players) {
      const sec = this.survivalSeconds(p.id)
      if (p.id === soleSurvivorId) {
        res[p.id] = `🔥 最後倖存 ${sec.toFixed(1)}s (+${this.survivorBonus})`
      } else if (p.alive) {
        res[p.id] = `✅ 存活 ${sec.toFixed(1)}s`
      } else {
        res[p.id] = `${sec.toFixed(1)} 秒`
      }
    }
    return res
  }
}
