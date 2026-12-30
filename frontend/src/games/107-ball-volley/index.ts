import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BallVolleyLogic, GROUND, LEFT, NET, NET_TOP, RIGHT, WINDOW, WIN_POINTS, type Ball, type TickEvent } from './logic'
import { VolleyScene, volleyScale } from './scene3d'
import { PhoneSync } from './phone'

const IDLE_PROMPT = '球落在你負責的區域時手機會喊「快揮！」，看準時機揮動擊回'

class BallVolley implements MiniGame {
  private logic!: BallVolleyLogic
  private c!: Canvas2D
  private scene?: VolleyScene
  private phone!: PhoneSync
  private now = 0
  private started = false
  private ended = false
  private swingAt = new Map<string, number>()
  private banner: { text: string; color: string; at: number } | null = null
  private trail: { x: number; y: number }[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BallVolleyLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.winPoints,
    )
    this.phone = new PhoneSync(this.ctx)
    this.scene=new VolleyScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,0,this.logic,this.swingAt)
    this.render()
  }

  start() {
    this.started = true
    this.logic.begin(this.now)
    this.logic.teams.forEach((t, i) => {
      this.ctx.sendToPlayers({ prompt: `你是${t.name}（${i === 0 ? '左邊' : '右邊'}）！${IDLE_PROMPT}`, locked: false, score: '擊球 0 次' }, t.members)
    })
  }

  private name(id: string | null) {
    return (id && this.ctx.player(id)?.name) || '玩家'
  }

  /** 新的一球：通知接球的人與兩隊 */
  private announce(ball: Ball) {
    const recv = this.logic.teams[ball.side]
    for (const m of recv.members) {
      this.phone.send(m, { prompt: m === ball.receiver ? '🏐 球飛向你的區域！等手機喊「快揮！」' : `球飛向 ${this.name(ball.receiver)} 那邊` }, this.now)
    }
    for (const m of this.logic.teams[1 - ball.side].members) {
      this.phone.send(m, { prompt: '球過網了！準備防守' }, this.now)
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.ended || input.inputType !== 'swing') return
    const id = input.playerId
    const power = Math.max(0, Math.min(1, Number(input.inputData?.power ?? 0.5) || 0.5))
    // 把輸入的伺服器時間換成遊戲時間（抵消網路延遲），最多往回補 1 秒
    const lagSec = Math.max(0, Math.min(1, (this.ctx.now() - this.ctx.inputTime(input)) / 1000))
    const t = this.now - lagSec
    this.swingAt.set(id, this.now)
    const r = this.logic.swing(id, t, power, this.now)
    switch (r.kind) {
      case 'hit': {
        this.ctx.audio.hit()
        const n = this.logic.hits.get(id) ?? 0
        this.phone.send(id, { prompt: `👍 擊回！力道 ${Math.round(power * 100)}%`, score: `擊球 ${n} 次` }, this.now)
        this.announce(r.ball)
        break
      }
      case 'early':
        this.ctx.audio.beep(260, 0.1, 'square', 0.15)
        this.phone.send(id, { prompt: '😣 太早了！這球揮空了' }, this.now)
        break
      case 'not-yours':
        this.phone.send(id, { prompt: '這球不是你的區域，等等！' }, this.now)
        break
      default:
        break
    }
  }

  private handle(ev: TickEvent) {
    if (ev.kind === 'serve') {
      this.ctx.audio.whoosh()
      this.announce(ev.ball)
    } else if (ev.kind === 'window') {
      if (ev.ball.receiver) {
        this.ctx.audio.beep(880, 0.08, 'sine', 0.2)
        this.phone.send(ev.ball.receiver, { prompt: '⚡ 快揮！' }, this.now)
      }
    } else if (ev.kind === 'point') {
      const t = this.logic.teams[ev.side]
      this.ctx.audio.success()
      this.banner = { text: `${t.name} 得分！`, color: t.color, at: this.now }
      const [a, b] = this.logic.points
      for (const p of this.ctx.players) {
        this.phone.send(p.id, { prompt: `${t.name} 得分！ ${a} : ${b}${p.id === ev.missedBy ? '（漏接了…）' : ''}` }, this.now)
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      // 一幀最多處理幾個事件（發球、擊球窗、得分）
      for (let k = 0; k < 3; k++) {
        const ev = this.logic.tick(now)
        if (!ev) break
        this.handle(ev)
      }
      this.phone.flush(now)
      if (this.logic.isOver(now)) {
        this.ended = true
        const w = this.logic.winner()
        this.ctx.sendToPlayers({ prompt: w === null ? '平手！看大螢幕' : `${this.logic.teams[w].name} 獲勝！看大螢幕`, locked: true })
        this.ctx.end()
      }
    }
    const pos = this.logic.ballPos(now)
    if (pos) {
      this.trail.push({ x: pos.x, y: pos.y })
      if (this.trail.length > 10) this.trail.shift()
    } else this.trail = []
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic,this.swingAt)
    this.render()
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else {
    draw.clear(g, '#6fd3ff', '#fff1c1')
    // 太陽
    g.beginPath()
    g.arc(1700, 230, 70, 0, Math.PI * 2)
    g.fillStyle = '#ffe066'
    g.fill()
    // 沙灘
    g.fillStyle = '#f4d58d'
    g.fillRect(0, GROUND, 1920, 1080 - GROUND)
    g.fillStyle = '#e9c46a'
    g.fillRect(0, GROUND, 1920, 10)
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    // 比分
    const [ta, tb] = L.teams
    draw.roundRect(g, 610, 84, 700, 100, 30, 'rgba(255,255,255,0.9)')
    draw.text(g, ta.name, 700, 134, 40, ta.color)
    draw.text(g, `${L.points[0]}`, 860, 134, 76, ta.color)
    draw.text(g, ':', 960, 130, 60, '#2a1d5c')
    draw.text(g, `${L.points[1]}`, 1060, 134, 76, tb.color)
    draw.text(g, tb.name, 1220, 134, 40, tb.color)
    draw.text(g, `🏐 排球對打｜先到 ${this.logic.winPoints} 分`, 40, 47, 34, '#fff', 'left')

    // 防守區域與球員
    const ball = L.ball
    for (let side = 0; side < 2; side++) {
      const team = L.teams[side]
      const zones = L.zones(side)
      zones.forEach((z, i) => {
        const p = this.ctx.player(z.id)
        const isRecv = ball?.receiver === z.id && ball.side === side
        if(!active3d){
        g.globalAlpha = isRecv ? 0.55 : i % 2 ? 0.18 : 0.28
        g.fillStyle = team.color
        g.fillRect(z.x0, GROUND, z.x1 - z.x0, 150)
        g.globalAlpha = 1
        }
        if (!p) return
        const since = this.now - (this.swingAt.get(z.id) ?? -9)
        const hop = since < 0.3 ? Math.sin((since / 0.3) * Math.PI) * 50 : 0
        const r = Math.min(52, (z.x1 - z.x0) * 0.3)
        if(!active3d){
        draw.avatar(g, p, z.cx, GROUND - r - 6 - hop, r)
        // 手臂（揮動時抬起）
        g.strokeStyle = p.hex
        g.lineWidth = 10
        g.lineCap = 'round'
        g.beginPath()
        g.moveTo(z.cx, GROUND - r - hop)
        g.lineTo(z.cx + (side === 0 ? 1 : -1) * r * 0.9, GROUND - r * (since < 0.3 ? 2.6 : 1.2) - hop)
        g.stroke()
        }
        draw.text(g, p.name, z.cx, GROUND + 40, Math.min(30, (z.x1 - z.x0) / 5), '#2a1d5c', 'center', 800, z.x1 - z.x0 - 10)
        draw.text(g, `擊球 ${L.hits.get(z.id) ?? 0}`, z.cx, GROUND + 80, Math.min(26, (z.x1 - z.x0) / 6), '#2a1d5c')
        if (isRecv && ball && L.inWindow(this.now)) {
          const pulse = 1 + Math.sin(this.now * 20) * 0.08
          const top = active3d ? GROUND - volleyScale(z.x1 - z.x0) * 245 - 80 : GROUND - r * 2 - 120
          draw.roundRect(g, z.cx - 90 * pulse, top, 180 * pulse, 64, 20, '#ff4d6d', '#fff', 4)
          draw.text(g, '快揮！', z.cx, top + 32, 38 * pulse, '#fff')
        }
      })
    }
    if(!active3d){
    // 球網
    g.fillStyle = '#5a4632'
    g.fillRect(NET - 8, NET_TOP - 20, 16, GROUND - NET_TOP + 20)
    g.strokeStyle = 'rgba(255,255,255,0.85)'
    g.lineWidth = 2
    for (let y = NET_TOP; y < GROUND - 60; y += 24) {
      g.beginPath()
      g.moveTo(NET - 40, y)
      g.lineTo(NET + 40, y)
      g.stroke()
    }
    g.fillStyle = '#ffffff'
    g.fillRect(NET - 44, NET_TOP - 8, 88, 12)
    // 場地邊線
    g.fillStyle = '#ffffff'
    g.fillRect(LEFT - 4, GROUND - 4, 8, 20)
    g.fillRect(RIGHT - 4, GROUND - 4, 8, 20)

    }
    // 球與落點
    if (ball) {
      const remain = L.landTime() - this.now
      const shade = remain <= WINDOW ? '#ff4d6d' : 'rgba(0,0,0,0.25)'
      g.beginPath()
      g.ellipse(ball.landX, GROUND + 6, 40, 10, 0, 0, Math.PI * 2)
      g.fillStyle = shade
      g.fill()
      this.trail.forEach((p, i) => {
        g.beginPath()
        g.arc(p.x, p.y, 6 + i * 1.6, 0, Math.PI * 2)
        g.fillStyle = `rgba(255,255,255,${(i / this.trail.length) * 0.5})`
        g.fill()
      })
      if(!active3d){
      const pos = L.ballPos(this.now)!
      g.beginPath()
      g.arc(pos.x, pos.y, 30, 0, Math.PI * 2)
      g.fillStyle = '#ffffff'
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#2a6fdb'
      g.stroke()
      g.beginPath()
      g.arc(pos.x, pos.y, 30, this.now * 6, this.now * 6 + Math.PI)
      g.strokeStyle = '#ffd23f'
      g.lineWidth = 6
      g.stroke()
      }
    } else if (L.lastLand && this.now - L.lastLand.at < 1.2) {
      const k = (this.now - L.lastLand.at) / 1.2
      draw.text(g, '💥', L.lastLand.x, GROUND - 20, 70 + 30 * k)
    }
    if (this.banner && this.now - this.banner.at < 1.4) {
      const a = 1 - (this.now - this.banner.at) / 1.4
      g.globalAlpha = a
      draw.text(g, this.banner.text, 960, 380, 96, this.banner.color)
      g.globalAlpha = 1
    }
    if (this.ended) {
      const w = L.winner()
      draw.roundRect(g, 560, 300, 800, 170, 40, 'rgba(42,29,92,0.92)', '#fff', 6)
      draw.text(g, w === null ? '平手！' : `${L.teams[w].name} 獲勝！`, 960, 385, 80, draw.palette.gold)
    }
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.disconnect(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.reconnect(playerId)
    if (!this.started || this.ended) return
    this.ctx.sendToPlayers({ prompt: IDLE_PROMPT, locked: false, score: `擊球 ${this.logic.hits.get(playerId) ?? 0} 次` }, [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), teams: this.logic.teamMap(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '107-ball-volley',
  thumbnail: '🏐',
  instructions: [
    '自動分成左右兩隊，每位隊員負責己方場地的一段',
    '球要落在你的區域時手機會喊「快揮！」，在球落地前揮動就擊回；太早揮會揮空',
    '揮得越用力球飛得越遠；漏接對方得 1 分',
    `先到 ${WIN_POINTS}（預設） 分或時間到時分數高的隊伍獲勝；握牢手機、與旁人保持距離`,
  ],
  controller: { type: 'swing', swingDirection: 'any', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new BallVolley(ctx),
})
