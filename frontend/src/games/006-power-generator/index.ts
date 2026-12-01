import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BULBS, bulbsLit, KJ_PER_BULB, KJ_PER_TURN, PowerLogic, TAU } from './logic'

class PowerGenerator implements MiniGame {
  private logic!: PowerLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private ended = false
  private spin = new Map<string, number>() // 發電機轉盤的畫面角度
  private lastSent = new Map<string, { at: number; kj: number }>()
  private litShown = new Map<string, number>()
  private flashAt = new Map<string, number>() // 新燈泡亮起的時間（畫閃光）
  private lastHum = -9
  private lastTick = -9

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new PowerLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.ctx.players.forEach((p) => {
      this.spin.set(p.id, 0)
      this.litShown.set(p.id, 0)
    })
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.logic.begin(this.ctx.now())
    this.ctx.sendToPlayers({ prompt: '順時針畫圓發電！越快越多電 ⚡', score: '0.0 kJ', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'drag') return
    const angle = Number(input.inputData?.angle)
    this.logic.crank(input.playerId, angle, this.ctx.inputTime(input), this.now)
  }

  update(dt: number, now: number) {
    this.now = now
    const nowMs = this.ctx.now()
    let maxSpeed = 0
    this.ctx.players.forEach((p) => {
      const sp = this.logic.speed(p.id, nowMs)
      maxSpeed = Math.max(maxSpeed, sp)
      this.spin.set(p.id, (this.spin.get(p.id) ?? 0) + sp * TAU * dt)
      // 新燈泡亮起：閃一下＋偶爾叮一聲
      const lit = bulbsLit(this.logic.gens.get(p.id)!.energy)
      if (lit > (this.litShown.get(p.id) ?? 0)) {
        this.litShown.set(p.id, lit)
        this.flashAt.set(p.id, now)
        if (now - this.lastTick > 0.25) {
          this.lastTick = now
          this.ctx.audio.tick()
        }
      }
      // 手機個人電量：同一人最多每 300ms 一次，有變化才送
      if (this.started && !this.ended) {
        const kj = this.logic.energyOf(p.id)
        const last = this.lastSent.get(p.id)
        if (!last || (now - last.at >= 0.3 && kj !== last.kj)) {
          this.lastSent.set(p.id, { at: now, kj })
          this.ctx.sendToPlayers({ score: `${kj.toFixed(1)} kJ` }, [p.id])
        }
      }
    })
    // 低沉的嗡嗡聲：轉越快越密，但很小聲
    if (this.started && !this.ended && maxSpeed > 0.3) {
      const gap = Math.max(0.2, 0.9 / maxSpeed)
      if (now - this.lastHum >= gap) {
        this.lastHum = now
        this.ctx.audio.beep(80 + Math.min(4, maxSpeed) * 30, 0.07, 'sawtooth', 0.02)
      }
    }
    if (this.started && !this.ended && this.logic.isOver(now)) {
      this.ended = true
      this.ctx.audio.success()
      this.ctx.players.forEach((p) =>
        this.ctx.sendToPlayers({ prompt: `⏱ 時間到！你發了 ${this.logic.energyOf(p.id).toFixed(1)} kJ`, score: `${this.logic.energyOf(p.id).toFixed(1)} kJ`, locked: true }, [p.id]),
      )
      this.ctx.end()
    }
    this.render(nowMs)
  }

