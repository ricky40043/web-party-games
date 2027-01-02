export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
export type GameMode = 'classic' | 'timed'
export type TimedWinCondition = 'length' | 'score'

export interface GridPoint {
  x: number
  y: number
}

export interface FoodItem {
  x: number
  y: number
  type: 'regular' | 'corpse'
  ownerId?: string
  expiresAt?: number // 邏輯時間（秒）
}

export type DeathCauseType = 'wall' | 'self' | 'body' | 'head_collision' | 'disconnect' | 'bullet'

export interface BulletState {
  id: string
  playerId: string
  x: number
  y: number
  dx: number
  dy: number
  color: string
  checkSpawnTile?: boolean
}

export interface DeathCause {
  type: DeathCauseType
  killerId?: string | null
  killerName?: string
}

export interface SnakePlayerInit {
  id: string
  name: string
  color: string
  isBot?: boolean
}

export interface SnakeState {
  playerId: string
  name: string
  color: string
  isBot: boolean
  body: GridPoint[]
  direction: Direction
  nextDirection: Direction
  directionQueue: Direction[]
  alive: boolean
  score: number
  lengthAtDeath: number | null
  deathCause: DeathCause | null
  invincibleUntil: number | null // 邏輯時間（秒）
  pendingRespawn: { x: number; y: number; dir: Direction } | null
  boostActive: boolean
  lastBoostDeductAt: number | null // 上次加速扣尾巴的邏輯時間（秒）
}

export interface DeathLogEntry {
  playerId: string
  length: number
  score: number
  tick: number
  cause: DeathCause
}

export interface SnakeEvent {
  type: 'eat' | 'death' | 'respawn' | 'bounce' | 'shoot' | 'bullet_hit'
  playerId: string
  x: number
  y: number
  color: string
  name: string
  foodType?: 'regular' | 'corpse'
  cause?: DeathCause
  bodySnapshot?: GridPoint[]
  killerId?: string
  killerName?: string
  killed?: boolean
}

export interface EnqueueResult {
  accepted: boolean
  reason?: 'not_alive' | 'invalid_direction' | 'same_direction' | 'opposite_direction' | 'queue_full'
  queued?: number
  direction?: Direction
}

export interface SnakeGameConfig {
  gridSize?: number
  tickSec?: number
  foodCount?: number
  mode?: GameMode
  duration?: number
  timedWinCondition?: TimedWinCondition
  wallDeath?: boolean
  attackEnabled?: boolean
  boostEnabled?: boolean
  respawnDelaySec?: number
  invincibleSec?: number
  corpseExpireSec?: number
}

export const DEFAULT_GRID_SIZE = 20
/** 5 人以上沒選地圖時用大地圖，開場才有時間反應 */
export const CROWD_GRID_SIZE = 30
export const CROWD_PLAYERS = 5
export const defaultGridSize = (players: number) => (players >= CROWD_PLAYERS ? CROWD_GRID_SIZE : DEFAULT_GRID_SIZE)
export const DEFAULT_TICK_MS = 100
export const DEFAULT_TICK_SEC = DEFAULT_TICK_MS / 1000
export const DEFAULT_FOOD_COUNT = 3
export const DEFAULT_CORPSE_EXPIRE_SEC = 10
export const DEFAULT_RESPAWN_DELAY_SEC = 6
export const DEFAULT_INVINCIBLE_SEC = 5
export const RESPAWN_SAFE_RADIUS = 5
export const MAX_QUEUED_DIRECTIONS = 2
export const FOOD_SCORE = 10
export const BULLET_SPEED = 2
export const BULLET_DAMAGE_SEGMENTS = 3
export const BOOST_DEDUCT_INTERVAL_SEC = 2.0

export const DIR_DELTA: Record<Direction, { dx: number; dy: number }> = {
  UP: { dx: 0, dy: -1 },
  DOWN: { dx: 0, dy: 1 },
  LEFT: { dx: -1, dy: 0 },
  RIGHT: { dx: 1, dy: 0 },
}

export const OPPOSITE_DIR: Record<Direction, Direction> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
}

const ALL_DIRS: readonly Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT']

export function normalizeDirection(dir: string | null | undefined): Direction | null {
  const upper = String(dir ?? '').toUpperCase()
  if (upper === 'UP' || upper === 'DOWN' || upper === 'LEFT' || upper === 'RIGHT') {
    return upper
  }
  return null
}

export interface SpawnConfig {
  startX: number
  startY: number
  dir: Direction
}

export const MAX_SPAWNS = 16

/**
 * 開場出生點。全員不操作時不會有人撞到別人，且每人撞牆前的路程相同：
 * - 撞牆即死、4 人以下：四個角落繞同一個方向（路線不交會）。
 * - 撞牆即死、5 人以上：每人一條直的跑道，上下交錯出發，跑道互不交叉。
 * - 撞牆反彈：全員沿最外圈同方向前進；到牆角只剩一個方向可轉，不會隨機互撞。
 */
