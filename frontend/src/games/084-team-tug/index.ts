import { defineGame, draw, teams, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import type { Team } from '@/sdk/teams'
import { TugScene } from './scene3d'
import { TugLogic, WIN_LINE } from './logic'

const PX_PER_M = 220 // 1 公尺 = 220 px

class TeamTug implements MiniGame {
  private logic!: TugLogic
  private c!: Canvas2D
  private scene?: TugScene
  private teamList: Team[] = []
  private now = 0
  private shown = 0 // 畫面上的繩子位置（平滑）
  private shookAt = new Map<string, number>()
  private lastSent = new Map<string, number>()
  private started = false

  constructor(private ctx: GameContext) {}

  initialize() {
    this.teamList = teams.makeTeams(
      this.ctx.players.map((p) => p.id),
      2,
      this.ctx.random,
    )
    this.logic = new TugLogic(this.teamList, teams.handicap(this.teamList), this.ctx.duration, this.ctx.options?.winBonus)
    this.scene = new TugScene(this.ctx, this.teamList)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
  }

  start() {
    this.started = true
    this.teamList.forEach((t, i) => {
      this.ctx.sendToPlayers({ prompt: `你是${t.name}（${i === 0 ? '左邊' : '右邊'}）！用力搖`, score: '力量 0', locked: false }, t.members)
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'shake') return
    const power = Number(input.inputData?.power)
    if (!this.logic.shake(input.playerId, this.ctx.inputTime(input), power, this.now)) return
    this.shookAt.set(input.playerId, this.now)
    const last = this.lastSent.get(input.playerId) ?? -1
    if (this.now - last >= 0.3) {
      this.lastSent.set(input.playerId, this.now)
      this.ctx.sendToPlayers({ score: `力量 ${(this.logic.power.get(input.playerId) ?? 0).toFixed(0)}` }, [input.playerId])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    this.shown += (this.logic.position - this.shown) * Math.min(1, dt * 8)
    if (this.logic.isOver(now)) {
      if (this.started) {
        this.started = false
        this.ctx.audio.success()
        const w = this.logic.winner()
        this.teamList.forEach((t) =>
          this.ctx.sendToPlayers({ prompt: w === null ? '平手！' : w === t.id ? '🏆 你們贏了！' : '被拉走了…', locked: true }, t.members),
        )
      }
      this.ctx.end()
    }
    if (this.scene?.engine.renderer) {
      this.scene.update(dt, now, this.shown, this.shookAt)
      this.renderHud()
    } else this.render()
  }

  private renderHud() {
    const { g, width, height } = this.c
    g.clearRect(0, 0, width, height)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.roundRect(g, 22, 14, 192, 64, 18, 'rgba(15,23,42,0.86)')
    draw.roundRect(g, 1370, 14, 448, 64, 18, 'rgba(15,23,42,0.86)')
    draw.text(g, '團隊拔河', 40, 46, 38, '#fff', 'left')
    draw.text(g, '搖越用力，繩子越往你們那邊跑', 1800, 46, 28, '#fff', 'right')
    this.teamList.forEach((t, i) => {
      const x = 48 + i * 940
      const y = 858
      const rate = this.logic.rate(t.id, this.ctx.now())
      draw.roundRect(g, x, y, 884, 176, 24, 'rgba(15,23,42,0.86)', t.color, 5)
      draw.text(g, `${t.name}（${t.members.length} 人）`, x + 160, y + 38, 32, t.color)
      draw.text(g, `拉力 ${rate.toFixed(1)} / 秒`, x + 850, y + 38, 32, '#fff', 'right')
      draw.roundRect(g, x + 25, y + 70, 834, 24, 12, '#475569')
      if (rate > 0) draw.roundRect(g, x + 25, y + 70, Math.max(24, 834 * Math.min(1, rate / 20)), 24, 12, t.color)
      t.members.forEach((id, k) => {
        const p = this.ctx.player(id)
        if (!p) return
        const power = (this.logic.power.get(id) ?? 0).toFixed(0)
        const line = draw.fitNameLine(draw.canvasMeasure(g, 800), p.name, (n) => `${n} ${power}`, 884 / t.members.length - 14, 24)
        draw.text(g, line.text, x + (k + 0.5) * 884 / t.members.length, y + 135, line.size, '#fff')
      })
    })
    const lead = this.logic.position
    const team = Math.abs(lead) < 0.05 ? null : this.teamList[lead > 0 ? 0 : 1]
    draw.roundRect(g, 680, 98, 560, 82, 22, 'rgba(15,23,42,0.8)')
    draw.text(g, team ? `${team.name}領先 ${Math.abs(lead).toFixed(1)} m` : '僵持中！', 960, 139, 38, team?.color ?? '#fff')
    if (this.logic.isOver(this.now)) {
      const winner = this.teamList.find(t => t.id === this.logic.winner())
      draw.roundRect(g, 610, 440, 700, 160, 30, 'rgba(0,0,0,0.75)')
      draw.text(g, winner ? `${winner.name} 獲勝！` : '平手！', 960, 520, 64, winner?.color ?? '#fff')
    }
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#a6e3ff', '#7cc96b')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🪢 團隊拔河', 40, 46, 38, '#174a1a', 'left')
    draw.text(g, '搖越用力，繩子越往你們那邊跑', 1800, 46, 28, '#174a1a', 'right')

    const cx = 960
    const groundY = 720
    // 地面
    g.fillStyle = '#5fae4f'
    g.fillRect(0, groundY + 60, 1920, 300)
    // 中線與兩隊標線
    g.fillStyle = 'rgba(255,255,255,0.8)'
    g.fillRect(cx - 3, groundY - 40, 6, 120)
    this.teamList.forEach((t, i) => {
      const lx = cx + (i === 0 ? -1 : 1) * WIN_LINE * PX_PER_M
      g.fillStyle = t.color
      g.fillRect(lx - 6, groundY - 80, 12, 160)
      draw.text(g, `${t.name}標線`, lx, groundY + 110, 26, '#fff')
    })

    // 繩子：中點在 cx - shown*PX（正值往左）
    const mid = cx - this.shown * PX_PER_M
    const wobble = Math.sin(this.now * 20) * 3
    g.strokeStyle = '#c89b5a'
    g.lineWidth = 16
    g.beginPath()
    g.moveTo(40, groundY + wobble)
    g.lineTo(1880, groundY - wobble)
    g.stroke()
    g.strokeStyle = 'rgba(120,80,30,0.5)'
    g.lineWidth = 3
    for (let x = 40; x < 1880; x += 24) {
      g.beginPath()
      g.moveTo(x, groundY - 7)
      g.lineTo(x + 12, groundY + 7)
      g.stroke()
    }
    // 中點紅布
    g.fillStyle = '#ff3b3b'
    g.beginPath()
    g.moveTo(mid, groundY)
    g.lineTo(mid - 26, groundY + 70)
    g.lineTo(mid + 26, groundY + 70)
    g.closePath()
    g.fill()
    g.strokeStyle = '#fff'
    g.lineWidth = 4
    g.stroke()

    // 兩隊隊員：沿著繩子排開
    const offset = -this.shown * PX_PER_M
    this.teamList.forEach((t, i) => {
      const dir = i === 0 ? -1 : 1
      const rate = this.logic.rate(t.id, this.ctx.now())
      t.members.forEach((id, k) => {
        const p = this.ctx.player(id)
        if (!p) return
        // 隊員跟著繩子中點移動，最遠的人不超出畫面
        const x = draw.clamp(cx + offset + dir * (110 + k * 80), 50, 1870)
        const shook = this.now - (this.shookAt.get(id) ?? -9) < 0.15
        const lean = dir * (shook ? 14 : 6)
        draw.avatar(g, p, x + lean, groundY - 60, 40)
        draw.text(g, p.name, x, groundY - 125, 24, '#173b17', 'center', 800, 76)
        draw.text(g, `${(this.logic.power.get(id) ?? 0).toFixed(0)}`, x, groundY + 40, 22, '#fff')
      })
      // 隊伍資訊卡
      const bx = i === 0 ? 60 : 1460
      draw.roundRect(g, bx, 110, 400, 150, 24, t.color, '#fff', 5)
      draw.text(g, `${t.name}（${t.members.length} 人）`, bx + 200, 155, 36, '#fff')
      draw.text(g, `拉力 ${rate.toFixed(1)} / 秒`, bx + 200, 215, 30, '#fff')
      // 拉力條
      const w = Math.min(1, rate / 20)
      draw.roundRect(g, bx, 275, 400, 26, 13, 'rgba(0,0,0,0.25)')
      if (w > 0) draw.roundRect(g, i === 0 ? bx : bx + 400 - 400 * w, 275, Math.max(26, 400 * w), 26, 13, t.color)
    })

    const lead = this.logic.position
    const leadTeam = Math.abs(lead) < 0.05 ? null : lead > 0 ? this.teamList[0] : this.teamList[1]
    draw.text(g, leadTeam ? `${leadTeam.name}領先 ${Math.abs(lead).toFixed(1)} m` : '僵持中！', 960, 360, 44, leadTeam?.color ?? '#174a1a')

    if (this.logic.isOver(this.now)) {
      const w = this.logic.winner()
      const team = this.teamList.find((t) => t.id === w)
      draw.roundRect(g, 610, 440, 700, 160, 30, 'rgba(0,0,0,0.55)')
      draw.text(g, team ? `${team.name} 獲勝！` : '平手！', 960, 520, 64, team?.color ?? '#fff')
    }
  }

  pause() {}
  resume() {}
  onPlayerDisconnected(playerId: string) {
    // 搖晃是一次性輸入；斷線的人最近的拉力歸零
    this.logic.dropRecent(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), teams: teams.teamMap(this.teamList), details: this.logic.details() }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '084-team-tug',
  thumbnail: '🪢',
  instructions: [
    '自動分成兩隊拔河，全隊一起用力搖手機',
    '每秒的搖晃力量總和決定繩子往哪邊跑（人少的隊伍有補正）',
    `把繩子中點拉過己方標線就贏；時間到則看繩子偏向哪一隊`,
  ],
  controller: { type: 'shake' },
  scoring: { unit: '力' },
  create: (ctx) => new TeamTug(ctx),
})
