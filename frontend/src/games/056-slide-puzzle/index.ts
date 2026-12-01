import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { cellLabel, COLS, N, ROWS, SlideLogic } from './logic'
import { drawBalloonScene } from './picture'

const PIC = 600
const SLIDE_ANIM = 0.12

class SlidePuzzle implements MiniGame {
  private logic!: SlideLogic
  private c!: Canvas2D
  private pic!: HTMLCanvasElement
  private now = 0
  private ended = false
  private slide = new Map<string, { tile: number; from: number; to: number; at: number }>()
  private miss = new Map<string, { cell: number; at: number }>()
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SlideLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
    this.pic = document.createElement('canvas')
    this.pic.width = PIC
    this.pic.height = PIC
    drawBalloonScene(this.pic.getContext('2d')!, PIC, this.ctx.random)
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '點貼著空格的方塊，它就會滑過去', locked: false, rows: ROWS, cols: COLS })
    this.ctx.audio.whoosh()
  }

  /** 同一人 ≥300ms 送一次；太快的先存起來，在 update 補送最新的 */
  private send(id: string, state: ControllerState, force = false) {
    const last = this.lastSent.get(id) ?? -9
    if (!force && this.now - last < 0.3) {
      this.pending.set(id, { ...(this.pending.get(id) ?? {}), ...state })
      return
    }
    this.pending.delete(id)
    this.lastSent.set(id, this.now)
    this.ctx.sendToPlayers(state, [id])
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tap') return
    const id = input.playerId
    const res = this.logic.tap(id, Number(input.inputData?.cell), this.ctx.inputTime(input), this.now)
    if (res.result === 'ignored') return
    if (res.result === 'invalid') {
      this.ctx.audio.beep(180, 0.08, 'square', 0.1)
      this.miss.set(id, { cell: res.cell, at: this.now })
      this.send(id, { prompt: `${cellLabel(res.cell)} 沒有貼著空格` })
      return
    }
    this.slide.set(id, { tile: res.tile, from: res.from, to: res.to, at: this.now })
    const s = this.logic.solvers.get(id)!
    if (res.result === 'finish') {
      this.ctx.audio.success()
      this.send(id, { prompt: `🎉 完成！第 ${res.rank} 名`, score: `${s.moves} 步`, locked: true }, true)
      return
    }
    this.ctx.audio.beep(440 + res.tile * 30, 0.04, 'triangle', 0.12)
    this.send(id, { prompt: '點貼著空格的方塊，它就會滑過去', score: `放對 ${this.logic.correct(id)} / ${N - 1}・${s.moves} 步` })
  }

  update(_dt: number, now: number) {
    this.now = now
    this.pending.forEach((state, id) => {
      if (now - (this.lastSent.get(id) ?? -9) >= 0.3) this.send(id, state)
    })
    if (!this.ended && this.logic.isOver(now)) {
      this.ended = true
      this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
      this.ctx.end()
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#e5dbff', '#ffe8cc')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🧊 滑塊快拼', 40, 47, 40, '#5f3dc4', 'left')
    draw.roundRect(g, 1760, 6, 104, 104, 12, '#fff', '#5f3dc4', 4)
    g.drawImage(this.pic, 1764, 10, 96, 96)
    draw.text(g, '目標', 1740, 58, 26, '#5f3dc4', 'right')

    const cells = draw.grid(this.ctx.players.length, 120, 1060)
    this.ctx.players.forEach((p, i) => this.renderBoard(p.id, i, cells[i]))
  }

  private renderBoard(id: string, i: number, r: { x: number; y: number; w: number; h: number; cx: number }) {
    const { g } = this.c
    const p = this.ctx.players[i]
    const s = this.logic.solvers.get(id)!
    const rank = this.logic.rank(id)
    const head = 56
    const size = Math.min(r.w - 40, r.h - head - 24)
    const bx = r.cx - size / 2
    const by = r.y + head + 8
    draw.roundRect(g, r.x + 8, r.y + 4, r.w - 16, r.h - 8, 22, 'rgba(255,255,255,0.75)', p.hex, 5)
    const ar = 22
    draw.avatar(g, p, r.x + 30 + ar, r.y + 4 + head / 2, ar)
    draw.text(g, p.name, r.x + 40 + ar * 2, r.y + 4 + head / 2, Math.min(30, r.w * 0.06), '#2a1d5c', 'left')
    draw.text(
      g,
      rank !== null ? `🏆 第 ${rank} 名` : `${this.logic.correct(id)}/${N - 1}・${s.moves} 步`,
      r.x + r.w - 24,
      r.y + 4 + head / 2,
      Math.min(28, r.w * 0.055),
      rank !== null ? '#d6336c' : '#3b2a7a',
      'right',
    )

    const cs = size / COLS
    const src = PIC / COLS
    // 空格底
    draw.roundRect(g, bx, by, size, size, 10, '#2a1d5c')
    const sl = this.slide.get(id)
    const t = sl ? (this.now - sl.at) / SLIDE_ANIM : 1
    for (let pos = 0; pos < N; pos++) {
      const tile = s.board[pos]
      if (tile === 0 && rank === null) continue
      // 完成後空格補上最後一塊圖（編號 9 的位置）
      const pieceIndex = tile === 0 ? N - 1 : tile - 1
      let x = bx + (pos % COLS) * cs
      let y = by + Math.floor(pos / COLS) * cs
      if (sl && t < 1 && tile === sl.tile && pos === sl.to) {
        const fx = bx + (sl.from % COLS) * cs
        const fy = by + Math.floor(sl.from / COLS) * cs
        const e = 1 - Math.pow(1 - t, 2)
        x = fx + (x - fx) * e
        y = fy + (y - fy) * e
      }
      g.drawImage(this.pic, (pieceIndex % COLS) * src, Math.floor(pieceIndex / COLS) * src, src, src, x + 3, y + 3, cs - 6, cs - 6)
      if (rank === null) {
        g.strokeStyle = 'rgba(255,255,255,0.85)'
        g.lineWidth = 3
        g.strokeRect(x + 3, y + 3, cs - 6, cs - 6)
        const br = Math.max(14, cs * 0.13)
        g.beginPath()
        g.arc(x + 6 + br, y + 6 + br, br, 0, Math.PI * 2)
        g.fillStyle = tile === pos + 1 ? '#2f9e44' : 'rgba(42,29,92,0.85)'
        g.fill()
        draw.text(g, `${tile}`, x + 6 + br, y + 6 + br, br * 1.3, '#fff')
      }
    }
    // 座標（在格子右下角，讓手機上的 A1… 對得起來）
    if (rank === null) {
      for (let pos = 0; pos < N; pos++) {
        const x = bx + (pos % COLS) * cs
        const y = by + Math.floor(pos / COLS) * cs
        draw.text(g, cellLabel(pos), x + cs - 10, y + cs - 16, Math.max(13, cs * 0.1), s.board[pos] === 0 ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.95)', 'right')
      }
    }
    const ms = this.miss.get(id)
    if (ms && this.now - ms.at < 0.35 && rank === null) {
      const x = bx + (ms.cell % COLS) * cs
      const y = by + Math.floor(ms.cell / COLS) * cs
      draw.roundRect(g, x + 3, y + 3, cs - 6, cs - 6, 6, 'rgba(255,77,77,0.35)', '#ff4d4d', 6)
    }
    g.strokeStyle = rank !== null ? '#ffc12e' : 'rgba(42,29,92,0.6)'
    g.lineWidth = rank !== null ? 8 : 4
    g.strokeRect(bx, by, size, size)
    if (rank !== null) {
      draw.roundRect(g, r.cx - 140, by + size / 2 - 40, 280, 80, 40, 'rgba(255,255,255,0.9)', '#ffc12e', 5)
      draw.text(g, `完成！${s.finishedAt!.toFixed(1)} 秒`, r.cx, by + size / 2, 34, '#d6336c')
    }
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    // 點選類遊戲沒有連續狀態；離線的人不擋「全員完成」提前結束
    this.logic.connected.delete(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    const done = this.logic.rank(playerId) !== null
    this.send(playerId, { prompt: done ? '已經完成了，等其他人…' : '點貼著空格的方塊，它就會滑過去', locked: done, rows: ROWS, cols: COLS }, true)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '056-slide-puzzle',
  thumbnail: '🧊',
  instructions: [
    '大螢幕上每人一份 3×3 滑塊拼圖，有一格是空的（右上角是完成圖）',
    '在手機點「貼著空格」的那一格，方塊就滑進空格；不相鄰的點了沒用',
    '把 1～8 排好最快的人獲勝；時間到比放對的塊數，同樣多時步數少的贏',
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '分' },
  create: (ctx) => new SlidePuzzle(ctx),
})