export function getSpawnConfigs(gridSize: number, count = MAX_SPAWNS, wallDeath = true): SpawnConfig[] {
  const m = 2
  const last = gridSize - 1
  const far = last - m
  const n = Math.max(1, Math.min(MAX_SPAWNS, count))
  if (!wallDeath) {
    const perSide = Math.ceil(n / 4)
    // 順時針四邊，o 為離該邊起點的格數；先排滿對邊，人少時距離最遠
    const sides: Array<(o: number) => SpawnConfig> = [
      (o) => ({ startX: o, startY: 0, dir: 'RIGHT' }),
      (o) => ({ startX: last - o, startY: last, dir: 'LEFT' }),
      (o) => ({ startX: last, startY: o, dir: 'DOWN' }),
      (o) => ({ startX: 0, startY: last - o, dir: 'UP' }),
    ]
    return Array.from({ length: perSide }, (_, j) => m + Math.floor((j * last) / perSide))
      .flatMap((o) => sides.map((side) => side(o)))
  }
  if (n <= 4) {
    return [
      { startX: m, startY: m, dir: 'RIGHT' },
      { startX: far, startY: far, dir: 'LEFT' },
      { startX: far, startY: m, dir: 'DOWN' },
      { startX: m, startY: far, dir: 'UP' },
    ]
  }
  return Array.from({ length: n }, (_, i) => {
    const startX = Math.floor(((i + 0.5) * gridSize) / n)
    return i % 2 === 0
      ? { startX, startY: m, dir: 'DOWN' as const }
      : { startX, startY: far, dir: 'UP' as const }
  })
}

export function buildInitialBody(startX: number, startY: number, dir: Direction): GridPoint[] {
  const d = DIR_DELTA[dir]
  return [
    { x: startX, y: startY },
    { x: startX - d.dx, y: startY - d.dy },
    { x: startX - d.dx * 2, y: startY - d.dy * 2 },
  ]
}

function getPerpendicularDirs(dir: Direction): [Direction, Direction] {
  return dir === 'UP' || dir === 'DOWN' ? ['LEFT', 'RIGHT'] : ['UP', 'DOWN']
}

export function enqueueDirection(snake: SnakeState, rawDirection: string): EnqueueResult {
  if (!snake.alive) return { accepted: false, reason: 'not_alive' }
  const normalized = normalizeDirection(rawDirection)
  if (!normalized) return { accepted: false, reason: 'invalid_direction' }

  const baseDirection =
    snake.directionQueue.length > 0
      ? snake.directionQueue[snake.directionQueue.length - 1]!
      : snake.direction

  if (normalized === baseDirection) return { accepted: false, reason: 'same_direction' }
  if (OPPOSITE_DIR[baseDirection] === normalized) return { accepted: false, reason: 'opposite_direction' }
  if (snake.directionQueue.length >= MAX_QUEUED_DIRECTIONS) return { accepted: false, reason: 'queue_full' }

  snake.directionQueue.push(normalized)
  snake.nextDirection = snake.directionQueue[0] ?? snake.direction
  return { accepted: true, queued: snake.directionQueue.length, direction: normalized }
}

export function consumeDirection(snake: SnakeState): Direction | null {
  let applied: Direction | null = null
  while (snake.directionQueue.length > 0 && !applied) {
    const candidate = snake.directionQueue.shift()!
    if (candidate === snake.direction) continue
    if (OPPOSITE_DIR[snake.direction] === candidate) continue
    snake.direction = candidate
    applied = candidate
  }
  snake.nextDirection = snake.directionQueue[0] ?? snake.direction
  return applied
}

export function resetDirectionQueue(snake: SnakeState, dir: Direction): void {
  snake.directionQueue = []
  snake.direction = dir
  snake.nextDirection = dir
}

export class OnlineSnakeLogic {
  readonly gridSize: number
  readonly tickSec: number
  readonly foodCount: number
  readonly mode: GameMode
  readonly duration: number
  readonly timedWinCondition: TimedWinCondition
  readonly wallDeath: boolean
  readonly attackEnabled: boolean
  readonly boostEnabled: boolean
  readonly respawnDelaySec: number
  readonly invincibleSec: number
  readonly corpseExpireSec: number

  readonly snakes: Map<string, SnakeState> = new Map()
  readonly playerOrder: string[] = []
  readonly humanIds: string[] = []
  food: FoodItem[] = []
  bullets: BulletState[] = []
  deathLog: DeathLogEntry[] = []
  respawnQueue: Map<string, number> = new Map() // playerId -> respawnAt (邏輯秒)

  tickCount = 0
  private readonly lastShot = new Map<string, number>()
  now = 0
  finished = false

  private tickAccumulator = 0
  private bulletIdCounter = 0
  private rng: () => number

