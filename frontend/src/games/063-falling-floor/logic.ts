import { physics } from '@/sdk'

export const COLS = 9
export const ROWS = 6
export const TILE_SIZE = 136
export const BOARD_W = COLS * TILE_SIZE // 1224
export const BOARD_H = ROWS * TILE_SIZE // 816
export const BOARD_X = (1920 - BOARD_W) / 2 // 348
export const BOARD_Y = 112

export const CRACK_DURATION = 0.75
export const SURVIVOR_BONUS = 10
export const PLAYER_RADIUS = 28
export const PLAYER_ACCEL = 2400
export const PLAYER_MAX_SPEED = 420
export const PLAYER_FRICTION = 6.5

export type TileState = 'intact' | 'cracking' | 'gone'

export interface Tile {
  col: number
  row: number
  state: TileState
  /** 龜裂倒數剩餘秒數（intact 時為 CRACK_DURATION，gone 時為 0） */
  crackTimer: number
  /** 觸發龜裂的玩家 id */
  triggeredBy: string | null
  /** 掉落消失的遊戲時間（秒），尚未消失為 null */
  fellAt: number | null
}

export interface PlayerState {
  id: string
  body: physics.Body
  alive: boolean
  eliminatedAt: number | null
  /** 最後移動方向（繪製指示用） */
  facing: physics.Vec
}

export interface StepEvents {
  cracked: number[]
  fell: number[]
  eliminated: string[]
  collisions: { a: string; b: string; x: number; y: number; impact: number }[]
  justFinished: boolean
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10
}

export class FallingFloorLogic {
  readonly cols = COLS
  readonly rows = ROWS
  readonly duration: number
  readonly tiles: Tile[]
  readonly players: PlayerState[]
  readonly stick = new physics.StickState()

  finished = false
  finishedAt = 0

  constructor(playerIds: string[], duration = 60, readonly survivorBonus = SURVIVOR_BONUS) {
    this.duration = duration
    this.tiles = Array.from({ length: COLS * ROWS }, (_, idx) => ({
      col: idx % COLS,
      row: Math.floor(idx / COLS),
      state: 'intact' as TileState,
      crackTimer: CRACK_DURATION,
      triggeredBy: null,
      fellAt: null,
    }))

    const cx = BOARD_X + BOARD_W / 2
    const cy = BOARD_Y + BOARD_H / 2
    const spawnRadius = playerIds.length <= 2 ? 220 : 245
    const spawns = physics.spawnRing(playerIds.length, cx, cy, spawnRadius)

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
      facing: { x: 0, y: 0 },
    }))
  }

  /** 將 Canvas 座標轉為方格索引；超出棋盤範圍回傳 -1 */
  tileIndexAt(x: number, y: number): number {
    if (x < BOARD_X || x >= BOARD_X + BOARD_W || y < BOARD_Y || y >= BOARD_Y + BOARD_H) {
      return -1
    }
    const col = Math.floor((x - BOARD_X) / TILE_SIZE)
    const row = Math.floor((y - BOARD_Y) / TILE_SIZE)
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return -1
    return row * COLS + col
  }

  tileCenter(col: number, row: number): physics.Vec {
    return {
      x: BOARD_X + col * TILE_SIZE + TILE_SIZE / 2,
      y: BOARD_Y + row * TILE_SIZE + TILE_SIZE / 2,
    }
  }

  setInput(playerId: string, x: number, y: number) {
    this.stick.set(playerId, x, y)
  }

  clearInput(playerId: string) {
    this.stick.clear(playerId)
  }

  aliveCount(): number {
    let n = 0
    for (const p of this.players) if (p.alive) n++
    return n
  }

  intactAndCrackingCount(): number {
    let n = 0
    for (const t of this.tiles) if (t.state !== 'gone') n++
    return n
  }

  step(rawDt: number, now: number): StepEvents {
    const events: StepEvents = {
      cracked: [],
      fell: [],
      eliminated: [],
      collisions: [],
      justFinished: false,
    }

    if (this.finished) return events

    const dt = Math.max(0, Math.min(rawDt, 0.1))
    const clampedNow = Math.max(0, now)

    // 1. 推進存活玩家移動
    const alivePlayers: PlayerState[] = []
    for (const p of this.players) {
      if (!p.alive) continue
      alivePlayers.push(p)
      const inp = this.stick.get(p.id)
      if (Math.hypot(inp.x, inp.y) > 0.1) {
        p.facing = { x: inp.x, y: -inp.y }
      }
      physics.steer(p.body, inp.x, inp.y, dt, PLAYER_ACCEL, PLAYER_MAX_SPEED, PLAYER_FRICTION)
      physics.integrate(p.body, dt)
    }

    // 2. 存活玩家彼此碰撞卡位
    if (alivePlayers.length > 1) {
      const bodies = alivePlayers.map((p) => p.body)
      physics.collideAll(bodies, 0.85, (ai, bi, impact) => {
        const pa = alivePlayers[ai]
        const pb = alivePlayers[bi]
        events.collisions.push({
          a: pa.id,
          b: pb.id,
          x: (pa.body.x + pb.body.x) / 2,
          y: (pa.body.y + pb.body.y) / 2,
          impact,
        })
      })
    }

    // 3. 推進龜裂中的方格倒數
    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i]
      if (tile.state !== 'cracking') continue
      tile.crackTimer -= dt
      if (tile.crackTimer <= 0) {
        tile.state = 'gone'
        tile.crackTimer = 0
        tile.fellAt = clampedNow
        events.fell.push(i)
      }
    }

    // 4. 判定每位存活玩家腳下的方格：出界或踩空則淘汰，踩到完整格則觸發龜裂
    for (const p of alivePlayers) {
      const idx = this.tileIndexAt(p.body.x, p.body.y)
      if (idx === -1 || this.tiles[idx].state === 'gone') {
        p.alive = false
        p.eliminatedAt = Math.min(clampedNow, this.duration)
        events.eliminated.push(p.id)
      } else {
        const tile = this.tiles[idx]
        if (tile.state === 'intact') {
          tile.state = 'cracking'
          tile.crackTimer = CRACK_DURATION
          tile.triggeredBy = p.id
          events.cracked.push(idx)
        }
      }
    }

    // 5. 檢查結束條件：時間到，或（多人局）只剩 <= 1 人存活，或（單人局）無人存活
    const remaining = this.aliveCount()
    const multiDone = this.players.length >= 2 && remaining <= 1
    const singleDone = this.players.length === 1 && remaining === 0
    if (clampedNow >= this.duration || multiDone || singleDone) {
      this.finished = true
      this.finishedAt = Math.min(clampedNow, this.duration)
      events.justFinished = true
    }

    return events
  }

  /** 單一玩家目前存活秒數（精確到 0.1 秒） */
  survivedSeconds(p: PlayerState, now: number): number {
    if (!p.alive && p.eliminatedAt !== null) {
      return round1(Math.min(p.eliminatedAt, this.duration))
    }
    const t = this.finished ? this.finishedAt : Math.min(now, this.duration)
    return round1(Math.max(0, t))
  }

  scores(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const p of this.players) {
      const survived = this.survivedSeconds(p, this.finishedAt)
      const bonus = p.alive ? this.survivorBonus : 0
      out[p.id] = round1(survived + bonus)
    }
    return out
  }

  details(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const p of this.players) {
      const survived = this.survivedSeconds(p, this.finishedAt)
      if (p.alive) {
        out[p.id] = `${survived.toFixed(1)} 秒 (+${this.survivorBonus} 勝)`
      } else {
        out[p.id] = `${survived.toFixed(1)} 秒`
      }
    }
    return out
  }
}
