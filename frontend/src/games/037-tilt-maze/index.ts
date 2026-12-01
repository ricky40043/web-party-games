import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BALL_R, E, FALL_TIME, GOAL_R, HOLE_R, makeMaze, N, S, TiltMazeLogic, Wb } from './logic'

class TiltMaze implements MiniGame {
  private logic!: TiltMazeLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private pending = new Map<string, string>() // 要送到手機的提示（每人 ≥0.3 秒一次）
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TiltMazeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeMaze(this.ctx.random),
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '傾斜手機，把彈珠滾到 🏁！小心黑洞', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tilt' && input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.tilt(input.playerId, d.x, d.y)
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started) {
      const ev = this.logic.step(dt, now)
      ev.fell.forEach((id) => {
        this.ctx.audio.fail()
        this.pending.set(id, '😱 掉進洞了！回到起點')
      })
      ev.finished.forEach((id) => {
        this.ctx.audio.success()
        this.pending.set(id, `🏁 抵達終點！${now.toFixed(2)} 秒`)
      })
      this.pending.forEach((prompt, id) => {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
        this.pending.delete(id)
        this.lastSent.set(id, now)
        const done = this.logic.marbles.get(id)?.finishedAt != null
        this.ctx.sendToPlayers({ prompt, locked: done, score: `距終點 ${this.logic.distance(id)} 格` }, [id])
      })
      if (this.logic.isOver(now)) this.ctx.end()
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#ffd36e', '#ff8a5c')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const maze = this.logic.maze
    const cells = draw.grid(this.ctx.players.length, 90, 1060, 30, 1890)
    this.ctx.players.forEach((pl, i) => {
      const box = cells[i]
      const m = this.logic.marbles.get(pl.id)!
      const header = Math.min(56, box.h * 0.13)
      const pad = 12
      const cs = Math.min((box.w - pad * 2) / maze.cols, (box.h - header - pad * 2) / maze.rows)
      const mw = cs * maze.cols
      const mh = cs * maze.rows
      const ox = box.cx - mw / 2
      const oy = box.y + header + pad + (box.h - header - pad * 2 - mh) / 2
      // 外框與名字
      draw.roundRect(g, box.x + 6, box.y + 4, box.w - 12, box.h - 8, 22, 'rgba(255,255,255,0.25)', pl.hex, 5)
      draw.avatar(g, pl, box.x + 20 + header * 0.4, box.y + 6 + header / 2, header * 0.38)
      draw.text(g, pl.name, box.x + 30 + header * 0.8, box.y + 6 + header / 2, header * 0.5, '#3a1c00', 'left')
      const status = m.finishedAt !== null ? `🏁 ${m.finishedAt.toFixed(1)}s` : `剩 ${this.logic.distance(pl.id)} 格`
      draw.text(g, status, box.x + box.w - 22, box.y + 6 + header / 2, header * 0.45, '#3a1c00', 'right')
      // 木頭底板
      draw.roundRect(g, ox - 6, oy - 6, mw + 12, mh + 12, 10, '#c98b4f')
      g.fillStyle = '#f3d29b'
      g.fillRect(ox, oy, mw, mh)
      // 起點、終點
      g.fillStyle = 'rgba(76,201,240,0.45)'
      g.fillRect(ox + maze.start.x * cs, oy + maze.start.y * cs, cs, cs)
      g.fillStyle = 'rgba(61,220,132,0.55)'
      g.fillRect(ox + maze.goal.x * cs, oy + maze.goal.y * cs, cs, cs)
      g.beginPath()
      g.arc(ox + (maze.goal.x + 0.5) * cs, oy + (maze.goal.y + 0.5) * cs, GOAL_R * cs, 0, Math.PI * 2)
      g.fillStyle = '#1d7a45'
      g.fill()
      draw.text(g, '🏁', ox + (maze.goal.x + 0.5) * cs, oy + (maze.goal.y + 0.5) * cs, cs * 0.45)
      // 洞
      for (const h of maze.holes) {
        const grad = g.createRadialGradient(ox + h.x * cs, oy + h.y * cs, 0, ox + h.x * cs, oy + h.y * cs, HOLE_R * cs * 1.15)
        grad.addColorStop(0, '#000')
        grad.addColorStop(0.75, '#2b1a0a')
        grad.addColorStop(1, 'rgba(43,26,10,0)')
        g.fillStyle = grad
        g.beginPath()
        g.arc(ox + h.x * cs, oy + h.y * cs, HOLE_R * cs * 1.15, 0, Math.PI * 2)
        g.fill()
      }
      // 牆
      g.strokeStyle = '#6b3d14'
      g.lineCap = 'round'
      g.lineWidth = Math.max(3, cs * 0.1)
      g.beginPath()
      for (let y = 0; y < maze.rows; y++)
        for (let x = 0; x < maze.cols; x++) {
          const w = maze.walls[y * maze.cols + x]
          const x0 = ox + x * cs
          const y0 = oy + y * cs
          if (w & N) {
            g.moveTo(x0, y0)
            g.lineTo(x0 + cs, y0)
          }
          if (w & Wb) {
            g.moveTo(x0, y0)
            g.lineTo(x0, y0 + cs)
          }
          if (y === maze.rows - 1 && w & S) {
            g.moveTo(x0, y0 + cs)
            g.lineTo(x0 + cs, y0 + cs)
          }
          if (x === maze.cols - 1 && w & E) {
            g.moveTo(x0 + cs, y0)
            g.lineTo(x0 + cs, y0 + cs)
          }
        }
      g.stroke()
      // 彈珠
      let bx = m.x
      let by = m.y
      let scale = 1
      if (m.fallingUntil !== null) {
        const k = Math.max(0, Math.min(1, 1 - (m.fallingUntil - this.now) / FALL_TIME))
        bx = m.fallX
        by = m.fallY
        scale = 1 - k * 0.8
      }
      const r = BALL_R * cs * scale
      g.beginPath()
      g.arc(ox + bx * cs + 3, oy + by * cs + 4, r, 0, Math.PI * 2)
      g.fillStyle = 'rgba(0,0,0,0.25)'
      g.fill()
      const grad = g.createRadialGradient(ox + bx * cs - r * 0.35, oy + by * cs - r * 0.35, r * 0.1, ox + bx * cs, oy + by * cs, r)
      grad.addColorStop(0, '#ffffff')
      grad.addColorStop(0.35, pl.hex)
      grad.addColorStop(1, '#222')
      g.fillStyle = grad
      g.beginPath()
      g.arc(ox + bx * cs, oy + by * cs, r, 0, Math.PI * 2)
      g.fill()
      // 傾斜方向小箭頭
      if (m.finishedAt === null && (m.tx || m.ty)) {
        const ax = box.x + box.w - 40
        const ay = box.y + box.h - 40
        g.strokeStyle = 'rgba(60,30,0,0.7)'
        g.lineWidth = 5
        g.beginPath()
        g.moveTo(ax, ay)
        g.lineTo(ax + m.tx * 24, ay - m.ty * 24)
        g.stroke()
      }
      if (m.finishedAt !== null) {
        draw.roundRect(g, box.cx - 120, box.cy - 36, 240, 72, 36, 'rgba(255,255,255,0.9)')
        draw.text(g, '🏁 抵達！', box.cx, box.cy, 40, '#1d7a45')
      }
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected(playerId: string) {
    this.logic.release(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '037-tilt-maze',
  thumbnail: '🌀',
  instructions: ['傾斜手機（或推搖桿），讓彈珠在迷宮裡滾動', '路上有黑洞，掉進去就回到起點', '最先滾到 🏁 的人獲勝；時間到比誰離終點最近'],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new TiltMaze(ctx),
})
