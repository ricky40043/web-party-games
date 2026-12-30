export const GRID_COLS = 17
export const GRID_ROWS = 13

export type MapSizePreset = 0 | 1 | 2 | 3 | 4

export interface MapDimensions {
  cols: number
  rows: number
  label: string
}

/** 根據房主選項（0=自動依人數、1=小、2=中、3=大、4=超大）決定棋盤奇數尺寸 */
export function resolveMapDimensions(participantCount: number, mapSize: number = 0): MapDimensions {
  switch (mapSize) {
    case 1:
      return { cols: 13, rows: 11, label: '13×11 小圖' }
    case 2:
      return { cols: 17, rows: 13, label: '17×13 中圖' }
    case 3:
      return { cols: 21, rows: 15, label: '21×15 大圖' }
    case 4:
      return { cols: 25, rows: 17, label: '25×17 超大' }
    default: {
      if (participantCount <= 2) return { cols: 15, rows: 11, label: '15×11 自動' }
      if (participantCount <= 4) return { cols: 15, rows: 13, label: '15×13 自動' }
      if (participantCount <= 6) return { cols: 19, rows: 13, label: '19×13 自動' }
      return { cols: 21, rows: 15, label: '21×15 自動' }
    }
  }
}

/** 依任意奇數格地圖尺寸動態計算 8 個雙奇數安全出生點（四角＋四邊中段） */
export function getSpawnPoints(cols: number, rows: number): { gx: number; gy: number }[] {
  const maxX = cols - 2
  const maxY = rows - 2
  const midX = Math.floor(cols / 2) | 1
  const midX2 = Math.max(1, (cols - 1 - midX) | 1)
  const midY = Math.floor(rows / 2) | 1
  const midY2 = Math.max(1, (rows - 1 - midY) | 1)
  return [
    { gx: 1, gy: 1 },
    { gx: maxX, gy: maxY },
    { gx: maxX, gy: 1 },
    { gx: 1, gy: maxY },
    { gx: midX, gy: 1 },
    { gx: midX2, gy: maxY },
    { gx: 1, gy: midY },
    { gx: maxX, gy: midY2 },
  ]
}

export const CELL_EMPTY = 0
export const CELL_HARD = 1
export const CELL_SOFT = 2
export const CELL_CRUSH = 3

export type CellType = typeof CELL_EMPTY | typeof CELL_HARD | typeof CELL_SOFT | typeof CELL_CRUSH

export type PowerUpType = 'bomb' | 'flame' | 'speed' | 'kick' | 'shield'

export const PLAYER_HALF = 0.35
export const DEADZONE = 0.18
export const CORNER_TOLERANCE = 0.44

export const BASE_SPEED = 4.2
export const SPEED_STEP = 0.55
export const MAX_SPEED_LEVEL = 5
export const MAX_BOMBS = 6
export const INITIAL_FLAME = 2
export const MAX_FLAME = 7

export const DEFAULT_BOMB_FUSE = 2.6
export const FLAME_DURATION = 0.48
export const KICK_SPEED = 9.5
export const SHIELD_INVULN_SEC = 1.2
export const POWERUP_DROP_RATE = 0.36

export const HURRY_UP_SECONDS = 25
export const CRUSH_INTERVAL = 0.42
export const CRUSH_WARNING = 0.75
export const FINISH_DELAY = 1.2

/** 預設 17×13 的 8 人出生點（保留向下相容匯出） */
export const SPAWN_POINTS: readonly { gx: number; gy: number }[] = getSpawnPoints(GRID_COLS, GRID_ROWS)

export const BOT_PROFILES = [
  { id: 'bot-1', name: '電腦小紅', hex: '#ff5c5c', emoji: '🤖' },
  { id: 'bot-2', name: '電腦小藍', hex: '#4cc9f0', emoji: '👾' },
  { id: 'bot-3', name: '電腦小綠', hex: '#3ddc84', emoji: '🛸' },
] as const

export interface BomberPlayer {
  id: string
  isBot: boolean
  slot: number
  x: number
  y: number
  stickX: number
  stickY: number
  faceX: number
  faceY: number
  alive: boolean
  eliminatedAt: number | null
  maxBombs: number
  flameRange: number
  speedLevel: number
  canKick: boolean
  shield: boolean
  invulnUntil: number
  kills: number
  bricksBroken: number
  itemsPicked: number
  botNextThink: number
  botDirX: number
  botDirY: number
}

export interface Bomb {
  id: number
  ownerId: string
  gx: number
  gy: number
  x: number
  y: number
  range: number
  fuse: number
  maxFuse: number
  /** 剛放下時仍與此炸彈重疊的玩家，離開該格後自動移出 */
  passableBy: Set<string>
  /** 被踢飛時的滑動方向 */
  slideX: number
  slideY: number
}

export interface FlameCell {
  gx: number
  gy: number
  ownerId: string
  remaining: number
  maxDuration: number
  kind: 'center' | 'h' | 'v' | 'end-l' | 'end-r' | 'end-u' | 'end-d'
}