  constructor(
    players: SnakePlayerInit[],
    rng: () => number = Math.random,
    config: SnakeGameConfig = {},
  ) {
    this.rng = rng
    this.gridSize = Math.max(12, Math.min(40, config.gridSize ?? DEFAULT_GRID_SIZE))
    this.tickSec = config.tickSec ?? DEFAULT_TICK_SEC
    this.foodCount = Math.max(1, Math.min(10, config.foodCount ?? DEFAULT_FOOD_COUNT))
    this.mode = config.mode ?? 'classic'
    this.duration = config.duration ?? 60
    this.timedWinCondition = config.timedWinCondition ?? 'length'
    this.wallDeath = config.wallDeath ?? true
    this.attackEnabled = config.attackEnabled ?? false
    this.boostEnabled = config.boostEnabled ?? false
    this.respawnDelaySec = config.respawnDelaySec ?? DEFAULT_RESPAWN_DELAY_SEC
    this.invincibleSec = config.invincibleSec ?? DEFAULT_INVINCIBLE_SEC
    this.corpseExpireSec = config.corpseExpireSec ?? DEFAULT_CORPSE_EXPIRE_SEC

    const spawns = getSpawnConfigs(this.gridSize, players.length, this.wallDeath)
    players.forEach((p, idx) => {
      const spawn = spawns[idx % spawns.length]!
      const snake: SnakeState = {
        playerId: p.id,
        name: p.name,
        color: p.color,
        isBot: Boolean(p.isBot),
        body: buildInitialBody(spawn.startX, spawn.startY, spawn.dir),
        direction: spawn.dir,
        nextDirection: spawn.dir,
        directionQueue: [],
        alive: true,
        score: 0,
        lengthAtDeath: null,
        deathCause: null,
        invincibleUntil: null,
        pendingRespawn: null,
        boostActive: false,
        lastBoostDeductAt: null,
      }
      this.snakes.set(p.id, snake)
      this.playerOrder.push(p.id)
      if (!p.isBot) this.humanIds.push(p.id)
    })

    for (let i = 0; i < this.foodCount; i++) {
      const pos = this.placeFoodSafe()
      if (pos) this.food.push({ x: pos.x, y: pos.y, type: 'regular' })
    }
  }

  getSnake(playerId: string): SnakeState | undefined {
    return this.snakes.get(playerId)
  }

  getAllSnakes(): SnakeState[] {
    return this.playerOrder.map((id) => this.snakes.get(id)!).filter(Boolean)
  }

  getAliveSnakes(): SnakeState[] {
    return this.getAllSnakes().filter((s) => s.alive)
  }

  getRemainingSec(): number {
    return Math.max(0, this.duration - this.now)
  }

  getRespawnRemainingSec(playerId: string): number {
    const at = this.respawnQueue.get(playerId)
    if (at === undefined) return 0
    return Math.max(0, at - this.now)
  }

  isInvincible(snake: SnakeState, atTime = this.now): boolean {
    return snake.alive && snake.invincibleUntil !== null && snake.invincibleUntil > atTime
  }

  setDirection(playerId: string, direction: string): EnqueueResult {
    if (this.finished) return { accepted: false, reason: 'not_alive' }
    const snake = this.snakes.get(playerId)
    if (!snake) return { accepted: false, reason: 'not_alive' }
    return enqueueDirection(snake, direction)
  }

  /** 攻擊射擊：長度 > 3 時消耗尾巴 1 格，從蛇頭前方 1 格朝目前方向發射高速子彈 */
  shoot(playerId: string): SnakeEvent | null {
    if (this.finished || !this.attackEnabled) return null
    const snake = this.snakes.get(playerId)
    if (!snake || !snake.alive || snake.body.length <= 3) return null

    // 同時抵達的重複點擊不應瞬間耗盡蛇身。
    if (this.now - (this.lastShot.get(playerId) ?? -Infinity) < 0.12) return null
    this.lastShot.set(playerId, this.now)
    // 消耗尾巴 1 格
    snake.body.pop()
    if (snake.body.length <= 3 && snake.boostActive) {
      snake.boostActive = false
      snake.lastBoostDeductAt = null
    }

    const head = snake.body[0]!
    const d = DIR_DELTA[snake.direction]
    const bx = head.x + d.dx
    const by = head.y + d.dy

    if (bx >= 0 && bx < this.gridSize && by >= 0 && by < this.gridSize) {
      this.bullets.push({
        id: `${playerId}_${++this.bulletIdCounter}`,
        playerId,
        x: bx,
        y: by,
        dx: d.dx,
        dy: d.dy,
        color: snake.color,
        checkSpawnTile: true,
      })
    }

    return {
      type: 'shoot',
      playerId,
      x: Math.max(0, Math.min(this.gridSize - 1, bx)),
      y: Math.max(0, Math.min(this.gridSize - 1, by)),
      color: snake.color,
      name: snake.name,
    }
  }

  /** 切換加速衝刺開關（需開啟 boostEnabled 且長度 > 3 才能開啟） */
  toggleBoost(playerId: string): { active: boolean; changed: boolean } {
    if (this.finished || !this.boostEnabled) return { active: false, changed: false }
    const snake = this.snakes.get(playerId)
    if (!snake || !snake.alive) return { active: false, changed: false }

    if (snake.boostActive) {
      snake.boostActive = false
      snake.lastBoostDeductAt = null
      return { active: false, changed: true }
    }

    if (snake.body.length <= 3) {
      return { active: false, changed: false }
    }

    snake.boostActive = true
    snake.lastBoostDeductAt = this.now
    return { active: true, changed: true }
  }

  /** 以邏輯秒推進遊戲；依 tickSec 觸發對應次數的 stepTick */
  advance(dt: number, now: number): SnakeEvent[] {
    if (this.finished) return []
    this.now = now
    const events: SnakeEvent[] = []

    if (this.now >= this.duration) {
      this.finished = true
      return events
    }

    this.tickAccumulator += Math.max(0, dt)
    while (this.tickAccumulator >= this.tickSec && !this.finished) {
      this.tickAccumulator -= this.tickSec
      events.push(...this.stepTick())
    }

    if (this.now >= this.duration) {
      this.finished = true
    }
    return events
  }

