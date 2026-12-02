import {
  defineGame,
  draw,
  physics,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
  type RosterPlayer,
} from '@/sdk'
import {
  BOARD_BOTTOM,
  BOARD_LEFT,
  BOARD_TOP,
  COLS,
  HotFloorLogic,
  PLAYER_RADIUS,
  ROWS,
  SURVIVOR_BONUS,
  TILE_COUNT,
  TILE_SIZE,
  tileIndexAt,
  tileRect,
  type StepEvent,
  type WavePhase,
} from './logic'

interface FlyOutFx {
  player: RosterPlayer
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  vrot: number
  age: number
  life: number
}

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  age: number
  life: number
}

interface BumpRing {
  x: number
  y: number
  age: number
  life: number
}

const SEND_THROTTLE_SEC = 0.4

class HotFloorGame implements MiniGame {
  private logic!: HotFloorLogic
  private c!: Canvas2D
  private stick = new physics.StickState()
  private started = false
  private ended = false
  private animTime = 0
  private shake = 0

  private flyOuts: FlyOutFx[] = []
  private sparks: Spark[] = []
  private bumps: BumpRing[] = []

  private lastSent = new Map<string, number>()
  private lastScoreText = new Map<string, string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new HotFloorLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  private phasePrompt(phase: WavePhase, wave: number): string {
    if (phase === 'warn') return `⚠️ 第 ${wave} 波預警！快衝去安全地板！`
    if (phase === 'lava') return `🔥 熔岩噴發！小心別被撞下去！`
    return wave === 0 ? '🔥 用搖桿移動，避開滾燙熔岩地板！' : `😌 第 ${wave} 波過關！準備下一波…`
  }

  private sendPlayerState(id: string, state: ControllerState, force = false) {
    const now = this.logic.now
    if (!force && now - (this.lastSent.get(id) ?? -1) < SEND_THROTTLE_SEC) return
    this.lastSent.set(id, now)
    this.ctx.sendToPlayers(state, [id])
  }

  private broadcastPhase(phase: WavePhase, wave: number) {
    const prompt = this.phasePrompt(phase, wave)
    const aliveIds = this.logic.alivePlayers.map((p) => p.id)
    if (aliveIds.length === 0) return
    const now = this.logic.now
    for (const id of aliveIds) this.lastSent.set(id, now)
    this.ctx.sendToPlayers({ prompt, locked: false }, aliveIds)
  }