export interface PowerUp {
  id: number
  gx: number
  gy: number
  type: PowerUpType
  /** 剛從軟磚炸出時保護一小段時間，不被同一發火焰立刻燒毀 */
  protectedUntil: number
}

export interface CrushWarning {
  gx: number
  gy: number
  remaining: number
  maxDuration: number
}

export interface BombermanOptions {
  bombFuse?: number
  softDensity?: number
  hurryUpSec?: number
  mapSize?: number
  cols?: number
  rows?: number
}

export type BombermanEvent =
  | { type: 'bombPlace'; playerId: string; gx: number; gy: number }
  | { type: 'bombKick'; playerId: string; bombId: number; dx: number; dy: number }
  | { type: 'explode'; ownerId: string; gx: number; gy: number; chain: boolean; cells: { gx: number; gy: number }[] }
  | { type: 'pickup'; playerId: string; item: PowerUpType; gx: number; gy: number }
  | { type: 'shieldBreak'; playerId: string; gx: number; gy: number }
  | { type: 'eliminate'; playerId: string; killerId: string | null; cause: 'flame' | 'crush'; gx: number; gy: number }
  | { type: 'hurryUp' }
  | { type: 'crushDrop'; gx: number; gy: number }

const DIRS = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
] as const

export function playerSpeed(speedLevel: number): number {
  return BASE_SPEED + Math.min(MAX_SPEED_LEVEL, Math.max(0, speedLevel)) * SPEED_STEP
}

/** 產生從外圍內縮的順時針螺旋座標列表（涵蓋內部 1..cols-2, 1..rows-2） */
export function buildSpiralPath(cols = GRID_COLS, rows = GRID_ROWS): { gx: number; gy: number }[] {
  const path: { gx: number; gy: number }[] = []
  let left = 1
  let right = cols - 2
  let top = 1
  let bottom = rows - 2

  while (left <= right && top <= bottom) {
    for (let x = left; x <= right; x++) path.push({ gx: x, gy: top })
    top++
    for (let y = top; y <= bottom; y++) path.push({ gx: right, gy: y })
    right--
    if (top <= bottom) {
      for (let x = right; x >= left; x--) path.push({ gx: x, gy: bottom })
      bottom--
    }
    if (left <= right) {
      for (let y = bottom; y >= top; y--) path.push({ gx: left, gy: y })
      left++
    }
  }
  return path
}

export class BombermanLogic {
  readonly cols: number
  readonly rows: number
  readonly mapLabel: string
  readonly duration: number
  readonly bombFuse: number
  readonly hurryUpSec: number
  readonly humanIds: string[]
  readonly players: BomberPlayer[] = []

  grid: CellType[][] = []
  bombs: Bomb[] = []
  flames: FlameCell[] = []
  powerUps: PowerUp[] = []
  crushWarnings: CrushWarning[] = []

  hurryUpActive = false
  over = false
  private finishAt: number | null = null
  private nextId = 1
  private spiralPath: { gx: number; gy: number }[] = []
  private spiralIndex = 0
  private crushCooldown = 0
  private now = 0

  constructor(
    playerIds: string[],
    duration: number,
    private random: () => number,
    opts: BombermanOptions = {},
  ) {
    this.humanIds = [...playerIds]
    this.duration = Math.max(15, duration)
    this.bombFuse = opts.bombFuse ?? DEFAULT_BOMB_FUSE
    this.hurryUpSec = opts.hurryUpSec ?? Math.min(HURRY_UP_SECONDS, this.duration * 0.4)

    const allParticipants: { id: string; isBot: boolean }[] = playerIds.map((id) => ({ id, isBot: false }))
    if (playerIds.length === 1) {
      for (const bot of BOT_PROFILES) {
        allParticipants.push({ id: bot.id, isBot: true })
      }
    }

    const dim =
      opts.cols && opts.rows
        ? { cols: opts.cols, rows: opts.rows, label: `${opts.cols}×${opts.rows}` }
        : resolveMapDimensions(allParticipants.length, opts.mapSize ?? 0)
    this.cols = dim.cols
    this.rows = dim.rows
    this.mapLabel = dim.label

    const spawns = getSpawnPoints(this.cols, this.rows)
    const usedSpawns = allParticipants.slice(0, spawns.length)
    usedSpawns.forEach((entry, idx) => {
      const sp = spawns[idx]
      this.players.push({
        id: entry.id,
        isBot: entry.isBot,
        slot: idx,
        x: sp.gx + 0.5,
        y: sp.gy + 0.5,
        stickX: 0,
        stickY: 0,
        faceX: sp.gx <= Math.floor(this.cols / 2) ? 1 : -1,
        faceY: 0,
        alive: true,
        eliminatedAt: null,
        maxBombs: 1,
        flameRange: INITIAL_FLAME,
        speedLevel: 0,
        canKick: false,
        shield: false,
        invulnUntil: 0,
        kills: 0,
        bricksBroken: 0,
        itemsPicked: 0,
        botNextThink: 0.25 + idx * 0.08,
        botDirX: 0,
        botDirY: 0,
      })
    })

    this.generateMap(opts.softDensity ?? 0.65)
    this.spiralPath = buildSpiralPath(this.cols, this.rows)
  }

