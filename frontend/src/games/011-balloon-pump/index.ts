import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BalloonLogic, makeIncrements, POP_AT, TARGET_HIGH, TARGET_LOW } from './logic'

class BalloonPump implements MiniGame {
  private logic!: BalloonLogic
  private c!: Canvas2D
  private now = 0
  private puff = new Map<string, number>() // 最近一次打氣的時間，畫打氣筒動畫
  private poppedAt = new Map<string, number>()
  private lastSent = new Map<string, number>()
  private pending = new Set<string>() // 節流後還沒送出的手機更新

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BalloonLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeIncrements(this.ctx.random),
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '看大螢幕！打到目標區就停手', score: '已打 0 下', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const id = input.playerId
    if (!this.logic.press(id, this.ctx.inputTime(input), this.now)) return
    this.puff.set(id, this.now)
    const b = this.logic.balloons.get(id)!
    if (b.popped) {
      this.poppedAt.set(id, this.now)
      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ prompt: '💥 氣球爆掉了！', score: `已打 ${b.pumps} 下`, locked: true }, [id])
      return
    }
    this.ctx.audio.beep(300 + b.size * 6, 0.05, 'triangle', 0.15)
    this.pending.add(id)
    this.flush(id)
  }

  /** 手機只顯示打了幾下（大小要看大螢幕），同一人最多每 300ms 更新一次 */
  private flush(id: string) {
    if (!this.pending.has(id)) return
    const last = this.lastSent.get(id) ?? -1
    if (this.now - last < 0.3) return
    const b = this.logic.balloons.get(id)!
    if (b.popped) return this.pending.delete(id)
    this.pending.delete(id)
    this.lastSent.set(id, this.now)
    this.ctx.sendToPlayers({ score: `已打 ${b.pumps} 下` }, [id])
  }

  update(_dt: number, now: number) {
    this.now = now
    this.pending.forEach((id) => this.flush(id))
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#8fd8ff', '#e9f8ff')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `目標 ${TARGET_LOW}～${TARGET_HIGH}%　超過 100% 會爆！`, 960, 110, 40, '#1d3b6b')
    const n = this.ctx.players.length
    const cells = draw.grid(n, 150, 1060)
    const over = this.logic.isOver(this.now)
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const b = this.logic.balloons.get(p.id)!
      draw.roundRect(g, cell.x + 10, cell.y + 10, cell.w - 20, cell.h - 20, 28, 'rgba(255,255,255,0.55)', p.hex, 5)
      // 量表（右側）：0～100%，目標區塗綠
      const gx = cell.x + cell.w - 70
      const gTop = cell.y + 50
      const gBot = cell.y + cell.h - 90
      const gh = gBot - gTop
      const yOf = (v: number) => gBot - (gh * Math.min(v, POP_AT)) / POP_AT
      draw.roundRect(g, gx, gTop, 30, gh, 12, 'rgba(0,0,0,0.12)')
      g.fillStyle = 'rgba(61,220,132,0.8)'
      g.fillRect(gx, yOf(TARGET_HIGH), 30, yOf(TARGET_LOW) - yOf(TARGET_HIGH))
      g.fillStyle = draw.palette.red
      g.fillRect(gx, gTop, 30, 4)
      if (!b.popped) {
        g.fillStyle = '#1d3b6b'
        g.beginPath()
        const my = yOf(b.size)
        g.moveTo(gx - 4, my)
        g.lineTo(gx - 22, my - 12)
        g.lineTo(gx - 22, my + 12)
        g.fill()
      }
      // 氣球
      const bx = cell.x + (cell.w - 70) / 2
      const by = cell.y + cell.h * 0.45
      const maxR = Math.min((cell.w - 120) / 2, cell.h * 0.34)
      const sincePuff = this.now - (this.puff.get(p.id) ?? -9)
      const wobble = sincePuff < 0.15 ? Math.sin((sincePuff / 0.15) * Math.PI) * 0.05 : 0
      if (b.popped) {
        const since = this.now - (this.poppedAt.get(p.id) ?? this.now)
        if (since < 0.6) {
          g.font = `${Math.round(maxR * (1 + since))}px system-ui, "Apple Color Emoji"`
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.globalAlpha = 1 - since / 0.6
          g.fillText('💥', bx, by)
          g.globalAlpha = 1
        }
        draw.text(g, '爆掉了！', bx, by, Math.min(56, maxR * 0.6), draw.palette.red)
      } else {
        const r = Math.max(10, maxR * (0.15 + 0.85 * (b.size / POP_AT))) * (1 + wobble)
        // 線
        g.strokeStyle = '#555'
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(bx, by + r * 1.15)
        g.quadraticCurveTo(bx + 20, by + r * 1.15 + 40, bx, cell.y + cell.h - 70)
        g.stroke()
        // 球身
        g.beginPath()
        g.ellipse(bx, by, r, r * 1.12, 0, 0, Math.PI * 2)
        g.fillStyle = p.hex
        g.fill()
        g.lineWidth = 4
        g.strokeStyle = 'rgba(0,0,0,0.25)'
        g.stroke()
        g.beginPath()
        g.ellipse(bx - r * 0.35, by - r * 0.45, r * 0.18, r * 0.28, -0.5, 0, Math.PI * 2)
        g.fillStyle = 'rgba(255,255,255,0.55)'
        g.fill()
        // 綁口
        g.beginPath()
        g.moveTo(bx - 10, by + r * 1.12 + 10)
        g.lineTo(bx + 10, by + r * 1.12 + 10)
        g.lineTo(bx, by + r * 1.12 - 4)
        g.fillStyle = p.hex
        g.fill()
        if (this.logic.inTarget(p.id)) draw.text(g, '🎯', bx + r * 0.8, by - r * 0.9, 40)
      }
      // 名字與狀態
      const fs = Math.min(34, cell.h * 0.07)
      draw.avatar(g, p, cell.x + 50, cell.y + cell.h - 45, Math.min(28, cell.h * 0.06))
      draw.text(g, p.name, cell.x + 90, cell.y + cell.h - 45, fs, '#1d3b6b', 'left')
      const status = over ? (b.popped ? '0 分' : `${b.size.toFixed(1)}%`) : `${b.pumps} 下`
      draw.text(g, status, cell.x + cell.w - 30, cell.y + cell.h - 45, fs, '#1d3b6b', 'right')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態，斷線的人氣球維持原樣
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '011-balloon-pump',
  thumbnail: '🎈',
  instructions: [
    '每按一下手機按鈕，氣球就變大一點（每下 2～4%）',
    `看大螢幕，打到 ${TARGET_LOW}～${TARGET_HIGH}% 的目標區就停手；超過 100% 會爆掉變 0 分`,
    '時間到才結算，越接近 95% 分數越高',
  ],
  controller: { type: 'single-button', label: '打氣！' },
  scoring: { unit: '分' },
  create: (ctx) => new BalloonPump(ctx),
})
