import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { busyFor, FLIP_MAX, FLIP_MIN, PancakeLogic, PERFECT_MAX, PERFECT_MIN, type FlipKind } from './logic'

const SIDE_COLORS = ['#f6c26b', '#c9822e'] // 生面、煎好的面
const PROMPT: Record<FlipKind, string> = {
  weak: '😅 太小力，沒翻過來',
  flip: '👍 翻面成功！',
  perfect: '🌟 完美翻面！+0.5',
  drop: '💥 太大力，飛出去了！',
}

class PancakeFlip implements MiniGame {
  private logic!: PancakeLogic
  private c!: Canvas2D
  private now = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new PancakeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '往上揮，力道剛好才翻得漂亮！', score: '0 次', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    const power = Number(input.inputData?.power)
    const ev = this.logic.swing(input.playerId, power, this.now)
    if (!ev) return
    if (ev.kind === 'perfect') this.ctx.audio.success()
    else if (ev.kind === 'flip') this.ctx.audio.hit()
    else if (ev.kind === 'drop') this.ctx.audio.fail()
    else this.ctx.audio.beep(220, 0.12, 'sine', 0.3)
    const pan = this.logic.pans.get(input.playerId)!
    this.ctx.sendToPlayers({ prompt: `${PROMPT[ev.kind]}（力道 ${Math.round(ev.power * 100)}%）`, score: `${pan.flips} 次・完美 ${pan.perfects}` }, [input.playerId])
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#fff3d6', '#ffcf8a')
    // 廚房磁磚
    g.fillStyle = 'rgba(255,255,255,0.35)'
    for (let y = 0; y < 1080; y += 120) for (let x = (y / 120) % 2 ? 60 : 0; x < 1920; x += 120) g.fillRect(x, y, 56, 56)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🥞 煎餅翻翻', 40, 46, 38, '#7a3b10', 'left')
    // 力道說明
    draw.text(g, `剛好 ${Math.round(FLIP_MIN * 100)}～${Math.round(FLIP_MAX * 100)}%　完美 ${Math.round(PERFECT_MIN * 100)}～${Math.round(PERFECT_MAX * 100)}%`, 1880, 46, 28, '#7a3b10', 'right')

    const cells = draw.grid(this.ctx.players.length, 100, 1060)
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const pan = this.logic.pans.get(p.id)!
      draw.roundRect(g, cell.x + 10, cell.y + 10, cell.w - 20, cell.h - 20, 28, 'rgba(255,255,255,0.55)', p.hex, 6)
      const unit = Math.min(cell.w, cell.h * 1.4)
      const panR = unit * 0.2
      const panX = cell.cx
      const panY = cell.y + cell.h * 0.72
      // 爐火
      const flicker = Math.sin(this.now * 18 + i) * 0.08
      draw.text(g, '🔥', panX, panY + panR * 0.55, panR * (0.55 + flicker))
      // 鍋把與鍋子
      g.fillStyle = '#3a3a44'
      g.save()
      g.translate(panX + panR * 0.9, panY)
      g.rotate(-0.12)
      g.fillRect(0, -panR * 0.09, panR * 1.1, panR * 0.18)
      g.restore()
      g.beginPath()
      g.ellipse(panX, panY, panR, panR * 0.32, 0, 0, Math.PI * 2)
      g.fillStyle = '#2b2b33'
      g.fill()
      g.lineWidth = 6
      g.strokeStyle = '#55555f'
      g.stroke()

      this.drawPancake(g, pan.last, pan.side, panX, panY, panR, cell)

