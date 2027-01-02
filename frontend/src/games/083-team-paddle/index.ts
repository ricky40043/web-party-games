import { defineGame, draw, teams, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import type { Team } from '@/sdk/teams'
import { PaddleScene } from './scene3d'
import { FINISH, PaddleLogic, type Stroke } from './logic'

const BEAT = 1.0 // 鼓聲節拍（秒）

class TeamPaddle implements MiniGame {
  private logic!: PaddleLogic
  private c!: Canvas2D
  private scene?: PaddleScene
  private teamList: Team[] = []
  private now = 0
  private shown = new Map<string, number>() // 畫面上的船位置（平滑）
  private lastStroke = new Map<string, { at: number; stroke: Stroke }>()
  private swungAt = new Map<string, number>()
  private lastSent = new Map<string, number>()
  private lastBeat = -1
  private started = false

  constructor(private ctx: GameContext) {}

  initialize() {
    this.teamList = teams.makeTeams(
      this.ctx.players.map((p) => p.id),
      2,
      this.ctx.random,
    )
    this.logic = new PaddleLogic(this.teamList, this.ctx.duration, this.ctx.options?.finishMeters ?? FINISH)
    this.teamList.forEach((t) => this.shown.set(t.id, 0))
    this.scene = new PaddleScene(this.ctx, this.teamList)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
  }

  start() {
    this.started = true
    this.teamList.forEach((t) => {
      this.ctx.sendToPlayers(
        { prompt: `你是${t.name}！跟著鼓聲和隊友一起揮`, score: `${t.name} 0 m`, locked: false },
        t.members,
      )
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    const before = this.logic.swings.get(input.playerId) ?? 0
    const strokes = this.logic.swing(input.playerId, this.ctx.inputTime(input), this.now)
    if ((this.logic.swings.get(input.playerId) ?? 0) > before) this.swungAt.set(input.playerId, this.now)
    this.onStrokes(strokes)
  }

  private onStrokes(strokes: Stroke[]) {
    strokes.forEach((s) => {
      this.lastStroke.set(s.teamId, { at: this.now, stroke: s })
      if (s.synced && s.ratio >= 1) this.ctx.audio.beep(784, 0.12, 'triangle', 0.12)
      else if (s.synced) this.ctx.audio.beep(587, 0.08, 'triangle', 0.08)
      else this.ctx.audio.tick()
      const boat = this.logic.boats.get(s.teamId)!
      const label = s.synced ? (s.ratio >= 1 ? '全員齊划！' : `齊划 ${Math.round(s.ratio * 100)}%`) : '太零散了，等隊友一起揮'
      s.participants.forEach((id) => {
        const last = this.lastSent.get(id) ?? -1
        if (this.now - last < 0.3) return
        this.lastSent.set(id, this.now)
        this.ctx.sendToPlayers({ prompt: label, score: `${boat.team.name} ${Math.min(this.logic.finish, boat.distance).toFixed(0)} / ${this.logic.finish} m・齊划 ${this.logic.syncs.get(id)} 次` }, [id])
      })
    })
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.logic.isOver(now)) {
      this.onStrokes(this.logic.flush(this.ctx.now(), now))
      const beat = Math.floor(now / BEAT)
      if (beat !== this.lastBeat) {
        this.lastBeat = beat
        this.ctx.audio.beep(beat % 2 ? 110 : 82, 0.14, 'sine', 0.35)
      }
    }
    this.logic.boats.forEach((b, id) => {
      const cur = this.shown.get(id) ?? 0
      this.shown.set(id, cur + (Math.min(this.logic.finish, b.distance) - cur) * Math.min(1, dt * 5))
    })
    if (this.logic.isOver(now)) {
      if (this.started) {
        this.started = false
        this.ctx.audio.success()
        const w = this.logic.winner()
        this.teamList.forEach((t) =>
          this.ctx.sendToPlayers({ prompt: w === null ? '平手！' : w === t.id ? '🏆 你們贏了！' : '差一點！', locked: true }, t.members),
        )
      }
      this.ctx.end()
    }
    if (this.scene?.engine.renderer) {
      this.scene.update(dt, now, this.shown, this.swungAt, this.started)
      this.renderHud()
    } else this.render()
  }

  private renderHud() {
    const { g, width, height } = this.c
    g.clearRect(0, 0, width, height)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.roundRect(g, 22, 14, 192, 64, 18, 'rgba(15,23,42,0.86)')
    draw.roundRect(g, 1370, 14, 448, 64, 18, 'rgba(15,23,42,0.86)')
    draw.text(g, '團隊划槳', 40, 46, 38, '#fff', 'left')
    draw.text(g, '同隊 0.35 秒內一起揮＝齊划', 1800, 46, 28, '#fff', 'right')
    this.teamList.forEach((t, i) => {
      const b = this.logic.boats.get(t.id)!
      const x = 42 + i * 940
      const y = 888
      draw.roundRect(g, x, y, 896, 146, 24, 'rgba(15,23,42,0.86)', t.color, 5)
      draw.text(g, t.name, x + 110, y + 36, 35, t.color)
      draw.text(g, `${Math.min(this.logic.finish, b.distance).toFixed(1)} / ${this.logic.finish} m`, x + 850, y + 36, 35, '#fff', 'right')
      draw.roundRect(g, x + 26, y + 64, 844, 22, 11, '#475569')
      const progress = Math.min(1, b.distance / this.logic.finish)
      if (progress > 0) draw.roundRect(g, x + 26, y + 64, Math.max(22, 844 * progress), 22, 11, t.color)
      const last = this.lastStroke.get(t.id)
      const fresh = last && this.now - last.at < 0.9
      const msg = fresh ? (last.stroke.synced ? (last.stroke.ratio >= 1 ? '全員齊划！' : `齊划 ${Math.round(last.stroke.ratio * 100)}%`) : '零散…') : `齊划 ${b.strokes} 次`
      draw.text(g, msg, x + 448, y + 114, 28, '#fff')
    })
    if (this.logic.isOver(this.now)) {
      const winner = this.teamList.find(t => t.id === this.logic.winner())
      draw.roundRect(g, 660, 460, 600, 160, 30, 'rgba(0,0,0,0.75)')
      draw.text(g, winner ? `${winner.name} 獲勝！` : '平手！', 960, 540, 64, winner?.color ?? '#fff')
    }
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#9be7ff', '#1d7fb8')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🛶 團隊划槳', 40, 46, 38, '#06415e', 'left')
    draw.text(g, '同隊 0.35 秒內一起揮＝齊划', 1880, 110, 28, '#06415e', 'right')

    // 鼓（左側）
    const phase = (this.now % BEAT) / BEAT
    const pulse = this.started ? Math.max(0, 1 - phase * 4) : 0
    const dx = 150
    const dy = 580
    g.save()
    g.translate(dx, dy)
    g.scale(1 + pulse * 0.15, 1 + pulse * 0.15)
    draw.roundRect(g, -90, -60, 180, 140, 30, '#c0392b', '#fff', 6)
    g.beginPath()
    g.ellipse(0, -60, 90, 30, 0, 0, Math.PI * 2)
    g.fillStyle = '#ffe8c2'
    g.fill()
    g.strokeStyle = '#fff'
    g.lineWidth = 6
    g.stroke()
    g.restore()
    draw.text(g, '🥁', dx, dy - 150, 70)
    draw.text(g, '跟著鼓聲揮！', dx, dy + 140, 30, '#fff')

    const startX = 420
    const endX = 1780
    const toX = (m: number) => startX + ((endX - startX) * m) / this.logic.finish
    const lanes = draw.lanes(this.teamList.length, 100, 1060)
    this.teamList.forEach((t, i) => {
      const lane = lanes[i]
      const b = this.logic.boats.get(t.id)!
      draw.roundRect(g, 300, lane.top + 8, 1600, lane.h - 16, 22, i % 2 ? '#2b9fd6' : '#35b0e6')
      // 浪花
      g.strokeStyle = 'rgba(255,255,255,0.35)'
      g.lineWidth = 3
      for (let k = 0; k < 16; k++) {
        const wx = 300 + ((((k * 113 - (this.shown.get(t.id) ?? 0) * 14 + this.now * 25) % 1600) + 1600) % 1600)
        const wy = lane.top + lane.h * (0.2 + ((k * 37) % 60) / 100)
        g.beginPath()
        g.arc(wx, wy, 12, Math.PI * 1.1, Math.PI * 1.9)
        g.stroke()
      }
      // 距離線與終點
      for (let m = 25; m < this.logic.finish; m += 25) {
        g.fillStyle = 'rgba(255,255,255,0.3)'
        g.fillRect(toX(m) - 2, lane.top + 14, 4, lane.h - 28)
        draw.text(g, `${m}`, toX(m), lane.top + 30, 20, 'rgba(255,255,255,0.8)')
      }
      for (let y = lane.top + 10; y < lane.top + lane.h - 10; y += 26) {
        g.fillStyle = (y / 26) % 2 < 1 ? '#fff' : '#222'
        g.fillRect(toX(this.logic.finish), y, 14, 13)
        g.fillStyle = (y / 26) % 2 < 1 ? '#222' : '#fff'
        g.fillRect(toX(this.logic.finish), y + 13, 14, 13)
      }
      // 隊名
      draw.roundRect(g, 310, lane.top + 20, 150, 50, 25, t.color)
      draw.text(g, t.name, 385, lane.top + 45, 28, '#fff')

      // 龍舟
      const x = toX(this.shown.get(t.id) ?? 0)
      const n = t.members.length
      const len = 120 + n * 70
      const s = Math.min(1, lane.h / 380)
      const last = this.lastStroke.get(t.id)
      const since = last ? this.now - last.at : 9
      g.save()
      g.translate(x, lane.y + 20 * s)
      g.scale(s, s)
      // 船身
      g.beginPath()
      g.moveTo(-len, -20)
      g.lineTo(40, -20)
      g.quadraticCurveTo(90, -20, 110, -60) // 龍頭的脖子
      g.lineTo(130, -55)
      g.quadraticCurveTo(110, 10, 60, 30)
      g.lineTo(-len + 20, 30)
      g.quadraticCurveTo(-len - 30, 20, -len - 40, -40)
      g.closePath()
      g.fillStyle = t.color
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = '#fff'
      g.stroke()
      g.font = '56px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('🐲', 130, -80)
      // 鱗片
      g.fillStyle = 'rgba(255,255,255,0.35)'
      for (let k = -len + 30; k < 30; k += 34) {
        g.beginPath()
        g.arc(k, 12, 9, 0, Math.PI)
        g.fill()
      }
      g.restore()
      // 隊員與槳
      t.members.forEach((id, k) => {
        const p = this.ctx.player(id)
        if (!p) return
        const px = x + (-len + 60 + k * 70) * s
        const py = lane.y - 30 * s
        const sw = this.now - (this.swungAt.get(id) ?? -9)
        const oar = sw < 0.4 ? Math.sin((sw / 0.4) * Math.PI) : 0
        g.strokeStyle = '#7a4a1c'
        g.lineWidth = 7 * s
        g.beginPath()
        g.moveTo(px + 10 * s, py)
        g.lineTo(px + (-40 + oar * 70) * s, py + 110 * s)
        g.stroke()
        draw.avatar(g, p, px, py - 10 * s, 28 * s + 6)
        draw.text(g, p.name, px, py - 58 * s - 6, Math.max(16, 20 * s), '#fff', 'center', 800, 70 * s - 4)
      })
      // 齊划提示
      if (last && since < 0.9) {
        const st = last.stroke
        const col = st.synced ? (st.ratio >= 1 ? '#ffe066' : '#b2f2bb') : '#ffc9c9'
        const label = st.synced ? (st.ratio >= 1 ? '全員齊划！' : `齊划 ${Math.round(st.ratio * 100)}%`) : '零散…'
        draw.text(g, label, x, lane.y + lane.h * 0.36 - since * 30, Math.min(40, lane.h * 0.12), col)
      }
      draw.text(g, `${Math.min(this.logic.finish, b.distance).toFixed(1)} m`, 1880, lane.y + lane.h * 0.34, 34, '#fff', 'right')
      if (b.finishedAt !== null) draw.text(g, '🏁 抵達！', 1880, lane.y - lane.h * 0.3, 40, '#ffe066', 'right')
    })

    if (this.logic.isOver(this.now)) {
      const w = this.logic.winner()
      const team = this.teamList.find((t) => t.id === w)
      draw.roundRect(g, 660, 460, 600, 160, 30, 'rgba(0,0,0,0.55)')
      draw.text(g, team ? `${team.name} 獲勝！` : '平手！', 960, 540, 64, team?.color ?? '#fff')
    }
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 揮動是一次性的輸入；斷線的人只是不再參與齊划（比例會下降）
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), teams: teams.teamMap(this.teamList), details: this.logic.details() }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '083-team-paddle',
  thumbnail: '🛶',
  instructions: [
    '自動分成兩隊，每隊划一條龍舟',
    '揮動手機划槳：同隊 0.35 秒內一起揮才算「齊划」，全隊都划最快；一個人亂划效果很差',
    `跟著鼓聲一起揮！先划完 100（預設） 公尺的隊伍獲勝，時間到比距離`,
  ],
  controller: { type: 'swing', swingDirection: 'any', safetyNotice: true },
  scoring: { unit: 'm' },
  create: (ctx) => new TeamPaddle(ctx),
})
