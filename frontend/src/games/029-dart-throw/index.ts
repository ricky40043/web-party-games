import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { aimAt, DARTS, DartThrowLogic, RINGS, STEADY_MS } from './logic'

const RING_COLORS = ['#ff3b3b', '#2fbf71', '#ffffff', '#1f1f2e', '#ffffff', '#1f1f2e']

class DartThrow implements MiniGame {
  private logic!: DartThrowLogic
  private c!: Canvas2D
  private now = 0
  private lastThrow = new Map<string, number>() // 最近一次出手的遊戲時間（畫落點閃光）

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new DartThrowLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '按住瞄準，放開射出！', locked: false, score: `第 1/${DARTS} 鏢 · 0 分` })
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const at = this.ctx.inputTime(input)
    if (input.inputType === 'press') {
      this.logic.press(id, at, this.now)
      return
    }
    if (input.inputType !== 'release') return
    const dart = this.logic.release(id, at, this.now)
    if (!dart) return
    this.lastThrow.set(id, this.now)
    if (dart.points >= 25) this.ctx.audio.success()
    else if (dart.points > 0) this.ctx.audio.hit()
    else this.ctx.audio.fail()
    const t = this.logic.throwers.get(id)!
    const total = this.logic.total(id)
    if (t.darts.length >= DARTS) {
      this.ctx.sendToPlayers({ prompt: `🎯 投完了！總分 ${total}`, locked: true, score: `${total} 分` }, [id])
    } else {
      this.ctx.sendToPlayers(
        { prompt: dart.points ? `+${dart.points} 分！` : '脫靶了…', score: `第 ${t.darts.length + 1}/${DARTS} 鏢 · ${total} 分` },
        [id],
      )
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#7fd3ff', '#2f7a4f')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🎯 射飛鏢', 40, 47, 40, '#fff', 'left')
    const cells = draw.grid(this.ctx.players.length, 100, 1060)
    const serverNow = this.ctx.now()
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const t = this.logic.throwers.get(p.id)!
      draw.roundRect(g, cell.x + 10, cell.y + 10, cell.w - 20, cell.h - 20, 24, 'rgba(255,255,255,0.18)')
      const header = Math.min(48, cell.h * 0.14)
      const R = Math.min(cell.w * 0.36, (cell.h - header * 2.4) / 2)
      const cx = cell.cx
      const cy = cell.y + header * 1.6 + R + 6
      // 名字與分數
      draw.avatar(g, p, cell.x + 20 + header * 0.6, cell.y + 14 + header * 0.6, header * 0.5)
      draw.text(g, p.name, cell.x + 30 + header * 1.3, cell.y + 14 + header * 0.6, header * 0.62, '#fff', 'left')
      draw.text(g, `${this.logic.total(p.id)} 分`, cell.x + cell.w - 30, cell.y + 14 + header * 0.6, header * 0.62, '#ffe27a', 'right')
      // 鏢靶
      g.beginPath()
      g.arc(cx, cy, R * 1.08, 0, Math.PI * 2)
      g.fillStyle = '#6b3d1f'
      g.fill()
      for (let k = RINGS.length - 1; k >= 0; k--) {
        g.beginPath()
        g.arc(cx, cy, R * RINGS[k].r, 0, Math.PI * 2)
        g.fillStyle = RING_COLORS[k]
        g.fill()
        g.lineWidth = 2
        g.strokeStyle = p.hex
        g.stroke()
      }
      // 已射中的鏢
      t.darts.forEach((d, k) => {
        const x = cx + d.x * R
        const y = cy + d.y * R
        const fresh = k === t.darts.length - 1 && this.now - (this.lastThrow.get(p.id) ?? -9) < 0.6
        g.beginPath()
        g.arc(x, y, fresh ? 14 : 9, 0, Math.PI * 2)
        g.fillStyle = p.hex
        g.fill()
        g.lineWidth = 3
        g.strokeStyle = '#fff'
        g.stroke()
        if (fresh) draw.text(g, d.points ? `+${d.points}` : '脫靶', x, y - 30, 30, '#fff')
      })
      // 準心
      if (t.pressAt !== null) {
        const held = serverNow - t.pressAt
        const a = aimAt(held, this.logic.phaseFor(p.id))
        const x = cx + a.x * R
        const y = cy + a.y * R
        const shaky = held > STEADY_MS
        g.strokeStyle = shaky ? '#ff4d4d' : '#ffe600'
        g.lineWidth = 4
        g.beginPath()
        g.arc(x, y, 16, 0, Math.PI * 2)
        g.moveTo(x - 26, y)
        g.lineTo(x + 26, y)
        g.moveTo(x, y - 26)
        g.lineTo(x, y + 26)
        g.stroke()
        if (shaky) draw.text(g, '手抖了！', cx, cy + R + header * 0.5, header * 0.5, '#ff4d4d')
      }
      // 剩餘鏢數
      const left = DARTS - t.darts.length
      draw.text(g, left > 0 ? '🎯'.repeat(left) : '✅ 投完', cx, cell.y + cell.h - 10 - header * 0.45, header * 0.5, '#fff')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected(playerId: string) {
    this.logic.cancel(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '029-dart-throw',
  thumbnail: '🎯',
  instructions: [
    '按住按鈕，準心會在鏢靶上晃動；放開就射出',
    '按越久越穩，但超過 3 秒手會開始抖',
    `每人 ${DARTS} 鏢：靶心 50、內環 25，往外 20/15/10/5，脫靶 0 分，總分最高獲勝`,
  ],
  controller: { type: 'hold-release', label: '按住瞄準' },
  scoring: { unit: '分' },
  create: (ctx) => new DartThrow(ctx),
})
