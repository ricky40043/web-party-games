import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  BLOCKS,
  BOOST_COOLDOWN,
  MAP_H,
  MAP_W,
  ROAD_XS,
  ROAD_YS,
  SOLO_TARGET,
  TaxiLogic,
  type Cab,
} from './logic'
import { TaxiScene } from './scene3d'

interface FloatFx {
  x: number
  y: number
  text: string
  color: string
  at: number
}

const BUILDING_COLORS = ['#ffd6a5', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff', '#fdffb6', '#a0c4ff', '#ffadad']

class TwoAxisTaxi implements MiniGame {
  private logic!: TaxiLogic
  private c!: Canvas2D
  private scene?: TaxiScene
  private now = 0
  private started = false
  private ended = false
  private floats: FloatFx[] = []
  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()
  private panels: { x: number; y: number; w: number; h: number; cx: number; cy: number }[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TaxiLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.fareGoal,
    )
    this.panels = draw.grid(this.logic.cabs.length, 96, 1064, 24, 1896)
    this.scene = new TaxiScene(this.ctx, this.logic.cabs)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
    this.render()
  }

  private promptFor(id: string) {
    const axes = this.logic.axesOf(id)
    const cab = this.logic.cabOf(id)
    const team = cab ? cab.team.name : ''
    if (axes.length === 2) return `${team}：隊友斷線，你同時負責 ⬅️➡️ 和 ⬆️⬇️！`
    if (axes[0] === 'x') return `${team}：你只負責 ⬅️➡️ 左右！搖桿上下沒有作用`
    if (axes[0] === 'y') return `${team}：你只負責 ⬆️⬇️ 上下！搖桿左右沒有作用`
    if (cab && cab.team.members.length >= 3) return `${team}：你是 📯 喇叭手！看準直線時按「喇叭加速」`
    return `${team}：幫忙看路！`
  }

  private scoreFor(id: string) {
    const cab = this.logic.cabOf(id)
    return cab ? `已載 ${cab.delivered} 位` : ''
  }

  private sendPrompt(ids: string[]) {
    for (const id of ids) {
      this.ctx.sendToPlayers({ prompt: this.promptFor(id), score: this.scoreFor(id), locked: false }, [id])
      this.lastSent.set(id, this.now)
    }
  }

  start() {
    this.started = true
    this.sendPrompt(this.ctx.players.map((p) => p.id))
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(id, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (!this.started || this.ended) return
    if (input.inputType === 'press') {
      if (this.logic.boost(id, this.now)) {
        this.ctx.audio.beep(520, 0.09, 'square', 0.14)
        this.ctx.after(0.12, () => this.ctx.audio.beep(520, 0.12, 'square', 0.14))
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const ev = this.logic.step(dt, now)
      for (const tid of ev.picks) {
        const cab = this.logic.cabs.find((c) => c.team.id === tid)!
        this.ctx.audio.beep(880, 0.08, 'sine', 0.15)
        this.addFloat(cab, '上車！', '#ffffff')
      }
      for (const tid of ev.deliveries) {
        const cab = this.logic.cabs.find((c) => c.team.id === tid)!
        this.ctx.audio.success()
        this.addFloat(cab, '+1 送達！', '#ffe066')
        cab.team.members.forEach((id) => this.dirty.add(id))
      }
      for (const id of this.dirty) {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        this.ctx.sendToPlayers({ score: this.scoreFor(id) }, [id])
      }
      this.floats = this.floats.filter((f) => now - f.at < 1)
      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.sendToPlayers({ locked: true })
        this.ctx.end()
      }
    }
    this.render()
  }

  private addFloat(cab: Cab, text: string, color: string) {
    const i = this.logic.cabs.indexOf(cab)
    const m = this.mapRect(i)
    this.floats.push({ x: m.x + cab.body.x * m.s, y: m.y + cab.body.y * m.s - 30, text, color, at: this.now })
  }

  /** 第 i 組的地圖在畫面上的位置與縮放 */
  private mapRect(i: number) {
    const p = this.panels[i]
    const head = 58
    if (this.scene?.engine.renderer) { // the 3D camera suits any shape, so use the height the flat map would leave empty
      const w = p.w - 12
      const h = Math.min(p.h - head - 14, w / 1.12)
      return { x: p.cx - w / 2, y: p.y + head + 6, s: w / MAP_W, w, h }
    }
    const s = Math.min((p.w - 24) / MAP_W, (p.h - head - 16) / MAP_H)
    const w = MAP_W * s
    const h = MAP_H * s
    return { x: p.cx - w / 2, y: p.y + head + (p.h - head - 8 - h) / 2, s, w, h }
  }

  private render() {
    const { g } = this.c
    const active3d = !!this.scene?.engine.renderer
    if (active3d) {
      this.scene!.update(this.logic, this.now, this.logic.cabs.map((_, i) => this.mapRect(i)))
      g.clearRect(0, 0, this.c.width, this.c.height)
    } else draw.clear(g, '#8fd3ff', '#5bb8f0')
    const ink = active3d ? '#f8fafc' : '#13315c'
    draw.text(g, '🚕 雙軸計程車', 40, 46, 38, ink, 'left', 900)
    const solo = this.logic.cabs.length === 1
    draw.text(
      g,
      solo ? `挑戰目標：${this.logic.fareGoal} 位乘客` : '載客最多的車隊獲勝',
      1800,
      46,
      28,
      ink,
      'right',
      800,
    )
    this.logic.cabs.forEach((cab, i) => this.drawPanel(g, cab, i, active3d))
    for (const f of this.floats) {
      const age = (this.now - f.at) / 1
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      g.lineWidth = 6
      g.strokeStyle = 'rgba(0,0,0,0.6)'
      g.font = '900 40px "PingFang TC","Noto Sans TC",system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.strokeText(f.text, f.x, f.y - age * 60)
      g.fillStyle = f.color
      g.fillText(f.text, f.x, f.y - age * 60)
      g.restore()
    }
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
  }

  private drawPanel(g: CanvasRenderingContext2D, cab: Cab, i: number, active3d: boolean) {
    const p = this.panels[i]
    const team = cab.team
    if (active3d) draw.roundRect(g, p.x + 6, p.y + 6, p.w - 12, 54, 16, 'rgba(255,255,255,0.92)', team.color, 4)
    else draw.roundRect(g, p.x + 6, p.y + 6, p.w - 12, p.h - 12, 26, 'rgba(255,255,255,0.92)', team.color, 6)
    // 標題列：車隊名、成員與分工、載客數
    const rank = this.logic.rankOf(cab)
    const lead = this.logic.cabs.length > 1 && rank === 1 && cab.delivered > 0
    draw.text(g, `${lead ? '👑 ' : ''}${team.name}`, p.x + 30, p.y + 38, 28, team.color, 'left', 900)
    let x = p.x + 30 + Math.min(260, (team.name.length + (lead ? 2 : 0)) * 30 + 16)
    for (const id of team.members) {
      const pl = this.ctx.player(id)
      if (!pl) continue
      const axes = this.logic.axesOf(id)
      const tag = axes.length === 2 ? '↔↕' : axes[0] === 'x' ? '↔' : axes[0] === 'y' ? '↕' : '📯'
      draw.avatar(g, pl, x + 16, p.y + 38, 16)
      draw.text(g, `${tag}${pl.name.slice(0, 4)}`, x + 38, p.y + 38, 20, '#333', 'left', 800)
      x += 150
    }
    const goal = this.logic.cabs.length === 1 ? ` / ${this.logic.fareGoal}` : ''
    draw.text(g, `🧍 ${cab.delivered}${goal}`, p.x + p.w - 30, p.y + 38, 34, '#13315c', 'right', 900)

    const m = this.mapRect(i)
    if (active3d) {
      draw.roundRect(g, m.x, m.y, m.w, m.h, 14, undefined, team.color, 4)
      draw.roundRect(g, m.x + m.w/2 - 112, m.y + 8, 224, 44, 22, 'rgba(15, 23, 42, 0.82)')
      draw.text(g, cab.carrying ? '送乘客到終點' : '接乘客', m.x + m.w/2, m.y + 31, 28, '#ffffff')
      if (cab.boostReadyAt > this.now) {
        draw.roundRect(g, m.x + m.w - 206, m.y + m.h - 48, 196, 40, 20, 'rgba(15, 23, 42, 0.82)')
        draw.text(g, `加速冷卻 ${Math.ceil(cab.boostReadyAt-this.now)} 秒`, m.x + m.w - 108, m.y + m.h - 27, 24, '#ffffff')
      }
      return
    }
    g.save()
    g.beginPath()
    g.roundRect(m.x, m.y, m.w, m.h, 14)
    g.clip()
    g.translate(m.x, m.y)
    g.scale(m.s, m.s)
    this.drawCity(g)
    this.drawFare(g, cab)
    this.drawTaxi(g, cab)
    g.restore()
    draw.roundRect(g, m.x, m.y, m.w, m.h, 14, undefined, '#2b2d42', 4)
  }

  private drawCity(g: CanvasRenderingContext2D) {
    // 路面
    g.fillStyle = '#5c6378'
    g.fillRect(0, 0, MAP_W, MAP_H)
    // 道路中線
    g.strokeStyle = 'rgba(255,255,255,0.7)'
    g.lineWidth = 4
    g.setLineDash([22, 18])
    for (const y of ROAD_YS) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(MAP_W, y)
      g.stroke()
    }
    for (const x of ROAD_XS) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, MAP_H)
      g.stroke()
    }
    g.setLineDash([])
    // 街區：人行道 + 建築 + 窗戶
    BLOCKS.forEach((r, k) => {
      g.fillStyle = '#d9d4c7'
      g.fillRect(r.x - 6, r.y - 6, r.w + 12, r.h + 12)
      g.fillStyle = '#7ccf6b'
      g.fillRect(r.x, r.y, r.w, r.h)
      const bw = r.w / 2 - 14
      for (let b = 0; b < 2; b++) {
        const bx = r.x + 8 + b * (bw + 12)
        const bh = r.h - 24 - ((k + b) % 3) * 14
        const by = r.y + r.h - 10 - bh
        g.fillStyle = BUILDING_COLORS[(k * 2 + b) % BUILDING_COLORS.length]
        g.beginPath()
        g.roundRect(bx, by, bw, bh, 8)
        g.fill()
        g.fillStyle = 'rgba(40,60,110,0.35)'
        for (let wy = by + 12; wy < by + bh - 16; wy += 26) {
          for (let wx = bx + 10; wx < bx + bw - 14; wx += 22) g.fillRect(wx, wy, 12, 14)
        }
      }
    })
  }

  private drawFare(g: CanvasRenderingContext2D, cab: Cab) {
    const fare = this.logic.currentFare(cab)
    const pulse = 1 + Math.sin(this.now * 6) * 0.12
    const target = cab.carrying ? fare.to : fare.from
    // 目標光圈
    g.beginPath()
    g.arc(target.x, target.y, 40 * pulse, 0, Math.PI * 2)
    g.fillStyle = cab.carrying ? 'rgba(255,214,10,0.45)' : 'rgba(255,255,255,0.45)'
    g.fill()
    g.lineWidth = 5
    g.strokeStyle = cab.carrying ? '#ffd60a' : '#ffffff'
    g.stroke()
    g.font = '44px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (!cab.carrying) {
      g.fillText(fare.emoji, fare.from.x, fare.from.y - 4)
      g.globalAlpha = 0.4
      g.fillText('🏁', fare.to.x, fare.to.y)
      g.globalAlpha = 1
    } else {
      g.fillText('🏁', fare.to.x, fare.to.y)
    }
    // 引導箭頭
    const dx = target.x - cab.body.x
    const dy = target.y - cab.body.y
    const d = Math.hypot(dx, dy)
    if (d > 80) {
      const a = Math.atan2(dy, dx)
      g.save()
      g.translate(cab.body.x + Math.cos(a) * 52, cab.body.y + Math.sin(a) * 52)
      g.rotate(a)
      g.beginPath()
      g.moveTo(16, 0)
      g.lineTo(-10, -12)
      g.lineTo(-10, 12)
      g.closePath()
      g.fillStyle = cab.carrying ? '#ffd60a' : '#ffffff'
      g.fill()
      g.restore()
    }
  }

  private drawTaxi(g: CanvasRenderingContext2D, cab: Cab) {
    const { x, y, r } = cab.body
    const boosting = this.logic.isBoosting(cab, this.now)
    if (boosting) {
      const sp = Math.hypot(cab.body.vx, cab.body.vy) || 1
      for (let k = 1; k <= 3; k++) {
        g.beginPath()
        g.arc(x - (cab.body.vx / sp) * k * 16, y - (cab.body.vy / sp) * k * 16, r * (1 - k * 0.2), 0, Math.PI * 2)
        g.fillStyle = `rgba(255,140,0,${0.5 - k * 0.12})`
        g.fill()
      }
    }
    g.beginPath()
    g.arc(x, y, r + 6, 0, Math.PI * 2)
    g.fillStyle = cab.team.color
    g.fill()
    g.lineWidth = 4
    g.strokeStyle = '#fff'
    g.stroke()
    g.font = `${Math.round(r * 1.6)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.save()
    g.translate(x, y)
    if (cab.body.vx < -5) g.scale(-1, 1)
    g.fillText('🚕', 0, 2)
    g.restore()
    if (cab.carrying) {
      g.font = '26px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.fillText(this.logic.currentFare(cab).emoji, x + r, y - r)
    }
    // 加速冷卻
    const cd = cab.boostReadyAt - this.now
    if (cd > 0) {
      g.beginPath()
      g.arc(x, y, r + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - cd / BOOST_COOLDOWN))
      g.strokeStyle = 'rgba(255,255,255,0.9)'
      g.lineWidth = 4
      g.stroke()
    }
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.onDisconnected(playerId)
    const cab = this.logic.cabOf(playerId)
    if (cab && this.started && !this.ended) this.sendPrompt(cab.team.members.filter((id) => id !== playerId))
  }

  onPlayerReconnected(playerId: string) {
    this.logic.onReconnected(playerId)
    const cab = this.logic.cabOf(playerId)
    if (cab && this.started && !this.ended) this.sendPrompt(cab.team.members)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return {
      scores: this.logic.scores(),
      teams: this.logic.teamMap(),
      details: this.logic.details(),
    }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '085-two-axis-taxi',
  thumbnail: '🚕',
  instructions: [
    '兩人一台計程車：一人只能控制左右、另一人只能控制上下，看手機上寫你負責哪個軸',
    '先開到乘客身邊讓他上車，再送到 🏁 目的地，送達 +1 位；3 人組的第三人負責按「喇叭加速」',
    `時間到載客最多的車隊獲勝；只有一組時挑戰載滿 ${SOLO_TARGET}（預設） 位！操作越多個人貢獻越高`,
  ],
  controller: { type: 'joystick', actionButton: '喇叭加速' },
  scoring: { unit: '分' },
  create: (ctx) => new TwoAxisTaxi(ctx),
})