  private generateMap(softDensity: number) {
    this.grid = Array.from({ length: this.rows }, (_, y) =>
      Array.from({ length: this.cols }, (_, x) => {
        if (x === 0 || x === this.cols - 1 || y === 0 || y === this.rows - 1) return CELL_HARD
        if (x % 2 === 0 && y % 2 === 0) return CELL_HARD
        return CELL_EMPTY
      }),
    )

    const safeKeys = new Set<string>()
    for (const p of this.players) {
      const sx = Math.floor(p.x)
      const sy = Math.floor(p.y)
      const dx = sx <= Math.floor(this.cols / 2) ? 1 : -1
      const dy = sy <= Math.floor(this.rows / 2) ? 1 : -1
      // 保證自身與 L 型相鄰兩格皆清空，開局絕不卡死
      safeKeys.add(`${sx},${sy}`)
      if (this.inBounds(sx + dx, sy) && this.grid[sy][sx + dx] !== CELL_HARD) {
        safeKeys.add(`${sx + dx},${sy}`)
      }
      if (this.inBounds(sx, sy + dy) && this.grid[sy + dy][sx] !== CELL_HARD) {
        safeKeys.add(`${sx},${sy + dy}`)
      }
      // 額外保護反方向相鄰一格（若為空地），讓邊緣出生點同樣寬裕
      if (this.inBounds(sx - dx, sy) && this.grid[sy][sx - dx] !== CELL_HARD) {
        safeKeys.add(`${sx - dx},${sy}`)
      }
      if (this.inBounds(sx, sy - dy) && this.grid[sy - dy][sx] !== CELL_HARD) {
        safeKeys.add(`${sx},${sy - dy}`)
      }
    }

    for (let y = 1; y < this.rows - 1; y++) {
      for (let x = 1; x < this.cols - 1; x++) {
        if (this.grid[y][x] !== CELL_EMPTY) continue
        if (safeKeys.has(`${x},${y}`)) continue
        if (this.random() < softDensity) {
          this.grid[y][x] = CELL_SOFT
        }
      }
    }
  }

  inBounds(gx: number, gy: number): boolean {
    return gx >= 0 && gx < this.cols && gy >= 0 && gy < this.rows
  }

  cellAt(gx: number, gy: number): CellType {
    if (!this.inBounds(gx, gy)) return CELL_HARD
    return this.grid[gy][gx]
  }

  player(id: string): BomberPlayer | undefined {
    return this.players.find((p) => p.id === id)
  }

  activeBombsOf(playerId: string): number {
    let count = 0
    for (const b of this.bombs) {
      if (b.ownerId === playerId) count++
    }
    return count
  }

  bombAt(gx: number, gy: number): Bomb | undefined {
    return this.bombs.find((b) => b.gx === gx && b.gy === gy)
  }

  setStick(playerId: string, x: number, y: number) {
    const p = this.player(playerId)
    if (!p || !p.alive) return
    p.stickX = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0
    p.stickY = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0
  }

  release(playerId: string) {
    const p = this.player(playerId)
    if (!p) return
    p.stickX = 0
    p.stickY = 0
  }

  placeBomb(playerId: string): BombermanEvent | null {
    if (this.over) return null
    const p = this.player(playerId)
    if (!p || !p.alive) return null
    if (this.activeBombsOf(playerId) >= p.maxBombs) return null

    const gx = Math.floor(p.x)
    const gy = Math.floor(p.y)
    if (!this.inBounds(gx, gy) || this.grid[gy][gx] !== CELL_EMPTY) return null
    if (this.bombAt(gx, gy)) return null

    const passableBy = new Set<string>()
    for (const other of this.players) {
      if (!other.alive) continue
      if (this.playerOverlapsCell(other.x, other.y, gx, gy)) {
        passableBy.add(other.id)
      }
    }

    const bomb: Bomb = {
      id: this.nextId++,
      ownerId: p.id,
      gx,
      gy,
      x: gx + 0.5,
      y: gy + 0.5,
      range: p.flameRange,
      fuse: this.bombFuse,
      maxFuse: this.bombFuse,
      passableBy,
      slideX: 0,
      slideY: 0,
    }
    this.bombs.push(bomb)
    return { type: 'bombPlace', playerId: p.id, gx, gy }
  }

