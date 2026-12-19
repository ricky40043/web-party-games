import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import {
  BOT_PROFILES,
  BombermanLogic,
  CELL_CRUSH,
  CELL_HARD,
  CELL_SOFT,
  DEFAULT_BOMB_FUSE,
  type BomberPlayer,
  type BombermanEvent,
  type PowerUpType,
} from './logic'

const MAX_BOARD_W = 1224
const MAX_BOARD_H = 936
const BOARD_TOP_BASE = 118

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

const ITEM_META: Record<PowerUpType, { icon: string; bg: string; label: string }> = {
  bomb: { icon: '💣', bg: '#3b82f6', label: '炸彈+1' },
  flame: { icon: '🔥', bg: '#f97316', label: '火力+1' },
  speed: { icon: '⚡', bg: '#eab308', label: '速度+1' },
  kick: { icon: '🥾', bg: '#a855f7', label: '踢炸彈' },
  shield: { icon: '🛡️', bg: '#06b6d4', label: '護盾' },
}

class BombermanGame implements MiniGame {
  private logic!: BombermanLogic
  private engine?: three.PartyThreeEngine
  private c!: Canvas2D
  private tile = 72
  private boardW = MAX_BOARD_W
  private boardH = MAX_BOARD_H
  private boardX = Math.round((draw.W - MAX_BOARD_W) / 2)
  private boardY = BOARD_TOP_BASE
  private now = 0
  private started = false
  private particles: Particle[] = []
  private floats: FloatingText[] = []
  private shakeTime = 0
  private hurryBannerAt = -9
  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    const fuseMs = this.ctx.options?.bombFuseMs
    const bombFuse = fuseMs ? fuseMs / 1000 : DEFAULT_BOMB_FUSE
    const softPct = this.ctx.options?.softDensityPct
    const softDensity = softPct ? softPct / 100 : 0.65
    const mapSize = typeof this.ctx.options?.mapSize === 'number' ? this.ctx.options.mapSize : 0

