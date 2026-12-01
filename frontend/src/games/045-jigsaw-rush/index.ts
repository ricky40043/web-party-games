import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { cellLabel, COLS, JigsawLogic, N, ROWS } from './logic'
import { drawScene, pickStyle } from './picture'

const PIC = 600 // 離屏圖的邊長

class JigsawRush implements MiniGame {
  private logic!: JigsawLogic
  private c!: Canvas2D
  private pic!: HTMLCanvasElement
  private now = 0
  private ended = false
  private flash = new Map<string, { at: number; a: number; b: number }>()
  // 手機狀態節流：同一人 ≥300ms 一次，太快的先存起來，在 update 補送最新的一筆
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new JigsawLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
    this.pic = document.createElement('canvas')
    this.pic.width = PIC
    this.pic.height = PIC
    drawScene(this.pic.getContext('2d')!, PIC, pickStyle(this.ctx.random))
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '點一格、再點另一格，兩塊就會交換', locked: false, rows: ROWS, cols: COLS })
    this.ctx.audio.whoosh()
  }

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
    switch (res.result) {
      case 'ignored':
        return
      case 'select':
        this.ctx.audio.beep(660, 0.05, 'triangle', 0.15)
        this.send(id, { prompt: `已選 ${cellLabel(res.cell)}，再點要交換的格子` })
        return
      case 'deselect':
        this.send(id, { prompt: '取消選取' })
        return
      case 'swap':
        this.ctx.audio.beep(520, 0.06, 'square', 0.12)
        this.flash.set(id, { at: this.now, a: res.a, b: res.b })
        this.send(id, { prompt: `交換 ${cellLabel(res.a)} ↔ ${cellLabel(res.b)}`, score: `放對 ${this.logic.correct(id)} / ${N}` })
        return
      case 'finish':
        this.ctx.audio.success()
        this.flash.set(id, { at: this.now, a: res.a, b: res.b })
        this.send(id, { prompt: `🧩 拼好了！第 ${res.rank} 名`, score: `${this.now.toFixed(1)} 秒`, locked: true }, true)
        return
    }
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
    draw.clear(g, '#fff1c9', '#ffc7e0')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🧩 拼圖快手', 40, 47, 40, '#7a2a5c', 'left')
    // 右上角參考圖
    draw.roundRect(g, 1760, 6, 104, 104, 12, '#fff', '#7a2a5c', 4)
    g.drawImage(this.pic, 1764, 10, 96, 96)
    draw.text(g, '目標', 1740, 58, 26, '#7a2a5c', 'right')

    const n = this.ctx.players.length
    const cells = draw.grid(n, 120, 1060)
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
    const ar = Math.min(22, head * 0.4)
    draw.avatar(g, p, r.x + 30 + ar, r.y + 4 + head / 2, ar)
    draw.text(g, p.name, r.x + 40 + ar * 2, r.y + 4 + head / 2, Math.min(30, r.w * 0.06), '#2a1d5c', 'left')
    draw.text(
      g,
      rank !== null ? `🏆 第 ${rank} 名` : `${this.logic.correct(id)} / ${N}`,
      r.x + r.w - 24,
      r.y + 4 + head / 2,
      Math.min(30, r.w * 0.06),
      rank !== null ? '#d6336c' : '#3b2a7a',
      'right',
    )

    const cs = size / COLS
    const src = PIC / COLS
    const fl = this.flash.get(id)
    const flashT = fl ? this.now - fl.at : 9
    for (let pos = 0; pos < N; pos++) {
      const piece = s.board[pos]
      const x = bx + (pos % COLS) * cs
      const y = by + Math.floor(pos / COLS) * cs
      // 剛交換的兩塊有一點彈跳
      let scale = 1
      if (fl && flashT < 0.25 && (pos === fl.a || pos === fl.b)) scale = 1 - Math.sin((flashT / 0.25) * Math.PI) * 0.12
      g.save()
      g.translate(x + cs / 2, y + cs / 2)
      g.scale(scale, scale)
      g.drawImage(this.pic, (piece % COLS) * src, Math.floor(piece / COLS) * src, src, src, -cs / 2 + 2, -cs / 2 + 2, cs - 4, cs - 4)
      g.restore()
      if (rank === null) {
        g.fillStyle = 'rgba(255,255,255,0.8)'
        g.beginPath()
        g.roundRect(x + 5, y + 5, Math.max(26, cs * 0.24), Math.max(20, cs * 0.17), 6)
        g.fill()
        draw.text(g, cellLabel(pos), x + 5 + Math.max(26, cs * 0.24) / 2, y + 5 + Math.max(20, cs * 0.17) / 2, Math.max(14, cs * 0.12), '#3b2a7a')
      }
    }
    // 格線
    g.strokeStyle = rank !== null ? '#ffc12e' : 'rgba(42,29,92,0.5)'
    g.lineWidth = rank !== null ? 8 : 3
    g.strokeRect(bx, by, size, size)
    if (rank === null) {
      for (let k = 1; k < COLS; k++) {
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(bx + k * cs, by)
        g.lineTo(bx + k * cs, by + size)
        g.moveTo(bx, by + k * cs)
        g.lineTo(bx + size, by + k * cs)
        g.stroke()
      }
    }
    // 選取框
    if (s.selected !== null) {
      const x = bx + (s.selected % COLS) * cs
      const y = by + Math.floor(s.selected / COLS) * cs
      const pulse = 4 + Math.sin(this.now * 12) * 2
      draw.roundRect(g, x + 2, y + 2, cs - 4, cs - 4, 8, 'rgba(255,255,255,0.25)', p.hex, 6 + pulse)
    }
    if (rank !== null) {
      draw.roundRect(g, r.cx - 130, by + size / 2 - 40, 260, 80, 40, 'rgba(255,255,255,0.9)', '#ffc12e', 5)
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
    this.send(
      playerId,
      { prompt: done ? '已經拼好了，等其他人…' : '點一格、再點另一格，兩塊就會交換', locked: done, rows: ROWS, cols: COLS },
      true,
    )
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '045-jigsaw-rush',
  thumbnail: '🧩',
  instructions: [
    '大螢幕上每人都有一份打亂的 3×3 拼圖（右上角是完成圖）',
    '在手機點一格、再點另一格，兩塊拼圖就會交換位置',
    '最先拼好的人獲勝；時間到還沒拼好，就比誰放對的塊數多',
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '分' },
  create: (ctx) => new JigsawRush(ctx),
})