  step(dt: number, now: number): BombermanEvent[] {
    this.now = now
    const events: BombermanEvent[] = []
    if (this.over) return events

    // 1. AI 決策
    for (const p of this.players) {
      if (p.isBot && p.alive) {
        this.updateBot(p, now, events)
      }
    }

    // 2. 玩家移動（含轉角輔助滑動 + 踢炸彈）
    for (const p of this.players) {
      if (!p.alive) continue
      this.movePlayer(p, dt, events)
    }

    // 3. 更新炸彈穿出狀態（玩家離開該格後成為不可穿越阻擋）
    for (const b of this.bombs) {
      for (const pid of [...b.passableBy]) {
        const p = this.player(pid)
        if (!p || !p.alive || !this.playerOverlapsCell(p.x, p.y, b.gx, b.gy)) {
          b.passableBy.delete(pid)
        }
      }
    }

    // 4. 更新滑動中的炸彈（被踢的炸彈）
    this.updateSlidingBombs(dt, events)

    // 5. 炸彈引線倒數與引爆（含連鎖引爆）
    const toDetonate: number[] = []
    for (const b of this.bombs) {
      b.fuse -= dt
      if (b.fuse <= 0) toDetonate.push(b.id)
    }
    if (toDetonate.length > 0) {
      this.detonateQueue(toDetonate, now, events)
    }

    // 6. 火焰倒數與清除
    for (let i = this.flames.length - 1; i >= 0; i--) {
      this.flames[i].remaining -= dt
      if (this.flames[i].remaining <= 0) {
        this.flames.splice(i, 1)
      }
    }

    // 7. 火焰命中判定（玩家傷害/護盾/淘汰 + 引燃滑進火焰的炸彈）
    this.checkFlameHits(now, events)

    // 8. 道具拾取判定
    this.checkPowerUpPickups(events)

    // 9. Hurry Up 縮圈落石
    this.updateHurryUp(dt, now, events)

    // 10. 勝負結束判定
    this.checkMatchEnd(now)

    return events
  }

  private playerOverlapsCell(x: number, y: number, gx: number, gy: number, half = PLAYER_HALF): boolean {
    return x + half > gx && x - half < gx + 1 && y + half > gy && y - half < gy + 1
  }

  private isSolidForPlayer(p: BomberPlayer, gx: number, gy: number): boolean {
    if (!this.inBounds(gx, gy)) return true
    const cell = this.grid[gy][gx]
    if (cell !== CELL_EMPTY) return true
    const b = this.bombAt(gx, gy)
    if (b && !b.passableBy.has(p.id)) return true
    return false
  }

  private canStandAt(p: BomberPlayer, x: number, y: number): boolean {
    const eps = 1e-4
    const minX = Math.floor(x - PLAYER_HALF + eps)
    const maxX = Math.floor(x + PLAYER_HALF - eps)
    const minY = Math.floor(y - PLAYER_HALF + eps)
    const maxY = Math.floor(y + PLAYER_HALF - eps)
    for (let gy = minY; gy <= maxY; gy++) {
      for (let gx = minX; gx <= maxX; gx++) {
        if (this.isSolidForPlayer(p, gx, gy)) return false
      }
    }
    return true
  }

  private movePlayer(p: BomberPlayer, dt: number, events: BombermanEvent[]) {
    const ax = p.stickX
    const ay = p.stickY
    const mag = Math.hypot(ax, ay)
    if (mag < DEADZONE) return

    let dirX = 0
    let dirY = 0
    if (Math.abs(ax) >= Math.abs(ay)) {
      dirX = ax > 0 ? 1 : -1
    } else {
      dirY = ay > 0 ? 1 : -1
    }
    p.faceX = dirX
    p.faceY = dirY

    const stepDist = playerSpeed(p.speedLevel) * dt
    const nx = p.x + dirX * stepDist
    const ny = p.y + dirY * stepDist

    if (this.canStandAt(p, nx, ny)) {
      p.x = nx
      p.y = ny
      return
    }

    // 嘗試踢炸彈（若前方阻擋的是靜止炸彈且玩家有踢彈能力）
    if (p.canKick) {
      const kicked = this.tryKickBomb(p, dirX, dirY, events)
      if (kicked) return
    }

    // Corner Sliding（轉角輔助對齊）：避免被柱子邊角卡住
    if (dirX !== 0) {
      const gx = Math.floor(p.x)
      const gy = Math.floor(p.y)
      const targetGx = gx + dirX
      const centerY = gy + 0.5
      const offsetY = p.y - centerY

      if (!this.isSolidForPlayer(p, targetGx, gy) && Math.abs(offsetY) <= CORNER_TOLERANCE) {
        // 正前方格子可通行，只需向當前格中心滑動對齊
        const slide = Math.sign(-offsetY) * Math.min(Math.abs(offsetY), stepDist)
        if (this.canStandAt(p, p.x, p.y + slide)) {
          p.y += slide
          // 對齊後嘗試稍微前進
          const remain = stepDist - Math.abs(slide)
          if (remain > 0 && this.canStandAt(p, p.x + dirX * remain, p.y)) {
            p.x += dirX * remain
          }
        }
      } else {
        // 正前方被柱子擋住，檢查相鄰上下通道是否開通
        const altDir = offsetY > 0.05 ? 1 : offsetY < -0.05 ? -1 : 0
        if (altDir !== 0 && !this.isSolidForPlayer(p, targetGx, gy + altDir)) {
          const slide = altDir * stepDist
          if (this.canStandAt(p, p.x, p.y + slide)) {
            p.y += slide
          }
        }
      }
    } else if (dirY !== 0) {
      const gx = Math.floor(p.x)
      const gy = Math.floor(p.y)
      const targetGy = gy + dirY
      const centerX = gx + 0.5
      const offsetX = p.x - centerX

      if (!this.isSolidForPlayer(p, gx, targetGy) && Math.abs(offsetX) <= CORNER_TOLERANCE) {
        const slide = Math.sign(-offsetX) * Math.min(Math.abs(offsetX), stepDist)
        if (this.canStandAt(p, p.x + slide, p.y)) {
          p.x += slide
          const remain = stepDist - Math.abs(slide)
          if (remain > 0 && this.canStandAt(p, p.x, p.y + dirY * remain)) {
            p.y += dirY * remain
          }
        }
      } else {
        const altDir = offsetX > 0.05 ? 1 : offsetX < -0.05 ? -1 : 0
        if (altDir !== 0 && !this.isSolidForPlayer(p, gx + altDir, targetGy)) {
          const slide = altDir * stepDist
          if (this.canStandAt(p, p.x + slide, p.y)) {
            p.x += slide
          }
        }
      }
    }
  }

