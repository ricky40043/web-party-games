import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { HOLES, makeMoles, POINTS, WhackMoleLogic, type Mole } from './logic'

const POP_SEC = 0.12 // 冒出／縮回的動畫時間

interface Fx {
  hole: number
  at: number
  text: string
  color: string
}

class WhackMole implements MiniGame {
  private logic!: WhackMoleLogic
  private c!: Canvas2D
  private now = 0
  private fx = new Map<string, Fx[]>()
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new WhackMoleLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeMoles(this.ctx.random, this.ctx.duration),
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    // 手機只顯示分數，地鼠位置要看大螢幕
    this.ctx.sendToPlayers({ prompt: '看大螢幕，按對應的洞！', locked: false, score: '0 分' })
  }

  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const hole = Number(input.inputData?.id)
    const id = input.playerId
    const res = this.logic.whack(id, hole, this.inputGameTime(input), this.ctx.gameTime())
    if (res.kind === 'ignored') return
    const list = this.fx.get(id) ?? []
    if (res.kind === 'miss') {
      list.push({ hole, at: this.now, text: '💨', color: '#fff' })
    } else {
      const pts = res.points
      list.push({ hole, at: this.now, text: pts > 0 ? `+${pts}` : `${pts}`, color: res.kind === 'bomb' ? '#ff4d4d' : res.kind === 'gold' ? '#ffc12e' : '#3ddc84' })
      if (res.kind === 'bomb') this.ctx.audio.fail()
      else if (res.kind === 'gold') this.ctx.audio.success()
      else this.ctx.audio.hit()
      this.dirty.add(id)
    }
    this.fx.set(
      id,
      list.filter((f) => this.now - f.at < 0.6),
    )
  }

  update(_dt: number, now: number) {
    this.now = now
    this.dirty.forEach((id) => {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      this.ctx.sendToPlayers({ score: `${this.logic.players.get(id)!.score} 分` }, [id])
    })
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private drawMole(g: CanvasRenderingContext2D, m: Mole, x: number, y: number, size: number) {
    const age = this.now - m.start
    const left = m.end - this.now
    const rise = Math.min(1, age / POP_SEC, left / POP_SEC)
    const my = y - size * 0.35 * rise
    g.save()
    g.beginPath()
    g.rect(x - size, y - size * 1.4, size * 2, size * 1.4 + size * 0.1)
    g.clip()
    if (m.kind === 'gold') {
      g.beginPath()
      g.arc(x, my + size * 0.35, size * 0.62, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255,200,40,0.65)'
      g.fill()
    }
    g.font = `${Math.round(size * 1.05)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(m.kind === 'bomb' ? '💣' : '🐹', x, my + size * 0.3)
    if (m.kind === 'gold') {
      g.font = `${Math.round(size * 0.5)}px system-ui, "Apple Color Emoji"`
      g.fillText('👑', x, my - size * 0.3)
    }
    g.restore()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#9be37a', '#4fae4a')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const cells = draw.grid(this.ctx.players.length, 90, 1060, 30, 1890)
    const active = this.logic.activeAt(this.now)
    this.ctx.players.forEach((pl, i) => {
      const cell = cells[i]
      const p = this.logic.players.get(pl.id)!
      const x = cell.x + 8
      const y = cell.y + 8
      const w = cell.w - 16
      const h = cell.h - 16
      draw.roundRect(g, x, y, w, h, 24, '#8a5a32', pl.hex, 6)
      const head = Math.min(40, h * 0.1)
      draw.avatar(g, pl, x + head + 8, y + head + 6, head * 0.8)
      draw.text(g, pl.name, x + head * 2 + 18, y + head + 6, head * 0.8, '#fff', 'left')
      draw.text(g, `${p.score}`, x + w - 20, y + head + 6, head * 1.1, p.score < 0 ? '#ffb3b3' : '#ffe27a', 'right')
      // 3×3 洞
      const top = y + head * 2 + 16
      const boardH = y + h - 12 - top
      const step = Math.min((w - 24) / 3, boardH / 3)
      const ox = cell.cx - step * 1.5
      const holeR = step * 0.36
      for (let k = 0; k < HOLES; k++) {
        const hx = ox + step * (k % 3) + step / 2
        const hy = top + step * Math.floor(k / 3) + step * 0.62
        g.beginPath()
        g.ellipse(hx, hy, holeR, holeR * 0.42, 0, 0, Math.PI * 2)
        g.fillStyle = '#3a220f'
        g.fill()
        draw.text(g, `${k + 1}`, hx - holeR - 4, hy - step * 0.36, Math.max(12, step * 0.16), 'rgba(255,255,255,0.55)', 'center', 700)
        const m = active.find((mm) => mm.hole === k && !p.whacked.has(mm.id))
        if (m) this.drawMole(g, m, hx, hy, holeR * 1.05)
        // 洞口前緣蓋住地鼠下半身
        g.beginPath()
        g.ellipse(hx, hy + holeR * 0.12, holeR * 1.02, holeR * 0.32, 0, 0, Math.PI)
        g.fillStyle = '#6b4424'
        g.fill()
      }
      // 打擊特效
      for (const f of this.fx.get(pl.id) ?? []) {
        const age = this.now - f.at
        if (age > 0.6) continue
        const hx = ox + step * (f.hole % 3) + step / 2
        const hy = top + step * Math.floor(f.hole / 3) + step * 0.62
        g.globalAlpha = 1 - age / 0.6
        if (f.text !== '💨') draw.text(g, '💥', hx, hy - holeR * 0.4, holeR * 0.9)
        draw.text(g, f.text, hx, hy - holeR * 1.1 - age * 60, Math.max(18, holeR * 0.7), f.color)
        g.globalAlpha = 1
      }
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 按鍵遊戲沒有連續狀態
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '027-whack-mole',
  thumbnail: '🐹',
  instructions: [
    '看大螢幕上自己的地鼠板，按手機上對應編號（1～9）的洞',
    `打中地鼠 +${POINTS.normal}、戴皇冠的金色地鼠 +${POINTS.gold}`,
    `💣 炸彈不能打，打到 ${POINTS.bomb} 分；時間到總分最高的人獲勝`,
  ],
  controller: {
    type: 'multi-button',
    columns: 3,
    buttons: Array.from({ length: HOLES }, (_, i) => ({ id: String(i), label: String(i + 1), color: '#8a5a32' })),
  },
  scoring: { unit: '分' },
  create: (ctx) => new WhackMole(ctx),
})
