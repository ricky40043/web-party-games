import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BASKETS, basketFor, CATEGORY_ICON, CATEGORY_LABEL, generateItems, TwistSortLogic, type Item } from './logic'

/** 落地後再等一下才判定，讓「落地那一刻」的輸入有時間抵達 */
const GRACE = 0.12
const FLY = 0.4 // 物品從出口飛進籃子的動畫秒數
const BASKET_X = [-140, 0, 140]
const BASKET_COLOR = ['#ff6b6b', '#ffb84d', '#4cc9f0']
const SPOUT_Y = 236

interface Flight {
  playerId: string
  item: Item
  basket: number
  correct: boolean
  at: number
}

class TwistSort implements MiniGame {
  private logic!: TwistSortLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private anchorMs = 0
  private anchorSec = 0
  private flights: Flight[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TwistSortLogic(
      this.ctx.players.map((p) => p.id),
      generateItems(this.ctx.random, this.ctx.duration),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.anchorMs = this.ctx.now()
    this.anchorSec = 0
    const first = this.logic.items[0]
    this.ctx.sendToPlayers({
      prompt: `左右傾斜轉動漏斗出口！${first ? `第一個：${first.emoji}` : ''}`,
      score: '0 分',
      locked: false,
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tilt') return
    const x = Number(input.inputData?.x)
    this.logic.setTilt(input.playerId, x, this.ctx.inputTime(input))
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.started) {
      this.anchorMs = this.ctx.now()
      this.anchorSec = now
      const byTime = now >= this.ctx.duration
      const landings = this.logic.step(byTime ? this.ctx.duration : now - GRACE, (t) => this.anchorMs - (this.anchorSec - t) * 1000)
      for (const l of landings) {
        const nextItem = this.logic.items[this.logic.next]
        let any = false
        for (const r of l.results) {
          this.flights.push({ playerId: r.playerId, item: l.item, basket: r.basket, correct: r.correct, at: now })
          any ||= r.correct
          const s = this.logic.sorters.get(r.playerId)!
          this.ctx.sendToPlayers(
            {
              prompt: `${r.correct ? '✅ 放對了 +1' : `❌ 放錯了 −1（${CATEGORY_LABEL[l.item.cat]}）`}${nextItem ? `　下一個：${nextItem.emoji}` : ''}`,
              score: `${s.score} 分`,
            },
            [r.playerId],
          )
        }
        if (any) this.ctx.audio.beep(660 + Math.min(l.item.index, 20) * 15, 0.1, 'triangle', 0.15)
        else this.ctx.audio.fail()
      }
    }
    this.flights = this.flights.filter((f) => now - f.at < FLY + 0.5)
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private drawCell(g: CanvasRenderingContext2D, i: number, cell: { x: number; y: number; w: number; h: number; cx: number }) {
    const p = this.ctx.players[i]
    const s = this.logic.sorters.get(p.id)!
    draw.roundRect(g, cell.x + 8, cell.y + 8, cell.w - 16, cell.h - 16, 26, 'rgba(255,255,255,0.18)', p.hex, 5)
    const k = Math.min((cell.w - 20) / 440, (cell.h - 20) / 470)
    g.save()
    g.translate(cell.cx, cell.y + 10 + ((cell.h - 20) - 470 * k) / 2)
    g.scale(k, k)

    // 名字與分數
    draw.avatar(g, p, -180, 30, 24)
    draw.text(g, p.name.slice(0, 6), -146, 30, 30, '#fff', 'left')
    draw.text(g, `${s.score}`, 200, 30, 40, s.score < 0 ? '#ff8a8a' : '#ffe14d', 'right')

    // 正在掉的物品
    const it = this.logic.current(this.now)
    if (it) {
      const pr = Math.min(1, (this.now - it.spawn) / (it.land - it.spawn))
      const y = 70 + (SPOUT_Y - 30 - 70) * pr * pr
      g.globalAlpha = pr > 0.85 ? Math.max(0.2, 1 - (pr - 0.85) * 5) : 1
      draw.text(g, it.emoji, 0, y, 56)
      g.globalAlpha = 1
    }

    // 漏斗本體
    g.beginPath()
    g.moveTo(-95, 150)
    g.lineTo(95, 150)
    g.lineTo(26, SPOUT_Y - 10)
    g.lineTo(-26, SPOUT_Y - 10)
    g.closePath()
    g.fillStyle = 'rgba(255,255,255,0.85)'
    g.fill()
    g.lineWidth = 5
    g.strokeStyle = p.hex
    g.stroke()
    // 出口（依目前傾斜旋轉）
    const ang = -s.tiltX * 0.75
    const target = basketFor(s.tiltX)
    g.save()
    g.translate(0, SPOUT_Y - 14)
    g.rotate(ang)
    draw.roundRect(g, -22, 0, 44, 86, 12, p.hex, '#fff', 4)
    g.restore()
    // 指向的籃子提示線
    const tipX = Math.sin(-ang) * 86
    const tipY = SPOUT_Y - 14 + Math.cos(ang) * 86
    g.setLineDash([8, 10])
    g.strokeStyle = 'rgba(255,255,255,0.5)'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(tipX, tipY)
    g.lineTo(BASKET_X[target], 372)
    g.stroke()
    g.setLineDash([])

    // 三個籃子
    BASKETS.forEach((cat, b) => {
      const bx = BASKET_X[b]
      const on = b === target
      g.beginPath()
      g.moveTo(bx - 62, 380)
      g.lineTo(bx + 62, 380)
      g.lineTo(bx + 48, 452)
      g.lineTo(bx - 48, 452)
      g.closePath()
      g.fillStyle = BASKET_COLOR[b]
      g.globalAlpha = on ? 1 : 0.6
      g.fill()
      g.globalAlpha = 1
      g.lineWidth = on ? 7 : 3
      g.strokeStyle = on ? '#fff' : 'rgba(255,255,255,0.5)'
      g.stroke()
      draw.text(g, CATEGORY_ICON[cat], bx, 404, 34)
      draw.text(g, CATEGORY_LABEL[cat], bx, 436, 24, '#3a1c00')
    })

    // 飛進籃子的物品與對錯
    for (const f of this.flights) {
      if (f.playerId !== p.id) continue
      const t = (this.now - f.at) / FLY
      const bx = BASKET_X[f.basket]
      if (t < 1) {
        const x = tipX + (bx - tipX) * t
        const y = tipY + (390 - tipY) * t - Math.sin(t * Math.PI) * 20
        draw.text(g, f.item.emoji, x, y, 48)
      } else {
        const a = Math.max(0, 1 - (t - 1) * FLY * 2)
        g.globalAlpha = a
        draw.text(g, f.correct ? '✅ +1' : '❌ −1', bx, 340 - (t - 1) * 30, 40, f.correct ? '#7dff9c' : '#ff6b6b')
        g.globalAlpha = 1
      }
    }
    g.restore()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#6fd3ff', '#3a9b6b')
    const cells = draw.grid(this.ctx.players.length, 96, 1066)
    cells.forEach((cell, i) => this.drawCell(g, i, cell))
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '左傾 ← 🍎水果　🥫罐頭　📄紙類 → 右傾', 330, 46, 28, '#fff')
    const it = this.logic.current(this.now)
    if (it) draw.text(g, `第 ${it.index + 1} 個`, 1600, 46, 30, '#fff')
    if (!this.started) draw.text(g, '左右傾斜手機，把漏斗出口轉向正確的籃子！', 960, 540, 56, '#fff')
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.setTilt(playerId, 0, this.ctx.now())
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '041-twist-sort',
  thumbnail: '🗑️',
  instructions: [
    '每人一個漏斗，上方會掉下 🍎水果、🥫罐頭、📄紙類',
    '左右傾斜手機轉動出口：左傾＝水果、放平＝罐頭、右傾＝紙類',
    '落下瞬間出口指向哪個籃子就進哪個：對 +1、錯 −1，越來越快！',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new TwistSort(ctx),
})
