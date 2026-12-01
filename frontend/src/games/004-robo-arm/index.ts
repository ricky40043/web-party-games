import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import { machineForce, RoboArmLogic, type Arm } from './logic'

type Cell = ReturnType<typeof draw.grid>[number]

/** 圓角矩形（可填漸層，用來畫金屬質感） */
function metalRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, stroke?: string, lw = 4) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fillStyle = fill
  g.fill()
  if (stroke) {
    g.strokeStyle = stroke
    g.lineWidth = lw
    g.stroke()
  }
}

class RoboArm implements MiniGame {
  private logic!: RoboArmLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private pulse = new Map<string, number>() // 最近一次搖晃的時間，畫出用力的閃光
  private lastSent = new Map<string, { at: number; text: string }>()
  private shown = new Map<string, number>() // 畫面上平滑後的角度

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RoboArmLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '用力搖！把機械手臂壓倒！', locked: false, score: '角度 50 / 100' })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'shake') return
    const data = (input.inputData ?? {}) as { power?: number; fallback?: boolean }
    const atMs = this.ctx.inputTime(input)
    // 把輸入時間換算成遊戲時間（抵消網路延遲），最多往回推 1 秒
    const lag = Math.max(0, Math.min(1, (this.ctx.now() - atMs) / 1000))
    const gameTime = Math.max(0, this.now - lag)
    if (this.logic.shake(input.playerId, Number(data.power ?? 0), data.fallback === true, atMs, gameTime)) {
      this.pulse.set(input.playerId, this.now)
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.started) {
      for (const { id, outcome } of this.logic.update(now)) {
        const a = this.logic.arms.get(id)!
        if (outcome === 'won') {
          this.ctx.audio.success()
          this.ctx.sendToPlayers({ prompt: '🏆 你把機器壓倒了！', locked: true, score: `${a.endedAt!.toFixed(1)} 秒獲勝` }, [id])
        } else {
          this.ctx.audio.fail()
          this.ctx.sendToPlayers({ prompt: '被壓倒了！', locked: true, score: `撐了 ${a.endedAt!.toFixed(1)} 秒` }, [id])
        }
      }
      this.sendProgress()
      if (this.logic.isOver(now)) this.ctx.end()
    }
    this.render()
  }

  /** 手機上的角度，每人最多 0.4 秒更新一次，數字沒變就不送 */
  private sendProgress() {
    this.logic.arms.forEach((a, id) => {
      if (a.outcome !== 'playing') return
      const text = `角度 ${Math.round(a.angle)} / 100`
      const last = this.lastSent.get(id)
      if (last && (this.now - last.at < 0.4 || last.text === text)) return
      this.lastSent.set(id, { at: this.now, text })
      this.ctx.sendToPlayers({ score: text }, [id])
    })
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#4fc3f7', '#1d3d8f')
    // 地板網格
    g.strokeStyle = 'rgba(255,255,255,0.08)'
    g.lineWidth = 2
    for (let x = 0; x < draw.W; x += 80) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, draw.H)
      g.stroke()
    }
    const remaining = this.ctx.duration - this.now
    draw.timerBar(g, remaining, this.ctx.duration)
    const force = machineForce(Math.min(this.now, this.ctx.duration))
    draw.text(g, `🤖 機器馬力 ${Math.round(force)}`, 1300, 47, 30, '#fff', 'left')
    draw.text(g, '機械腕力王', 60, 47, 40, '#fff', 'left', 900)

    const cells = draw.grid(this.ctx.players.length, 96, draw.H - 20, 24, draw.W - 24)
    this.ctx.players.forEach((p, i) => {
      const a = this.logic.arms.get(p.id)!
      const prev = this.shown.get(p.id) ?? a.angle
      const shown = prev + (a.angle - prev) * 0.35
      this.shown.set(p.id, shown)
      this.renderCell(cells[i], p, a, shown)
    })
  }

  private renderCell(cell: Cell, p: RosterPlayer, a: Arm, angle: number) {
    const { g } = this.c
    const pad = 10
    const x = cell.x + pad
    const y = cell.y + pad
    const w = cell.w - pad * 2
    const h = cell.h - pad * 2
    draw.roundRect(g, x, y, w, h, 28, 'rgba(255,255,255,0.16)', 'rgba(255,255,255,0.5)', 4)

    const s = Math.min(w / 460, h / 440) // 這格的縮放
    // 名字
    draw.avatar(g, p, x + 40 * s, y + 40 * s, 26 * s)
    draw.text(g, p.name, x + 76 * s, y + 40 * s, 30 * s, '#fff', 'left')

    // 桌子
    const cx = x + w / 2
    const tableY = y + h * 0.7
    draw.roundRect(g, x + 30 * s, tableY, w - 60 * s, 26 * s, 10 * s, '#8d5a2b')
    g.fillStyle = '#6b4220'
    g.fillRect(cx - 18 * s, tableY + 26 * s, 36 * s, h * 0.12)
    draw.roundRect(g, cx - 34 * s, tableY - 10 * s, 68 * s, 16 * s, 6 * s, '#c62828') // 中間的手肘墊

    // 手的位置：角度 0 → 壓在玩家側（左），100 → 壓在機器側（右）
    const theta = Math.PI - (Math.max(0, Math.min(100, angle)) / 100) * Math.PI
    const reach = Math.min(150 * s, h * 0.42)
    const hx = cx + Math.cos(theta) * reach
    const hy = tableY - 4 * s - Math.sin(theta) * reach
    const pElbow = { x: cx - 110 * s, y: tableY - 6 * s }
    const rElbow = { x: cx + 110 * s, y: tableY - 6 * s }

    // 機器人身體（右側）
    this.drawRobot(cx + 170 * s, tableY - 120 * s, s, a)
    // 機械手臂
    this.drawRoboArm(rElbow.x, rElbow.y, hx, hy, s)
    // 玩家手臂
    const flash = this.now - (this.pulse.get(p.id) ?? -9) < 0.1
    g.lineCap = 'round'
    g.strokeStyle = 'rgba(0,0,0,0.25)'
    g.lineWidth = 40 * s
    g.beginPath()
    g.moveTo(pElbow.x, pElbow.y + 4 * s)
    g.lineTo(hx, hy + 4 * s)
    g.stroke()
    g.strokeStyle = p.hex
    g.lineWidth = 34 * s
    g.beginPath()
    g.moveTo(pElbow.x, pElbow.y)
    g.lineTo(hx, hy)
    g.stroke()
    g.strokeStyle = 'rgba(255,255,255,0.35)'
    g.lineWidth = 8 * s
    g.beginPath()
    g.moveTo(pElbow.x, pElbow.y - 8 * s)
    g.lineTo(hx, hy - 8 * s)
    g.stroke()
    // 對握的拳頭
    g.beginPath()
    g.arc(hx, hy, 26 * s, 0, Math.PI * 2)
    g.fillStyle = '#ffd6a8'
    g.fill()
    g.lineWidth = 5 * s
    g.strokeStyle = '#fff'
    g.stroke()
    if (flash && a.outcome === 'playing') {
      g.beginPath()
      g.arc(hx, hy, 42 * s, 0, Math.PI * 2)
      g.strokeStyle = 'rgba(255,230,90,0.9)'
      g.lineWidth = 6 * s
      g.stroke()
      draw.text(g, '💪', hx - 46 * s, hy - 36 * s, 34 * s)
    }

    // 角度條
    const bx = x + 30 * s
    const bw = w - 60 * s
    const by = y + h - 46 * s
    const bh = 26 * s
    const grad = g.createLinearGradient(bx, 0, bx + bw, 0)
    grad.addColorStop(0, '#ff4d4d')
    grad.addColorStop(0.5, '#ffc12e')
    grad.addColorStop(1, '#3ddc84')
    metalRect(g, bx, by, bw, bh, bh / 2, grad, 'rgba(255,255,255,0.8)', 3)
    const mx = bx + (bw * Math.max(0, Math.min(100, angle))) / 100
    g.beginPath()
    g.arc(mx, by + bh / 2, bh * 0.75, 0, Math.PI * 2)
    g.fillStyle = p.hex
    g.fill()
    g.lineWidth = 4 * s
    g.strokeStyle = '#fff'
    g.stroke()
    draw.text(g, `${Math.round(a.angle)}`, mx, by + bh / 2, 18 * s, '#fff')

    // 結果
    if (a.outcome !== 'playing') {
      draw.roundRect(g, x, y, w, h, 28, a.outcome === 'won' ? 'rgba(255,215,64,0.25)' : 'rgba(20,20,40,0.45)')
      const msg = a.outcome === 'won' ? `🏆 壓倒機器！${a.endedAt!.toFixed(1)} 秒` : `💥 被壓倒（撐 ${a.endedAt!.toFixed(1)} 秒）`
      draw.roundRect(g, cx - 200 * s, y + h * 0.3 - 34 * s, 400 * s, 68 * s, 34 * s, a.outcome === 'won' ? '#ffc12e' : '#ff4d4d')
      draw.text(g, msg, cx, y + h * 0.3, 30 * s, a.outcome === 'won' ? '#2a1a00' : '#fff')
    }
  }

  private drawRobot(x: number, y: number, s: number, a: Arm) {
    const { g } = this.c
    const metal = g.createLinearGradient(x - 60 * s, 0, x + 60 * s, 0)
    metal.addColorStop(0, '#78909c')
    metal.addColorStop(0.5, '#eceff1')
    metal.addColorStop(1, '#546e7a')
    // 身體
    metalRect(g, x - 50 * s, y + 10 * s, 100 * s, 110 * s, 14 * s, metal, '#37474f', 4 * s)
    // 頭
    metalRect(g, x - 42 * s, y - 70 * s, 84 * s, 70 * s, 16 * s, metal, '#37474f', 4 * s)
    // 天線
    g.strokeStyle = '#37474f'
    g.lineWidth = 4 * s
    g.beginPath()
    g.moveTo(x, y - 70 * s)
    g.lineTo(x, y - 92 * s)
    g.stroke()
    const blink = Math.sin(this.now * 6) > 0
    g.beginPath()
    g.arc(x, y - 96 * s, 7 * s, 0, Math.PI * 2)
    g.fillStyle = blink ? '#ff5252' : '#b71c1c'
    g.fill()
    // 眼睛：玩家被壓倒時機器眼睛發紅，玩家獲勝時機器眼睛變 X
    const eyeColor = a.outcome === 'lost' ? '#ff1744' : '#00e5ff'
    for (const dx of [-18, 18]) {
      if (a.outcome === 'won') {
        draw.text(g, '✕', x + dx * s, y - 38 * s, 24 * s, '#37474f')
      } else {
        draw.roundRect(g, x + (dx - 10) * s, y - 46 * s, 20 * s, 14 * s, 5 * s, eyeColor)
      }
    }
    // 胸前齒輪
    this.gear(x, y + 62 * s, 26 * s, this.now * 1.5, '#90a4ae')
    // 螺絲
    g.fillStyle = '#455a64'
    for (const [dx, dy] of [
      [-40, 20],
      [40, 20],
      [-40, 110],
      [40, 110],
    ]) {
      g.beginPath()
      g.arc(x + dx * s, y + dy * s, 4 * s, 0, Math.PI * 2)
      g.fill()
    }
  }

  private drawRoboArm(ex: number, ey: number, hx: number, hy: number, s: number) {
    const { g } = this.c
    const ang = Math.atan2(hy - ey, hx - ex)
    const len = Math.hypot(hx - ex, hy - ey)
    g.save()
    g.translate(ex, ey)
    g.rotate(ang)
    const metal = g.createLinearGradient(0, -20 * s, 0, 20 * s)
    metal.addColorStop(0, '#eceff1')
    metal.addColorStop(0.5, '#90a4ae')
    metal.addColorStop(1, '#455a64')
    metalRect(g, 0, -18 * s, len, 36 * s, 10 * s, metal, '#37474f', 3 * s)
    // 液壓管與鉚釘
    g.fillStyle = '#ffb300'
    g.fillRect(10 * s, -4 * s, Math.max(0, len - 40 * s), 8 * s)
    g.fillStyle = '#37474f'
    for (let k = 20 * s; k < len - 20 * s; k += 30 * s) {
      g.beginPath()
      g.arc(k, -12 * s, 3 * s, 0, Math.PI * 2)
      g.arc(k, 12 * s, 3 * s, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
    // 手肘齒輪
    this.gear(ex, ey, 30 * s, -this.now * 3, '#b0bec5')
    // 機械爪
    draw.roundRect(g, hx - 6 * s, hy - 26 * s, 34 * s, 52 * s, 8 * s, '#607d8b', '#263238', 3 * s)
  }

  private gear(x: number, y: number, r: number, rot: number, color: string) {
    const { g } = this.c
    const teeth = 10
    g.save()
    g.translate(x, y)
    g.rotate(rot)
    g.beginPath()
    for (let k = 0; k < teeth * 2; k++) {
      const rr = k % 2 === 0 ? r : r * 0.78
      const a0 = (k / (teeth * 2)) * Math.PI * 2
      const a1 = ((k + 1) / (teeth * 2)) * Math.PI * 2
      g.lineTo(Math.cos(a0) * rr, Math.sin(a0) * rr)
      g.lineTo(Math.cos(a1) * rr, Math.sin(a1) * rr)
    }
    g.closePath()
    g.fillStyle = color
    g.fill()
    g.strokeStyle = '#37474f'
    g.lineWidth = 3
    g.stroke()
    g.beginPath()
    g.arc(0, 0, r * 0.3, 0, Math.PI * 2)
    g.fillStyle = '#37474f'
    g.fill()
    g.restore()
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    // 斷線的人推力歸零（機器會繼續往下壓）
    this.logic.release(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const a = this.logic.arms.get(playerId)
    if (!a || !this.started) return
    this.lastSent.delete(playerId)
    if (a.outcome === 'won') this.ctx.sendToPlayers({ prompt: '🏆 你把機器壓倒了！', locked: true }, [playerId])
    else if (a.outcome === 'lost') this.ctx.sendToPlayers({ prompt: '被壓倒了！', locked: true }, [playerId])
    else this.ctx.sendToPlayers({ prompt: '用力搖！把機械手臂壓倒！', locked: false }, [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '004-robo-arm',
  thumbnail: '🦾',
  instructions: [
    '你要和機械手臂比腕力！用力搖手機（或連打按鈕）往前推',
    '機器的力量會越來越大，角度掉到 0 就被壓倒',
    '把角度推到 100 就贏，越早壓倒機器分數越高；撐到時間到則比角度',
  ],
  controller: { type: 'shake' },
  scoring: { unit: '分' },
  create: (ctx) => new RoboArm(ctx),
})
