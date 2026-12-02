import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import {
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  COLS,
  CRACK_DURATION,
  FallingFloorLogic,
  PLAYER_RADIUS,
  ROWS,
  SURVIVOR_BONUS,
  TILE_SIZE,
  type PlayerState,
  type Tile,
} from './logic'

interface Cloud {
  x: number
  y: number
  scale: number
  speed: number
  alpha: number
}

interface HitFx {
  x: number
  y: number
  at: number
}

const TILE_FALL_ANIM = 0.45
const PLAYER_FALL_ANIM = 0.75
const SCORE_SYNC_INTERVAL = 0.5

class FallingFloorGame implements MiniGame {
  private logic!: FallingFloorLogic
  private c!: Canvas2D
  private started = false
  private now = 0
  private clouds: Cloud[] = []
  private hitFx: HitFx[] = []
  private lastScoreSync = -1
  private lastHitSound = -1
  private lastCrackSound = -1
  private lastFallSound = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FallingFloorLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
    this.clouds = Array.from({ length: 10 }, () => ({
      x: this.ctx.random() * draw.W,
      y: 80 + this.ctx.random() * (draw.H - 180),
      scale: 0.7 + this.ctx.random() * 0.9,
      speed: 14 + this.ctx.random() * 22,
      alpha: 0.35 + this.ctx.random() * 0.35,
    }))
    this.render()
  }

  private alivePrompt() {
    return '滑動搖桿閃避崩塌的地板，把對手卡出界！'
  }

  start() {
    this.started = true
    this.lastScoreSync = 0
    this.ctx.sendToPlayers({
      prompt: this.alivePrompt(),
      locked: false,
      score: '存活中',
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now

    // 背景雲朵持續緩慢飄移
    for (const cl of this.clouds) {
      cl.x += cl.speed * dt
      if (cl.x > draw.W + 220) cl.x = -220
    }

    if (this.started && !this.logic.finished) {
      const events = this.logic.step(dt, now)

      // 音效與特效（加輕量節流避免同幀爆音）
      if (events.cracked.length > 0 && now - this.lastCrackSound >= 0.06) {
        this.lastCrackSound = now
        this.ctx.audio.beep(520, 0.05, 'triangle', 0.14)
      }
      if (events.fell.length > 0 && now - this.lastFallSound >= 0.07) {
        this.lastFallSound = now
        this.ctx.audio.whoosh()
      }
      for (const col of events.collisions) {
        if (col.impact > 70) {
          this.hitFx.push({ x: col.x, y: col.y, at: now })
          if (now - this.lastHitSound >= 0.08) {
            this.lastHitSound = now
            this.ctx.audio.hit()
          }
        }
      }

      // 淘汰玩家立刻通知手機
      for (const pid of events.eliminated) {
        this.ctx.audio.fail()
        const ps = this.logic.players.find((p) => p.id === pid)
        const sec = ps ? this.logic.survivedSeconds(ps, now).toFixed(1) : '0.0'
        this.ctx.sendToPlayers(
          {
            prompt: '掉下去了！等待本局結束…',
            locked: true,
            score: `淘汰 ${sec} 秒`,
          },
          [pid],
        )
      }

      // 存活玩家定期節流更新手機秒數（>= 300ms）
      if (!events.justFinished && now - this.lastScoreSync >= SCORE_SYNC_INTERVAL) {
        this.lastScoreSync = now
        const aliveIds = this.logic.players.filter((p) => p.alive).map((p) => p.id)
        if (aliveIds.length > 0) {
          this.ctx.sendToPlayers({ score: `存活 ${now.toFixed(1)} 秒` }, aliveIds)
        }
      }

      if (events.justFinished) {
        this.ctx.audio.success()
        this.ctx.end()
      }
    }

    this.hitFx = this.hitFx.filter((f) => now - f.at < 0.35)
    this.render()
  }

  private render() {
    const { g } = this.c

    // 1. 高空晴朗天空背景 + 漂浮雲朵
    draw.clear(g, '#3b9be8', '#b7e8ff')
    this.drawClouds(g)

    // 2. 棋盤懸空投影
    draw.roundRect(g, BOARD_X - 14, BOARD_Y + 22, BOARD_W + 28, BOARD_H + 18, 28, 'rgba(18, 52, 96, 0.22)')

    // 3. 棋盤外框微光底框（清楚標出邊界，玩家知道跨出去就會掉下去）
    draw.roundRect(g, BOARD_X - 8, BOARD_Y - 8, BOARD_W + 16, BOARD_H + 16, 22, 'rgba(15, 45, 85, 0.16)', 'rgba(255,255,255,0.55)', 4)

    // 4. 先畫已消失格子的空洞虛線與掉落動畫，再畫完整與龜裂方格
    for (const tile of this.logic.tiles) {
      if (tile.state === 'gone') this.drawGoneTile(g, tile)
    }
    for (const tile of this.logic.tiles) {
      if (tile.state !== 'gone') this.drawActiveTile(g, tile)
    }

    // 5. 繪製剛淘汰正在下墜的玩家（在存活玩家下方）
    for (const ps of this.logic.players) {
      if (!ps.alive) this.drawFallingPlayer(g, ps)
    }

    // 6. 繪製存活玩家
    for (const ps of this.logic.players) {
      if (ps.alive) this.drawAlivePlayer(g, ps)
    }

    // 7. 碰撞火花特效
    for (const fx of this.hitFx) {
      const age = (this.now - fx.at) / 0.35
      g.save()
      g.globalAlpha = Math.max(0, 1 - age)
      g.beginPath()
      g.arc(fx.x, fx.y, 16 + age * 42, 0, Math.PI * 2)
      g.strokeStyle = '#fff59d'
      g.lineWidth = 6 * (1 - age)
      g.stroke()
      g.restore()
    }

    // 8. 頂部 HUD（避開中央 timerBar）
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
    draw.text(g, '🕳️ 消失的地板', 42, 47, 38, '#ffffff', 'left', 900)
    const alive = this.logic.aliveCount()
    const totalPlayers = this.logic.players.length
    const tilesLeft = this.logic.intactAndCrackingCount()
    draw.text(g, `存活 ${alive}/${totalPlayers} 人 · 剩餘 ${tilesLeft} 格`, 1878, 47, 30, '#ffffff', 'right', 800)

    // 9. 底部玩家存活狀態列
    this.drawBottomRoster(g)
  }

  private drawClouds(g: CanvasRenderingContext2D) {
    g.save()
    for (const cl of this.clouds) {
      g.globalAlpha = cl.alpha
      g.fillStyle = '#ffffff'
      const r = 42 * cl.scale
      g.beginPath()
      g.arc(cl.x, cl.y, r, 0, Math.PI * 2)
      g.arc(cl.x + r * 0.9, cl.y - r * 0.25, r * 0.8, 0, Math.PI * 2)
      g.arc(cl.x + r * 1.7, cl.y + r * 0.05, r * 0.72, 0, Math.PI * 2)
      g.arc(cl.x - r * 0.85, cl.y + r * 0.1, r * 0.7, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }

  private drawGoneTile(g: CanvasRenderingContext2D, tile: Tile) {
    const x = BOARD_X + tile.col * TILE_SIZE
    const y = BOARD_Y + tile.row * TILE_SIZE
    const pad = 6

    // 空洞淡淡的虛線輪廓
    g.save()
    g.setLineDash([8, 8])
    g.strokeStyle = 'rgba(255, 255, 255, 0.24)'
    g.lineWidth = 2
    g.strokeRect(x + pad, y + pad, TILE_SIZE - pad * 2, TILE_SIZE - pad * 2)
    g.restore()

    // 剛掉落 0.45 秒內的下墜淡出動畫
    if (tile.fellAt !== null) {
      const age = this.now - tile.fellAt
      if (age >= 0 && age < TILE_FALL_ANIM) {
        const t = age / TILE_FALL_ANIM
        const scale = 1 - t * 0.55
        const fallY = t * t * 140
        const cx = x + TILE_SIZE / 2
        const cy = y + TILE_SIZE / 2 + fallY
        const size = (TILE_SIZE - pad * 2) * scale
        g.save()
        g.globalAlpha = Math.max(0, 1 - t)
        g.translate(cx, cy)
        g.rotate(t * ((tile.col + tile.row) % 2 === 0 ? 0.35 : -0.35))
        draw.roundRect(g, -size / 2, -size / 2, size, size, 12, '#ff6b6b', '#b83232', 3)
        g.restore()
      }
    }
  }

  private drawActiveTile(g: CanvasRenderingContext2D, tile: Tile) {
    const pad = 5
    const baseX = BOARD_X + tile.col * TILE_SIZE + pad
    const baseY = BOARD_Y + tile.row * TILE_SIZE + pad
    const w = TILE_SIZE - pad * 2
    const h = TILE_SIZE - pad * 2

    if (tile.state === 'intact') {
      const even = (tile.col + tile.row) % 2 === 0
      const topColor = even ? '#f7fbff' : '#e1f2ff'
      const sideColor = even ? '#a9c8e6' : '#8fb7de'
      // 立體底部厚度
      draw.roundRect(g, baseX, baseY + 8, w, h - 4, 14, sideColor)
      // 上表面
      draw.roundRect(g, baseX, baseY, w, h - 8, 14, topColor, '#ffffff', 3)
      return
    }

    // cracking 狀態：隨進度變色 + 抖動 + 裂痕
    const progress = draw.clamp(1 - tile.crackTimer / CRACK_DURATION, 0, 1)
    const shakeAmp = 2 + progress * 7
    const phase = this.now * (38 + progress * 24) + tile.col * 3.1 + tile.row * 5.7
    const dx = Math.sin(phase) * shakeAmp
    const dy = Math.cos(phase * 1.3) * shakeAmp

    const tx = baseX + dx
    const ty = baseY + dy

    const topColor = progress < 0.45 ? '#ffe066' : progress < 0.78 ? '#ff9f43' : '#ff5252'
    const sideColor = progress < 0.45 ? '#d4a62a' : progress < 0.78 ? '#cc6b19' : '#b82424'
    const borderColor = progress > 0.7 ? '#fff3bf' : '#ffffff'

    // 厚度與表面
    draw.roundRect(g, tx, ty + 8, w, h - 4, 14, sideColor)
    draw.roundRect(g, tx, ty, w, h - 8, 14, topColor, borderColor, 3)

    // 裂紋
    const cx = tx + w / 2
    const cy = ty + (h - 8) / 2
    g.save()
    g.strokeStyle = `rgba(48, 22, 18, ${0.45 + progress * 0.5})`
    g.lineWidth = 2.5 + progress * 3
    g.lineJoin = 'round'
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(cx - w * 0.34, cy - h * 0.28)
    g.lineTo(cx - w * 0.08, cy - h * 0.05)
    g.lineTo(cx + w * 0.04, cy + h * 0.04)
    g.lineTo(cx + w * 0.34, cy + h * 0.28)
    g.moveTo(cx - w * 0.08, cy - h * 0.05)
    g.lineTo(cx + w * 0.28, cy - h * 0.26)
    if (progress > 0.4) {
      g.moveTo(cx + w * 0.04, cy + h * 0.04)
      g.lineTo(cx - w * 0.28, cy + h * 0.26)
    }
    g.stroke()
    g.restore()

    // 底部倒數進度條
    const barW = w - 22
    const barLeft = tx + 11
    const barY = ty + h - 22
    draw.roundRect(g, barLeft, barY, barW, 8, 4, 'rgba(0,0,0,0.22)')
    draw.roundRect(g, barLeft, barY, Math.max(4, barW * (1 - progress)), 8, 4, '#ffffff')
  }

  private drawAlivePlayer(g: CanvasRenderingContext2D, ps: PlayerState) {
    const p = this.ctx.player(ps.id)
    if (!p) return
    const { x, y } = ps.body

    // 地面陰影
    g.save()
    g.fillStyle = 'rgba(18, 40, 75, 0.28)'
    g.beginPath()
    g.ellipse(x, y + PLAYER_RADIUS * 0.85, PLAYER_RADIUS * 0.9, PLAYER_RADIUS * 0.42, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()

    // 移動方向指示小三角
    const speed = Math.hypot(ps.body.vx, ps.body.vy)
    if (speed > 25) {
      const ang = Math.atan2(ps.body.vy, ps.body.vx)
      const tipDist = PLAYER_RADIUS + 14
      const baseDist = PLAYER_RADIUS + 4
      g.save()
      g.fillStyle = p.hex
      g.strokeStyle = '#ffffff'
      g.lineWidth = 2.5
      g.beginPath()
      g.moveTo(x + Math.cos(ang) * tipDist, y + Math.sin(ang) * tipDist)
      g.lineTo(x + Math.cos(ang + 0.35) * baseDist, y + Math.sin(ang + 0.35) * baseDist)
      g.lineTo(x + Math.cos(ang - 0.35) * baseDist, y + Math.sin(ang - 0.35) * baseDist)
      g.closePath()
      g.fill()
      g.stroke()
      g.restore()
    }

    // 玩家頭像
    draw.avatar(g, p, x, y, PLAYER_RADIUS)

    // 頭頂名稱膠囊
    const label = p.name.length > 5 ? `${p.name.slice(0, 5)}…` : p.name
    draw.roundRect(g, x - 44, y - PLAYER_RADIUS - 28, 88, 22, 11, 'rgba(20, 32, 60, 0.72)')
    draw.text(g, label, x, y - PLAYER_RADIUS - 17, 15, '#ffffff', 'center', 700)
  }

  private drawFallingPlayer(g: CanvasRenderingContext2D, ps: PlayerState) {
    if (ps.eliminatedAt === null) return
    const age = this.now - ps.eliminatedAt
    if (age < 0 || age > PLAYER_FALL_ANIM) return
    const p = this.ctx.player(ps.id)
    if (!p) return

    const t = age / PLAYER_FALL_ANIM
    const scale = Math.max(0.1, 1 - t * 0.85)
    const fallY = t * t * 180
    g.save()
    g.globalAlpha = Math.max(0, 1 - t)
    g.translate(ps.body.x, ps.body.y + fallY)
    g.rotate(t * Math.PI * 2.2)
    g.scale(scale, scale)
    draw.avatar(g, p, 0, 0, PLAYER_RADIUS)
    g.restore()
  }

  private drawBottomRoster(g: CanvasRenderingContext2D) {
    const players = this.ctx.players
    const n = players.length
    if (n === 0) return

    const gap = 16
    const maxTotalW = draw.W - 80
    const cardW = Math.min(240, (maxTotalW - gap * (n - 1)) / n)
    const totalW = cardW * n + gap * (n - 1)
    const startX = (draw.W - totalW) / 2
    const y = 954
    const h = 104

    players.forEach((p: RosterPlayer, idx: number) => {
      const ps = this.logic.players[idx]
      const x = startX + idx * (cardW + gap)
      const alive = ps?.alive ?? false
      const sec = ps ? this.logic.survivedSeconds(ps, this.now) : 0

      draw.roundRect(
        g,
        x,
        y,
        cardW,
        h,
        18,
        alive ? 'rgba(255, 255, 255, 0.94)' : 'rgba(30, 44, 68, 0.62)',
        alive ? p.hex : 'rgba(255,255,255,0.22)',
        alive ? 5 : 2,
      )

      const avatarR = Math.min(26, cardW * 0.14)
      g.save()
      if (!alive) g.globalAlpha = 0.5
      draw.avatar(g, p, x + avatarR + 14, y + h / 2, avatarR)
      g.restore()

      const textX = x + avatarR * 2 + 24
      const nameMax = cardW < 190 ? 4 : 6
      const shortName = p.name.length > nameMax ? `${p.name.slice(0, nameMax)}…` : p.name
      draw.text(g, shortName, textX, y + 34, 22, alive ? '#1e2c44' : 'rgba(255,255,255,0.75)', 'left', 800)

      const statusText = alive ? `${sec.toFixed(1)} 秒` : `💀 ${sec.toFixed(1)} 秒`
      draw.text(g, statusText, textX, y + 70, 22, alive ? '#189e52' : '#ffb4b4', 'left', 800)
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const ps = this.logic.players.find((p) => p.id === playerId)
    if (!ps) return
    if (ps.alive) {
      this.ctx.sendToPlayers(
        {
          prompt: this.alivePrompt(),
          locked: false,
          score: `存活 ${this.now.toFixed(1)} 秒`,
        },
        [playerId],
      )
    } else {
      const sec = this.logic.survivedSeconds(ps, this.now).toFixed(1)
      this.ctx.sendToPlayers(
        {
          prompt: '掉下去了！等待本局結束…',
          locked: true,
          score: `淘汰 ${sec} 秒`,
        },
        [playerId],
      )
    }
  }

  getResult() {
    if (!this.logic.finished) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {}
}

export default defineGame({
  gameId: '063-falling-floor',
  thumbnail: '🕳️',
  instructions: [
    `大家共用 ${COLS}×${ROWS} 塊高空浮動方格，用搖桿移動並卡位搶地盤！`,
    `踩上完整方格就會觸發倒數 ${CRACK_DURATION} 秒後龜裂掉落消失，停在原地必掉無疑`,
    `踩空或跑出邊界即墜落淘汰！存活越久分數越高，最後站著或撐到結束額外 +${SURVIVOR_BONUS} 分`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new FallingFloorGame(ctx),
})