  private tryKickBomb(p: BomberPlayer, dirX: number, dirY: number, events: BombermanEvent[]): boolean {
    const gx = Math.floor(p.x)
    const gy = Math.floor(p.y)
    const targetGx = gx + dirX
    const targetGy = gy + dirY
    const bomb = this.bombAt(targetGx, targetGy)
    if (!bomb || bomb.passableBy.has(p.id)) return false
    if (bomb.slideX !== 0 || bomb.slideY !== 0) return false

    const nextGx = targetGx + dirX
    const nextGy = targetGy + dirY
    if (!this.canBombSlideInto(nextGx, nextGy, bomb.id)) return false

    bomb.slideX = dirX
    bomb.slideY = dirY
    events.push({ type: 'bombKick', playerId: p.id, bombId: bomb.id, dx: dirX, dy: dirY })
    return true
  }

  private canBombSlideInto(gx: number, gy: number, selfId: number): boolean {
    if (!this.inBounds(gx, gy)) return false
    if (this.grid[gy][gx] !== CELL_EMPTY) return false
    if (this.bombs.some((b) => b.id !== selfId && b.gx === gx && b.gy === gy)) return false
    if (this.players.some((p) => p.alive && this.playerOverlapsCell(p.x, p.y, gx, gy, 0.28))) return false
    return true
  }

  private updateSlidingBombs(dt: number, events: BombermanEvent[]) {
    const detonateNow: number[] = []
    for (const b of this.bombs) {
      if (b.slideX === 0 && b.slideY === 0) continue

      const dist = KICK_SPEED * dt
      const nx = b.x + b.slideX * dist
      const ny = b.y + b.slideY * dist
      const nextGx = Math.floor(nx + b.slideX * 0.45)
      const nextGy = Math.floor(ny + b.slideY * 0.45)

      if ((nextGx !== b.gx || nextGy !== b.gy) && !this.canBombSlideInto(nextGx, nextGy, b.id)) {
        b.x = b.gx + 0.5
        b.y = b.gy + 0.5
        b.slideX = 0
        b.slideY = 0
      } else {
        b.x = nx
        b.y = ny
        b.gx = Math.floor(b.x)
        b.gy = Math.floor(b.y)
        // 滑進火焰立即引爆
        if (this.flames.some((f) => f.gx === b.gx && f.gy === b.gy)) {
          detonateNow.push(b.id)
        }
      }
    }
    if (detonateNow.length > 0) {
      this.detonateQueue(detonateNow, this.now, events)
    }
  }