      // 名字與分數
      draw.avatar(g, p, cell.x + 60, cell.y + 60, Math.min(36, cell.h * 0.09))
      draw.text(g, p.name, cell.x + 106, cell.y + 60, Math.min(32, cell.h * 0.08), '#5a2a00', 'left')
      draw.text(g, `${this.logic.score(p.id)}`, cell.x + cell.w - 40, cell.y + 60, Math.min(56, cell.h * 0.13), '#d9480f', 'right')
      // 結果字樣
      const last = pan.last
      if (last && this.now - last.at < 1.1) {
        const label = { weak: '太小力', flip: '翻面！', perfect: '完美！', drop: '飛走了！' }[last.kind]
        const color = { weak: '#888', flip: '#2f9e44', perfect: '#f08c00', drop: '#e03131' }[last.kind]
        draw.text(g, label, panX, cell.y + cell.h * 0.25, Math.min(54, cell.h * 0.13), color)
      }
    })
  }

  /** 依最近一次揮動畫煎餅的拋物線與翻轉 */
  private drawPancake(
    g: CanvasRenderingContext2D,
    last: { kind: FlipKind; power: number; at: number } | null,
    side: number,
    x: number,
    panY: number,
    r: number,
    cell: { x: number; y: number; w: number; h: number },
  ) {
    const restY = panY - r * 0.08
    let y = restY
    let dx = 0
    let rot = 0
    let showSide = side
    let alpha = 1
    if (last) {
      const dur = busyFor(last.kind)
      const s = Math.min(1, (this.now - last.at) / dur)
      if (s < 1) {
        const height = (cell.h * 0.55) * Math.min(1.4, last.power / 0.5)
        if (last.kind === 'drop') {
          // 飛出鍋外，最後淡出、新的一片從鍋裡冒出來
          const fly = Math.min(1, s / 0.6)
          y = restY - height * 4 * fly * (1 - fly)
          dx = cell.w * 0.45 * fly
          rot = fly * Math.PI * 5
          alpha = s < 0.6 ? 1 : 0
          if (s >= 0.6) {
            // 新煎餅慢慢出現
            g.globalAlpha = (s - 0.6) / 0.4
            this.pancakeShape(g, x, restY, r, 0, showSide)
            g.globalAlpha = 1
          }
        } else {
          y = restY - height * 4 * s * (1 - s)
          if (last.kind === 'weak') rot = Math.sin(s * Math.PI) * 0.8
          else {
            // 翻一面：轉半圈，動畫前半段還是舊的那面
            rot = s * Math.PI
            showSide = s < 0.5 ? side - 1 : side
          }
        }
      }
    }
    if (alpha > 0) this.pancakeShape(g, x + dx, y, r, rot, showSide)
  }

  private pancakeShape(g: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, side: number) {
    const squash = Math.max(0.08, Math.abs(Math.cos(rot)))
    const pr = r * 0.78
    g.save()
    g.translate(x, y)
    g.beginPath()
    g.ellipse(0, 0, pr, pr * 0.28 * squash + pr * 0.06, 0, 0, Math.PI * 2)
    g.fillStyle = SIDE_COLORS[((side % 2) + 2) % 2]
    g.fill()
    g.lineWidth = 4
    g.strokeStyle = '#8a4b14'
    g.stroke()
    if (squash > 0.4) {
      g.fillStyle = 'rgba(138,75,20,0.35)'
      for (let k = 0; k < 4; k++) {
        g.beginPath()
        g.ellipse(Math.cos(k * 1.7) * pr * 0.45, Math.sin(k * 2.3) * pr * 0.1 * squash, pr * 0.08, pr * 0.03 * squash + 1, 0, 0, Math.PI * 2)
        g.fill()
      }
    }
    g.restore()
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 揮動是一次性的輸入，沒有連續狀態要清
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '014-pancake-flip',
  thumbnail: '🥞',
  instructions: [
    '把手機往上揮，把鍋裡的煎餅翻面',
    '力道要剛好：太小翻不過來，太大會飛出鍋外（換新的要等 1.5 秒）',
    '時間內翻面次數最多的人獲勝，完美力道每次再加 0.5',
  ],
  controller: { type: 'swing', swingDirection: 'up', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new PancakeFlip(ctx),
})
