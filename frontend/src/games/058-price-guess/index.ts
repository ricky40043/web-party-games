import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { CLOSEST_BONUS, formatPrice, PriceGuessLogic, priceToX, QUESTION_TIME, QUESTIONS, REVEAL_TIME, xToPrice } from './logic'

const AXIS_L = 180
const AXIS_R = 1740
const AXIS_Y = 640

class PriceGuess implements MiniGame {
  private logic!: PriceGuessLogic
  private c!: Canvas2D
  private now = 0
  private status = new Map<string, string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new PriceGuessLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  private roundPrompt() {
    const L = this.logic
    return `第 ${L.round + 1} / ${QUESTIONS} 題：${L.item.emoji} ${L.item.name} 多少錢？左右拖曳選價格（最右 ${formatPrice(L.max)}），放開就鎖定`
  }

  start() {
    this.logic.phaseStart = this.now
    this.announce()
  }

  private announce(targets?: string[]) {
    this.ctx.sendToPlayers({ prompt: this.roundPrompt(), locked: false, score: '手指按著左右拖曳' }, targets)
    if (!targets) this.ctx.audio.whoosh()
  }

  /** 輸入發生當下的遊戲時間（扣掉網路延遲） */
  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const at = this.inputGameTime(input)
    const L = this.logic
    let res
    if (input.inputType === 'tap') res = L.tap(id, x, at)
    else if (input.inputType === 'drag') res = L.drag(id, x, Number(d.down) === 1, at)
    else return
    if (res === 'move') {
      this.status.set(id, `你的價格：${formatPrice(L.current(id)!)}（放開鎖定）`)
    } else if (res === 'lock') {
      this.status.delete(id)
      this.ctx.audio.beep(880, 0.08, 'triangle', 0.2)
      this.ctx.sendToPlayers({ prompt: `🔒 已鎖定 ${formatPrice(L.current(id)!)}，等公布答案…`, locked: true, score: `🔒 ${formatPrice(L.current(id)!)}` }, [id])
      this.lastSent.set(id, this.now)
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const L = this.logic
    const ev = L.advance(now)
    if (ev === 'reveal' || ev === 'over') {
      this.status.clear()
      const round = Math.min(L.round, L.items.length - 1)
      if (ev === 'reveal') this.ctx.audio.success()
      // 每人一則：參考價＋自己這題的得分
      this.ctx.players.forEach((p) => {
        const a = L.answers[round].get(p.id)
        const mine = a ? `你猜 ${formatPrice(a.guess)}，+${a.points + a.bonus} 分${a.bonus ? '（最接近！）' : ''}` : '這題沒有作答'
        this.ctx.sendToPlayers(
          { prompt: ev === 'over' ? '結束！看大螢幕' : `參考價 ${formatPrice(L.items[round].price)}`, locked: true, score: mine },
          [p.id],
        )
        this.lastSent.set(p.id, now)
      })
      if (ev === 'over') this.ctx.end()
    } else if (ev === 'next') {
      this.announce()
    }
    this.status.forEach((text, id) => {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
      this.status.delete(id)
      this.lastSent.set(id, now)
      this.ctx.sendToPlayers({ score: text }, [id])
    })
    this.render()
  }

  private axisX(price: number) {
    return AXIS_L + (AXIS_R - AXIS_L) * priceToX(price, this.logic.max)
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    const it = L.item
    draw.clear(g, '#fff1c9', '#ffb98a')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `第 ${Math.min(L.round + 1, QUESTIONS)} / ${QUESTIONS} 題`, 40, 47, 38, '#7a3b12', 'left')
    const left = L.phase === 'playing' ? QUESTION_TIME - (this.now - L.phaseStart) : REVEAL_TIME - (this.now - L.phaseStart)
    draw.text(g, L.phase === 'playing' ? `本題剩 ${Math.max(0, Math.ceil(left))} 秒` : '答案揭曉！', 1880, 47, 38, L.phase === 'playing' && left < 3 ? '#d62828' : '#7a3b12', 'right')