    this.logic = new BombermanLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      { bombFuse, softDensity, mapSize },
    )
    this.tile = Math.floor(Math.min(MAX_BOARD_W / this.logic.cols, MAX_BOARD_H / this.logic.rows))
    this.boardW = this.logic.cols * this.tile
    this.boardH = this.logic.rows * this.tile
    this.boardX = Math.round((draw.W - this.boardW) / 2)
    this.boardY = BOARD_TOP_BASE + Math.round((MAX_BOARD_H - this.boardH) / 2)
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1b2042,
      skyBottom: 0x0f1329,
      fogColor: 0x121733,
      fogNear: 30,
      fogFar: 90,
      fov: 45,
    })
    this.engine.camera.position.set(0, 14, 22)
    this.engine.camera.lookAt(0, 0, 0)
    this.c = this.ctx.createCanvas()
    this.render()
  }

  start() {
    this.started = true
    for (const p of this.ctx.players) {
      this.dirty.add(p.id)
    }
    this.syncPhones(true)
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.logic.over) return
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
    } else if (input.inputType === 'press' && d.id === 'a') {
      const ev = this.logic.placeBomb(input.playerId)
      if (ev) this.handleEvents([ev])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    if (this.started && !this.logic.over) {
      const events = this.logic.step(safeDt, now)
      if (events.length > 0) this.handleEvents(events)
      this.syncPhones(false)
    }

    this.updateEffects(safeDt)
    if (this.started && this.logic.isOver(now)) {
      this.ctx.end()
    }
    this.render()
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.release(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {
    this.engine?.dispose()
  }

  private profileOf(id: string): { name: string; hex: string; emoji: string; isBot: boolean } {
    const human: RosterPlayer | undefined = this.ctx.player(id)
    if (human) return { name: human.name, hex: human.hex, emoji: human.emoji, isBot: false }
    const bot = BOT_PROFILES.find((b) => b.id === id)
    if (bot) return { name: bot.name, hex: bot.hex, emoji: bot.emoji, isBot: true }
    return { name: '?', hex: '#94a3b8', emoji: '🙂', isBot: false }
  }

  private cellCenter(gx: number, gy: number) {
    return { x: this.boardX + (gx + 0.5) * this.tile, y: this.boardY + (gy + 0.5) * this.tile }
  }

  private handleEvents(events: BombermanEvent[]) {
    for (const e of events) {
      if (e.type === 'bombPlace') {
        this.ctx.audio.beep(260, 0.08, 'triangle', 0.22)
      } else if (e.type === 'bombKick') {
        this.ctx.audio.whoosh()
      } else if (e.type === 'explode') {
        this.ctx.audio.hit()
        this.ctx.audio.beep(e.chain ? 130 : 92, 0.2, 'sawtooth', 0.28)
        this.shakeTime = Math.min(0.24, this.shakeTime + (e.chain ? 0.14 : 0.1))
        for (const c of e.cells) {
          const pt = this.cellCenter(c.gx, c.gy)
          this.spawnExplosionParticles(pt.x, pt.y, e.chain ? 5 : 4)
        }
      } else if (e.type === 'pickup') {
        this.ctx.audio.score()
        const meta = ITEM_META[e.item]
        const pt = this.cellCenter(e.gx, e.gy)
        this.floats.push({ x: pt.x, y: pt.y - 16, text: `${meta.icon} ${meta.label}`, color: '#fef08a', life: 0.9, maxLife: 0.9 })
        if (!this.logic.player(e.playerId)?.isBot) this.dirty.add(e.playerId)
      } else if (e.type === 'shieldBreak') {
        this.ctx.audio.beep(520, 0.14, 'square', 0.25)
        const pt = this.cellCenter(e.gx, e.gy)
        this.floats.push({ x: pt.x, y: pt.y - 18, text: '🛡️ 護盾擋下！', color: '#67e8f9', life: 1.0, maxLife: 1.0 })
        if (!this.logic.player(e.playerId)?.isBot) this.dirty.add(e.playerId)
      } else if (e.type === 'eliminate') {
        this.ctx.audio.fail()
        const pt = this.cellCenter(e.gx, e.gy)
        const victim = this.profileOf(e.playerId)
        this.spawnElimParticles(pt.x, pt.y, victim.hex)
        this.floats.push({
          x: pt.x,
          y: pt.y - 20,
          text: e.cause === 'crush' ? `🪨 ${victim.name} 遭落石壓扁` : `💥 ${victim.name} 出局`,
          color: '#fca5a5',
          life: 1.4,
          maxLife: 1.4,
        })
        if (!victim.isBot) {
          this.ctx.sendToPlayers(
            {
              prompt: e.cause === 'crush' ? '🪨 被縮圈落石壓扁！已淘汰，觀戰中…' : '💀 被炸飛了！已淘汰，觀戰中…',
              locked: true,
              score: '已淘汰（觀戰中）',
            },
            [e.playerId],
          )
          this.dirty.delete(e.playerId)
        }
        if (e.killerId && !this.logic.player(e.killerId)?.isBot) {
          this.dirty.add(e.killerId)
        }
      } else if (e.type === 'hurryUp') {
        this.hurryBannerAt = this.now
        this.ctx.audio.beep(760, 0.18, 'sawtooth', 0.28)
        for (const p of this.logic.players) {
          if (!p.isBot && p.alive) this.dirty.add(p.id)
        }
      } else if (e.type === 'crushDrop') {
        this.shakeTime = Math.max(this.shakeTime, 0.06)
        this.ctx.audio.beep(115, 0.07, 'square', 0.14)
      }
    }
  }

  private syncPhones(force: boolean) {
    for (const id of [...this.dirty]) {
      const last = this.lastSent.get(id) ?? -9
      if (!force && this.now - last < 0.25) continue
      const bp = this.logic.player(id)
      const prof = this.ctx.player(id)
      if (!bp || !prof || !bp.alive) {
        this.dirty.delete(id)
        continue
      }
      this.dirty.delete(id)
      this.lastSent.set(id, this.now)
      const extras = `${bp.canKick ? ' 🥾' : ''}${bp.shield ? ' 🛡️' : ''}`
      const warn = this.logic.hurryUpActive ? '⚠️ 縮圈中！快往中央躲！' : `你是 ${prof.emoji} ${prof.name}｜搖桿移動、按 💣 放炸彈`
      this.ctx.sendToPlayers(
        {
          prompt: warn,
          locked: false,
          score: `💣×${bp.maxBombs} 🔥×${bp.flameRange} ⚡+${bp.speedLevel}${extras}｜💀 ${bp.kills}`,
        },
        [id],
      )
    }
  }

  private spawnExplosionParticles(x: number, y: number, count: number) {
    const colors = ['#fff7ed', '#fde047', '#fb923c', '#ef4444']
    for (let i = 0; i < count; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const spd = 70 + this.ctx.random() * 190
      const life = 0.28 + this.ctx.random() * 0.26
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 5 + this.ctx.random() * 8,
        color: colors[Math.floor(this.ctx.random() * colors.length)],
        life,
        maxLife: life,
      })
    }
  }

  private spawnElimParticles(x: number, y: number, hex: string) {
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + this.ctx.random() * 0.2
      const spd = 90 + this.ctx.random() * 210
      const life = 0.45 + this.ctx.random() * 0.35
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 7 + this.ctx.random() * 9,
        color: i % 2 === 0 ? hex : '#ffffff',
        life,
        maxLife: life,
      })
    }
  }

  private updateEffects(dt: number) {
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= 0.94
      p.vy *= 0.94
      p.life -= dt
      if (p.life <= 0) this.particles.splice(i, 1)
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]
      f.y -= 42 * dt
      f.life -= dt
      if (f.life <= 0) this.floats.splice(i, 1)
    }
  }

  private render() {
    this.engine?.render()
    const { g } = this.c
    const hurryPulse = this.logic.hurryUpActive ? 0.5 + 0.5 * Math.sin(this.now * 8) : 0
    g.clearRect(0, 0, draw.W, draw.H)
    if (this.logic.hurryUpActive) {
      g.fillStyle = `rgba(127, 29, 29, ${0.22 + hurryPulse * 0.16})`
      g.fillRect(0, 0, draw.W, draw.H)
    }

    g.save()
    if (this.shakeTime > 0) {
      const amp = 8 * (this.shakeTime / 0.24)
      g.translate((this.ctx.random() - 0.5) * amp * 2, (this.ctx.random() - 0.5) * amp * 2)
    }

    this.renderBoard(g, hurryPulse)
    this.renderPowerUps(g)
    this.renderCrushWarnings(g)
    this.renderBombs(g)
    this.renderFlames(g)
    this.renderPlayers(g)
    this.renderParticlesAndFloats(g)
    g.restore()

    this.renderHud(g, hurryPulse)
  }

  private renderBoard(g: CanvasRenderingContext2D, hurryPulse: number) {
    // 棋盤外框陰影與發光
    draw.roundRect(
      g,
      this.boardX - 10,
      this.boardY - 10,
      this.boardW + 20,
      this.boardH + 20,
      20,
      '#0b0f22',
      this.logic.hurryUpActive ? `rgba(255,77,77,${0.55 + hurryPulse * 0.45})` : '#475569',
      6,
    )

    for (let y = 0; y < this.logic.rows; y++) {
      for (let x = 0; x < this.logic.cols; x++) {
        const px = this.boardX + x * this.tile
        const py = this.boardY + y * this.tile
        const cell = this.logic.grid[y][x]

        // 地板底色
        g.fillStyle = (x + y) % 2 === 0 ? '#2c6b4b' : '#255d41'
        g.fillRect(px, py, this.tile, this.tile)

        if (cell === CELL_HARD) {
          this.drawHardWall(g, px, py)
        } else if (cell === CELL_SOFT) {
          this.drawSoftBrick(g, px, py)
        } else if (cell === CELL_CRUSH) {
          this.drawCrushBlock(g, px, py)
        }
      }
    }
  }

  private drawHardWall(g: CanvasRenderingContext2D, px: number, py: number) {
    const t = this.tile
    const bev = Math.max(4, Math.round(t * 0.14))
    const inset = Math.max(6, Math.round(t * 0.17))
    g.fillStyle = '#475569'
    g.fillRect(px + 2, py + 2, t - 4, t - 4)
    // 立體亮面與陰影
    g.fillStyle = '#64748b'
    g.fillRect(px + 2, py + 2, t - 4, bev)
    g.fillRect(px + 2, py + 2, bev, t - 4)
    g.fillStyle = '#1e293b'
    g.fillRect(px + 2, py + t - bev - 2, t - 4, bev)
    g.fillRect(px + t - bev - 2, py + 2, bev, t - 4)
    // 內框
    g.fillStyle = '#334155'
    g.fillRect(px + inset, py + inset, t - inset * 2, t - inset * 2)
  }

  private drawSoftBrick(g: CanvasRenderingContext2D, px: number, py: number) {
    const t = this.tile
    draw.roundRect(g, px + 3, py + 3, t - 6, t - 6, Math.max(4, Math.round(t * 0.11)), '#c26d3a', '#7c3f1d', 3)
    // 磚塊橫線與交錯縱線
    g.strokeStyle = '#7c3f1d'
    g.lineWidth = Math.max(2, Math.round(t * 0.04))
    g.beginPath()
    g.moveTo(px + 5, py + t / 2)
    g.lineTo(px + t - 5, py + t / 2)
    g.moveTo(px + t / 2, py + 5)
    g.lineTo(px + t / 2, py + t / 2)
    g.moveTo(px + t * 0.25, py + t / 2)
    g.lineTo(px + t * 0.25, py + t - 5)
    g.moveTo(px + t * 0.75, py + t / 2)
    g.lineTo(px + t * 0.75, py + t - 5)
    g.stroke()
    // 頂部反光
    g.fillStyle = 'rgba(255,220,180,0.28)'
    g.fillRect(px + 6, py + 6, t - 12, Math.max(4, Math.round(t * 0.11)))
  }

  private drawCrushBlock(g: CanvasRenderingContext2D, px: number, py: number) {
    const t = this.tile
    const inset = Math.max(8, Math.round(t * 0.2))
    g.fillStyle = '#3f3f46'
    g.fillRect(px + 2, py + 2, t - 4, t - 4)
    g.strokeStyle = '#ef4444'
    g.lineWidth = Math.max(2, Math.round(t * 0.055))
    g.strokeRect(px + 5, py + 5, t - 10, t - 10)
    g.fillStyle = '#7f1d1d'
    g.fillRect(px + inset, py + inset, t - inset * 2, t - inset * 2)
    draw.text(g, '✖', px + t / 2, py + t / 2 + 2, Math.max(16, Math.round(t * 0.36)), '#fca5a5')
  }

  private renderPowerUps(g: CanvasRenderingContext2D) {
    const pulse = 0.88 + 0.12 * Math.sin(this.now * 7)
    for (const pu of this.logic.powerUps) {
      const pt = this.cellCenter(pu.gx, pu.gy)
      const meta = ITEM_META[pu.type]

      g.save()
      g.translate(pt.x, pt.y)
      g.scale(pulse, pulse)

      // 發光底圈
      g.beginPath()
      g.arc(0, 0, 26, 0, Math.PI * 2)
      g.fillStyle = meta.bg
      g.globalAlpha = 0.28
      g.fill()

      g.globalAlpha = 1
      draw.roundRect(g, -22, -22, 44, 44, 12, meta.bg, '#ffffff', 3)
      draw.text(g, meta.icon, 0, 2, 26)
      g.restore()
    }
  }

  private renderCrushWarnings(g: CanvasRenderingContext2D) {
    const t = this.tile
    for (const w of this.logic.crushWarnings) {
      const px = this.boardX + w.gx * t
      const py = this.boardY + w.gy * t
      const ratio = 1 - Math.max(0, w.remaining / w.maxDuration)
      const blink = Math.floor(this.now * 16) % 2 === 0

      g.fillStyle = blink ? 'rgba(239,68,68,0.52)' : 'rgba(239,68,68,0.24)'
      g.fillRect(px + 2, py + 2, t - 4, t - 4)
      g.strokeStyle = '#fef08a'
      g.lineWidth = 4
      g.strokeRect(px + 4, py + 4, t - 8, t - 8)

      // 逐漸縮小的落石陰影
      const shadowSize = (t - 12) * (0.4 + 0.6 * ratio)
      g.fillStyle = 'rgba(0,0,0,0.45)'
      g.fillRect(px + (t - shadowSize) / 2, py + (t - shadowSize) / 2, shadowSize, shadowSize)
      draw.text(g, '⚠️', px + t / 2, py + t / 2, Math.max(18, Math.round(t * 0.42)))
    }
  }

  private renderBombs(g: CanvasRenderingContext2D) {
    const t = this.tile
    const s = t / 72
    for (const b of this.logic.bombs) {
      const px = this.boardX + b.x * t
      const py = this.boardY + b.y * t
      const urgency = 1 - Math.max(0, b.fuse / b.maxFuse)
      const freq = 4 + urgency * 14
      const scale = (1 + Math.sin(this.now * freq * Math.PI) * (0.06 + urgency * 0.09)) * s
      const redGlow = urgency > 0.65

      g.save()
      g.translate(px, py)
      g.scale(scale, scale)

      // 腳下陰影
      g.fillStyle = 'rgba(0,0,0,0.35)'
      g.beginPath()
      g.ellipse(0, 20, 22, 9, 0, 0, Math.PI * 2)
      g.fill()

      // 炸彈本體
      g.beginPath()
      g.arc(0, 2, 24, 0, Math.PI * 2)
      g.fillStyle = redGlow && Math.floor(this.now * 16) % 2 === 0 ? '#dc2626' : '#18181b'
      g.fill()
      g.lineWidth = 3.5
      g.strokeStyle = redGlow ? '#fde047' : '#52525b'
      g.stroke()

      // 反光高光
      g.beginPath()
      g.arc(-8, -6, 6, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255,255,255,0.45)'
      g.fill()

      // 引線與火星
      g.strokeStyle = '#d4a373'
      g.lineWidth = 4
      g.beginPath()
      g.moveTo(4, -20)
      g.quadraticCurveTo(14, -30, 20, -24)
      g.stroke()

      g.beginPath()
      g.arc(20, -24, 5 + urgency * 4, 0, Math.PI * 2)
      g.fillStyle = Math.floor(this.now * 24) % 2 === 0 ? '#fef08a' : '#f97316'
      g.fill()

      g.restore()
    }
  }

  private renderFlames(g: CanvasRenderingContext2D) {
    const t = this.tile
    for (const f of this.logic.flames) {
      const px = this.boardX + f.gx * t
      const py = this.boardY + f.gy * t
      const ratio = Math.max(0, f.remaining / f.maxDuration)
      const thickness = t * (0.42 + 0.48 * Math.sin(Math.min(1, ratio * 1.4) * Math.PI * 0.5))
      const pad = (t - thickness) / 2

      g.save()
      g.globalAlpha = Math.min(1, ratio * 2.2)

      // 外層橘紅火焰
      g.fillStyle = '#f97316'
      if (f.kind === 'center') {
        draw.roundRect(g, px + pad * 0.6, py + pad * 0.6, t - pad * 1.2, t - pad * 1.2, 14, '#ef4444')
      } else if (f.kind === 'h' || f.kind === 'end-l' || f.kind === 'end-r') {
        draw.roundRect(g, px, py + pad, t, thickness, 10, '#f97316')
      } else {
        draw.roundRect(g, px + pad, py, thickness, t, 10, '#f97316')
      }

      // 內層高溫亮黃白核心
      const inner = thickness * 0.54
      const ipad = (t - inner) / 2
      if (f.kind === 'center') {
        draw.roundRect(g, px + ipad * 0.8, py + ipad * 0.8, t - ipad * 1.6, t - ipad * 1.6, 10, '#fef08a')
      } else if (f.kind === 'h' || f.kind === 'end-l' || f.kind === 'end-r') {
        draw.roundRect(g, px + 4, py + ipad, t - 8, inner, 6, '#fef9c3')
      } else {
        draw.roundRect(g, px + ipad, py + 4, inner, t - 8, 6, '#fef9c3')
      }

      g.restore()
    }
  }

  private renderPlayers(g: CanvasRenderingContext2D) {
    const t = this.tile
    // 依 Y 座標排序，讓下方角色自然疊在上方角色前
    const sorted = [...this.logic.players].sort((a, b) => a.y - b.y)
    for (const bp of sorted) {
      if (!bp.alive) continue
      const prof = this.profileOf(bp.id)
      const px = this.boardX + bp.x * t
      const py = this.boardY + bp.y * t
      const r = t * 0.37

      const isInvuln = this.now < bp.invulnUntil
      if (isInvuln && Math.floor(this.now * 18) % 2 === 0) continue

      // 陰影
      g.fillStyle = 'rgba(0,0,0,0.35)'
      g.beginPath()
      g.ellipse(px, py + r * 0.82, r * 0.9, r * 0.36, 0, 0, Math.PI * 2)
      g.fill()

      // 護盾光環
      if (bp.shield) {
        g.beginPath()
        g.arc(px, py, r + 9, 0, Math.PI * 2)
        g.strokeStyle = '#38bdf8'
        g.lineWidth = 4
        g.stroke()
        g.fillStyle = 'rgba(56,189,248,0.18)'
        g.fill()
      }

      // 角色圓形頭像
      g.beginPath()
      g.arc(px, py, r, 0, Math.PI * 2)
      g.fillStyle = prof.hex
      g.fill()
      g.lineWidth = 4.5
      g.strokeStyle = '#ffffff'
      g.stroke()

      // 面向小三角指標
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.arc(px + bp.faceX * (r - 2), py + bp.faceY * (r - 2), 5, 0, Math.PI * 2)
      g.fill()

      // 角色 emoji
      g.font = `${Math.round(r * 1.15)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(prof.emoji, px, py + 2)

      // 頭頂名稱＋特殊能力小圖示
      const badge = `${prof.name.slice(0, 5)}${bp.canKick ? '🥾' : ''}${bp.shield ? '🛡️' : ''}`
      draw.roundRect(g, px - 54, py - r - 28, 108, 22, 8, 'rgba(15,23,42,0.78)')
      draw.text(g, badge, px, py - r - 17, 15, '#ffffff')
    }
  }

  private renderParticlesAndFloats(g: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      g.globalAlpha = Math.max(0, p.life / p.maxLife)
      g.fillStyle = p.color
      g.beginPath()
      g.arc(p.x, p.y, p.size * (p.life / p.maxLife), 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1

    for (const f of this.floats) {
      g.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.6)
      draw.text(g, f.text, f.x, f.y, 24, f.color)
    }
    g.globalAlpha = 1
  }

  private renderHud(g: CanvasRenderingContext2D, hurryPulse: number) {
    // 頂部倒數條
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    // 左上：存活人數
    const aliveCount = this.logic.players.filter((p) => p.alive).length
    draw.roundRect(g, 24, 20, 300, 74, 18, 'rgba(15,23,42,0.82)', '#475569', 3)
    draw.text(g, `💣 炸彈超人｜存活 ${aliveCount}/${this.logic.players.length}`, 174, 57, 25, '#ffffff')

    // 右上：道具圖例或 Hurry Up 警示
    if (this.logic.hurryUpActive) {
      const bg = hurryPulse > 0.5 ? 'rgba(220,38,38,0.92)' : 'rgba(153,27,27,0.9)'
      draw.roundRect(g, 1596, 20, 300, 74, 18, bg, '#fde047', 4)
      draw.text(g, '⚠️ HURRY UP 落石縮圈', 1746, 57, 24, '#fef08a')
    } else {
      draw.roundRect(g, 1596, 20, 300, 74, 18, 'rgba(15,23,42,0.82)', '#475569', 3)
      draw.text(g, '💣彈 🔥火 ⚡速 🥾踢 🛡️盾', 1746, 57, 22, '#e2e8f0')
    }

    // 左右側玩家狀態卡（左 4 右 4）
    const cardW = 300
    const cardH = 216
    const gap = 18
    const startY = 122

    this.logic.players.forEach((bp, idx) => {
      const isLeft = idx < 4
      const row = idx % 4
      const x = isLeft ? 24 : 1596
      const y = startY + row * (cardH + gap)
      this.drawPlayerCard(g, bp, x, y, cardW, cardH)
    })

    // Hurry Up 啟動瞬間大橫幅
    if (this.now - this.hurryBannerAt < 2.2) {
      draw.roundRect(g, 560, 440, 800, 150, 28, 'rgba(153,27,27,0.92)', '#fde047', 5)
      draw.text(g, '⚠️ HURRY UP！縮圈落石開始！', 960, 495, 44, '#fef08a')
      draw.text(g, '快往戰場中央移動，別被落石壓扁！', 960, 552, 28, '#ffffff')
    }

    // 結束橫幅
    if (this.logic.over) {
      const alive = this.logic.players.filter((p) => p.alive)
      const winnerText =
        alive.length === 1
          ? `🏆 勝者：${this.profileOf(alive[0].id).name}！`
          : alive.length > 1
            ? '⏱️ 時間到！依戰績計分！'
            : '💥 全員陣亡！依戰績計分！'
      draw.roundRect(g, 560, 445, 800, 150, 28, 'rgba(15,23,42,0.92)', '#ffc12e', 5)
      draw.text(g, '比賽結束！', 960, 496, 48, '#ffc12e')
      draw.text(g, winnerText, 960, 554, 34, '#ffffff')
    }
  }

  private drawPlayerCard(g: CanvasRenderingContext2D, bp: BomberPlayer, x: number, y: number, w: number, h: number) {
    const prof = this.profileOf(bp.id)
    const alive = bp.alive

    draw.roundRect(
      g,
      x,
      y,
      w,
      h,
      18,
      alive ? 'rgba(15,23,42,0.85)' : 'rgba(15,23,42,0.45)',
      alive ? prof.hex : '#334155',
      alive ? 4 : 2,
    )

    g.save()
    if (!alive) g.globalAlpha = 0.55

    // 頭像圓
    g.beginPath()
    g.arc(x + 42, y + 44, 26, 0, Math.PI * 2)
    g.fillStyle = prof.hex
    g.fill()
    g.lineWidth = 3
    g.strokeStyle = '#fff'
    g.stroke()
    draw.text(g, prof.emoji, x + 42, y + 46, 28)

    // 名字與存活標記
    draw.text(g, prof.name.slice(0, 8), x + 80, y + 34, 24, '#ffffff', 'left')
    draw.text(
      g,
      alive ? (prof.isBot ? '🤖 AI 存活' : '● 存活中') : `💀 ${(bp.eliminatedAt ?? 0).toFixed(1)}s 出局`,
      x + 80,
      y + 62,
      18,
      alive ? '#4ade80' : '#f87171',
      'left',
    )

    // 道具數值列
    draw.roundRect(g, x + 16, y + 90, w - 32, 48, 12, 'rgba(30,41,59,0.85)')
    draw.text(
      g,
      `💣 ${bp.maxBombs}   🔥 ${bp.flameRange}   ⚡ +${bp.speedLevel}`,
      x + w / 2,
      y + 114,
      22,
      '#fef08a',
    )

    // 特殊能力與戰績列
    const special = `${bp.canKick ? '🥾踢彈 ' : ''}${bp.shield ? '🛡️護盾' : ''}`.trim() || '無特殊道具'
    draw.text(g, special, x + 20, y + 162, 18, bp.canKick || bp.shield ? '#67e8f9' : '#94a3b8', 'left')
    draw.text(g, `💀 ${bp.kills} 殺｜🧱 ${bp.bricksBroken}`, x + w - 20, y + 190, 18, '#e2e8f0', 'right')

    g.restore()
  }
}

export default defineGame({
  gameId: '301-bomberman',
  thumbnail: '💣',
  instructions: [
    '搖桿移動（支援轉角滑動對齊），按「💣 放炸彈」炸開軟磚與對手',
    '炸彈引爆會產生十字火焰並連鎖引爆其他炸彈！撿取 💣🔥⚡🥾🛡️ 道具強化自己',
    '最後 25 秒啟動 HURRY UP 落石縮圈，活到最後並多擊殺拿高分！',
  ],
  controller: { type: 'joystick', actionButton: '💣\n放炸彈' },
  scoring: { lowerIsBetter: false, unit: '分' },
  create: (ctx) => new BombermanGame(ctx),
})
