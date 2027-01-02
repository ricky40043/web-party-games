import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type ControllerButton,
  type GameContext,
  type GameResult,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { realSeconds } from '@/sdk/time-scale'
import {
  DEFAULT_FOOD_COUNT,
  CROWD_GRID_SIZE,
  CROWD_PLAYERS,
  DEFAULT_GRID_SIZE,
  defaultGridSize,
  DIR_DELTA,
  OnlineSnakeLogic,
  formatDeathCause,
  type Direction,
  type SnakeEvent,
  type SnakePlayerInit,
  type SnakeState,
} from './logic'

const DIRECTION_BUTTONS: ControllerButton[] = [
  { id: 'up', label: '⬆️ 上', color: '#3b82f6' },
  { id: 'down', label: '⬇️ 下', color: '#f97316' },
  { id: 'left', label: '⬅️ 左', color: '#22c55e' },
  { id: 'right', label: '➡️ 右', color: '#a855f7' },
]

const DIR_LABEL: Record<Direction, string> = {
  UP: '⬆️ 上',
  DOWN: '⬇️ 下',
  LEFT: '⬅️ 左',
  RIGHT: '➡️ 右',
}

const BOT_PRESETS = [
  { name: '電腦蛇 A', color: '#38bdf8' },
  { name: '電腦蛇 B', color: '#f97316' },
  { name: '電腦蛇 C', color: '#a855f7' },
]

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  life: number
  maxLife: number
}

interface FloatingText {
  x: number
  y: number
  text: string
  color: string
  life: number
  maxLife: number
}

interface KillFeedItem {
  text: string
  color: string
  createdAt: number
}

const BOARD_X = 90
const BOARD_Y = 60
const BOARD_SIZE = 960
const HUD_W = 750
const HUD_X = draw.safeRight(60, 208) - HUD_W
const END_DELAY_SEC = 1.5

class OnlineSnakeGame implements MiniGame {
  private logic!: OnlineSnakeLogic
  private engine?: three.PartyThreeEngine
  private canvas!: Canvas2D
  private started = false
  private destroyed = false
  private finishAt: number | null = null
  private result: GameResult | null = null
  private lastSync = -1
  private animTime = 0

  private particles: Particle[] = []
  private floatingTexts: FloatingText[] = []
  private killFeed: KillFeedItem[] = []
  private boostTrailAcc = 0

  constructor(private ctx: GameContext) {}

