import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BALL_R, CH, CUP_R, CW, HOLE_LIMIT, HOLES, makeCourses, SEC_PER_STROKE, TiltGolfLogic, TIMEOUT_PENALTY } from './logic'

class TiltGolf implements MiniGame {
  private logic!: TiltGolfLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private prompts = new Map<string, string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TiltGolfLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeCourses(this.ctx.random),
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: `第 1 洞：傾斜手機讓球滾進 ⛳`, locked: false, score: '0 桿' })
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
      ev.sunk.forEach((id) => {
        this.ctx.audio.success()
        const g = this.logic.golfers.get(id)!
        const k = g.strokes.length - 1
        this.prompts.set(id, `⛳ 第 ${k + 1} 洞進洞！${g.seconds[k].toFixed(1)} 秒 = ${g.strokes[k]} 桿`)
      })
      ev.timeout.forEach((id) => {
        this.ctx.audio.fail()
        const g = this.logic.golfers.get(id)!
        this.prompts.set(id, `⏰ 第 ${g.strokes.length} 洞超時，罰 +${TIMEOUT_PENALTY} 桿`)
      })
      this.prompts.forEach((prompt, id) => {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
        this.prompts.delete(id)
        this.lastSent.set(id, now)
        const g = this.logic.golfers.get(id)!
        const done = g.hole >= HOLES
        const strokes = g.strokes.reduce((a, b) => a + b, 0)
        this.ctx.sendToPlayers({ prompt: done ? `${prompt}｜全部打完！` : prompt, locked: done, score: `${strokes} 桿` }, [id])
      })
      if (this.logic.isOver(now)) this.ctx.end()
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#a8e6ff', '#d8f5c0')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const cells = draw.grid(this.ctx.players.length, 90, 1060, 30, 1890)
    this.ctx.players.forEach((pl, i) => {
      const box = cells[i]
      const p = this.logic.golfers.get(pl.id)!
      const header = Math.min(56, box.h * 0.13)
      const pad = 12
      const s = Math.min((box.w - pad * 2) / CW, (box.h - header - pad * 2) / CH)
      const cw = s * CW
      const ch = s * CH
      const ox = box.cx - cw / 2
      const oy = box.y + header + pad + (box.h - header - pad * 2 - ch) / 2
      draw.roundRect(g, box.x + 6, box.y + 4, box.w - 12, box.h - 8, 22, 'rgba(255,255,255,0.35)', pl.hex, 5)
      draw.avatar(g, pl, box.x + 20 + header * 0.4, box.y + 6 + header / 2, header * 0.38)
      draw.text(g, pl.name, box.x + 30 + header * 0.8, box.y + 6 + header / 2, header * 0.5, '#123a12', 'left')
      const strokes = p.strokes.reduce((a, b) => a + b, 0)
      const done = p.hole >= HOLES
      const holeIdx = Math.min(HOLES - 1, p.restUntil !== null ? p.hole + 1 : p.hole)
      const label = done ? `完成 ${strokes} 桿` : `第 ${p.hole + 1}/${HOLES} 洞・${strokes} 桿`
      draw.text(g, label, box.x + box.w - 22, box.y + 6 + header / 2, header * 0.42, '#123a12', 'right')
      const course = this.logic.courses[done ? HOLES - 1 : p.hole]
      // 草地
      draw.roundRect(g, ox - 8, oy - 8, cw + 16, ch + 16, 12, '#8a5a2b')
      g.fillStyle = '#4fbf55'
      g.fillRect(ox, oy, cw, ch)
      g.fillStyle = 'rgba(255,255,255,0.06)'
      for (let x = 0; x < CW; x += 2) g.fillRect(ox + x * s, oy, s, ch)
      // 坡道：淺色區塊＋箭頭
      for (const sl of course.slopes) {
        g.fillStyle = 'rgba(255,230,120,0.35)'
        g.fillRect(ox + sl.x * s, oy + sl.y * s, sl.w * s, sl.h * s)
        const ang = Math.atan2(sl.ay, sl.ax)
        const phase = (this.now * 0.8) % 1
        for (let ax = 0.7; ax < sl.w; ax += 1.3)
          for (let ay = 0.7; ay < sl.h; ay += 1.3) {
            g.save()
            g.translate(ox + (sl.x + ax) * s + Math.cos(ang) * phase * s * 0.3, oy + (sl.y + ay) * s + Math.sin(ang) * phase * s * 0.3)
            g.rotate(ang)
            g.strokeStyle = 'rgba(160,110,0,0.55)'
            g.lineWidth = Math.max(2, s * 0.08)
            g.beginPath()
            g.moveTo(-s * 0.25, -s * 0.2)
            g.lineTo(s * 0.05, 0)
            g.lineTo(-s * 0.25, s * 0.2)
            g.stroke()
            g.restore()
          }
      }
      // 障礙：木箱
      for (const b of course.blocks) {
        draw.roundRect(g, ox + b.x * s + 3, oy + b.y * s + 5, b.w * s, b.h * s, s * 0.15, 'rgba(0,0,0,0.2)')
        draw.roundRect(g, ox + b.x * s, oy + b.y * s, b.w * s, b.h * s, s * 0.15, '#c07a3a', '#7a4a1c', Math.max(2, s * 0.08))
      }
      // 洞與旗
      const hx = ox + course.cup.x * s
      const hy = oy + course.cup.y * s
      g.beginPath()
      g.arc(hx, hy, CUP_R * s, 0, Math.PI * 2)
      g.fillStyle = '#123a12'
      g.fill()
      g.strokeStyle = '#ffffff'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(hx, hy)
      g.lineTo(hx, hy - s * 1.4)
      g.stroke()
      g.fillStyle = '#ff4d4d'
      g.beginPath()
      g.moveTo(hx, hy - s * 1.4)
      g.lineTo(hx + s * 0.8, hy - s * 1.15)
      g.lineTo(hx, hy - s * 0.9)
      g.fill()
      // 開球點
      g.fillStyle = 'rgba(255,255,255,0.5)'
      g.beginPath()
      g.arc(ox + course.start.x * s, oy + course.start.y * s, BALL_R * s * 1.4, 0, Math.PI * 2)
      g.fill()
      // 球
      if (!done && p.restUntil === null) {
        const bx = ox + p.x * s
        const by = oy + p.y * s
        const r = BALL_R * s
        g.beginPath()
        g.arc(bx + 2, by + 3, r, 0, Math.PI * 2)
        g.fillStyle = 'rgba(0,0,0,0.25)'
        g.fill()
        g.beginPath()
        g.arc(bx, by, r, 0, Math.PI * 2)
        g.fillStyle = '#ffffff'
        g.fill()
        g.lineWidth = Math.max(3, r * 0.35)
        g.strokeStyle = pl.hex
        g.stroke()
        // 剩餘時間
        const rem = this.logic.remaining(pl.id, this.now)
        const used = HOLE_LIMIT - rem
        draw.text(g, `${rem.toFixed(0)}s・${Math.max(1, Math.ceil(used / SEC_PER_STROKE))} 桿`, ox + 10, oy + 22, Math.max(18, s * 0.5), rem < 4 ? '#ffdddd' : '#ffffff', 'left')
      }
      // 進洞／超時／完成 的提示
      if (done || p.restUntil !== null) {
        const k = p.strokes.length - 1
        const msg = done
          ? `🏆 完成！${strokes} 桿`
          : p.lastEvent === 'sunk'
            ? `⛳ 進洞 ${p.strokes[k]} 桿 → 第 ${holeIdx + 1} 洞`
            : `⏰ 超時 ${p.strokes[k]} 桿 → 第 ${holeIdx + 1} 洞`
        const fs = Math.min(40, box.w * 0.05)
        draw.roundRect(g, box.cx - fs * 7, box.cy - fs * 0.9 + header / 2, fs * 14, fs * 1.8, fs * 0.9, 'rgba(255,255,255,0.92)')
        draw.text(g, msg, box.cx, box.cy + header / 2, fs, '#1d6a2a')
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
    return { scores: this.logic.scores(), lowerIsBetter: true, details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '039-tilt-golf',
  thumbnail: '⛳',
  instructions: [
    '傾斜手機（或推搖桿）讓整座球場傾斜，把球滾進 ⛳',
    `共 ${HOLES} 洞，每 ${SEC_PER_STROKE} 秒算 1 桿；每洞限時 ${HOLE_LIMIT} 秒，超時再罰 ${TIMEOUT_PENALTY} 桿`,
    '黃色箭頭區是坡道會推球，球太快會滑過洞口；總桿數最少的人獲勝',
  ],
  controller: { type: 'tilt' },
  scoring: { lowerIsBetter: true, unit: '桿' },
  create: (ctx) => new TiltGolf(ctx),
})