  private detonateQueue(initialIds: number[], now: number, events: BombermanEvent[]) {
    const queue = [...initialIds]
    const processed = new Set<number>()
    let waveIndex = 0

    while (queue.length > 0) {
      const id = queue.shift()!
      if (processed.has(id)) continue
      const idx = this.bombs.findIndex((b) => b.id === id)
      if (idx === -1) continue

      processed.add(id)
      const bomb = this.bombs[idx]
      this.bombs.splice(idx, 1)
      const isChain = waveIndex >= initialIds.length
      waveIndex++

      const blastCells: { gx: number; gy: number }[] = [{ gx: bomb.gx, gy: bomb.gy }]
      this.addFlame(bomb.gx, bomb.gy, bomb.ownerId, 'center')

      const dirs: { dx: number; dy: number; mid: FlameCell['kind']; end: FlameCell['kind'] }[] = [
        { dx: 1, dy: 0, mid: 'h', end: 'end-r' },
        { dx: -1, dy: 0, mid: 'h', end: 'end-l' },
        { dx: 0, dy: 1, mid: 'v', end: 'end-d' },
        { dx: 0, dy: -1, mid: 'v', end: 'end-u' },
      ]

      for (const d of dirs) {
        for (let step = 1; step <= bomb.range; step++) {
          const tx = bomb.gx + d.dx * step
          const ty = bomb.gy + d.dy * step
          if (!this.inBounds(tx, ty)) break

          const cell = this.grid[ty][tx]
          if (cell === CELL_HARD || cell === CELL_CRUSH) break

          const kind = step === bomb.range ? d.end : d.mid
          this.addFlame(tx, ty, bomb.ownerId, kind)
          blastCells.push({ gx: tx, gy: ty })

          if (cell === CELL_SOFT) {
            this.grid[ty][tx] = CELL_EMPTY
            const owner = this.player(bomb.ownerId)
            if (owner) owner.bricksBroken++
            this.maybeSpawnPowerUp(tx, ty, now)
            break
          }

          // 連鎖引爆其他炸彈
          const hitBomb = this.bombs.find((b) => b.gx === tx && b.gy === ty && !processed.has(b.id))
          if (hitBomb) {
            queue.push(hitBomb.id)
          }

          // 燒毀原本已掉在地上的舊道具（不燒毀剛從這發火焰爆出的道具）
          for (let pi = this.powerUps.length - 1; pi >= 0; pi--) {
            const pu = this.powerUps[pi]
            if (pu.gx === tx && pu.gy === ty && now >= pu.protectedUntil) {
              this.powerUps.splice(pi, 1)
            }
          }
        }
      }

      events.push({
        type: 'explode',
        ownerId: bomb.ownerId,
        gx: bomb.gx,
        gy: bomb.gy,
        chain: isChain,
        cells: blastCells,
      })
    }
  }

  private addFlame(gx: number, gy: number, ownerId: string, kind: FlameCell['kind']) {
    const existing = this.flames.find((f) => f.gx === gx && f.gy === gy)
    if (existing) {
      existing.remaining = FLAME_DURATION
      existing.ownerId = ownerId
      if (kind === 'center') existing.kind = 'center'
      return
    }
    this.flames.push({
      gx,
      gy,
      ownerId,
      remaining: FLAME_DURATION,
      maxDuration: FLAME_DURATION,
      kind,
    })
  }

  private maybeSpawnPowerUp(gx: number, gy: number, now: number) {
    if (this.random() >= POWERUP_DROP_RATE) return
    const r = this.random()
    let type: PowerUpType = 'bomb'
    if (r < 0.3) type = 'bomb'
    else if (r < 0.6) type = 'flame'
    else if (r < 0.82) type = 'speed'
    else if (r < 0.91) type = 'kick'
    else type = 'shield'

    this.powerUps.push({
      id: this.nextId++,
      gx,
      gy,
      type,
      protectedUntil: now + FLAME_DURATION + 0.1,
    })
  }

  private checkFlameHits(now: number, events: BombermanEvent[]) {
    if (this.flames.length === 0) return

    for (const p of this.players) {
      if (!p.alive) continue
      if (now < p.invulnUntil) continue

      const hitFlame = this.flames.find((f) => this.playerOverlapsCell(p.x, p.y, f.gx, f.gy, 0.24))
      if (!hitFlame) continue

      if (p.shield) {
        p.shield = false
        p.invulnUntil = now + SHIELD_INVULN_SEC
        events.push({ type: 'shieldBreak', playerId: p.id, gx: Math.floor(p.x), gy: Math.floor(p.y) })
        continue
      }

      p.alive = false
      p.eliminatedAt = now
      p.stickX = 0
      p.stickY = 0
      const killerId = hitFlame.ownerId !== p.id ? hitFlame.ownerId : null
      if (killerId) {
        const killer = this.player(killerId)
        if (killer) killer.kills++
      }
      events.push({
        type: 'eliminate',
        playerId: p.id,
        killerId,
        cause: 'flame',
        gx: Math.floor(p.x),
        gy: Math.floor(p.y),
      })
    }
  }