  initialize(): void {
    const mode = this.ctx.options?.mode === 1 ? 'timed' : 'classic'
    const winCondition = this.ctx.options?.winCondition === 1 ? 'score' : 'length'
    const attackEnabled = this.ctx.options?.attack === 1
    const boostEnabled = this.ctx.options?.boost === 1
    const wallDeath = this.ctx.options?.wallDeath === 0 ? false : true
    const rawGrid = this.ctx.options?.gridSize
    const gridSize = rawGrid === 20 || rawGrid === 24 || rawGrid === 30 ? rawGrid : defaultGridSize(this.ctx.players.length)
    const rawFood = this.ctx.options?.foodCount
    const foodCount = rawFood === 5 || rawFood === 8 ? rawFood : DEFAULT_FOOD_COUNT

    const players: SnakePlayerInit[] = this.ctx.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.hex || '#22c55e',
      isBot: false,
    }))

    // 單人（試玩或獨自進房）時補 3 條電腦蛇，讓單人也能完整體驗多人混戰
    if (players.length === 1) {
      const usedColor = players[0]!.color.toLowerCase()
      const fallbackColors = ['#22c55e', '#ef4444', '#eab308', '#06b6d4']
      BOT_PRESETS.forEach((preset, idx) => {
        const color =
          preset.color.toLowerCase() === usedColor
            ? fallbackColors[idx % fallbackColors.length]!
            : preset.color
        players.push({
          id: `bot-${idx + 1}`,
          name: preset.name,
          color,
          isBot: true,
        })
      })
    }

    this.logic = new OnlineSnakeLogic(players, this.ctx.random, {
      gridSize,
      foodCount,
      mode,
      timedWinCondition: winCondition,
      wallDeath,
      attackEnabled,
      boostEnabled,
      duration: this.ctx.duration,
    })

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0e1326,
      skyBottom: 0x070912,
      fogColor: 0x0a0f1f,
      fogNear: 30,
      fogFar: 90,
      fov: 45,
    })
    this.engine.camera.position.set(0, 14, 22)
    this.engine.camera.lookAt(0, 0, 0)
    this.canvas = this.ctx.createCanvas()
    this.paint(0)

    const preview = () => {
      if (this.started || this.destroyed) return
      this.animTime += 1 / 60
      this.paint(0)
      this.ctx.requestFrame(preview)
    }
    this.ctx.requestFrame(preview)
  }

  start(): void {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(128)
    this.syncControllers()
  }

  onPlayerInput(input: PlayerInput): void {
    if (!this.started || this.logic.finished) return
    if (input.inputType !== 'press') return
    const id = String(input.inputData?.id ?? '')
    if (!id) return

    if (id === 'shoot') {
      const ev = this.logic.shoot(input.playerId)
      if (ev) {
        this.handleEvents([ev], this.logic.now)
        this.syncControllerFor(input.playerId)
      }
      return
    }

    if (id === 'boost') {
      const res = this.logic.toggleBoost(input.playerId)
      if (res.changed) {
        if (res.active) this.ctx.audio.whoosh()
        this.syncControllerFor(input.playerId)
      }
      return
    }

    const res = this.logic.setDirection(input.playerId, id)
    if (res.accepted) {
      this.syncControllerFor(input.playerId)
    }
  }

  update(dt: number, now: number): void {
    this.animTime += dt

    if (this.started && !this.logic.finished) {
      const events = this.logic.advance(dt, now)
      if (events.length > 0) {
        this.handleEvents(events, now)
        this.syncControllers()
        this.lastSync = now
      } else if (now - this.lastSync >= 0.25) {
        this.syncControllers()
        this.lastSync = now
      }
    }

    if (this.logic.finished && this.finishAt === null) {
      this.finishAt = now
      this.ctx.audio.stopBgm()
      this.ctx.audio.finish()
      this.buildResult()
      this.syncControllers()
    }

    this.updateEffects(dt)
    this.paint(dt)

    if (this.finishAt !== null && now - this.finishAt >= END_DELAY_SEC) {
      this.ctx.end()
    }
  }

  pause(): void {
    this.ctx.audio.pauseBgm()
  }

  resume(): void {
    this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string): void {
    if (!this.started || this.logic.finished) return
    const ev = this.logic.disconnectPlayer(playerId)
    if (ev) {
      this.handleEvents([ev], this.logic.now)
      this.syncControllers()
    }
  }

  onPlayerReconnected(playerId: string): void {
    this.syncControllerFor(playerId)
  }

  getResult(): GameResult | null {
    if (this.finishAt === null) return null
    if (this.ctx.gameTime() - this.finishAt < END_DELAY_SEC) return null
    return this.result
  }

  destroy(): void {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.engine?.dispose()
  }

  private buildResult(): void {
    const scores = this.logic.getHumanScores()
    const details: Record<string, string> = {}

    for (const p of this.ctx.players) {
      const snake = this.logic.getSnake(p.id)
      if (!snake) continue
      const len = this.logic.getEffectiveLength(snake)
      if (snake.alive) {
        details[p.id] = `存活｜長度 ${len}｜${snake.score} 分`
      } else {
        details[p.id] = `${formatDeathCause(snake.deathCause)}｜長度 ${len}｜${snake.score} 分`
      }
    }

    this.result = {
      scores,
      lowerIsBetter: false,
      details,
    }
  }

  private handleEvents(events: SnakeEvent[], now: number): void {
    const tile = BOARD_SIZE / this.logic.gridSize

    for (const ev of events) {
      const cx = BOARD_X + (ev.x + 0.5) * tile
      const cy = BOARD_Y + (ev.y + 0.5) * tile

      if (ev.type === 'eat') {
        this.ctx.audio.score()
        this.spawnParticles(cx, cy, ev.foodType === 'corpse' ? '#fbbf24' : '#f87171', 10)
        this.floatingTexts.push({
          x: cx,
          y: cy - 12,
          text: '+10',
          color: ev.foodType === 'corpse' ? '#fde68a' : '#fca5a5',
          life: 0.7,
          maxLife: 0.7,
        })
      } else if (ev.type === 'death') {
        this.ctx.audio.fail()
        const body = ev.bodySnapshot ?? [{ x: ev.x, y: ev.y }]
        body.forEach((seg, idx) => {
          if (idx % 2 === 0 || idx === 0) {
            const sx = BOARD_X + (seg.x + 0.5) * tile
            const sy = BOARD_Y + (seg.y + 0.5) * tile
            this.spawnParticles(sx, sy, ev.color, idx === 0 ? 16 : 6)
          }
        })
        const causeText = formatDeathCause(ev.cause)
        this.floatingTexts.push({
          x: cx,
          y: cy - 16,
          text: `💀 ${causeText}`,
          color: '#ffffff',
          life: 1.1,
          maxLife: 1.1,
        })
        this.killFeed.unshift({
          text: `${ev.name} ${causeText}`,
          color: ev.color,
          createdAt: now,
        })
        if (this.killFeed.length > 4) this.killFeed.length = 4
      } else if (ev.type === 'respawn') {
        this.ctx.audio.beep(660, 0.12, 'triangle', 0.18)
        this.spawnParticles(cx, cy, '#60a5fa', 14)
        this.floatingTexts.push({
          x: cx,
          y: cy - 16,
          text: '復活！',
          color: '#93c5fd',
          life: 0.9,
          maxLife: 0.9,
        })
      } else if (ev.type === 'bounce') {
        this.ctx.audio.whoosh()
        this.spawnParticles(cx, cy, '#38bdf8', 8)
      } else if (ev.type === 'shoot') {
        this.ctx.audio.beep(880, 0.06, 'triangle', 0.11)
        this.spawnParticles(cx, cy, '#fde047', 6)
      } else if (ev.type === 'bullet_hit') {
        this.ctx.audio.beep(220, 0.14, 'triangle', 0.14)
        this.spawnParticles(cx, cy, '#fb923c', 12)
        this.spawnParticles(cx, cy, '#fde047', 8)
        this.spawnParticles(cx, cy, ev.color, 8)
        if (!ev.killed) {
          this.floatingTexts.push({
            x: cx,
            y: cy - 16,
            text: '💥 -3 格！',
            color: '#fde047',
            life: 0.9,
            maxLife: 0.9,
          })
        }
      }
    }
  }

  private spawnParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + this.ctx.random() * 0.5
      const speed = 70 + this.ctx.random() * 190
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 4 + this.ctx.random() * 6,
        color,
        life: 0.45 + this.ctx.random() * 0.35,
        maxLife: 0.8,
      })
    }
  }

  private updateEffects(dt: number): void {
    // 加速中的蛇持續產生尾流速度粒子
    if (this.started && !this.logic.finished && this.logic.boostEnabled) {
      this.boostTrailAcc += dt
      if (this.boostTrailAcc >= 0.04) {
        this.boostTrailAcc = 0
        const tile = BOARD_SIZE / this.logic.gridSize
        for (const snake of this.logic.getAliveSnakes()) {
          if (!snake.boostActive || snake.body.length === 0) continue
          const tail = snake.body[snake.body.length - 1]!
          const d = DIR_DELTA[snake.direction]
          const tx = BOARD_X + (tail.x + 0.5) * tile + (this.ctx.random() - 0.5) * tile * 0.45
          const ty = BOARD_Y + (tail.y + 0.5) * tile + (this.ctx.random() - 0.5) * tile * 0.45
          const speed = 75 + this.ctx.random() * 95
          this.particles.push({
            x: tx,
            y: ty,
            vx: -d.dx * speed + (this.ctx.random() - 0.5) * 45,
            vy: -d.dy * speed + (this.ctx.random() - 0.5) * 45,
            size: 3.5 + this.ctx.random() * 3.5,
            color: this.ctx.random() < 0.55 ? '#fde047' : '#38bdf8',
            life: 0.28 + this.ctx.random() * 0.18,
            maxLife: 0.46,
          })
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= 0.94
      p.vy *= 0.94
      p.life -= dt
      if (p.life <= 0) this.particles.splice(i, 1)
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i]!
      f.y -= 42 * dt
      f.life -= dt
      if (f.life <= 0) this.floatingTexts.splice(i, 1)
    }
  }

  private syncControllers(): void {
    for (const p of this.ctx.players) {
      this.syncControllerFor(p.id)
    }
  }

  private syncControllerFor(playerId: string): void {
    const snake = this.logic.getSnake(playerId)
    const roster = this.ctx.player(playerId)
    if (!snake || !roster) return

    const len = this.logic.getEffectiveLength(snake)
    let prompt: string
    if (this.logic.finished) {
      prompt = snake.alive ? '🏆 比賽結束・存活！' : '🏁 比賽結束'
    } else if (!snake.alive) {
      const respawnLeft = this.logic.getRespawnRemainingSec(playerId)
      if (this.logic.mode === 'timed' && respawnLeft > 0) {
        const realLeft = Math.ceil(realSeconds(respawnLeft, this.ctx.timeScale))
        prompt = `🔄 復活倒數 ${realLeft} 秒`
      } else {
        prompt = `💀 已陣亡（${formatDeathCause(snake.deathCause)}）・觀戰中`
      }
    } else if (this.logic.isInvincible(snake)) {
      prompt = `${roster.emoji} 你的蛇・🛡️ 無敵保護｜${DIR_LABEL[snake.nextDirection]}`
    } else if (snake.boostActive) {
      prompt = `${roster.emoji} 你的蛇・⚡ 加速衝刺｜${DIR_LABEL[snake.nextDirection]}`
    } else {
      prompt = `${roster.emoji} 你的蛇｜方向 ${DIR_LABEL[snake.nextDirection]}`
    }

    const payload: {
      prompt: string
      score: string
      locked: boolean
      buttons?: ControllerButton[]
    } = {
      prompt,
      score: `長度 ${len} 格｜${snake.score} 分`,
      locked: !snake.alive || this.logic.finished,
    }

    if (this.logic.attackEnabled || this.logic.boostEnabled) {
      const canAction = snake.alive && snake.body.length > 3
      const buttons: ControllerButton[] = [...DIRECTION_BUTTONS]
      if (this.logic.attackEnabled) {
        buttons.push({
          id: 'shoot',
          label: '🔫 射擊',
          color: canAction ? '#ef4444' : '#475569',
          hint: canAction ? '耗 1 格發射' : '需長度 > 3',
        })
      }
      if (this.logic.boostEnabled) {
        buttons.push({
          id: 'boost',
          label: snake.boostActive ? '⚡ 加速中' : '⚡ 加速',
          color: snake.boostActive ? '#eab308' : canAction ? '#06b6d4' : '#475569',
          hint: snake.boostActive ? '點擊關閉' : canAction ? '2x 速・2秒-1格' : '需長度 > 3',
        })
      }
      payload.buttons = buttons
    }

    this.ctx.sendToPlayers(payload, [playerId])
  }

  private paint(_dt: number): void {
    this.engine?.render()
    const { g } = this.canvas
    g.clearRect(0, 0, draw.W, draw.H)

    this.canvas.canvas.dataset.snakeState = JSON.stringify({
      grid: this.logic.gridSize,
      foods: this.logic.food.map((f) => [f.x, f.y]),
      snakes: [...this.logic.snakes.values()].map((s) => ({
        alive: s.alive,
        dir: s.direction,
        body: s.body.map((b) => [b.x, b.y]),
      })),
    })

    this.drawBoard(g)
    this.drawFood(g)
    this.drawRespawnPreviews(g)
    this.drawSnakes(g)
    this.drawBullets(g)
    this.drawEffects(g)
    this.drawHud(g)

    if (this.logic.finished) {
      this.drawFinishBanner(g)
    }
  }

  private drawBoard(g: CanvasRenderingContext2D): void {
    const grid = this.logic.gridSize
    const tile = BOARD_SIZE / grid

    // 棋盤底色與外光暈
    g.save()
    g.shadowColor = this.logic.wallDeath ? 'rgba(244, 63, 94, 0.32)' : 'rgba(56, 189, 248, 0.35)'
    g.shadowBlur = 28
    draw.roundRect(
      g,
      BOARD_X - 6,
      BOARD_Y - 6,
      BOARD_SIZE + 12,
      BOARD_SIZE + 12,
      18,
      '#11111a',
      this.logic.wallDeath ? '#f43f5e' : '#38bdf8',
      5,
    )
    g.restore()

    // 棋盤格線（保留原版深色格線風格）
    g.save()
    g.strokeStyle = '#22243a'
    g.lineWidth = 1.5
    g.beginPath()
    for (let i = 1; i < grid; i++) {
      const px = BOARD_X + i * tile
      const py = BOARD_Y + i * tile
      g.moveTo(px, BOARD_Y)
      g.lineTo(px, BOARD_Y + BOARD_SIZE)
      g.moveTo(BOARD_X, py)
      g.lineTo(BOARD_X + BOARD_SIZE, py)
    }
    g.stroke()
    g.restore()
  }

  private drawFood(g: CanvasRenderingContext2D): void {
    const tile = BOARD_SIZE / this.logic.gridSize
    const pulse = 1 + 0.12 * Math.sin(this.animTime * 6)

    for (const f of this.logic.food) {
      const cx = BOARD_X + (f.x + 0.5) * tile
      const cy = BOARD_Y + (f.y + 0.5) * tile
      const baseR = tile * 0.36

      if (f.type === 'corpse') {
        const remaining = f.expiresAt !== undefined ? f.expiresAt - this.logic.now : 10
        const blink = remaining < 3 ? 0.35 + 0.45 * Math.abs(Math.sin(this.animTime * 10)) : 0.78
        g.save()
        g.globalAlpha = blink
        g.fillStyle = '#e2b16e'
        g.shadowColor = '#f59e0b'
        g.shadowBlur = 8
        g.beginPath()
        g.arc(cx, cy, baseR * 0.74, 0, Math.PI * 2)
        g.fill()
        g.restore()
      } else {
        g.save()
        g.shadowColor = '#f87171'
        g.shadowBlur = 16
        g.fillStyle = '#ef4444'
        g.beginPath()
        g.arc(cx, cy, baseR * pulse, 0, Math.PI * 2)
        g.fill()
        // 高光點
        g.shadowBlur = 0
        g.fillStyle = 'rgba(255,255,255,0.75)'
        g.beginPath()
        g.arc(cx - baseR * 0.28, cy - baseR * 0.28, baseR * 0.24, 0, Math.PI * 2)
        g.fill()
        g.restore()
      }
    }
  }

  private drawRespawnPreviews(g: CanvasRenderingContext2D): void {
    if (this.logic.mode !== 'timed') return
    const tile = BOARD_SIZE / this.logic.gridSize
    const pulse = 0.4 + 0.3 * Math.sin(this.animTime * 7)

    for (const snake of this.logic.getAllSnakes()) {
      if (snake.alive || !snake.pendingRespawn) continue
      const { x, y, dir } = snake.pendingRespawn
      const d = DIR_DELTA[dir]
      const segs = [
        { x, y },
        { x: x - d.dx, y: y - d.dy },
        { x: x - d.dx * 2, y: y - d.dy * 2 },
      ]
      g.save()
      segs.forEach((seg, idx) => {
        const px = BOARD_X + seg.x * tile + 2
        const py = BOARD_Y + seg.y * tile + 2
        const w = tile - 4
        g.globalAlpha = idx === 0 ? pulse : pulse * 0.55
        g.fillStyle = snake.color
        g.beginPath()
        g.roundRect(px, py, w, w, idx === 0 ? 10 : 6)
        g.fill()
        if (idx === 0) {
          g.strokeStyle = '#ffffff'
          g.lineWidth = 2.5
          g.setLineDash([5, 4])
          g.stroke()
          g.setLineDash([])
        }
      })
      g.restore()
    }
  }

  private drawSnakes(g: CanvasRenderingContext2D): void {
    const tile = BOARD_SIZE / this.logic.gridSize
    const aliveSnakes = this.logic.getAliveSnakes()

    for (const snake of aliveSnakes) {
      if (snake.body.length === 0) continue
      const invincible = this.logic.isInvincible(snake)
      const alpha = invincible ? 0.45 + 0.35 * Math.sin(this.animTime * 10) : 1

      g.save()
      g.globalAlpha = alpha

      // 從尾巴畫到頭，讓蛇頭覆蓋在最上層
      for (let i = snake.body.length - 1; i >= 0; i--) {
        const seg = snake.body[i]!
        const isHead = i === 0
        const ratio = snake.body.length > 1 ? i / (snake.body.length - 1) : 0
        const pad = isHead ? 2 : 3 + ratio * 3.5
        const px = BOARD_X + seg.x * tile + pad
        const py = BOARD_Y + seg.y * tile + pad
        const w = tile - pad * 2
        const radius = isHead ? Math.max(8, tile * 0.28) : Math.max(5, tile * 0.2)

        if (isHead) {
          g.save()
          g.shadowColor = snake.boostActive ? '#facc15' : snake.color
          g.shadowBlur = snake.boostActive ? 24 : 16
          g.fillStyle = snake.color
          g.beginPath()
          g.roundRect(px, py, w, w, radius)
          g.fill()
          g.strokeStyle = snake.boostActive ? '#fde047' : 'rgba(255,255,255,0.75)'
          g.lineWidth = snake.boostActive ? 3.5 : 2.5
          g.stroke()
          g.restore()
        } else {
          g.fillStyle = snake.color
          g.globalAlpha = alpha * (0.92 - ratio * 0.28)
          if (snake.boostActive) {
            g.save()
            g.shadowColor = '#facc15'
            g.shadowBlur = 14
            g.beginPath()
            g.roundRect(px, py, w, w, radius)
            g.fill()
            g.strokeStyle = 'rgba(253, 224, 71, 0.85)'
            g.lineWidth = 2.2
            g.stroke()
            g.restore()
          } else {
            g.beginPath()
            g.roundRect(px, py, w, w, radius)
            g.fill()
          }
        }
      }

      // 繪製蛇頭眼睛（依前進方向朝向）
      this.drawSnakeEyes(g, snake, tile)

      // 無敵護盾框
      if (invincible) {
        const head = snake.body[0]!
        g.save()
        g.strokeStyle = '#93c5fd'
        g.shadowColor = '#60a5fa'
        g.shadowBlur = 12
        g.lineWidth = 3
        g.setLineDash([6, 4])
        g.beginPath()
        g.roundRect(
          BOARD_X + head.x * tile - 2,
          BOARD_Y + head.y * tile - 2,
          tile + 4,
          tile + 4,
          10,
        )
        g.stroke()
        g.setLineDash([])
        g.restore()
      }

      g.restore()
    }

    // 最後統一繪製所有活蛇的名稱標籤，避免被其他蛇身蓋住
    for (const snake of aliveSnakes) {
      this.drawSnakeNameTag(g, snake, tile)
    }
  }

  private drawSnakeEyes(g: CanvasRenderingContext2D, snake: SnakeState, tile: number): void {
    const head = snake.body[0]!
    const d = DIR_DELTA[snake.direction]
    const cx = BOARD_X + (head.x + 0.5) * tile
    const cy = BOARD_Y + (head.y + 0.5) * tile
    const forward = tile * 0.2
    const side = tile * 0.2
    const eyeR = Math.max(3.5, tile * 0.13)
    const pupilR = eyeR * 0.58

    const px = -d.dy
    const py = d.dx

    const eyes = [
      { x: cx + d.dx * forward + px * side, y: cy + d.dy * forward + py * side },
      { x: cx + d.dx * forward - px * side, y: cy + d.dy * forward - py * side },
    ]

    g.save()
    g.globalAlpha = 1
    for (const eye of eyes) {
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.arc(eye.x, eye.y, eyeR, 0, Math.PI * 2)
      g.fill()

      g.fillStyle = '#090d16'
      g.beginPath()
      g.arc(eye.x + d.dx * 1.6, eye.y + d.dy * 1.6, pupilR, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }

  private drawSnakeNameTag(g: CanvasRenderingContext2D, snake: SnakeState, tile: number): void {
    const head = snake.body[0]
    if (!head) return
    const label = draw.fitLabel(draw.canvasMeasure(g, 700), snake.name, 190, 17, 12)
    const cx = BOARD_X + (head.x + 0.5) * tile
    const above = head.y > 1
    const ty = above ? BOARD_Y + head.y * tile - 18 : BOARD_Y + (head.y + 1) * tile + 18

    g.save()
    const textW = draw.canvasMeasure(g, 700)(label.text, label.size)
    const boxW = textW + 26
    const boxH = 26
    const clampedX = Math.max(
      BOARD_X + boxW / 2 + 4,
      Math.min(BOARD_X + BOARD_SIZE - boxW / 2 - 4, cx),
    )

    draw.roundRect(
      g,
      clampedX - boxW / 2,
      ty - boxH / 2,
      boxW,
      boxH,
      13,
      'rgba(10, 14, 28, 0.82)',
      snake.color,
      2,
    )
    g.fillStyle = snake.color
    g.beginPath()
    g.arc(clampedX - boxW / 2 + 12, ty, 5, 0, Math.PI * 2)
    g.fill()
    draw.text(g, label.text, clampedX + 6, ty + 1, label.size, '#ffffff', 'center', 700)
    g.restore()
  }

  private drawBullets(g: CanvasRenderingContext2D): void {
    if (this.logic.bullets.length === 0) return
    const tile = BOARD_SIZE / this.logic.gridSize
    const r = Math.max(5, tile * 0.24)

    for (const b of this.logic.bullets) {
      const cx = BOARD_X + (b.x + 0.5) * tile
      const cy = BOARD_Y + (b.y + 0.5) * tile
      const tailX = cx - b.dx * tile * 1.45
      const tailY = cy - b.dy * tile * 1.45

      g.save()
      // 發光子彈軌跡尾跡
      const grad = g.createLinearGradient(tailX, tailY, cx, cy)
      grad.addColorStop(0, 'rgba(253, 224, 71, 0)')
      grad.addColorStop(0.6, b.color)
      grad.addColorStop(1, '#ffffff')
      g.strokeStyle = grad
      g.lineWidth = r * 1.35
      g.lineCap = 'round'
      g.shadowColor = b.color
      g.shadowBlur = 16
      g.beginPath()
      g.moveTo(tailX, tailY)
      g.lineTo(cx, cy)
      g.stroke()

      // 子彈發光本體
      g.shadowColor = '#fde047'
      g.shadowBlur = 18
      g.fillStyle = b.color
      g.beginPath()
      g.arc(cx, cy, r, 0, Math.PI * 2)
      g.fill()

      // 亮白核心
      g.shadowBlur = 0
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.arc(cx, cy, r * 0.52, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
  }

  private drawEffects(g: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      g.save()
      g.globalAlpha = Math.max(0, p.life / p.maxLife)
      g.fillStyle = p.color
      g.beginPath()
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
    for (const f of this.floatingTexts) {
      g.save()
      g.globalAlpha = Math.max(0, f.life / f.maxLife)
      draw.text(g, f.text, f.x, f.y, 24, f.color, 'center', 800)
      g.restore()
    }
  }

  private drawHud(g: CanvasRenderingContext2D): void {
    const aliveCount = this.logic.getAliveSnakes().length
    const totalCount = this.logic.snakes.size

    // 右側標題卡片
    draw.roundRect(g, HUD_X, 60, HUD_W, 148, 22, 'rgba(20, 26, 48, 0.9)', '#2d375a', 2.5)
    draw.text(g, '🐍 多人貪食蛇', HUD_X + 28, 104, 38, '#ffffff', 'left', 900)

    const modeLabel =
      this.logic.mode === 'classic'
        ? '經典生存'
        : this.logic.timedWinCondition === 'score'
          ? '限時・分數勝'
          : '限時・長度勝'
    const wallLabel = this.logic.wallDeath ? '撞牆即死' : '撞牆反彈'
    draw.roundRect(g, HUD_X + 310, 74, 175, 36, 12, 'rgba(99, 102, 241, 0.25)', '#818cf8', 2)
    draw.text(g, modeLabel, HUD_X + 397, 93, 20, '#c7d2fe', 'center', 700)

    draw.roundRect(
      g,
      HUD_X + 495,
      74,
      125,
      36,
      12,
      this.logic.wallDeath ? 'rgba(244, 63, 94, 0.22)' : 'rgba(56, 189, 248, 0.22)',
      this.logic.wallDeath ? '#fb7185' : '#38bdf8',
      2,
    )
    draw.text(
      g,
      wallLabel,
      HUD_X + 557,
      93,
      20,
      this.logic.wallDeath ? '#fecdd3' : '#bae6fd',
      'center',
      700,
    )

    // 射擊 / 加速徽章
    if (this.logic.attackEnabled || this.logic.boostEnabled) {
      const featureText = [
        this.logic.attackEnabled ? '🔫射擊' : '',
        this.logic.boostEnabled ? '⚡加速' : '',
      ]
        .filter(Boolean)
        .join(' ')
      draw.roundRect(g, HUD_X + 628, 74, 108, 36, 12, 'rgba(234, 179, 8, 0.22)', '#facc15', 2)
      draw.text(g, featureText, HUD_X + 682, 93, 16, '#fef08a', 'center', 700)
    }

    // 剩餘時間條 + 存活數
    const remaining = this.logic.getRemainingSec()
    const realRem = realSeconds(remaining, this.ctx.timeScale)
    const ratio = Math.max(0, Math.min(1, remaining / Math.max(1, this.logic.duration)))

    draw.text(g, `存活 ${aliveCount} / ${totalCount}`, HUD_X + 28, 166, 26, '#86efac', 'left', 800)

    const barX = HUD_X + 220
    const barY = 148
    const barW = 500
    const barH = 34
    draw.roundRect(g, barX, barY, barW, barH, 17, 'rgba(0,0,0,0.45)')
    draw.roundRect(
      g,
      barX + 3,
      barY + 3,
      Math.max(28, (barW - 6) * ratio),
      barH - 6,
      14,
      realRem < 10 ? '#ef4444' : '#f59e0b',
    )
    draw.text(
      g,
      `${Math.ceil(Math.max(0, realRem))} 秒`,
      barX + barW / 2,
      barY + barH / 2 + 1,
      22,
      '#1e1300',
      'center',
      900,
    )

    // 即時排行榜（最多顯示 8 位）
    const rankings = this.logic.getRankings()
    const listTop = 228
    const rowH = 74
    const rowGap = 10

    rankings.slice(0, 8).forEach((entry, idx) => {
      const y = listTop + idx * (rowH + rowGap)
      const roster = this.ctx.player(entry.playerId)
      const snake = this.logic.getSnake(entry.playerId)

      g.save()
      g.globalAlpha = entry.alive ? 1 : 0.55
      draw.roundRect(
        g,
        HUD_X,
        y,
        HUD_W,
        rowH,
        16,
        entry.alive ? 'rgba(24, 32, 58, 0.92)' : 'rgba(18, 22, 38, 0.72)',
        idx === 0 && entry.alive ? '#fbbf24' : '#2a3354',
        idx === 0 && entry.alive ? 3 : 2,
      )

      // 名次
      draw.text(
        g,
        `#${idx + 1}`,
        HUD_X + 36,
        y + rowH / 2,
        26,
        idx === 0 ? '#fbbf24' : '#94a3b8',
        'center',
        900,
      )

      // 蛇色圓徽章
      g.fillStyle = entry.color
      g.beginPath()
      g.arc(HUD_X + 94, y + rowH / 2, 20, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = '#ffffff'
      g.lineWidth = 2.5
      g.stroke()
      draw.text(g, roster?.emoji ?? '🤖', HUD_X + 94, y + rowH / 2 + 1, 22, '#ffffff', 'center', 700)

      // 玩家名稱與狀態
      draw.text(g, entry.name, HUD_X + 132, y + 26, 25, '#ffffff', 'left', 800, 340)

      let statusText = '存活中'
      let statusColor = '#4ade80'
      if (!entry.alive) {
        const respawnLeft = this.logic.getRespawnRemainingSec(entry.playerId)
        if (this.logic.mode === 'timed' && respawnLeft > 0) {
          statusText = `🔄 復活 ${Math.ceil(realSeconds(respawnLeft, this.ctx.timeScale))}s`
          statusColor = '#93c5fd'
        } else {
          statusText = `💀 ${formatDeathCause(entry.deathCause)}`
          statusColor = '#fca5a5'
        }
      } else if (snake && this.logic.isInvincible(snake)) {
        statusText = '🛡️ 無敵中'
        statusColor = '#93c5fd'
      } else if (snake && snake.boostActive) {
        statusText = '⚡ 加速衝刺中'
        statusColor = '#fde047'
      }
      draw.text(g, statusText, HUD_X + 132, y + 53, 18, statusColor, 'left', 600)

      // 長度與分數
      draw.text(g, `長度 ${entry.length}`, HUD_X + HUD_W - 185, y + rowH / 2, 24, '#e2e8f0', 'right', 800)
      draw.text(g, `${entry.score} 分`, HUD_X + HUD_W - 28, y + rowH / 2, 28, '#fde047', 'right', 900)
      g.restore()
    })

    // 底部戰報區（Kill Feed）
    const feedY = 910
    draw.roundRect(g, HUD_X, feedY, HUD_W, 110, 16, 'rgba(15, 20, 38, 0.85)', '#263052', 2)
    if (this.killFeed.length === 0) {
      const tips: string[] = ['吃紅球長大 +10 分・死亡掉落金球 10 秒消失']
      if (this.logic.attackEnabled) tips.push('🔫射擊扣1格打掉對手3格')
      if (this.logic.boostEnabled) tips.push('⚡加速2倍速(2秒-1格)')
      draw.text(
        g,
        tips.join('｜'),
        HUD_X + HUD_W / 2,
        feedY + 55,
        tips.length > 1 ? 18 : 22,
        '#94a3b8',
        'center',
        600,
      )
    } else {
      this.killFeed.slice(0, 3).forEach((item, idx) => {
        const fy = feedY + 24 + idx * 31
        g.fillStyle = item.color
        g.beginPath()
        g.arc(HUD_X + 28, fy, 7, 0, Math.PI * 2)
        g.fill()
        draw.text(g, item.text, HUD_X + 48, fy + 1, 21, '#e2e8f0', 'left', 700)
      })
    }
  }

  private drawFinishBanner(g: CanvasRenderingContext2D): void {
    const rankings = this.logic.getRankings()
    const top = rankings[0]
    const second = rankings[1]
    const isTie = Boolean(top && second && top.rawScore === second.rawScore)

    draw.roundRect(
      g,
      BOARD_X + 100,
      BOARD_Y + BOARD_SIZE / 2 - 90,
      BOARD_SIZE - 200,
      180,
      28,
      'rgba(12, 18, 36, 0.94)',
      '#fbbf24',
      5,
    )
    if (isTie) {
      draw.text(g, '🤝 平手！', BOARD_X + BOARD_SIZE / 2, BOARD_Y + BOARD_SIZE / 2 - 18, 56, '#fde047', 'center', 900)
      draw.text(
        g,
        '依分數與長度並列第一',
        BOARD_X + BOARD_SIZE / 2,
        BOARD_Y + BOARD_SIZE / 2 + 42,
        28,
        '#e2e8f0',
        'center',
        700,
      )
    } else if (top) {
      draw.text(
        g,
        `🏆 ${top.name} 獲勝！`,
        BOARD_X + BOARD_SIZE / 2,
        BOARD_Y + BOARD_SIZE / 2 - 18,
        52,
        '#fde047',
        'center',
        900,
      )
      draw.text(
        g,
        `長度 ${top.length} 格｜${top.score} 分`,
        BOARD_X + BOARD_SIZE / 2,
        BOARD_Y + BOARD_SIZE / 2 + 42,
        30,
        '#e2e8f0',
        'center',
        700,
      )
    }
  }
}

export default defineGame({
  gameId: '300-online-snake',
  thumbnail: '🐍',
  instructions: ({ gridSize }) => [
    '用手機上的四方向按鈕控制你的貪食蛇，支援連按 2 步轉向緩衝，但不能直接 180° 掉頭。',
    '吃紅色食物長大 +10 分；蛇死亡後身體會化為金色屍體食物（10 秒後消失），同樣可吃！',
    '避開牆壁和蛇身，正面碰頭會一起出局。預設玩經典生存，活到最後就贏！時間到先看誰還活著，再比長度。',
    gridSize
      ? `本局地圖 ${gridSize}×${gridSize} 格。`
      : `1～${CROWD_PLAYERS - 1} 人用 ${DEFAULT_GRID_SIZE}×${DEFAULT_GRID_SIZE} 格地圖，${CROWD_PLAYERS} 人以上用 ${CROWD_GRID_SIZE}×${CROWD_GRID_SIZE} 格；主持人選過就照選的用。`,
  ],
  controller: {
    type: 'multi-button',
    columns: 2,
    buttons: DIRECTION_BUTTONS,
  },
  scoring: {
    lowerIsBetter: false,
    unit: '生存分',
  },
  create: (ctx) => new OnlineSnakeGame(ctx),
})
