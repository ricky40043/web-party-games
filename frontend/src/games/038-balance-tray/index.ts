import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BalanceTrayLogic, CUP_EVERY, CUP_R, makeDrops, makeGusts, MAX_ANGLE, TRAY_R } from './logic'

const CUP_COLORS = ['#ff5ca8', '#4cc9f0', '#3ddc84', '#ffc12e', '#b47cff', '#ff8a3d', '#ff4d4d', '#2ec4b6']

class BalanceTray implements MiniGame {
  private logic!: BalanceTrayLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private prompts = new Map<string, string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BalanceTrayLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeGusts(this.ctx.random, this.ctx.duration),
      makeDrops(this.ctx.random, this.ctx.duration),
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '傾斜手機穩住托盤，別讓杯子滑出去！', locked: false, score: '1 杯' })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tilt' && input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.tilt(input.playerId, d.x, d.y)
  }

  update(dt: number, now: number) {
    const prev = this.now
    this.now = now
    if (this.started) {
      const ev = this.logic.step(dt, now)
      ev.dropped.forEach((id) => {
        this.ctx.audio.hit()
        this.prompts.set(id, '💥 杯子掉了！')
      })
      ev.added.forEach((id) => this.prompts.set(id, '☕ 又來一杯！'))
      ev.out.forEach((id) => {
        this.ctx.audio.fail()
        this.prompts.set(id, '😵 杯子全掉光，出局了')
      })
      if (this.logic.gustAt(now).active && !this.logic.gustAt(prev).active) this.ctx.audio.whoosh()
      this.ctx.players.forEach(({ id }) => {
        const last = this.lastSent.get(id) ?? -9
        const prompt = this.prompts.get(id)
        if (now - last < (prompt ? 0.3 : 1)) return
        this.lastSent.set(id, now)
        this.prompts.delete(id)
        const t = this.logic.trays.get(id)!
        const st: Record<string, unknown> = { score: `${t.cups.length} 杯・${t.score.toFixed(0)} 分` }
        if (prompt) st.prompt = prompt
        if (t.outAt !== null) st.locked = true
        this.ctx.sendToPlayers(st, [id])
      })
      if (this.logic.isOver(now)) this.ctx.end()
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#8fe3ff', '#ffe3a3')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const gust = this.logic.gustAt(this.now)
    const nextCup = Math.ceil((this.now + 1e-6) / CUP_EVERY) * CUP_EVERY
    draw.text(g, nextCup < this.ctx.duration ? `下一杯 ${Math.max(0, nextCup - this.now).toFixed(0)} 秒` : '最後衝刺！', 1600, 46, 30, '#3a2a00')
    if (gust.active) {
      const ang = Math.atan2(gust.ay, gust.ax)
      draw.roundRect(g, 120, 22, 380, 50, 25, 'rgba(255,255,255,0.8)')
      draw.text(g, '🌬️ 陣風來了！', 270, 47, 30, '#1b4f8a')
      g.save()
      g.translate(450, 47)
      g.rotate(ang)
      g.fillStyle = '#1b4f8a'
      g.beginPath()
      g.moveTo(18, 0)
      g.lineTo(-12, -12)
      g.lineTo(-12, 12)
      g.fill()
      g.restore()
    }
    const cells = draw.grid(this.ctx.players.length, 90, 1060, 30, 1890)
    this.ctx.players.forEach((pl, i) => {
      const box = cells[i]
      const t = this.logic.trays.get(pl.id)!
      const header = Math.min(56, box.h * 0.14)
      draw.roundRect(g, box.x + 6, box.y + 4, box.w - 12, box.h - 8, 22, 'rgba(255,255,255,0.35)', pl.hex, 5)
      draw.avatar(g, pl, box.x + 20 + header * 0.4, box.y + 6 + header / 2, header * 0.38)
      draw.text(g, pl.name, box.x + 30 + header * 0.8, box.y + 6 + header / 2, header * 0.5, '#3a2a00', 'left')
      draw.text(g, `${t.score.toFixed(0)} 分`, box.x + box.w - 22, box.y + 6 + header / 2, header * 0.5, '#3a2a00', 'right')
      const R = Math.min(box.w * 0.4, (box.h - header - 30) * 0.45)
      const cx = box.cx
      const cy = box.y + header + (box.h - header) / 2
      const sx = Math.sin(t.angX) / Math.sin(MAX_ANGLE)
      const sy = Math.sin(t.angY) / Math.sin(MAX_ANGLE)
      // 影子（往低的一邊偏）
      g.beginPath()
      g.ellipse(cx + sx * R * 0.08 + 6, cy - sy * R * 0.08 + 12, R, R, 0, 0, Math.PI * 2)
      g.fillStyle = 'rgba(0,0,0,0.18)'
      g.fill()
      // 托盤：高的一邊亮、低的一邊暗
      const lx = cx - sx * R * 0.7
      const ly = cy + sy * R * 0.7
      const grad = g.createRadialGradient(lx, ly, R * 0.1, cx, cy, R * 1.2)
      grad.addColorStop(0, '#f4f7fb')
      grad.addColorStop(1, '#9aa8b8')
      g.beginPath()
      g.arc(cx, cy, R, 0, Math.PI * 2)
      g.fillStyle = grad
      g.fill()
      g.lineWidth = Math.max(4, R * 0.06)
      g.strokeStyle = '#6c7a8c'
      g.stroke()
      g.beginPath()
      g.arc(cx, cy, R * 0.82, 0, Math.PI * 2)
      g.lineWidth = 2
      g.strokeStyle = 'rgba(108,122,140,0.45)'
      g.stroke()
      // 傾斜箭頭（往低處）
      if (Math.hypot(sx, sy) > 0.08) {
        g.strokeStyle = 'rgba(255,92,168,0.8)'
        g.lineWidth = 6
        g.beginPath()
        g.moveTo(cx, cy)
        g.lineTo(cx + sx * R * 0.35, cy - sy * R * 0.35)
        g.stroke()
      }
      // 杯子
      const cupPx = CUP_R * R
      t.cups.forEach((c, k) => this.cup(g, cx + (c.x / TRAY_R) * R, cy + (c.y / TRAY_R) * R, cupPx, CUP_COLORS[k % CUP_COLORS.length], 1))
      // 掉落中的杯子：往外飛、縮小、淡出
      t.fallen.forEach((f, k) => {
        const age = this.now - f.at
        if (age > 0.7) return
        const x = cx + ((f.x + f.vx * age) / TRAY_R) * R
        const y = cy + ((f.y + f.vy * age) / TRAY_R) * R + age * age * 400
        this.cup(g, x, y, cupPx * (1 - age), CUP_COLORS[(t.cups.length + k) % CUP_COLORS.length], 1 - age / 0.7)
      })
      if (t.outAt !== null) {
        draw.roundRect(g, box.x + 6, box.y + 4, box.w - 12, box.h - 8, 22, 'rgba(40,30,60,0.45)')
        draw.text(g, '😵 出局', box.cx, cy, Math.min(56, R * 0.4), '#fff')
      } else {
        draw.text(g, `☕×${t.cups.length}`, box.x + 26, box.y + box.h - 30, Math.min(34, header * 0.6), '#3a2a00', 'left')
      }
    })
  }

  private cup(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
    if (r <= 0 || alpha <= 0) return
    g.globalAlpha = alpha
    g.beginPath()
    g.arc(x + 3, y + 4, r, 0, Math.PI * 2)
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.fill()
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = color
    g.fill()
    g.lineWidth = Math.max(2, r * 0.18)
    g.strokeStyle = '#fff'
    g.stroke()
    g.beginPath()
    g.arc(x, y, r * 0.6, 0, Math.PI * 2)
    g.fillStyle = '#6b3d14'
    g.fill()
    g.globalAlpha = 1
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
  gameId: '038-balance-tray',
  thumbnail: '🍽️',
  instructions: ['傾斜手機（或推搖桿）控制托盤角度，杯子會往低的一邊滑', `每 ${CUP_EVERY} 秒多一個杯子，還會有陣風亂吹`, '每秒得到「托盤上杯數」的分數，杯子全掉光就出局'],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new BalanceTray(ctx),
})