  /** 推進單一遊戲 tick（供單元測試與 advance 共用） */
  stepTick(): SnakeEvent[] {
    if (this.finished) return []
    const events: SnakeEvent[] = []
    this.tickCount++

    // 0. 清除過期屍體食物
    if (this.food.some((f) => f.type === 'corpse')) {
      this.food = this.food.filter(
        (f) => f.type !== 'corpse' || f.expiresAt === undefined || f.expiresAt > this.now,
      )
    }

    // 0.5 timed 模式處理復活與復活預覽（復活前 2 秒預先找點）
    if (this.mode === 'timed') {
      for (const [pid, respawnAt] of [...this.respawnQueue.entries()]) {
        const snake = this.snakes.get(pid)
        if (!snake) {
          this.respawnQueue.delete(pid)
          continue
        }
        if (this.now >= respawnAt) {
          const ev = this.respawnPlayer(pid)
          this.respawnQueue.delete(pid)
          if (ev) events.push(ev)
        } else if (respawnAt - this.now <= 2 && !snake.pendingRespawn && !snake.alive) {
          snake.pendingRespawn = this.findRespawnPos()
        }
      }
    }

    const aliveSnakes = this.getAliveSnakes()
    if (aliveSnakes.length === 0) {
      if (this.mode === 'classic') {
        this.finished = true
      }
      return events
    }

    // AI 蛇決策
    for (const snake of aliveSnakes) {
      if (snake.isBot) {
        this.decideBotDirection(snake)
      }
    }

    const dead = new Set<string>()
    const deadCauses = new Map<string, DeathCause>()

    // Phase 1: 套用緩衝方向
    for (const snake of aliveSnakes) {
      consumeDirection(snake)
    }

    // Phase 1.5: 加速衝刺（額外移動 1 步 + 每 2.0 秒扣 1 格尾巴；長度 <= 3 自動關閉）
    if (this.boostEnabled) {
      for (const snake of aliveSnakes) {
        if (!snake.boostActive || dead.has(snake.playerId)) continue

        if (snake.body.length <= 3) {
          snake.boostActive = false
          snake.lastBoostDeductAt = null
          continue
        }

        if (snake.lastBoostDeductAt === null) {
          snake.lastBoostDeductAt = this.now
        }
        if (this.now - snake.lastBoostDeductAt >= BOOST_DEDUCT_INTERVAL_SEC) {
          snake.lastBoostDeductAt = this.now
          snake.body.pop()
          if (snake.body.length <= 3) {
            snake.boostActive = false
            snake.lastBoostDeductAt = null
            continue
          }
        }

        // 額外往前延伸 1 格
        const d = DIR_DELTA[snake.direction]
        const head = snake.body[0]!
        snake.body.unshift({ x: head.x + d.dx, y: head.y + d.dy })
        const h = snake.body[0]!

        // 撞牆檢查（額外步）
        if (h.x < 0 || h.x >= this.gridSize || h.y < 0 || h.y >= this.gridSize) {
          if (this.wallDeath) {
            dead.add(snake.playerId)
            if (!deadCauses.has(snake.playerId)) {
              deadCauses.set(snake.playerId, { type: 'wall' })
            }
          } else {
            snake.body.shift()
            const neck = snake.body[0]!
            const perps = getPerpendicularDirs(snake.direction)
            if (this.rng() < 0.5) perps.reverse()
            let bounced = false
            for (const newDir of perps) {
              const d2 = DIR_DELTA[newDir]
              const nx = neck.x + d2.dx
              const ny = neck.y + d2.dy
              if (nx >= 0 && nx < this.gridSize && ny >= 0 && ny < this.gridSize) {
                snake.body.unshift({ x: nx, y: ny })
                resetDirectionQueue(snake, newDir)
                bounced = true
                events.push({
                  type: 'bounce',
                  playerId: snake.playerId,
                  x: nx,
                  y: ny,
                  color: snake.color,
                  name: snake.name,
                })
                break
              }
            }
            if (!bounced) {
              dead.add(snake.playerId)
              if (!deadCauses.has(snake.playerId)) {
                deadCauses.set(snake.playerId, { type: 'wall' })
              }
            }
          }
          continue
        }

        // 額外步食物檢查（立即吃掉並加分，未吃到則縮尾）
        const bfi = this.food.findIndex((f) => f.x === h.x && f.y === h.y)
        if (bfi >= 0) {
          const foodItem = this.food[bfi]!
          snake.score += FOOD_SCORE
          this.food.splice(bfi, 1)
          events.push({
            type: 'eat',
            playerId: snake.playerId,
            x: h.x,
            y: h.y,
            color: snake.color,
            name: snake.name,
            foodType: foodItem.type,
          })
        } else {
          snake.body.pop()
        }
      }
    }

    // Phase 2: 蛇頭往前延伸 1 格
    for (const snake of aliveSnakes) {
      if (dead.has(snake.playerId)) continue
      const d = DIR_DELTA[snake.direction]
      const head = snake.body[0]!
      snake.body.unshift({ x: head.x + d.dx, y: head.y + d.dy })
    }

    // Phase 2.5: 移動子彈（每 tick 飛 2 格）與命中判定
    if (this.bullets.length > 0) {
      const checkBulletAtCurrentTile = (bullet: BulletState): boolean => {
        if (
          bullet.x < 0 ||
          bullet.x >= this.gridSize ||
          bullet.y < 0 ||
          bullet.y >= this.gridSize
        ) {
          return true // 撞牆消失
        }

        for (const hitSnake of aliveSnakes) {
          if (hitSnake.playerId === bullet.playerId || dead.has(hitSnake.playerId)) continue
          if (this.isInvincible(hitSnake)) continue
          if (hitSnake.body.some((seg) => seg.x === bullet.x && seg.y === bullet.y)) {
            const shooter = this.snakes.get(bullet.playerId)
            // Phase 2 已將蛇頭延伸 1 格，因此 body.length 為原本長度 + 1。
            // 4 格蛇延伸後為 5 格 → 扣 3 格剩 2 格，Phase 4 縮尾後剩 1 格存活。
            // <= 3 格蛇延伸後 <= 4 格 → 直接一槍打死。
            if (hitSnake.body.length <= BULLET_DAMAGE_SEGMENTS + 1) {
              dead.add(hitSnake.playerId)
              if (!deadCauses.has(hitSnake.playerId)) {
                deadCauses.set(hitSnake.playerId, {
                  type: 'bullet',
                  killerId: bullet.playerId,
                  killerName: shooter?.name ?? '?',
                })
              }
              events.push({
                type: 'bullet_hit',
                playerId: hitSnake.playerId,
                x: bullet.x,
                y: bullet.y,
                color: hitSnake.color,
                name: hitSnake.name,
                killerId: bullet.playerId,
                killerName: shooter?.name,
                killed: true,
              })
            } else {
              const removedSegs = hitSnake.body.splice(
                hitSnake.body.length - BULLET_DAMAGE_SEGMENTS,
                BULLET_DAMAGE_SEGMENTS,
              )
              const foodPos = new Set(this.food.map((f) => `${f.x},${f.y}`))
              const alivePos = new Set<string>()
              for (const s of this.snakes.values()) {
                if (s.playerId === hitSnake.playerId || !s.alive) continue
                for (const seg of s.body) alivePos.add(`${seg.x},${seg.y}`)
              }
              const expiresAt = this.now + this.corpseExpireSec
              for (const seg of removedSegs) {
                if (seg.x < 0 || seg.x >= this.gridSize || seg.y < 0 || seg.y >= this.gridSize) {
                  continue
                }
                const key = `${seg.x},${seg.y}`
                if (!foodPos.has(key) && !alivePos.has(key)) {
                  this.food.push({
                    x: seg.x,
                    y: seg.y,
                    type: 'corpse',
                    ownerId: hitSnake.playerId,
                    expiresAt,
                  })
                  foodPos.add(key)
                }
              }
              events.push({
                type: 'bullet_hit',
                playerId: hitSnake.playerId,
                x: bullet.x,
                y: bullet.y,
                color: hitSnake.color,
                name: hitSnake.name,
                killerId: bullet.playerId,
                killerName: shooter?.name,
                killed: false,
              })
            }
            return true
          }
        }
        return false
      }

      const bulletsToKeep: BulletState[] = []
      for (const bullet of this.bullets) {
        let bulletDead = false
        if (bullet.checkSpawnTile) {
          bullet.checkSpawnTile = false
          if (checkBulletAtCurrentTile(bullet)) {
            bulletDead = true
          }
        }
        if (!bulletDead) {
          for (let step = 0; step < BULLET_SPEED; step++) {
            bullet.x += bullet.dx
            bullet.y += bullet.dy
            if (checkBulletAtCurrentTile(bullet)) {
              bulletDead = true
              break
            }
          }
        }
        if (!bulletDead) bulletsToKeep.push(bullet)
      }
      this.bullets = bulletsToKeep
    }

    // Phase 2.7: 無敵時間到期檢查，若頭部仍重疊在其他存活蛇上則死亡
    for (const snake of aliveSnakes) {
      if (snake.invincibleUntil === null || snake.invincibleUntil > this.now) continue
      snake.invincibleUntil = null
      if (dead.has(snake.playerId)) continue
      const head = snake.body[0]!
      for (const other of aliveSnakes) {
        if (other.playerId === snake.playerId || dead.has(other.playerId)) continue
        if (other.body.some((seg) => seg.x === head.x && seg.y === head.y)) {
          dead.add(snake.playerId)
          deadCauses.set(snake.playerId, {
            type: 'body',
            killerId: other.playerId,
            killerName: other.name,
          })
          break
        }
      }
    }

    // Phase 3: 碰撞偵測
    // 3a. 撞牆（wallDeath = true 即死；false 則嘗試垂直反彈）
    for (const snake of aliveSnakes) {
      if (dead.has(snake.playerId)) continue
      const h = snake.body[0]!
      if (h.x < 0 || h.x >= this.gridSize || h.y < 0 || h.y >= this.gridSize) {
        if (this.wallDeath) {
          dead.add(snake.playerId)
          deadCauses.set(snake.playerId, { type: 'wall' })
        } else {
          snake.body.shift() // 撤銷越界蛇頭
          const neck = snake.body[0]!
          const perps = getPerpendicularDirs(snake.direction)
          if (this.rng() < 0.5) perps.reverse()
          let bounced = false
          for (const newDir of perps) {
            const d = DIR_DELTA[newDir]
            const nx = neck.x + d.dx
            const ny = neck.y + d.dy
            if (nx >= 0 && nx < this.gridSize && ny >= 0 && ny < this.gridSize) {
              snake.body.unshift({ x: nx, y: ny })
              resetDirectionQueue(snake, newDir)
              bounced = true
              events.push({
                type: 'bounce',
                playerId: snake.playerId,
                x: nx,
                y: ny,
                color: snake.color,
                name: snake.name,
              })
              break
            }
          }
          if (!bounced) {
            dead.add(snake.playerId)
            deadCauses.set(snake.playerId, { type: 'wall' })
          }
        }
      }
    }

    // 3b. 正面碰頭（同歸於盡，若有任一方無敵則雙方免死）
    const headMap = new Map<string, string[]>()
    for (const snake of aliveSnakes) {
      if (dead.has(snake.playerId)) continue
      const h = snake.body[0]!
      const key = `${h.x},${h.y}`
      const list = headMap.get(key)
      if (list) list.push(snake.playerId)
      else headMap.set(key, [snake.playerId])
    }
    for (const ids of headMap.values()) {
      if (ids.length > 1) {
        const anyInvincible = ids.some((id) => {
          const s = this.snakes.get(id)
          return s ? this.isInvincible(s) : false
        })
        if (!anyInvincible) {
          for (const id of ids) {
            dead.add(id)
            if (!deadCauses.has(id)) {
              const otherId = ids.find((oid) => oid !== id) ?? null
              const other = otherId ? this.snakes.get(otherId) : undefined
              deadCauses.set(id, {
                type: 'head_collision',
                killerId: otherId,
                killerName: other?.name,
              })
            }
          }
        }
      }
    }

    // 3c. 撞身體（自己或他人身體；無敵者免疫且無法撞死無敵者的身體）
    for (const snake of aliveSnakes) {
      if (dead.has(snake.playerId)) continue
      if (this.isInvincible(snake)) continue
      const head = snake.body[0]!
      for (const other of aliveSnakes) {
        if (dead.has(other.playerId)) continue
        if (this.isInvincible(other)) continue
        if (other.body.slice(1).some((seg) => seg.x === head.x && seg.y === head.y)) {
          dead.add(snake.playerId)
          if (!deadCauses.has(snake.playerId)) {
            deadCauses.set(
              snake.playerId,
              other.playerId === snake.playerId
                ? { type: 'self' }
                : { type: 'body', killerId: other.playerId, killerName: other.name },
            )
          }
          break
        }
      }
    }

    // Phase 4: 吃食物與縮尾
    const eatenIdx = new Set<number>()
    for (const snake of aliveSnakes) {
      if (dead.has(snake.playerId)) {
        // 還原本 tick 延伸前的長度
        snake.body.pop()
        continue
      }
      const head = snake.body[0]!
      const fi = this.food.findIndex(
        (f, i) => f.x === head.x && f.y === head.y && !eatenIdx.has(i),
      )
      if (fi >= 0) {
        const foodItem = this.food[fi]!
        eatenIdx.add(fi)
        snake.score += FOOD_SCORE
        events.push({
          type: 'eat',
          playerId: snake.playerId,
          x: head.x,
          y: head.y,
          color: snake.color,
          name: snake.name,
          foodType: foodItem.type,
        })
      } else {
        snake.body.pop()
      }
      if (snake.body.length <= 3 && snake.boostActive) {
        snake.boostActive = false
        snake.lastBoostDeductAt = null
      }
    }

    // Phase 5: 處理死亡與屍體食物掉落
    for (const id of dead) {
      const snake = this.snakes.get(id)
      if (!snake) continue
      const cause = deadCauses.get(id) ?? { type: 'wall' }
      const ev = this.applyDeath(snake, cause, this.mode === 'timed')
      events.push(ev)
    }

    // Phase 6: 移除被吃的食物並補滿一般食物
    if (eatenIdx.size > 0) {
      this.food = this.food.filter((_, i) => !eatenIdx.has(i))
    }
    const regularCount = this.food.filter((f) => f.type === 'regular').length
    let needed = this.foodCount - regularCount
    while (needed > 0) {
      const pos = this.placeFoodSafe()
      if (!pos) break
      this.food.push({ x: pos.x, y: pos.y, type: 'regular' })
      needed--
    }

    // Phase 7: 勝負判定（classic 模式：最後存活的蛇獲勝）
    if (this.mode === 'classic') {
      this.checkClassicWinCondition()
    }

    return events
  }