  private render(nowMs: number) {
    const { g } = this.c
    draw.clear(g, '#ffe27a', '#ff9f43')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '⚡ 發電大賽', 40, 46, 40, '#5a2d00', 'left')
    draw.text(g, `每轉一圈 ${KJ_PER_TURN} kJ`, 1880, 46, 30, '#5a2d00', 'right', 700)
    const cells = draw.grid(this.ctx.players.length, 96, 1060, 30, 1890)
    const leaders = new Set(this.logic.leaders())
    this.ctx.players.forEach((p, i) => this.drawCell(g, p, cells[i], leaders.has(p.id), nowMs))
  }

  private drawCell(
    g: CanvasRenderingContext2D,
    p: GameContext['players'][number],
    cell: { x: number; y: number; w: number; h: number },
    leader: boolean,
    nowMs: number,
  ) {
    const pad = 10
    const x = cell.x + pad
    const y = cell.y + pad
    const w = cell.w - pad * 2
    const h = cell.h - pad * 2
    draw.roundRect(g, x, y, w, h, 26, 'rgba(255,255,255,0.88)', p.hex, 6)

    // 標題列：頭像、名字、領先皇冠
    const head = Math.min(44, h * 0.1)
    draw.avatar(g, p, x + 20 + head * 0.7, y + 16 + head * 0.7, head * 0.7)
    draw.text(g, `${leader ? '👑 ' : ''}${p.name}`, x + 40 + head * 1.5, y + 16 + head * 0.7, Math.min(34, head * 0.8), '#2a1a00', 'left')

    const sp = this.logic.speed(p.id, nowMs)
    const energy = this.logic.gens.get(p.id)!.energy
    const lit = bulbsLit(energy)

    // 發電機轉盤
    const bodyTop = y + 32 + head * 1.4
    const bodyBottom = y + h - Math.min(90, h * 0.2)
    const bodyH = bodyBottom - bodyTop
    const r = Math.max(20, Math.min(w * 0.26, bodyH * 0.42))
    const cx = x + w * 0.32
    const cy = bodyTop + bodyH / 2
    const rot = this.spin.get(p.id) ?? 0
    // 外殼
    g.beginPath()
    g.arc(cx, cy, r + 12, 0, TAU)
    g.fillStyle = '#4a4e69'
    g.fill()
    g.beginPath()
    g.arc(cx, cy, r, 0, TAU)
    g.fillStyle = sp > 0 ? '#9fd8ff' : '#c9d6df'
    g.fill()
    // 磁鐵與輻條
    for (let k = 0; k < 6; k++) {
      const a = rot + (k * TAU) / 6
      g.beginPath()
      g.moveTo(cx, cy)
      g.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92)
      g.strokeStyle = '#33415c'
      g.lineWidth = Math.max(3, r * 0.06)
      g.stroke()
      g.beginPath()
      g.arc(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72, r * 0.13, 0, TAU)
      g.fillStyle = k % 2 ? '#ff4d4d' : '#4361ee'
      g.fill()
    }
    // 搖桿把手
    const ha = rot
    g.beginPath()
    g.arc(cx + Math.cos(ha) * (r + 6), cy + Math.sin(ha) * (r + 6), r * 0.16, 0, TAU)
    g.fillStyle = p.hex
    g.fill()
    g.lineWidth = 4
    g.strokeStyle = '#fff'
    g.stroke()
    g.beginPath()
    g.arc(cx, cy, r * 0.16, 0, TAU)
    g.fillStyle = '#ffc12e'
    g.fill()
    // 轉動時的電火花
    if (sp > 0.2) {
      const n = Math.min(4, Math.ceil(sp))
      for (let k = 0; k < n; k++) {
        const a = rot * 1.7 + (k * TAU) / n
        draw.text(g, '⚡', cx + Math.cos(a) * (r + 26), cy + Math.sin(a) * (r + 26), Math.max(16, r * 0.22))
      }
    }

    // 電線
    const towerX = x + w * 0.62
    const towerW = w * 0.3
    g.beginPath()
    g.moveTo(cx + r + 12, cy)
    g.lineTo(towerX, cy)
    g.strokeStyle = sp > 0 ? '#ffc12e' : '#777'
    g.lineWidth = 6
    g.stroke()

    // 燈泡塔：2 欄，由下往上點亮
    const rows = BULBS / 2
    draw.roundRect(g, towerX, bodyTop, towerW, bodyH, 14, '#3d405b')
    const cellH = bodyH / rows
    const br = Math.max(4, Math.min(cellH * 0.38, towerW * 0.2))
    const flash = this.now - (this.flashAt.get(p.id) ?? -9) < 0.25
    for (let b = 0; b < BULBS; b++) {
      const row = Math.floor(b / 2)
      const bx = towerX + towerW * (b % 2 ? 0.72 : 0.28)
      const by = bodyBottom - cellH * (row + 0.5)
      const on = b < lit
      if (on) {
        g.beginPath()
        g.arc(bx, by, br * (flash && b === lit - 1 ? 2.1 : 1.6), 0, TAU)
        g.fillStyle = 'rgba(255,230,90,0.35)'
        g.fill()
      }
      g.beginPath()
      g.arc(bx, by, br, 0, TAU)
      g.fillStyle = on ? '#fff176' : '#6b705c'
      g.fill()
      g.fillStyle = '#b0b0b0'
      g.fillRect(bx - br * 0.45, by + br * 0.8, br * 0.9, br * 0.45)
    }

    // 電量與轉速
    const fy = y + h - Math.min(45, h * 0.1)
    const fs = Math.min(48, h * 0.11)
    draw.text(g, `${this.logic.energyOf(p.id).toFixed(1)} kJ`, x + w * 0.32, fy, fs, '#d35400')
    draw.text(g, `${(sp * 60).toFixed(0)} 轉/分`, x + w * 0.77, fy, fs * 0.6, sp > 0 ? '#2a9d8f' : '#999', 'center', 700)
    if (lit >= BULBS) draw.text(g, '全亮！', towerX + towerW / 2, bodyTop - 4, fs * 0.5, '#d35400')
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.disconnect(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '006-power-generator',
  thumbnail: '⚡',
  instructions: [
    '手機是發電機搖桿：手指按住在圓盤上順時針畫圓',
    `每轉一圈發 ${KJ_PER_TURN} kJ 電，每 ${KJ_PER_BULB} kJ 點亮一顆燈泡`,
    '時間到時總電量最多的人獲勝（轉太快的部分不算，穩穩地轉最划算）',
  ],
  controller: { type: 'touchpad', mode: 'crank' },
  scoring: { unit: 'kJ' },
  create: (ctx) => new PowerGenerator(ctx),
})