    // 商品卡
    draw.roundRect(g, 460, 96, 1000, 380, 36, '#ffffff', '#ff8a3d', 6)
    g.font = `190px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const bob = Math.sin(this.now * 3) * 6
    g.fillText(it.emoji, 680, 286 + bob)
    draw.text(g, it.name, 1180, 236, 66, '#3a1a05')
    draw.text(g, it.desc, 1180, 314, 36, '#7a5a40', 'center', 600)
    if (L.phase === 'playing') draw.text(g, '參考價 NT$ ？？？', 1180, 400, 44, '#ff6a00')
    else {
      const s = 1 + Math.max(0, 0.3 - (this.now - L.phaseStart)) * 1.2
      draw.text(g, `參考價 ${formatPrice(it.price)}`, 1180, 400, 50 * s, '#d62828', 'center', 900)
    }

    // 價格軸（對數刻度）
    draw.roundRect(g, AXIS_L - 20, AXIS_Y - 14, AXIS_R - AXIS_L + 40, 28, 14, '#ffffff', '#7a3b12', 4)
    for (let k = 0; k <= 4; k++) {
      const x = AXIS_L + ((AXIS_R - AXIS_L) * k) / 4
      g.fillStyle = '#7a3b12'
      g.fillRect(x - 2, AXIS_Y + 14, 4, 18)
      draw.text(g, formatPrice(xToPrice(k / 4, L.max)), x, AXIS_Y + 54, 28, '#7a3b12', 'center', 700)
    }
    draw.text(g, '← 便宜', AXIS_L - 10, AXIS_Y - 50, 28, '#7a3b12', 'left', 700)
    draw.text(g, '貴 →', AXIS_R + 10, AXIS_Y - 50, 28, '#7a3b12', 'right', 700)

    const ans = L.answers[Math.min(L.round, L.items.length - 1)]
    if (L.phase !== 'playing') {
      const ax = this.axisX(it.price)
      g.fillStyle = '#d62828'
      g.fillRect(ax - 4, AXIS_Y - 70, 8, 140)
      draw.text(g, '🏷️', ax, AXIS_Y - 92, 44)
      // 每人的答案插在軸下方
      this.ctx.players.forEach((p, i) => {
        const a = ans.get(p.id)
        if (!a) return
        const x = this.axisX(a.guess)
        const y = AXIS_Y + 110 + (i % 2) * 44 // 交錯兩排，猜得接近時才不會整個疊住
        g.strokeStyle = p.hex
        g.lineWidth = 4
        g.beginPath()
        g.moveTo(x, AXIS_Y + 14)
        g.lineTo(x, y - 20)
        g.stroke()
        draw.avatar(g, p, x, y, 20)
      })
    }

    // 玩家卡
    const n = this.ctx.players.length
    const w = Math.min(230, 1840 / n)
    const startX = 960 - (w * n) / 2
    const top = 800
    this.ctx.players.forEach((p, i) => {
      const x = startX + w * i
      const a = ans.get(p.id)
      const locked = L.isLocked(p.id)
      const best = a && a.bonus > 0 && L.phase !== 'playing'
      draw.roundRect(g, x + 8, top, w - 16, 250, 22, best ? '#fff3b0' : '#ffffff', p.hex, 6)
      draw.avatar(g, p, x + w / 2, top + 46, 32)
      draw.text(g, p.name, x + w / 2, top + 100, Math.min(28, w * 0.13), '#3a1a05')
      draw.text(g, `${L.totals.get(p.id)} 分`, x + w / 2, top + 140, 30, '#7a3b12')
      let line = ''
      let sub = ''
      if (L.phase === 'playing') line = locked ? '🔒 已鎖定' : L.current(p.id) !== null ? '👆 拖曳中…' : '🤔 思考中'
      else if (a) {
        line = formatPrice(a.guess)
        sub = `誤差 ${(a.err * 100).toFixed(0)}%　+${a.points + a.bonus}${a.bonus ? ' 👑' : ''}`
      } else line = '沒有作答'
      draw.text(g, line, x + w / 2, top + 182, Math.min(28, w * 0.13), locked || a ? '#1a7f3c' : '#8a6a50', 'center', 800)
      if (sub) draw.text(g, sub, x + w / 2, top + 220, Math.min(22, w * 0.1), '#d62828', 'center', 700)
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.connected.delete(playerId)
    this.logic.release(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    if (this.logic.phase === 'playing' && !this.logic.isLocked(playerId)) this.announce([playerId])
    else this.ctx.sendToPlayers({ prompt: '等下一題…', locked: true }, [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '058-price-guess',
  thumbnail: '🏷️',
  instructions: [
    '大螢幕出現一樣生活用品，猜猜它在台灣大概賣多少錢',
    '手機整個觸控板就是滑桿：手指按著左右拖曳選價格（越右越貴），放開就鎖定',
    `誤差越小分數越高，最接近的人再 +${CLOSEST_BONUS}；共 ${QUESTIONS} 題，每題 ${QUESTION_TIME} 秒`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new PriceGuess(ctx),
})