  start() {
    this.started = true
    const prompt = this.phasePrompt('rest', 0)
    this.ctx.sendToPlayers({ prompt, locked: false, score: '0.0 秒' })
    for (const p of this.ctx.players) {
      this.lastSent.set(p.id, 0)
      this.lastScoreText.set(p.id, '0.0 秒')
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.stick.set(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  private spawnEliminationFx(playerId: string, x: number, y: number) {
    const rp = this.ctx.player(playerId)
    if (rp) {
      const dir = x < 960 ? -1 : 1
      this.flyOuts.push({
        player: rp,
        x,
        y,
        vx: dir * (280 + this.ctx.random() * 240),
        vy: -(720 + this.ctx.random() * 220),
        rot: 0,
        vrot: dir * (7 + this.ctx.random() * 5),
        age: 0,
        life: 1.4,
      })
    }
    const colors = ['#ff2a1a', '#ff8811', '#ffd633', '#ffffff']
    for (let i = 0; i < 20; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const sp = 140 + this.ctx.random() * 380
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 120,
        r: 6 + this.ctx.random() * 10,
        color: colors[Math.floor(this.ctx.random() * colors.length)],
        age: 0,
        life: 0.45 + this.ctx.random() * 0.45,
      })
    }
    this.shake = Math.min(18, this.shake + 12)
  }

  private handleEvents(events: StepEvent[]) {
    for (const ev of events) {
      if (ev.type === 'phase' && ev.phase) {
        const wave = ev.wave ?? this.logic.wave
        if (ev.phase === 'warn') {
          this.ctx.audio.beep(660, 0.08, 'triangle', 0.16)
        } else if (ev.phase === 'lava') {
          this.ctx.audio.whoosh()
          this.shake = Math.max(this.shake, 7)
        } else {
          this.ctx.audio.success()
        }
        this.broadcastPhase(ev.phase, wave)
      } else if (ev.type === 'eliminated' && ev.playerId) {
        this.ctx.audio.fail()
        this.spawnEliminationFx(ev.playerId, ev.x ?? 960, ev.y ?? 590)
        const sec = this.logic.survivalSeconds(ev.playerId)
        const scoreText = `${sec.toFixed(1)} 秒`
        this.lastScoreText.set(ev.playerId, scoreText)
        this.sendPlayerState(
          ev.playerId,
          { prompt: '🔥 你被燙飛淘汰了！觀戰中…', locked: true, score: scoreText },
          true,
        )
      } else if (ev.type === 'bump' && ev.x !== undefined && ev.y !== undefined) {
        this.bumps.push({ x: ev.x, y: ev.y, age: 0, life: 0.25 })
        this.ctx.audio.beep(260, 0.04, 'sine', 0.1)
      }
    }
  }

  update(dt: number, now: number) {
    const safeDt = Math.max(0, Math.min(dt, 0.1))
    this.animTime += safeDt

    if (this.started && !this.logic.finished) {
      const events = this.logic.step(safeDt, now, (id) => this.stick.get(id))
      this.handleEvents(events)

      // 節流更新存活玩家的即時秒數到手機
      for (const p of this.logic.alivePlayers) {
        const text = `${this.logic.survivalSeconds(p.id).toFixed(1)} 秒`
        if (text !== this.lastScoreText.get(p.id) && now - (this.lastSent.get(p.id) ?? -1) >= 0.5) {
          this.lastScoreText.set(p.id, text)
          this.sendPlayerState(p.id, { score: text })
        }
      }

      if (this.logic.finished && !this.ended) {
        this.ended = true
        this.ctx.end()
      }
    }

    // 更新視覺特效
    this.shake = Math.max(0, this.shake - safeDt * 32)
    for (const f of this.flyOuts) {
      f.age += safeDt
      f.vy += 1800 * safeDt
      f.x += f.vx * safeDt
      f.y += f.vy * safeDt
      f.rot += f.vrot * safeDt
    }
    this.flyOuts = this.flyOuts.filter((f) => f.age < f.life)

    for (const s of this.sparks) {
      s.age += safeDt
      s.vy += 520 * safeDt
      s.x += s.vx * safeDt
      s.y += s.vy * safeDt
    }
    this.sparks = this.sparks.filter((s) => s.age < s.life)

    for (const b of this.bumps) b.age += safeDt
    this.bumps = this.bumps.filter((b) => b.age < b.life)

    this.render()
  }

  private renderBoard(g: CanvasRenderingContext2D) {
    const boardW = COLS * TILE_SIZE
    const boardH = ROWS * TILE_SIZE

    // 外框發光與火山岩底座
    const glowColor = this.logic.phase === 'lava' ? 'rgba(255,60,20,0.45)' : 'rgba(255,165,40,0.22)'
    draw.roundRect(g, BOARD_LEFT - 24, BOARD_TOP - 24, boardW + 48, boardH + 48, 30, '#2a2234', glowColor, 10)
    draw.roundRect(g, BOARD_LEFT - 14, BOARD_TOP - 14, boardW + 28, boardH + 28, 22, '#3d334c', '#5c4e70', 4)

    const t = this.animTime
    const warnRatio =
      this.logic.phase === 'warn' && this.logic.phaseDuration > 0
        ? Math.max(0, Math.min(1, this.logic.phaseRemaining / this.logic.phaseDuration))
        : 0

    for (let i = 0; i < TILE_COUNT; i++) {
      const rect = tileRect(i)
      const state = this.logic.tiles[i]
      const pad = 7
      const tx = rect.x + pad
      const ty = rect.y + pad
      const tw = rect.w - pad * 2
      const th = rect.h - pad * 2

      if (state === 'safe') {
        const checker = (rect.col + rect.row) % 2 === 0
        const fill = checker ? '#eef3f9' : '#dde7f2'
        draw.roundRect(g, tx, ty, tw, th, 16, fill, '#b8c8dc', 3)
        // 石板微光高光
        draw.roundRect(g, tx + 10, ty + 10, tw - 20, th - 20, 10, 'rgba(255,255,255,0.35)')
      } else if (state === 'warn') {
        // 預警越接近噴發閃爍越急促
        const freq = 8 + (1 - warnRatio) * 18
        const flash = 0.5 + 0.5 * Math.sin(t * freq + i * 0.4)
        const fill = flash > 0.5 ? '#ffca2c' : '#ff8c1a'
        draw.roundRect(g, tx, ty, tw, th, 16, fill, '#fff3b0', 5)

        // 收縮的危險框提示倒數
        const inset = 12 + (1 - warnRatio) * 34
        draw.roundRect(
          g,
          tx + inset,
          ty + inset,
          Math.max(24, tw - inset * 2),
          Math.max(24, th - inset * 2),
          10,
          'rgba(255,40,0,0.2)',
          '#b82500',
          4,
        )

        g.font = `${Math.round(52 + flash * 10)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText('⚠️', rect.cx, rect.cy)
      } else {
        // 滾燙熔岩
        const pulse = 0.5 + 0.5 * Math.sin(t * 14 + i * 1.1)
        const fill = pulse > 0.5 ? '#ff2a1a' : '#e61e0e'
        draw.roundRect(g, tx, ty, tw, th, 16, fill, '#ffbe3d', 5)

        // 動態岩漿氣泡
        for (let b = 0; b < 3; b++) {
          const phase = (t * 1.9 + i * 0.37 + b * 0.33) % 1
          const bx = tx + 34 + ((i * 53 + b * 71) % (tw - 68))
          const by = ty + 34 + ((i * 29 + b * 47) % (th - 68))
          const br = 8 + Math.sin(phase * Math.PI) * 18
          g.beginPath()
          g.arc(bx, by, br, 0, Math.PI * 2)
          g.fillStyle = b === 0 ? 'rgba(255,235,110,0.75)' : 'rgba(255,155,30,0.65)'
          g.fill()
        }

        g.font = '46px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText('🔥', rect.cx, rect.cy)
      }
    }
  }

  private renderPlayers(g: CanvasRenderingContext2D) {
    const t = this.animTime
    for (const p of this.logic.players) {
      if (!p.alive) continue
      const rp = this.ctx.player(p.id)
      if (!rp) continue
      const { x, y, vx, vy } = p.body

      // 腳下陰影
      g.beginPath()
      g.ellipse(x, y + PLAYER_RADIUS * 0.78, PLAYER_RADIUS * 0.85, PLAYER_RADIUS * 0.36, 0, 0, Math.PI * 2)
      g.fillStyle = 'rgba(0,0,0,0.32)'
      g.fill()

      // 站在預警格上時顯示急促警示圈
      const tile = tileIndexAt(x, y)
      if (this.logic.tiles[tile] === 'warn') {
        const ringR = PLAYER_RADIUS + 10 + Math.sin(t * 22) * 5
        g.beginPath()
        g.arc(x, y, ringR, 0, Math.PI * 2)
        g.strokeStyle = '#ff2a1a'
        g.lineWidth = 6
        g.stroke()
      }

      // 移動彈跳感
      const speed = Math.hypot(vx, vy)
      const hop = speed > 40 ? Math.abs(Math.sin(t * 16)) * 6 : 0
      draw.avatar(g, rp, x, y - hop, PLAYER_RADIUS)

      // 玩家名稱膠囊
      const labelW = Math.min(130, Math.max(66, rp.name.length * 20 + 22))
      draw.roundRect(g, x - labelW / 2, y + PLAYER_RADIUS + 6, labelW, 26, 13, 'rgba(24,14,36,0.82)', rp.hex, 2)
      draw.text(g, rp.name, x, y + PLAYER_RADIUS + 19, 17, '#ffffff', 'center', 700)
    }

    // 燙飛出場特效
    for (const f of this.flyOuts) {
      const alpha = Math.max(0, 1 - f.age / f.life)
      g.save()
      g.globalAlpha = alpha
      g.translate(f.x, f.y)
      g.rotate(f.rot)
      draw.avatar(g, f.player, 0, 0, PLAYER_RADIUS * 1.08)
      g.font = '34px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('🔥', 0, PLAYER_RADIUS * 0.75)
      g.restore()
    }

    // 碰撞波紋
    for (const b of this.bumps) {
      const p = b.age / b.life
      g.save()
      g.globalAlpha = 1 - p
      g.beginPath()
      g.arc(b.x, b.y, 16 + p * 44, 0, Math.PI * 2)
      g.strokeStyle = '#ffffff'
      g.lineWidth = 5
      g.stroke()
      g.restore()
    }

    // 火星粒子
    for (const s of this.sparks) {
      const alpha = Math.max(0, 1 - s.age / s.life)
      g.save()
      g.globalAlpha = alpha
      g.beginPath()
      g.arc(s.x, s.y, s.r * (1 - (s.age / s.life) * 0.5), 0, Math.PI * 2)
      g.fillStyle = s.color
      g.fill()
      g.restore()
    }
  }

  private renderSideCards(g: CanvasRenderingContext2D) {
    const n = this.ctx.players.length
    const leftCount = Math.ceil(n / 2)
    const panelW = 274
    const topY = BOARD_TOP
    const totalH = BOARD_BOTTOM - BOARD_TOP

    this.ctx.players.forEach((rp, i) => {
      const ps = this.logic.playerMap.get(rp.id)
      if (!ps) return
      const side = i < leftCount ? 0 : 1
      const idx = side ? i - leftCount : i
      const count = side ? n - leftCount : leftCount
      const slotH = Math.min(200, totalH / Math.max(1, count))
      const x = side === 0 ? 28 : 1920 - 28 - panelW
      const y = topY + idx * slotH + 6
      const cardH = slotH - 12

      const bg = ps.alive ? 'rgba(255,255,255,0.95)' : 'rgba(42,30,52,0.78)'
      const border = ps.alive ? rp.hex : 'rgba(255,255,255,0.2)'
      draw.roundRect(g, x, y, panelW, cardH, 20, bg, border, ps.alive ? 5 : 3)

      const avR = Math.min(30, cardH * 0.22)
      g.save()
      if (!ps.alive) g.globalAlpha = 0.5
      draw.avatar(g, rp, x + avR + 18, y + cardH * 0.38, avR)
      g.restore()

      const nameColor = ps.alive ? '#2b163d' : 'rgba(255,255,255,0.55)'
      draw.text(g, rp.name, x + avR * 2 + 28, y + cardH * 0.34, Math.min(26, cardH * 0.19), nameColor, 'left', 800)

      const sec = this.logic.survivalSeconds(rp.id)
      const statusText = ps.alive ? `✅ ${sec.toFixed(1)}s` : `🔥 ${sec.toFixed(1)}s 淘汰`
      const statusColor = ps.alive ? '#1e8e4e' : '#ff6b57'
      draw.text(g, statusText, x + avR * 2 + 28, y + cardH * 0.68, Math.min(23, cardH * 0.17), statusColor, 'left', 800)
    })
  }

  private renderHud(g: CanvasRenderingContext2D) {
    const remaining = Math.max(0, this.ctx.duration - this.logic.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左上標題 + 波次
    draw.text(g, '🔥 熱地板跳跳', 36, 48, 38, '#fff5e4', 'left', 900)
    const waveLabel = this.logic.wave > 0 ? `第 ${this.logic.wave} 波` : '準備開始'
    draw.roundRect(g, 330, 24, 152, 46, 23, 'rgba(255,140,26,0.25)', '#ff9e2c', 3)
    draw.text(g, waveLabel, 406, 47, 26, '#ffd66b', 'center', 800)

    // 右上存活人數與安全格提示
    const alive = this.logic.aliveCount
    const total = this.logic.players.length
    draw.roundRect(g, 1340, 24, 210, 46, 23, 'rgba(61,220,132,0.2)', '#3ddc84', 3)
    draw.text(g, `存活 ${alive} / ${total} 人`, 1445, 47, 25, '#8affbe', 'center', 800)

    let phaseText = '安全休息中'
    let phaseBg = 'rgba(255,255,255,0.12)'
    let phaseBorder = 'rgba(255,255,255,0.35)'
    let phaseColor = '#ffffff'
    if (this.logic.phase === 'warn') {
      phaseText = `⚠️ 安全格 ${this.logic.safeTileCount} 格`
      phaseBg = 'rgba(255,193,46,0.25)'
      phaseBorder = '#ffc12e'
      phaseColor = '#ffe484'
    } else if (this.logic.phase === 'lava') {
      phaseText = `🔥 熔岩噴發中！`
      phaseBg = 'rgba(255,42,26,0.3)'
      phaseBorder = '#ff4d4d'
      phaseColor = '#ffb3aa'
    }
    draw.roundRect(g, 1570, 24, 314, 46, 23, phaseBg, phaseBorder, 3)
    draw.text(g, phaseText, 1727, 47, 25, phaseColor, 'center', 800)

    // 底部簡短規則提示
    draw.text(
      g,
      `最後倖存者額外 +${SURVIVOR_BONUS} 分！小心推擠別被撞進熔岩`,
      960,
      1048,
      24,
      'rgba(255,235,210,0.75)',
      'center',
      700,
    )
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#341638', '#17091f')

    // 淡淡背景火山光暈
    const grad = g.createRadialGradient(960, 590, 120, 960, 590, 820)
    grad.addColorStop(0, this.logic.phase === 'lava' ? 'rgba(255,60,20,0.24)' : 'rgba(255,140,40,0.12)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, draw.W, draw.H)

    g.save()
    if (this.shake > 0.2) {
      const sx = (this.ctx.random() - 0.5) * this.shake * 2
      const sy = (this.ctx.random() - 0.5) * this.shake * 2
      g.translate(sx, sy)
    }
    this.renderBoard(g)
    this.renderPlayers(g)
    g.restore()

    this.renderSideCards(g)
    this.renderHud(g)
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.stick.clear(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const ps = this.logic.playerMap.get(playerId)
    if (!ps) return
    const sec = this.logic.survivalSeconds(playerId)
    if (ps.alive) {
      this.sendPlayerState(
        playerId,
        { prompt: this.phasePrompt(this.logic.phase, this.logic.wave), locked: false, score: `${sec.toFixed(1)} 秒` },
        true,
      )
    } else {
      this.sendPlayerState(
        playerId,
        { prompt: '🔥 你被燙飛淘汰了！觀戰中…', locked: true, score: `${sec.toFixed(1)} 秒` },
        true,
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

  destroy() {
    this.flyOuts = []
    this.sparks = []
    this.bumps = []
  }
}

export default defineGame({
  gameId: '062-hot-floor',
  thumbnail: '🔥',
  instructions: [
    '用手機搖桿在 6×4 熔岩機關地板上自由移動，大家可互相輕微推擠卡位',
    '每波會有越來越多地板先亮黃橘色閃爍預警，接著變為滾燙紅熔岩，踩在上面會被燙飛淘汰！',
    `存活秒數即為分數（精確到 0.1 秒），最後唯一倖存者額外 +${SURVIVOR_BONUS} 分！`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new HotFloorGame(ctx),
})
