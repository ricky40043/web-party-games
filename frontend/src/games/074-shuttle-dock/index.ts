import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import {
  DOCK_HOLD_TIME,
  MAX_SPEED,
  PAD_R,
  SAFE_DOCK_SPEED,
  SHIP_R,
  ShuttleDockLogic,
  STAGE_COUNT,
  WORLD_H,
  WORLD_W,
  type Asteroid,
  type ShipState,
  type StageConfig,
} from './logic'

interface Star {
  x: number
  y: number
  r: number
  phase: number
  speed: number
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  r: number
  color: string
}

class ShuttleDockGame implements MiniGame {
  private logic!: ShuttleDockLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private ended = false
  private stars: Star[] = []
  private particles = new Map<string, Particle[]>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    this.logic = new ShuttleDockLogic(ids, this.ctx.duration, this.ctx.random)
    this.c = this.ctx.createCanvas()

    // 背景繁星
    this.stars = Array.from({ length: 85 }, () => ({
      x: this.ctx.random() * draw.W,
      y: this.ctx.random() * draw.H,
      r: 1 + this.ctx.random() * 2.2,
      phase: this.ctx.random() * Math.PI * 2,
      speed: 1.2 + this.ctx.random() * 2.4,
    }))
    for (const id of ids) {
      this.particles.set(id, [])
    }

    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: '傾斜手機推進，低速停靠綠色對接坪 0.45 秒！',
      score: '第 1/3 關・0 分',
      locked: false,
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tilt' && input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(dt, 0.1)