  /** 斷線立即死亡（不復活，身體轉屍體食物） */
  disconnectPlayer(playerId: string): SnakeEvent | null {
    const snake = this.snakes.get(playerId)
    if (!snake || !snake.alive) {
      this.respawnQueue.delete(playerId)
      return null
    }
    const ev = this.applyDeath(snake, { type: 'disconnect' }, false)
    if (this.mode === 'classic') {
      this.checkClassicWinCondition()
    }
    return ev
  }

  private applyDeath(snake: SnakeState, cause: DeathCause, queueRespawn: boolean): SnakeEvent {
    const lengthAtDeath = snake.body.length
    const snapshot = snake.body.map((seg) => ({ x: seg.x, y: seg.y }))
    const head = snapshot[0] ?? { x: Math.floor(this.gridSize / 2), y: Math.floor(this.gridSize / 2) }

    snake.alive = false
    snake.lengthAtDeath = lengthAtDeath
    snake.deathCause = cause
    snake.invincibleUntil = null
    snake.directionQueue = []
    snake.boostActive = false
    snake.lastBoostDeductAt = null

    if (this.mode === 'classic') {
      this.deathLog.push({
        playerId: snake.playerId,
        length: lengthAtDeath,
        score: snake.score,
        tick: this.tickCount,
        cause,
      })
    } else if (queueRespawn) {
      this.respawnQueue.set(snake.playerId, this.now + this.respawnDelaySec)
    }

    // 身體轉為屍體食物（10 秒後過期）
    const foodPos = new Set(this.food.map((f) => `${f.x},${f.y}`))
    const alivePos = new Set<string>()
    for (const s of this.snakes.values()) {
      if (s.playerId === snake.playerId || !s.alive) continue
      for (const seg of s.body) alivePos.add(`${seg.x},${seg.y}`)
    }
    const expiresAt = this.now + this.corpseExpireSec
    for (const seg of snake.body) {
      if (seg.x < 0 || seg.x >= this.gridSize || seg.y < 0 || seg.y >= this.gridSize) continue
      const key = `${seg.x},${seg.y}`
      if (!foodPos.has(key) && !alivePos.has(key)) {
        this.food.push({
          x: seg.x,
          y: seg.y,
          type: 'corpse',
          ownerId: snake.playerId,
          expiresAt,
        })
        foodPos.add(key)
      }
    }
    snake.body = []

    return {
      type: 'death',
      playerId: snake.playerId,
      x: Math.max(0, Math.min(this.gridSize - 1, head.x)),
      y: Math.max(0, Math.min(this.gridSize - 1, head.y)),
      color: snake.color,
      name: snake.name,
      cause,
      bodySnapshot: snapshot,
    }
  }