  private checkPowerUpPickups(events: BombermanEvent[]) {
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const pu = this.powerUps[i]
      const picker = this.players.find((p) => p.alive && Math.floor(p.x) === pu.gx && Math.floor(p.y) === pu.gy)
      if (!picker) continue

      this.powerUps.splice(i, 1)
      picker.itemsPicked++
      if (pu.type === 'bomb') picker.maxBombs = Math.min(MAX_BOMBS, picker.maxBombs + 1)
      else if (pu.type === 'flame') picker.flameRange = Math.min(MAX_FLAME, picker.flameRange + 1)
      else if (pu.type === 'speed') picker.speedLevel = Math.min(MAX_SPEED_LEVEL, picker.speedLevel + 1)
      else if (pu.type === 'kick') picker.canKick = true
      else if (pu.type === 'shield') picker.shield = true

      events.push({ type: 'pickup', playerId: picker.id, item: pu.type, gx: pu.gx, gy: pu.gy })
    }
  }

  private updateHurryUp(dt: number, now: number, events: BombermanEvent[]) {
    const remaining = this.duration - now
    if (!this.hurryUpActive && remaining <= this.hurryUpSec) {
      this.hurryUpActive = true
      this.crushCooldown = 0.2
      events.push({ type: 'hurryUp' })
    }

    if (!this.hurryUpActive) return

    // 推進已有警戒
    for (let i = this.crushWarnings.length - 1; i >= 0; i--) {
      const w = this.crushWarnings[i]
      w.remaining -= dt
      if (w.remaining <= 0) {
        this.crushWarnings.splice(i, 1)
        this.dropCrushBlock(w.gx, w.gy, now, events)
      }
    }

    // 排程下一顆螺旋落石（保留最中央 3×3 以外的所有格子，或直到最後 9 格前）
    const maxCrushCount = Math.max(0, this.spiralPath.length - 9)
    this.crushCooldown -= dt
    while (this.crushCooldown <= 0 && this.spiralIndex < maxCrushCount) {
      const target = this.spiralPath[this.spiralIndex++]
      this.crushCooldown += CRUSH_INTERVAL
      if (this.grid[target.gy][target.gx] === CELL_CRUSH) continue
      this.crushWarnings.push({
        gx: target.gx,
        gy: target.gy,
        remaining: CRUSH_WARNING,
        maxDuration: CRUSH_WARNING,
      })
    }
  }

  private dropCrushBlock(gx: number, gy: number, now: number, events: BombermanEvent[]) {
    this.grid[gy][gx] = CELL_CRUSH
    // 移除該格上的炸彈與道具
    this.bombs = this.bombs.filter((b) => !(b.gx === gx && b.gy === gy))
    this.powerUps = this.powerUps.filter((pu) => !(pu.gx === gx && pu.gy === gy))
    events.push({ type: 'crushDrop', gx, gy })

    // 壓死該格上的玩家
    for (const p of this.players) {
      if (!p.alive) continue
      if (Math.floor(p.x) === gx && Math.floor(p.y) === gy) {
        p.alive = false
        p.eliminatedAt = now
        p.stickX = 0
        p.stickY = 0
        events.push({ type: 'eliminate', playerId: p.id, killerId: null, cause: 'crush', gx, gy })
      }
    }
  }

  private checkMatchEnd(now: number) {
    if (now >= this.duration) {
      this.over = true
      return
    }

    const alivePlayers = this.players.filter((p) => p.alive)
    const humanAlive = this.humanIds.filter((id) => this.player(id)?.alive)
    const shouldFinish =
      alivePlayers.length <= 1 ||
      (this.humanIds.length === 1 && humanAlive.length === 0)

    if (shouldFinish) {
      if (this.finishAt === null) {
        this.finishAt = now + FINISH_DELAY
      } else if (now >= this.finishAt) {
        this.over = true
      }
    }
  }

  isOver(now: number): boolean {
    return this.over || now >= this.duration
  }

  /** 計算所有真人玩家的最終分數 */
  scores(): Record<string, number> {
    const aliveAll = this.players.filter((p) => p.alive)
    const soleWinnerId = aliveAll.length === 1 ? aliveAll[0].id : null
    const out: Record<string, number> = {}

    for (const id of this.humanIds) {
      const p = this.player(id)
      if (!p) {
        out[id] = 0
        continue
      }
      const survived = p.alive ? Math.min(this.now, this.duration) : (p.eliminatedAt ?? 0)
      const aliveBonus = p.alive ? 1000 : 0
      const winnerBonus = p.id === soleWinnerId ? 500 : 0
      out[id] = Math.round(aliveBonus + winnerBonus + survived * 10 + p.kills * 250 + p.bricksBroken * 15 + p.itemsPicked * 40)
    }
    return out
  }

  details(): Record<string, string> {
    const aliveAll = this.players.filter((p) => p.alive)
    const soleWinnerId = aliveAll.length === 1 ? aliveAll[0].id : null
    const points = this.scores() // 名次看總分，只寫存活秒數會看不出誰贏在哪
    const out: Record<string, string> = {}

    for (const id of this.humanIds) {
      const p = this.player(id)
      if (!p) continue
      const status =
        p.id === soleWinnerId
          ? '🏆 勝出'
          : p.alive
            ? '存活'
            : `💀 ${(p.eliminatedAt ?? 0).toFixed(1)}s`
      out[id] = `${status}｜${p.kills} 擊殺｜${p.bricksBroken} 磚｜${points[id]} 分`
    }
    return out
  }

  // ==================== 基礎 AI 機器人（單人練習補位） ====================

  private buildDangerSet(extraBomb?: { gx: number; gy: number; range: number }): Set<string> {
    const danger = new Set<string>()
    for (const f of this.flames) danger.add(`${f.gx},${f.gy}`)
    for (const w of this.crushWarnings) danger.add(`${w.gx},${w.gy}`)

    const allBombs = extraBomb
      ? [...this.bombs, { gx: extraBomb.gx, gy: extraBomb.gy, range: extraBomb.range }]
      : this.bombs

    for (const b of allBombs) {
      danger.add(`${b.gx},${b.gy}`)
      for (const d of DIRS) {
        for (let step = 1; step <= b.range; step++) {
          const tx = b.gx + d.dx * step
          const ty = b.gy + d.dy * step
          if (!this.inBounds(tx, ty)) break
          const cell = this.grid[ty][tx]
          if (cell === CELL_HARD || cell === CELL_CRUSH) break
          danger.add(`${tx},${ty}`)
          if (cell === CELL_SOFT) break
        }
      }
    }
    return danger
  }

  private findFirstStepBFS(
    p: BomberPlayer,
    startGx: number,
    startGy: number,
    isGoal: (gx: number, gy: number) => boolean,
    avoidSet?: Set<string>,
    maxDepth = 10,
  ): { dx: number; dy: number } | null {
    const visited = new Set<string>([`${startGx},${startGy}`])
    const queue: { gx: number; gy: number; firstDx: number; firstDy: number; depth: number }[] = [
      { gx: startGx, gy: startGy, firstDx: 0, firstDy: 0, depth: 0 },
    ]

    while (queue.length > 0) {
      const cur = queue.shift()!
      if (cur.depth > 0 && isGoal(cur.gx, cur.gy)) {
        return { dx: cur.firstDx, dy: cur.firstDy }
      }
      if (cur.depth >= maxDepth) continue

      for (const d of DIRS) {
        const nx = cur.gx + d.dx
        const ny = cur.gy + d.dy
        const key = `${nx},${ny}`
        if (visited.has(key)) continue
        if (this.isSolidForPlayer(p, nx, ny)) continue
        if (avoidSet && avoidSet.has(key)) continue
        visited.add(key)
        queue.push({
          gx: nx,
          gy: ny,
          firstDx: cur.depth === 0 ? d.dx : cur.firstDx,
          firstDy: cur.depth === 0 ? d.dy : cur.firstDy,
          depth: cur.depth + 1,
        })
      }
    }
    return null
  }

  private updateBot(p: BomberPlayer, now: number, events: BombermanEvent[]) {
    if (now < p.botNextThink) {
      p.stickX = p.botDirX
      p.stickY = p.botDirY
      return
    }
    p.botNextThink = now + 0.12

    const gx = Math.floor(p.x)
    const gy = Math.floor(p.y)
    const danger = this.buildDangerSet()

    // 1. 身處危險格：立刻尋找最近安全格逃命
    if (danger.has(`${gx},${gy}`)) {
      const escape = this.findFirstStepBFS(p, gx, gy, (x, y) => !danger.has(`${x},${y}`), undefined, 10)
      if (escape) {
        p.botDirX = escape.dx
        p.botDirY = escape.dy
      } else {
        p.botDirX = 0
        p.botDirY = 0
      }
      p.stickX = p.botDirX
      p.stickY = p.botDirY
      return
    }

    // 2. 尋找鄰近安全道具
    const itemStep = this.findFirstStepBFS(
      p,
      gx,
      gy,
      (x, y) => this.powerUps.some((pu) => pu.gx === x && pu.gy === y),
      danger,
      6,
    )
    if (itemStep) {
      p.botDirX = itemStep.dx
      p.botDirY = itemStep.dy
      p.stickX = p.botDirX
      p.stickY = p.botDirY
      return
    }

    // 3. 檢查身邊是否有軟磚或敵人，若放炸彈後確定能逃生就放炸彈
    const hasAdjacentTarget = DIRS.some((d) => {
      const tx = gx + d.dx
      const ty = gy + d.dy
      if (this.cellAt(tx, ty) === CELL_SOFT) return true
      return this.players.some(
        (other) => other.id !== p.id && other.alive && Math.abs(Math.floor(other.x) - gx) + Math.abs(Math.floor(other.y) - gy) <= p.flameRange,
      )
    })

    if (hasAdjacentTarget && this.activeBombsOf(p.id) < p.maxBombs && !this.bombAt(gx, gy)) {
      const futureDanger = this.buildDangerSet({ gx, gy, range: p.flameRange })
      const escapeAfter = this.findFirstStepBFS(p, gx, gy, (x, y) => !futureDanger.has(`${x},${y}`), undefined, 6)
      if (escapeAfter) {
        const ev = this.placeBomb(p.id)
        if (ev) events.push(ev)
        p.botDirX = escapeAfter.dx
        p.botDirY = escapeAfter.dy
        p.stickX = p.botDirX
        p.stickY = p.botDirY
        return
      }
    }

    // 4. 朝向可炸軟磚或最近對手移動（避開危險格）
    const chaseStep = this.findFirstStepBFS(
      p,
      gx,
      gy,
      (x, y) =>
        DIRS.some((d) => this.cellAt(x + d.dx, y + d.dy) === CELL_SOFT) ||
        this.players.some((o) => o.id !== p.id && o.alive && Math.floor(o.x) === x && Math.floor(o.y) === y),
      danger,
      12,
    )
    if (chaseStep) {
      p.botDirX = chaseStep.dx
      p.botDirY = chaseStep.dy
    } else {
      p.botDirX = 0
      p.botDirY = 0
    }
    p.stickX = p.botDirX
    p.stickY = p.botDirY
  }
}
