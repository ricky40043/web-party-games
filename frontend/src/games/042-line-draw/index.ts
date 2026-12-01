import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { DRAW_TIME, LineDrawLogic, REVEAL_TIME, ROUNDS, type Pt, type ShapeDef } from './logic'

/** 手機觸控板大約的寬高比（直式），主畫面用這個比例畫玩家的筆跡 */
const PAD_ASPECT = 0.6
const GRID_LEFT = 580

function strokePath(g: CanvasRenderingContext2D, pts: Pt[], x: number, y: number, w: number, h: number) {
  g.beginPath()
  pts.forEach((p, i) => (i ? g.lineTo(x + p.x * w, y + p.y * h) : g.moveTo(x + p.x * w, y + p.y * h)))
}

function shapePath(g: CanvasRenderingContext2D, s: ShapeDef, x: number, y: number, size: number) {
  strokePath(g, s.points, x, y, size, size)
  if (s.closed) g.closePath()
}

class LineDraw implements MiniGame {
  private logic!: LineDrawLogic
  private c!: Canvas2D
  private now = 0
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private flash = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new LineDrawLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.logic.phaseStart = this.now
    this.announce()
  }

  private announce() {
    const s = this.logic.shape
    this.ctx.sendToPlayers({
      prompt: `第 ${this.logic.round + 1} / ${ROUNDS} 題：一筆畫出「${s.name}」${s.emoji}`,
      locked: false,
      score: '手指按下到放開為一筆，可重畫',
    })
    this.ctx.audio.whoosh()
  }

  /** 手機個人狀態：同一人 300ms 內最多一次，太快的先排隊 */
  private sendTo(id: string, state: ControllerState) {
    const last = this.lastSent.get(id) ?? -9
    if (this.now - last >= 0.3) {
      this.lastSent.set(id, this.now)
      this.pending.delete(id)
      this.ctx.sendToPlayers(state, [id])
    } else {
      this.pending.set(id, { ...this.pending.get(id), ...state })
    }
  }

  private scored(id: string, score: number | null) {
    if (score === null) return
    this.flash.set(id, this.now)
    this.ctx.audio.beep(400 + score * 6, 0.12, 'triangle', 0.2)
    this.sendTo(id, { score: `這一筆 ${score} 分（可再畫一次）` })
  }

  onPlayerInput(input: PlayerInput) {
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const y = Number(d.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const p = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
    if (input.inputType === 'tap') {
      this.logic.penDown(input.playerId, p, this.now)
    } else if (input.inputType === 'drag') {
      this.scored(input.playerId, this.logic.penMove(input.playerId, p, Number(d.down) === 1, this.now))
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const before = new Map([...this.logic.drawers].map(([id, d]) => [id, d.roundScore]))
    const { ev, stale } = this.logic.advance(now)
    if (ev !== 'reveal' && ev !== 'over') stale.forEach((id) => this.scored(id, this.logic.drawers.get(id)!.roundScore))
    if (ev === 'reveal' || ev === 'over') {
      this.pending.clear()
      this.ctx.audio.tick()
      this.logic.drawers.forEach((d, id) => {
        const s = d.history[d.history.length - 1] ?? 0
        if (before.get(id) !== d.roundScore) this.flash.set(id, now)
        this.lastSent.set(id, now)
        this.ctx.sendToPlayers(
          {
            prompt: ev === 'over' ? '結束！看大螢幕' : `本題 ${s} 分，準備下一題…`,
            locked: true,
            score: `總分 ${d.total}`,
          },
          [id],
        )
      })
      if (ev === 'over') this.ctx.end()
    } else if (ev === 'next') {
      this.flash.clear()
      this.pending.clear()
      this.announce()
    }
    this.pending.forEach((state, id) => {
      if (now - (this.lastSent.get(id) ?? -9) >= 0.3) {
        this.pending.delete(id)
        this.lastSent.set(id, now)
        this.ctx.sendToPlayers(state, [id])
      }
    })
    this.render()
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    draw.clear(g, '#fff4d6', '#ffd0e4')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `第 ${Math.min(L.round + 1, ROUNDS)} / ${ROUNDS} 題`, 50, 47, 40, '#5a2d82', 'left')
    const left = L.phase === 'draw' ? DRAW_TIME - (this.now - L.phaseStart) : REVEAL_TIME - (this.now - L.phaseStart)
    draw.text(
      g,
      L.phase === 'draw' ? `本題剩 ${Math.max(0, Math.ceil(left))} 秒` : L.phase === 'reveal' ? '計分！' : '結束',
      1870,
      47,
      40,
      L.phase === 'draw' && left < 3 ? '#e03131' : '#5a2d82',
      'right',
    )

    // 左側：目標圖形
    const s = L.shape
    draw.roundRect(g, 30, 100, 520, 950, 32, '#ffffff', '#5a2d82', 6)
    draw.text(g, '請一筆畫出', 290, 160, 40, '#5a2d82')
    draw.text(g, `${s.emoji} ${s.name}`, 290, 230, 64, '#d6336c')
    const size = 400
    const tx = 90
    const ty = 320
    g.save()
    g.lineJoin = 'round'
    g.lineCap = 'round'
    g.setLineDash([])
    shapePath(g, s, tx, ty, size)
    g.strokeStyle = '#ffb703'
    g.lineWidth = 22
    g.stroke()
    shapePath(g, s, tx, ty, size)
    g.strokeStyle = '#5a2d82'
    g.lineWidth = 8
    g.stroke()
    // 起點提示（開放圖形才有意義）
    if (!s.closed) {
      g.fillStyle = '#2f9e44'
      g.beginPath()
      g.arc(tx + s.points[0].x * size, ty + s.points[0].y * size, 14, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
    draw.text(g, '手指按下到放開＝一筆', 290, 790, 30, '#5a2d82', 'center', 700)
    draw.text(g, '畫錯可以重畫', 290, 835, 30, '#5a2d82', 'center', 700)
    draw.text(g, '以最後一筆計分', 290, 880, 30, '#5a2d82', 'center', 700)
    draw.text(g, '越像越高分（0～100）', 290, 950, 30, '#d6336c', 'center', 700)

    // 右側：每人的畫布
    const cells = draw.grid(this.ctx.players.length, 100, 1050, GRID_LEFT, 1890)
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const d = L.drawers.get(p.id)!
      const pad = 10
      const head = Math.min(56, cell.h * 0.12)
      draw.roundRect(g, cell.x + pad, cell.y + pad, cell.w - pad * 2, cell.h - pad * 2, 24, 'rgba(255,255,255,0.75)', p.hex, 5)
      const r = head * 0.42
      draw.avatar(g, p, cell.x + pad + 14 + r, cell.y + pad + 8 + r, r)
      draw.text(g, p.name, cell.x + pad + 24 + r * 2, cell.y + pad + 8 + r, Math.min(30, head * 0.55), '#3b2a7a', 'left')
      draw.text(g, `總 ${d.total}`, cell.x + cell.w - pad - 16, cell.y + pad + 8 + r, Math.min(28, head * 0.5), '#3b2a7a', 'right')

      // 畫布：直式比例
      const areaTop = cell.y + pad + head + 10
      const areaH = cell.y + cell.h - pad - 14 - areaTop
      const areaW = cell.w - pad * 2 - 20
      let h = areaH
      let w = h * PAD_ASPECT
      if (w > areaW) {
        w = areaW
        h = w / PAD_ASPECT
      }
      const x = cell.cx - w / 2
      const y = areaTop + (areaH - h) / 2
      draw.roundRect(g, x, y, w, h, 16, '#fffdf5', 'rgba(90,45,130,0.25)', 2)
      // 淡淡的目標輪廓當參考
      g.save()
      g.globalAlpha = 0.12
      shapePath(g, s, x + w * 0.1, y + (h - w * 0.8) / 2, w * 0.8)
      g.strokeStyle = '#5a2d82'
      g.lineWidth = 6
      g.stroke()
      g.restore()

      g.save()
      g.lineJoin = 'round'
      g.lineCap = 'round'
      const lw = Math.max(4, Math.min(10, w / 40))
      if (d.last) {
        g.globalAlpha = d.current ? 0.25 : 1
        strokePath(g, d.last, x, y, w, h)
        g.strokeStyle = p.hex
        g.lineWidth = lw
        g.stroke()
      }
      if (d.current && d.current.length) {
        g.globalAlpha = 1
        strokePath(g, d.current, x, y, w, h)
        g.strokeStyle = p.hex
        g.lineWidth = lw
        g.stroke()
        const tip = d.current[d.current.length - 1]
        g.beginPath()
        g.arc(x + tip.x * w, y + tip.y * h, lw * 1.2, 0, Math.PI * 2)
        g.fillStyle = '#3b2a7a'
        g.fill()
      }
      g.restore()

      // 分數
      if (d.roundScore !== null && !d.current) {
        const since = this.now - (this.flash.get(p.id) ?? -9)
        const pop = since < 0.3 ? 1 + (0.3 - since) * 1.5 : 1
        const sc = d.roundScore
        const color = sc >= 80 ? '#2f9e44' : sc >= 50 ? '#f08c00' : '#e03131'
        draw.text(g, `${sc}`, cell.x + cell.w - pad - 20, cell.y + cell.h - pad - Math.min(50, cell.h * 0.09), Math.min(72, cell.h * 0.14) * pop, color, 'right', 900)
      } else if (L.phase === 'draw' && !d.current && !d.last) {
        draw.text(g, '等待下筆…', cell.cx, y + h / 2, Math.min(30, w / 7), 'rgba(59,42,122,0.45)')
      }
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    // 斷線＝放開手指，畫到一半的那筆照樣評分
    this.logic.release(playerId)
  }

  getResult() {
    if (!this.logic.isOver()) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '042-line-draw',
  thumbnail: '✍️',
  instructions: [
    '大螢幕出現一個圖形，用手指在手機上一筆畫出來',
    `手指按下到放開算一筆，每題 ${DRAW_TIME} 秒，可以重畫，以最後一筆為準`,
    `越像越高分（0～100），${ROUNDS} 題總分最高的人獲勝`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new LineDraw(ctx),
})