  private respawnPlayer(playerId: string): SnakeEvent | null {
    const snake = this.snakes.get(playerId)
    if (!snake) return null
    // 清除該玩家殘留的屍體食物
    this.food = this.food.filter((f) => !(f.type === 'corpse' && f.ownerId === playerId))
    const pos = snake.pendingRespawn ?? this.findRespawnPos()
    snake.pendingRespawn = null
    if (!pos) return null
    snake.body = buildInitialBody(pos.x, pos.y, pos.dir)
    resetDirectionQueue(snake, pos.dir)
    snake.alive = true
    snake.deathCause = null
    snake.invincibleUntil = this.now + this.invincibleSec
    snake.boostActive = false
    snake.lastBoostDeductAt = null
    return {
      type: 'respawn',
      playerId: snake.playerId,
      x: pos.x,
      y: pos.y,
      color: snake.color,
      name: snake.name,
    }
  }

  private checkClassicWinCondition(): void {
    const alive = this.getAliveSnakes()
    const total = this.snakes.size
    if (alive.length === 0 || (alive.length === 1 && total > 1)) {
      this.finished = true
    }
  }

  private placeFoodSafe(): GridPoint | null {
    const occupied = new Set<string>()
    for (const s of this.snakes.values()) {
      for (const seg of s.body) occupied.add(`${seg.x},${seg.y}`)
    }
    for (const f of this.food) occupied.add(`${f.x},${f.y}`)

    for (let attempt = 0; attempt < 200; attempt++) {
      const x = Math.floor(this.rng() * this.gridSize)
      const y = Math.floor(this.rng() * this.gridSize)
      if (!occupied.has(`${x},${y}`)) return { x, y }
    }
    for (let x = 0; x < this.gridSize; x++) {
      for (let y = 0; y < this.gridSize; y++) {
        if (!occupied.has(`${x},${y}`)) return { x, y }
      }
    }
    return null
  }

