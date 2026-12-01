import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { HotPotatoLogic, type PotatoEvent } from './logic'

const CX = 960
const CY = 590

class HotPotato implements MiniGame {
  private logic!: HotPotatoLogic
  private c!: Canvas2D
  private now = 0
  private passAnim = { from: '', to: '', at: -9 }
  private boom: { victim: string; at: number; timeUp: boolean } | null = null
  private roundBanner = -9
  private nextTick = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new HotPotatoLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration * 1000,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.handle(this.logic.begin(0))
  }

  /** 把輸入發生時刻換算成遊戲時間毫秒（扣掉網路延遲） */
  private inputGameMs(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input))
    return Math.max(0, this.ctx.gameTime() * 1000 - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const ev = this.logic.press(input.playerId, this.inputGameMs(input))
    if (ev) this.handle([ev])
  }

  private name(id: string) {
    return this.ctx.player(id)?.name ?? ''
  }

  private handle(events: PotatoEvent[]) {
    for (const ev of events) {
      if (ev.type === 'round') {
        this.roundBanner = this.now
        this.passAnim = { from: ev.holder, to: ev.holder, at: -9 }
        this.ctx.audio.beep(660, 0.15)
        const others = [...this.logic.alive].filter((id) => id !== ev.holder)
        this.ctx.sendToPlayers({ prompt: '💣 快按！傳出去！', locked: false }, [ev.holder])
        if (others.length) this.ctx.sendToPlayers({ prompt: `第 ${ev.round} 輪：炸彈在 ${this.name(ev.holder)} 手上…`, locked: true }, others)
      } else if (ev.type === 'pass') {
        this.passAnim = { from: ev.from, to: ev.to, at: this.now }
        this.ctx.audio.whoosh()
        this.ctx.sendToPlayers({ prompt: '傳出去了！等一下…', locked: true }, [ev.from])
        this.ctx.sendToPlayers({ prompt: '💣 快按！傳出去！', locked: false }, [ev.to])
      } else if (ev.type === 'explode') {
        this.boom = { victim: ev.victim, at: this.now, timeUp: ev.timeUp }
        this.ctx.audio.fail()
        this.ctx.sendToPlayers({ prompt: `💥 爆炸了！你在第 ${ev.round} 輪出局`, locked: true }, [ev.victim])
        const others = [...this.logic.alive]
        if (others.length && !this.logic.isOver())
          this.ctx.sendToPlayers({ prompt: `${this.name(ev.victim)} 出局！下一輪準備…`, locked: true }, others)
      } else if (ev.type === 'over') {
        const alive = [...this.logic.alive]
        if (alive.length) {
          this.ctx.audio.success()
          this.ctx.sendToPlayers({ prompt: '🏆 你活下來了！', locked: true }, alive)
        }
        this.ctx.end()
      }
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const ms = now * 1000
    this.handle(this.logic.tick(ms))
    // 引信滴答聲：越接近爆炸越快（不顯示確切秒數）
    if (this.logic.phase === 'playing' && now >= this.nextTick) {
      const left = this.logic.fuseLeft(ms)
      this.ctx.audio.tick()
      this.nextTick = now + (left < 3000 ? 0.25 : left < 6000 ? 0.45 : 0.7)
    }
    this.render(ms)
  }

  private seat(i: number, n: number, R: number) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2
    return { x: CX + Math.cos(a) * R * 1.45, y: CY + Math.sin(a) * R }
  }

  private render(ms: number) {
    const { g } = this.c
    draw.clear(g, '#ffb347', '#c2410c')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '💣 燙手山芋', 40, 47, 40, '#fff', 'left')
    const n = this.ctx.players.length
    const R = 360
    // 地毯
    g.beginPath()
    g.ellipse(CX, CY, R * 1.45 + 30, R + 30, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(255,255,255,0.18)'
    g.fill()
    const r = n <= 4 ? 70 : 56
    const pos = new Map<string, { x: number; y: number }>()
    this.ctx.players.forEach((p, i) => {
      const s = this.seat(i, n, R)
      pos.set(p.id, s)
      const out = !this.logic.alive.has(p.id)
      g.globalAlpha = out ? 0.35 : 1
      draw.avatar(g, p, s.x, s.y, r)
      g.globalAlpha = 1
      draw.text(g, p.name, s.x, s.y + r + 28, 30, '#fff')
      if (out) draw.text(g, '💀', s.x + r * 0.7, s.y - r * 0.7, 44)
    })
    // 中央資訊
    const alive = this.logic.alive.size
    if (this.logic.isOver()) {
      const winners = [...this.logic.alive].map((id) => this.name(id))
      draw.text(g, winners.length === 1 ? `🏆 ${winners[0]} 勝出！` : `時間到！存活：${winners.join('、')}`, CX, CY, winners.length > 3 ? 40 : 60, '#fff')
    } else if (this.logic.phase === 'waiting') {
      draw.text(g, '炸彈準備中…', CX, CY, 60, '#fff')
    } else if (this.logic.phase === 'between') {
      draw.text(g, `剩 ${alive} 人，下一輪準備…`, CX, CY, 54, '#fff')
    } else {
      draw.text(g, `第 ${this.logic.round} 輪`, CX, CY - 40, 64, '#fff')
      draw.text(g, `剩 ${alive} 人 · 拿到炸彈就快按！`, CX, CY + 30, 36, '#fff3c4')
    }
    // 炸彈
    if (this.logic.phase === 'playing' && this.logic.holder) {
      const to = pos.get(this.logic.holder)!
      const from = pos.get(this.passAnim.from) ?? to
      const k = Math.min(1, (this.now - this.passAnim.at) / 0.15)
      const bx = draw.lerp(from.x, to.x, k)
      const by = draw.lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * 60
      // 往圓心偏一點，不擋臉
      const dx = CX - bx
      const dy = CY - by
      const d = Math.hypot(dx, dy) || 1
      const x = bx + (dx / d) * (r + 40)
      const y = by + (dy / d) * (r + 40)
      const left = this.logic.fuseLeft(ms)
      const wob = left < 3000 ? Math.sin(this.now * 40) * 6 : 0
      g.save()
      g.translate(x + wob, y)
      g.beginPath()
      g.arc(0, 0, 46, 0, Math.PI * 2)
      g.fillStyle = '#222'
      g.fill()
      g.fillStyle = 'rgba(255,255,255,0.35)'
      g.beginPath()
      g.arc(-14, -14, 12, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = '#8b5a2b'
      g.lineWidth = 6
      g.beginPath()
      g.moveTo(20, -36)
      g.quadraticCurveTo(40, -60, 30, -74)
      g.stroke()
      const spark = 10 + Math.sin(this.now * 30) * 5
      g.fillStyle = Math.floor(this.now * 12) % 2 ? '#ffe600' : '#ff4d4d'
      g.beginPath()
      g.arc(30, -76, spark, 0, Math.PI * 2)
      g.fill()
      g.restore()
      // 拿著的人外框閃爍
      g.strokeStyle = Math.floor(this.now * 6) % 2 ? '#ffe600' : '#ff4d4d'
      g.lineWidth = 8
      g.beginPath()
      g.arc(to.x, to.y, r + 12, 0, Math.PI * 2)
      g.stroke()
    }
    // 爆炸
    if (this.boom && this.now - this.boom.at < 1.6) {
      const p = pos.get(this.boom.victim)!
      const t = (this.now - this.boom.at) / 1.6
      g.globalAlpha = 1 - t
      g.fillStyle = '#fff6b0'
      g.beginPath()
      g.arc(p.x, p.y, 80 + t * 260, 0, Math.PI * 2)
      g.fill()
      g.globalAlpha = 1
      draw.text(g, '💥', p.x, p.y, 140 + t * 60)
      draw.text(g, `${this.name(this.boom.victim)} 出局！${this.boom.timeUp ? '（時間到）' : ''}`, CX, 160, 56, '#fff')
    }
    if (this.now - this.roundBanner < 1.2 && this.logic.phase === 'playing') {
      draw.text(g, '開始傳！', CX, 160, 64, '#fff')
    }
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.setConnected(playerId, false)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setConnected(playerId, true)
    const holding = this.logic.phase === 'playing' && this.logic.holder === playerId
    const out = !this.logic.alive.has(playerId)
    this.ctx.sendToPlayers(
      { prompt: out ? '💥 你已出局' : holding ? '💣 快按！傳出去！' : '等炸彈…', locked: !holding },
      [playerId],
    )
  }

  getResult() {
    if (!this.logic.isOver()) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '032-hot-potato',
  thumbnail: '💣',
  instructions: [
    '炸彈在大家之間順時針傳遞，手機顯示「快按！」時按一下就傳給下一位',
    '引信 8～15 秒隨機，爆炸時拿著炸彈的人出局；時間到時炸彈也會爆炸',
    '每輪重新開始，剩最後一人勝出；出局越晚名次越好',
  ],
  controller: { type: 'single-button', label: '傳！' },
  scoring: { unit: '輪' },
  create: (ctx) => new HotPotato(ctx),
})