    if (this.started && !this.ended) {
      const ev = this.logic.step(safeDt, now)

      // 產生尾焰與更新粒子
      this.updateParticles(safeDt)

      // 處理撞擊事件
      for (const h of ev.hits) {
        if (h.kind === 'fast-pad') {
          this.ctx.audio.beep(260, 0.12, 'sawtooth', 0.16)
          this.spawnSparks(h.playerId, h.x, h.y, '#ffc12e', 10)
          this.sendThrottled(h.playerId, '⚠️ 速度太快！反推減速再停靠', false)
        } else if (h.kind === 'asteroid') {
          this.ctx.audio.hit()
          this.spawnSparks(h.playerId, h.x, h.y, '#ff7b54', 12)
          this.sendThrottled(h.playerId, '💥 撞到小行星！小心繞開', false)
        } else {
          this.ctx.audio.beep(180, 0.08, 'triangle', 0.12)
          this.spawnSparks(h.playerId, h.x, h.y, '#7dd3fc', 6)
        }
      }

      // 處理過關與全通事件（關鍵狀態立刻通知手機）
      for (const cl of ev.clears) {
        this.ctx.audio.success()
        const ship = this.logic.ships.get(cl.playerId)
        if (ship) {
          this.spawnSparks(cl.playerId, ship.x, ship.y, '#3ddc84', 18)
        }
        const score = this.logic.scoreOf(cl.playerId)
        this.lastSent.set(cl.playerId, now)
        if (cl.allCleared) {
          this.ctx.sendToPlayers(
            {
              prompt: `🚀 全通 3 關！用時 ${cl.clearedAt.toFixed(1)} 秒`,
              score: `${score} 分（全通）`,
              locked: true,
            },
            [cl.playerId],
          )
        } else {
          const nextNum = cl.stageIndex + 2
          const nextName = this.logic.stages[cl.stageIndex + 1]?.name ?? ''
          this.ctx.sendToPlayers(
            {
              prompt: `✨ 第 ${nextNum}/3 關：${nextName}`,
              score: `第 ${nextNum}/3 關・${score} 分`,
              locked: false,
            },
            [cl.playerId],
          )
        }
      }

      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.end()
      }
    }

    this.render()
  }

  private sendThrottled(playerId: string, prompt: string, locked: boolean) {
    const prev = this.lastSent.get(playerId) ?? -1
    if (this.now - prev < 0.35) return
    this.lastSent.set(playerId, this.now)
    const ship = this.logic.ships.get(playerId)
    const stText = ship && ship.clearedAt === null ? `第 ${ship.stageIndex + 1}/${STAGE_COUNT} 關` : '全通'
    this.ctx.sendToPlayers(
      {
        prompt,
        score: `${stText}・${this.logic.scoreOf(playerId)} 分`,
        locked,
      },
      [playerId],
    )
  }

  private spawnSparks(playerId: string, x: number, y: number, color: string, count: number) {
    const list = this.particles.get(playerId)
    if (!list) return
    for (let i = 0; i < count; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const sp = 10 + this.ctx.random() * 24
      list.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.25 + this.ctx.random() * 0.25,
        maxLife: 0.5,
        r: 0.9 + this.ctx.random() * 1.1,
        color,
      })
    }
    if (list.length > 60) list.splice(0, list.length - 60)
  }

  private updateParticles(dt: number) {
    for (const ship of this.logic.ships.values()) {
      const list = this.particles.get(ship.id)
      if (!list) continue

      // 推進尾焰粒子（飛船反方向噴出）
      const thrustMag = Math.hypot(ship.tx, ship.ty)
      if (ship.clearedAt === null && thrustMag > 0.14) {
        const backAngle = Math.atan2(ship.ty, -ship.tx) // 與推進方向 (tx, -ty) 相反
        const spread = (this.ctx.random() - 0.5) * 0.55
        const a = backAngle + spread
        const ejectSpeed = 16 + thrustMag * 22
        list.push({
          x: ship.x + Math.cos(backAngle) * (SHIP_R * 0.85),
          y: ship.y + Math.sin(backAngle) * (SHIP_R * 0.85),
          vx: ship.vx * 0.25 + Math.cos(a) * ejectSpeed,
          vy: ship.vy * 0.25 + Math.sin(a) * ejectSpeed,
          life: 0.22 + this.ctx.random() * 0.14,
          maxLife: 0.36,
          r: 1.0 + thrustMag * 1.1,
          color: this.ctx.random() < 0.55 ? '#ffbe3b' : '#4cc9f0',
        })
        if (list.length > 60) list.shift()
      }

      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.life -= dt
        if (p.life <= 0) list.splice(i, 1)
      }
    }
  }

  private render() {
    const { g } = this.c
    // 深太空背景
    draw.clear(g, '#0a102b', '#141d46')
    this.renderStars(g)

    // 頂部標題與計時條（避開中央 660..1260）
    draw.text(g, '🚀 太空接駁', 42, 47, 36, '#e2ecff', 'left', 900)
    draw.text(g, '低速停靠綠色對接坪 0.45s', draw.W - 42, 47, 26, '#8be9fd', 'right', 700)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    const cells = draw.grid(this.ctx.players.length, 92, 1060, 28, 1892)
    this.ctx.players.forEach((pl, i) => {
      const box = cells[i]
      const ship = this.logic.ships.get(pl.id)
      if (!ship) return
      this.renderCell(g, pl, ship, box)
    })
  }

  private renderStars(g: CanvasRenderingContext2D) {
    for (const s of this.stars) {
      const alpha = 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(this.now * s.speed + s.phase))
      g.fillStyle = `rgba(220, 235, 255, ${alpha.toFixed(2)})`
      g.beginPath()
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      g.fill()
    }
  }

  private renderCell(
    g: CanvasRenderingContext2D,
    pl: RosterPlayer,
    ship: ShipState,
    box: { x: number; y: number; w: number; h: number; cx: number; cy: number },
  ) {
    const header = Math.min(54, box.h * 0.125)
    const pad = 10

    // 外框卡片
    const borderColor = ship.clearedAt !== null ? '#3ddc84' : pl.hex
    draw.roundRect(g, box.x + 5, box.y + 4, box.w - 10, box.h - 8, 20, 'rgba(13, 21, 52, 0.84)', borderColor, 4)

    // Header：頭像、名字、關卡星標、即時分數
    const hy = box.y + 6 + header / 2
    const avR = Math.min(20, header * 0.36)
    draw.avatar(g, pl, box.x + 18 + avR, hy, avR)
    draw.text(g, pl.name, box.x + 26 + avR * 2, hy, Math.min(24, header * 0.44), '#ffffff', 'left', 800)

    // 右側分數與 3 關進度點
    const scoreText = `${this.logic.scoreOf(pl.id)} 分`
    draw.text(g, scoreText, box.x + box.w - 18, hy, Math.min(23, header * 0.42), '#ffc12e', 'right', 800)

    const dotStartX = box.x + box.w - 115 - STAGE_COUNT * 18
    for (let s = 0; s < STAGE_COUNT; s++) {
      const dx = dotStartX + s * 18
      const done = ship.stageIndex > s
      const active = ship.stageIndex === s && ship.clearedAt === null
      g.beginPath()
      g.arc(dx, hy, active ? 6.5 : 5.5, 0, Math.PI * 2)
      g.fillStyle = done ? '#3ddc84' : active ? '#4cc9f0' : 'rgba(255,255,255,0.2)'
      g.fill()
      if (active) {
        g.strokeStyle = '#ffffff'
        g.lineWidth = 2
        g.stroke()
      }
    }

    // 場地等比縮放置中
    const availW = box.w - pad * 2 - 10
    const availH = box.h - header - pad * 2 - 8
    const scale = Math.min(availW / WORLD_W, availH / WORLD_H)
    const fw = WORLD_W * scale
    const fh = WORLD_H * scale
    let ox = box.cx - fw / 2
    let oy = box.y + header + pad + (availH - fh) / 2

    // 撞擊震動偏移
    if (ship.shakeTimer > 0) {
      const mag = Math.min(6, ship.shakeTimer * 24)
      ox += Math.sin(this.now * 95) * mag
      oy += Math.cos(this.now * 115) * mag
    }

    const stage = this.logic.currentStage(ship)

    g.save()
    // 裁切在場地圓角矩形內
    g.beginPath()
    g.roundRect(ox, oy, fw, fh, 12)
    g.clip()

    // 太空艙深色底板
    const bgGrad = g.createLinearGradient(ox, oy, ox, oy + fh)
    bgGrad.addColorStop(0, '#070c22')
    bgGrad.addColorStop(1, '#10193c')
    g.fillStyle = bgGrad
    g.fillRect(ox, oy, fw, fh)

    // 微妙航道座標格線
    g.strokeStyle = 'rgba(110, 150, 255, 0.09)'
    g.lineWidth = 1
    const gridStep = 12 * scale
    g.beginPath()
    for (let x = ox + gridStep; x < ox + fw; x += gridStep) {
      g.moveTo(x, oy)
      g.lineTo(x, oy + fh)
    }
    for (let y = oy + gridStep; y < oy + fh; y += gridStep) {
      g.moveTo(ox, y)
      g.lineTo(ox + fw, y)
    }
    g.stroke()

    // 太陽風效果（第 3 關）
    if (stage.wind.x !== 0 || stage.wind.y !== 0) {
      this.renderSolarWind(g, stage, ox, oy, fh, scale)
    }

    // 起點發射台
    this.renderStartPad(g, ox + stage.start.x * scale, oy + stage.start.y * scale, scale)

    // 目標發光綠色對接坪
    this.renderDockPad(g, stage, ship, ox, oy, scale)

    // 小行星障礙
    for (const ast of stage.asteroids) {
      this.renderAsteroid(g, ast, ox, oy, scale)
    }

    // 粒子（尾焰與火花）
    const plist = this.particles.get(ship.id)
    if (plist) {
      for (const p of plist) {
        const a = Math.max(0, Math.min(1, p.life / p.maxLife))
        g.globalAlpha = a
        g.fillStyle = p.color
        g.beginPath()
        g.arc(ox + p.x * scale, oy + p.y * scale, p.r * scale, 0, Math.PI * 2)
        g.fill()
      }
      g.globalAlpha = 1
    }

    // 太空船
    this.renderShip(g, pl, ship, stage, ox, oy, scale)

    // 過關瞬間閃光
    if (ship.clearFlashTimer > 0) {
      g.fillStyle = `rgba(61, 220, 132, ${(ship.clearFlashTimer * 0.35).toFixed(2)})`
      g.fillRect(ox, oy, fw, fh)
    }

    // 左上關卡名稱標籤
    draw.roundRect(g, ox + 8, oy + 8, Math.max(96, 22 * scale), Math.max(22, 4.8 * scale), 8, 'rgba(0,0,0,0.45)')
    const stageLabel = ship.clearedAt !== null ? '全通！' : `關卡 ${ship.stageIndex + 1}・${stage.name}`
    draw.text(g, stageLabel, ox + 14, oy + 8 + Math.max(11, 2.4 * scale), Math.max(12, 2.5 * scale), '#cfe8ff', 'left', 700)

    // 右下角即時速度條（標出安全停靠區間）
    if (ship.clearedAt === null) {
      this.renderSpeedGauge(g, ship, ox + fw - 10, oy + fh - 10, scale)
    }

    // 浮動提示（太快、撞擊、進下一關）
    if (ship.toastTimer > 0 && ship.toast) {
      const alpha = Math.min(1, ship.toastTimer * 2.2)
      g.globalAlpha = alpha
      const tw = Math.min(fw * 0.82, Math.max(150, ship.toast.length * 16 + 24))
      const th = Math.max(28, 6 * scale)
      draw.roundRect(g, ox + fw / 2 - tw / 2, oy + fh * 0.22 - th / 2, tw, th, th / 2, 'rgba(8, 12, 32, 0.85)', ship.toastColor, 2.5)
      draw.text(g, ship.toast, ox + fw / 2, oy + fh * 0.22, Math.max(14, 3.1 * scale), ship.toastColor, 'center', 800)
      g.globalAlpha = 1
    }

    // 全通慶祝徽章
    if (ship.clearedAt !== null) {
      const bw = Math.min(fw * 0.78, 260)
      const bh = Math.min(fh * 0.36, 86)
      draw.roundRect(g, ox + fw / 2 - bw / 2, oy + fh / 2 - bh / 2, bw, bh, 20, 'rgba(10, 32, 26, 0.9)', '#3ddc84', 3.5)
      draw.text(g, '🚀 全關接駁完成！', ox + fw / 2, oy + fh / 2 - bh * 0.16, Math.max(16, bh * 0.3), '#3ddc84', 'center', 900)
      draw.text(g, `用時 ${ship.clearedAt.toFixed(1)}s`, ox + fw / 2, oy + fh / 2 + bh * 0.22, Math.max(13, bh * 0.24), '#ffc12e', 'center', 700)
    }

    g.restore()

    // 場地外邊框
    draw.roundRect(g, ox, oy, fw, fh, 12, undefined, 'rgba(120, 170, 255, 0.35)', 2)
  }

  private renderSolarWind(
    g: CanvasRenderingContext2D,
    stage: StageConfig,
    ox: number,
    oy: number,
    fh: number,
    scale: number,
  ) {
    const wMag = Math.hypot(stage.wind.x, stage.wind.y)
    if (wMag < 1e-3) return
    const ux = stage.wind.x / wMag
    const uy = stage.wind.y / wMag

    // 流動金色太陽風流線
    g.strokeStyle = 'rgba(255, 205, 86, 0.22)'
    g.lineWidth = Math.max(1.5, 0.45 * scale)
    g.lineCap = 'round'
    const streakCount = 12
    for (let i = 0; i < streakCount; i++) {
      const seedX = ((i * 29.7 + this.now * stage.wind.x * 2.4) % WORLD_W + WORLD_W) % WORLD_W
      const seedY = ((i * 19.3 + this.now * stage.wind.y * 2.4) % WORLD_H + WORLD_H) % WORLD_H
      const x0 = ox + seedX * scale
      const y0 = oy + seedY * scale
      const lenPx = (6 + (i % 3) * 2.5) * scale
      g.beginPath()
      g.moveTo(x0, y0)
      g.lineTo(x0 + ux * lenPx, y0 + uy * lenPx)
      g.stroke()
    }

    // 左下角太陽風方向提示徽章
    const bx = ox + 12 + Math.max(14, 3 * scale)
    const by = oy + fh - 12 - Math.max(14, 3 * scale)
    const br = Math.max(13, 3.0 * scale)
    g.beginPath()
    g.arc(bx, by, br, 0, Math.PI * 2)
    g.fillStyle = 'rgba(255, 193, 46, 0.16)'
    g.fill()
    g.strokeStyle = 'rgba(255, 193, 46, 0.6)'
    g.lineWidth = 1.5
    g.stroke()

    // 風向箭頭
    const ax0 = bx - ux * br * 0.55
    const ay0 = by - uy * br * 0.55
    const ax1 = bx + ux * br * 0.55
    const ay1 = by + uy * br * 0.55
    g.strokeStyle = '#ffc12e'
    g.lineWidth = 2.2
    g.beginPath()
    g.moveTo(ax0, ay0)
    g.lineTo(ax1, ay1)
    const ang = Math.atan2(uy, ux)
    g.lineTo(ax1 - Math.cos(ang - 0.55) * br * 0.42, ay1 - Math.sin(ang - 0.55) * br * 0.42)
    g.moveTo(ax1, ay1)
    g.lineTo(ax1 - Math.cos(ang + 0.55) * br * 0.42, ay1 - Math.sin(ang + 0.55) * br * 0.42)
    g.stroke()
  }

  private renderStartPad(g: CanvasRenderingContext2D, x: number, y: number, scale: number) {
    const r = 6.2 * scale
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = 'rgba(76, 201, 240, 0.14)'
    g.fill()
    g.strokeStyle = 'rgba(76, 201, 240, 0.45)'
    g.lineWidth = 1.8
    g.setLineDash([4, 4])
    g.stroke()
    g.setLineDash([])
  }

  private renderDockPad(
    g: CanvasRenderingContext2D,
    stage: StageConfig,
    ship: ShipState,
    ox: number,
    oy: number,
    scale: number,
  ) {
    const px = ox + stage.pad.x * scale
    const py = oy + stage.pad.y * scale
    const pr = PAD_R * scale
    const pulse = 0.5 + 0.5 * Math.sin(this.now * 4.5)

    const dist = Math.hypot(ship.x - stage.pad.x, ship.y - stage.pad.y)
    const speed = Math.hypot(ship.vx, ship.vy)
    const approachingFast = ship.clearedAt === null && dist < PAD_R * 2.5 && speed > SAFE_DOCK_SPEED

    // 外圍發光暈
    const glowGrad = g.createRadialGradient(px, py, pr * 0.2, px, py, pr * (1.35 + pulse * 0.15))
    if (approachingFast) {
      glowGrad.addColorStop(0, 'rgba(255, 160, 46, 0.35)')
      glowGrad.addColorStop(1, 'rgba(255, 160, 46, 0)')
    } else {
      glowGrad.addColorStop(0, 'rgba(61, 220, 132, 0.42)')
      glowGrad.addColorStop(1, 'rgba(61, 220, 132, 0)')
    }
    g.fillStyle = glowGrad
    g.beginPath()
    g.arc(px, py, pr * 1.5, 0, Math.PI * 2)
    g.fill()

    // 對接坪主體
    g.beginPath()
    g.arc(px, py, pr, 0, Math.PI * 2)
    g.fillStyle = approachingFast ? 'rgba(255, 140, 40, 0.22)' : 'rgba(61, 220, 132, 0.24)'
    g.fill()
    g.lineWidth = Math.max(2.2, 0.55 * scale)
    g.strokeStyle = approachingFast ? '#ff9f43' : '#3ddc84'
    g.stroke()

    // 內部十字準星與標記
    g.strokeStyle = approachingFast ? 'rgba(255, 193, 46, 0.7)' : 'rgba(130, 255, 185, 0.7)'
    g.lineWidth = 1.5
    const cross = pr * 0.45
    g.beginPath()
    g.moveTo(px - cross, py)
    g.lineTo(px + cross, py)
    g.moveTo(px, py - cross)
    g.lineTo(px, py + cross)
    g.stroke()

    draw.text(g, 'DOCK', px, py + pr * 0.55, Math.max(9, 2.0 * scale), approachingFast ? '#ffd166' : '#a7f3d0', 'center', 800)

    // 低速停留對接進度圓弧
    if (ship.dockTimer > 0 && ship.clearedAt === null) {
      const ratio = Math.min(1, ship.dockTimer / DOCK_HOLD_TIME)
      g.beginPath()
      g.arc(px, py, pr + Math.max(3, 0.9 * scale), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.strokeStyle = '#6effa8'
      g.lineWidth = Math.max(4, 1.1 * scale)
      g.lineCap = 'round'
      g.stroke()
    }
  }

  private renderAsteroid(g: CanvasRenderingContext2D, ast: Asteroid, ox: number, oy: number, scale: number) {
    const cx = ox + ast.x * scale
    const cy = oy + ast.y * scale
    const r = ast.r * scale

    g.save()
    g.translate(cx, cy)
    g.rotate(ast.angle)

    // 不規則岩石輪廓
    g.beginPath()
    const n = ast.lobes.length
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const rad = r * ast.lobes[i]
      const x = Math.cos(a) * rad
      const y = Math.sin(a) * rad
      if (i === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.closePath()

    const grad = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.1)
    grad.addColorStop(0, '#9aa5b8')
    grad.addColorStop(0.55, '#5d677a')
    grad.addColorStop(1, '#333a4a')
    g.fillStyle = grad
    g.fill()
    g.strokeStyle = '#b4bfd0'
    g.lineWidth = Math.max(1.5, 0.35 * scale)
    g.stroke()

    // 隕石坑細節
    g.fillStyle = 'rgba(25, 30, 42, 0.45)'
    g.beginPath()
    g.arc(-r * 0.25, -r * 0.15, r * 0.22, 0, Math.PI * 2)
    g.arc(r * 0.28, r * 0.22, r * 0.16, 0, Math.PI * 2)
    g.arc(r * 0.1, -r * 0.35, r * 0.12, 0, Math.PI * 2)
    g.fill()

    g.restore()
  }

  private renderShip(
    g: CanvasRenderingContext2D,
    pl: RosterPlayer,
    ship: ShipState,
    stage: StageConfig,
    ox: number,
    oy: number,
    scale: number,
  ) {
    const sx = ox + ship.x * scale
    const sy = oy + ship.y * scale
    const r = SHIP_R * scale
    const speed = Math.hypot(ship.vx, ship.vy)
    const distToPad = Math.hypot(ship.x - stage.pad.x, ship.y - stage.pad.y)

    // 接近對接坪時顯示安全/過快速度外圈
    if (ship.clearedAt === null && distToPad < PAD_R * 2.4) {
      g.beginPath()
      g.arc(sx, sy, r * 1.38, 0, Math.PI * 2)
      g.strokeStyle = speed <= SAFE_DOCK_SPEED ? 'rgba(61, 220, 132, 0.85)' : 'rgba(255, 110, 74, 0.85)'
      g.lineWidth = Math.max(2, 0.45 * scale)
      g.stroke()
    }

    g.save()
    g.translate(sx, sy)
    g.rotate(ship.heading)

    // 推進中主尾焰
    const thrustMag = Math.hypot(ship.tx, ship.ty)
    if (ship.clearedAt === null && thrustMag > 0.12) {
      const flicker = 0.85 + 0.3 * Math.sin(this.now * 55)
      const flameLen = r * (0.9 + thrustMag * 1.15) * flicker
      g.beginPath()
      g.moveTo(-r * 0.75, -r * 0.42)
      g.lineTo(-r * 0.75 - flameLen, 0)
      g.lineTo(-r * 0.75, r * 0.42)
      g.closePath()
      g.fillStyle = '#ff9f1c'
      g.fill()

      g.beginPath()
      g.moveTo(-r * 0.75, -r * 0.22)
      g.lineTo(-r * 0.75 - flameLen * 0.62, 0)
      g.lineTo(-r * 0.75, r * 0.22)
      g.closePath()
      g.fillStyle = '#e0fbff'
      g.fill()
    }

    // 雙側機翼
    g.beginPath()
    g.moveTo(r * 0.1, -r * 0.45)
    g.lineTo(-r * 0.75, -r * 0.98)
    g.lineTo(-r * 0.9, -r * 0.42)
    g.moveTo(r * 0.1, r * 0.45)
    g.lineTo(-r * 0.75, r * 0.98)
    g.lineTo(-r * 0.9, r * 0.42)
    g.fillStyle = pl.hex
    g.fill()

    // 流線機身
    g.beginPath()
    g.moveTo(r * 1.15, 0)
    g.quadraticCurveTo(r * 0.4, -r * 0.72, -r * 0.85, -r * 0.55)
    g.lineTo(-r * 0.85, r * 0.55)
    g.quadraticCurveTo(r * 0.4, r * 0.72, r * 1.15, 0)
    g.closePath()
    g.fillStyle = '#f1f5f9'
    g.fill()
    g.lineWidth = Math.max(1.5, 0.35 * scale)
    g.strokeStyle = pl.hex
    g.stroke()

    // 彩色座艙窗
    g.beginPath()
    g.ellipse(r * 0.22, 0, r * 0.36, r * 0.26, 0, 0, Math.PI * 2)
    g.fillStyle = pl.hex
    g.fill()
    g.strokeStyle = '#ffffff'
    g.lineWidth = 1.2
    g.stroke()

    g.restore()
  }

  private renderSpeedGauge(g: CanvasRenderingContext2D, ship: ShipState, rightX: number, bottomY: number, scale: number) {
    const w = Math.max(66, 15 * scale)
    const h = Math.max(12, 2.5 * scale)
    const x = rightX - w
    const y = bottomY - h
    const speed = Math.hypot(ship.vx, ship.vy)
    const ratio = Math.min(1, speed / MAX_SPEED)
    const safeRatio = SAFE_DOCK_SPEED / MAX_SPEED

    draw.roundRect(g, x, y, w, h, h / 2, 'rgba(0,0,0,0.5)', 'rgba(255,255,255,0.25)', 1.2)
    const barColor = speed <= SAFE_DOCK_SPEED ? '#3ddc84' : speed <= SAFE_DOCK_SPEED * 1.6 ? '#ffc12e' : '#ff5a5f'
    if (ratio > 0.02) {
      draw.roundRect(g, x + 1, y + 1, Math.max(h - 2, (w - 2) * ratio), h - 2, (h - 2) / 2, barColor)
    }

    // 安全速度上限刻度線
    const markX = x + w * safeRatio
    g.strokeStyle = '#ffffff'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(markX, y - 2)
    g.lineTo(markX, y + h + 2)
    g.stroke()
  }

  pause() {}
  resume() {}

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {}
}

export default defineGame({
  gameId: '074-shuttle-dock',
  thumbnail: '🚀',
  instructions: [
    '傾斜手機（或推搖桿）控制太空船推進，感受太空低阻力慣性',
    '以低速平穩停靠在發光綠色對接坪 0.45 秒即可過關（太快會被彈開！）',
    '全員挑戰相同 3 關：空曠練習 → 小行星障礙 → 雙小行星＋太陽風',
    '每關 +100 分，全通再加剩餘秒數 × 10 分！',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new ShuttleDockGame(ctx),
})