  private findRespawnPos(): { x: number; y: number; dir: Direction } | null {
    const occupied = new Set<string>()
    const danger = new Set<string>()
    for (const s of this.snakes.values()) {
      if (!s.alive) continue
      for (const seg of s.body) occupied.add(`${seg.x},${seg.y}`)
      if (s.body.length > 0) {
        const head = s.body[0]!
        for (let dx = -RESPAWN_SAFE_RADIUS; dx <= RESPAWN_SAFE_RADIUS; dx++) {
          for (let dy = -RESPAWN_SAFE_RADIUS; dy <= RESPAWN_SAFE_RADIUS; dy++) {
            danger.add(`${head.x + dx},${head.y + dy}`)
          }
        }
      }
    }
    for (const f of this.food) occupied.add(`${f.x},${f.y}`)

    const bestDir = (x: number, y: number): Direction => {
      const distances: Array<[Direction, number]> = [
        ['UP', y],
        ['DOWN', this.gridSize - 1 - y],
        ['LEFT', x],
        ['RIGHT', this.gridSize - 1 - x],
      ]
      let best: Direction = 'RIGHT'
      let maxD = -1
      for (const [d, dist] of distances) {
        if (dist > maxD) {
          maxD = dist
          best = d
        }
      }
      return best
    }

    const canPlaceBody = (x: number, y: number, dir: Direction): boolean => {
      const body = buildInitialBody(x, y, dir)
      return body.every(
        (seg) =>
          seg.x >= 0 &&
          seg.x < this.gridSize &&
          seg.y >= 0 &&
          seg.y < this.gridSize &&
          !occupied.has(`${seg.x},${seg.y}`),
      )
    }

    for (let attempt = 0; attempt < 300; attempt++) {
      const x = Math.floor(this.rng() * (this.gridSize - 4)) + 2
      const y = Math.floor(this.rng() * (this.gridSize - 4)) + 2
      const dir = bestDir(x, y)
      if (!danger.has(`${x},${y}`) && canPlaceBody(x, y, dir)) {
        return { x, y, dir }
      }
    }
    for (let attempt = 0; attempt < 200; attempt++) {
      const x = Math.floor(this.rng() * (this.gridSize - 4)) + 2
      const y = Math.floor(this.rng() * (this.gridSize - 4)) + 2
      const dir = bestDir(x, y)
      if (canPlaceBody(x, y, dir)) {
        return { x, y, dir }
      }
    }
    return null
  }

  /** 單人試玩模式下的 AI 蛇簡易決策：避障 + 朝最近食物前進 */
  private decideBotDirection(bot: SnakeState): void {
    const head = bot.body[0]
    if (!head) return
    const candidates = ALL_DIRS.filter((d) => d !== OPPOSITE_DIR[bot.direction])

    const occupied = new Set<string>()
    for (const s of this.snakes.values()) {
      if (!s.alive) continue
      // 尾巴（最後一格）通常會移動離開，不計入阻擋
      const len = s.body.length > 1 ? s.body.length - 1 : s.body.length
      for (let i = 0; i < len; i++) {
        occupied.add(`${s.body[i]!.x},${s.body[i]!.y}`)
      }
    }

    let targetFood: FoodItem | null = null
    let bestFoodDist = Infinity
    for (const f of this.food) {
      const dist = Math.abs(f.x - head.x) + Math.abs(f.y - head.y)
      if (dist < bestFoodDist) {
        bestFoodDist = dist
        targetFood = f
      }
    }

    let bestDir = bot.direction
    let bestScore = -Infinity
    for (const dir of candidates) {
      const d = DIR_DELTA[dir]
      const nx = head.x + d.dx
      const ny = head.y + d.dy
      const outOfBounds = nx < 0 || nx >= this.gridSize || ny < 0 || ny >= this.gridSize
      if (outOfBounds && this.wallDeath) continue
      if (!outOfBounds && occupied.has(`${nx},${ny}`)) continue

      let score = 0
      if (targetFood && !outOfBounds) {
        const dist = Math.abs(targetFood.x - nx) + Math.abs(targetFood.y - ny)
        score -= dist * 10
      }
      // 略微偏好遠離牆壁與保留方向
      const wallMargin = Math.min(nx, ny, this.gridSize - 1 - nx, this.gridSize - 1 - ny)
      score += Math.min(wallMargin, 3) * 2
      if (dir === bot.direction) score += 1
      score += this.rng() * 0.5

      if (score > bestScore) {
        bestScore = score
        bestDir = dir
      }
    }

    if (bestDir !== bot.direction) {
      bot.directionQueue = [bestDir]
      bot.nextDirection = bestDir
    }
  }

  getEffectiveLength(snake: SnakeState): number {
    return snake.alive ? snake.body.length : (snake.lengthAtDeath ?? 0)
  }

  /**
   * 依原版規則計算每位玩家的排序用 Raw Score：
   * - classic：存活者必然高於陣亡者；其餘依死亡時長度降冪，再依分數降冪。
   * - timed：依 timedWinCondition（預設 length 優先、score 次之）。
   */
  getRawScore(snake: SnakeState): number {
    const len = this.getEffectiveLength(snake)
    if (this.mode === 'classic') {
      const aliveBonus = snake.alive ? 100000 : 0
      return aliveBonus + len * 1000 + snake.score
    }
    if (this.timedWinCondition === 'score') {
      return snake.score * 1000 + len
    }
    return len * 1000 + snake.score
  }

  /** 取得完整排行榜（含 AI 蛇，供畫面 HUD 顯示） */
  getRankings(): Array<{
    playerId: string
    name: string
    color: string
    isBot: boolean
    alive: boolean
    length: number
    score: number
    rawScore: number
    deathCause: DeathCause | null
  }> {
    return this.getAllSnakes()
      .map((s) => ({
        playerId: s.playerId,
        name: s.name,
        color: s.color,
        isBot: s.isBot,
        alive: s.alive,
        length: this.getEffectiveLength(s),
        score: s.score,
        rawScore: this.getRawScore(s),
        deathCause: s.deathCause,
      }))
      .sort((a, b) => b.rawScore - a.rawScore)
  }

  /** 僅回傳真人玩家的 GameResult 分數表（供 web-party-games 結算） */
  getHumanScores(): Record<string, number> {
    const scores: Record<string, number> = {}
    for (const id of this.humanIds) {
      const snake = this.snakes.get(id)
      if (snake) scores[id] = this.getRawScore(snake)
    }
    return scores
  }
}

export function formatDeathCause(cause: DeathCause | null | undefined): string {
  if (!cause) return '陣亡'
  switch (cause.type) {
    case 'wall':
      return '撞牆'
    case 'self':
      return '自撞'
    case 'body':
      return cause.killerName ? `撞上 ${cause.killerName}` : '撞到蛇身'
    case 'head_collision':
      return cause.killerName ? `與 ${cause.killerName} 正面對撞` : '正面對撞'
    case 'disconnect':
      return '斷線出局'
    case 'bullet':
      return cause.killerName ? `被 ${cause.killerName} 擊殺` : '中彈陣亡'
  }
}
