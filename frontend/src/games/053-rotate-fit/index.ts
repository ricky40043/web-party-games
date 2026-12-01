import { defineGame, draw, shuffle, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { cellLabel, COLS, POINTS, QUESTIONS, REVEAL_TIME, RotateLogic, ROUND_TIME, ROWS, TILES } from './logic'
import { SCENES } from './scenes'

const PIC = 400
const TURN_ANIM = 0.15

class RotateFit implements MiniGame {
  private logic!: RotateLogic
  private c!: Canvas2D
  private pics: { name: string; canvas: HTMLCanvasElement }[] = []
  private now = 0
  private turnedAt = new Map<string, number>() // `${id}:${cell}` → 遊戲時間

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RotateLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
    this.pics = shuffle(SCENES, this.ctx.random)
      .slice(0, QUESTIONS)
      .map((s) => {
        const canvas = document.createElement('canvas')
        canvas.width = PIC
        canvas.height = PIC
        s.draw(canvas.getContext('2d')!, PIC)
        return { name: s.name, canvas }
      })
  }

  start() {
    this.logic.begin(this.now, this.ctx.now())
    this.announce()
  }

  private announce(targets?: string[]) {
    this.ctx.sendToPlayers(
      { prompt: `第 ${this.logic.q + 1} / ${QUESTIONS} 題：點圖塊轉 90°，四塊都轉正！`, locked: false, rows: ROWS, cols: COLS },
      targets,
    )
    if (!targets) this.ctx.audio.whoosh()
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tap') return
    const id = input.playerId
    const res = this.logic.tap(id, Number(input.inputData?.cell), this.ctx.inputTime(input), this.now)
    if (res.result === 'ignored') return
    this.turnedAt.set(`${id}:${res.cell}`, this.now)
    if (res.result === 'finish') {
      this.ctx.audio.success()
      this.ctx.sendToPlayers({ prompt: `✅ 轉正了！這題第 ${res.rank} 個完成`, locked: true, score: `${this.logic.total(id)} 分` }, [id])
    } else {
      this.ctx.audio.beep(560 + res.cell * 80, 0.05, 'triangle', 0.12)
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const ev = this.logic.advance(now, this.ctx.now())
    if (ev === 'reveal') {
      this.ctx.audio.tick()
      this.ctx.sendToPlayers({ prompt: '時間到！看大螢幕', locked: true })
    } else if (ev === 'next') {
      this.turnedAt.clear()
      this.announce()
    } else if (ev === 'over') {
      this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
      this.ctx.end()
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    draw.clear(g, '#d3f9d8', '#a5d8ff')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const pic = this.pics[L.q]
    draw.text(g, `🔄 第 ${Math.min(L.q + 1, QUESTIONS)} / ${QUESTIONS} 題：${pic.name}`, 40, 47, 38, '#1b4332', 'left')
    const left = L.phase === 'playing' ? ROUND_TIME - (this.now - L.phaseStart) : REVEAL_TIME - (this.now - L.phaseStart)
    draw.text(g, L.phase === 'playing' ? `本題剩 ${Math.max(0, Math.ceil(left))} 秒` : '下一題…', 1640, 47, 34, '#1b4332', 'right')
    draw.roundRect(g, 1760, 6, 104, 104, 12, '#fff', '#1b4332', 4)
    g.drawImage(pic.canvas, 1764, 10, 96, 96)

    const cells = draw.grid(this.ctx.players.length, 120, 1060)
    this.ctx.players.forEach((p, i) => {
      const r = cells[i]
      const board = L.boards.get(p.id)!
      const rank = L.rank(p.id)
      const head = 56
      const size = Math.min(r.w - 40, r.h - head - 24)
      const bx = r.cx - size / 2
      const by = r.y + head + 8
      draw.roundRect(g, r.x + 8, r.y + 4, r.w - 16, r.h - 8, 22, 'rgba(255,255,255,0.75)', p.hex, 5)
      const ar = 22
      draw.avatar(g, p, r.x + 30 + ar, r.y + 4 + head / 2, ar)
      draw.text(g, p.name, r.x + 40 + ar * 2, r.y + 4 + head / 2, Math.min(30, r.w * 0.06), '#1b4332', 'left')
      draw.text(g, `${L.total(p.id)} 分`, r.x + r.w - 24, r.y + 4 + head / 2, Math.min(30, r.w * 0.06), '#1b4332', 'right')

      const ts = size / COLS
      const half = PIC / COLS
      for (let cell = 0; cell < TILES; cell++) {
        const x = bx + (cell % COLS) * ts
        const y = by + Math.floor(cell / COLS) * ts
        const since = this.now - (this.turnedAt.get(`${p.id}:${cell}`) ?? -9)
        const ease = since < TURN_ANIM ? 1 - Math.pow(1 - since / TURN_ANIM, 2) : 1
        const angle = (board[cell] - 1 + ease) * (Math.PI / 2)
        g.save()
        g.translate(x + ts / 2, y + ts / 2)
        g.rotate(angle)
        g.drawImage(pic.canvas, (cell % COLS) * half, Math.floor(cell / COLS) * half, half, half, -ts / 2 + 3, -ts / 2 + 3, ts - 6, ts - 6)
        g.restore()
        if (rank === null) {
          draw.roundRect(g, x + 6, y + 6, 40, 28, 8, 'rgba(255,255,255,0.85)')
          draw.text(g, cellLabel(cell), x + 26, y + 20, 18, '#1b4332')
        }
      }
      g.strokeStyle = rank !== null ? '#ffc12e' : 'rgba(27,67,50,0.6)'
      g.lineWidth = rank !== null ? 8 : 4
      g.strokeRect(bx, by, size, size)
      if (rank !== null) {
        const pts = POINTS[Math.min(rank, POINTS.length) - 1]
        draw.roundRect(g, r.cx - 120, by + size / 2 - 38, 240, 76, 38, 'rgba(255,255,255,0.92)', '#ffc12e', 5)
        draw.text(g, `✅ 第 ${rank}　+${pts}`, r.cx, by + size / 2, 32, '#d6336c')
      } else if (L.phase !== 'playing') {
        draw.roundRect(g, r.cx - 100, by + size / 2 - 34, 200, 68, 34, 'rgba(255,255,255,0.9)', '#868e96', 4)
        draw.text(g, '⏰ 沒轉完', r.cx, by + size / 2, 30, '#495057')
      }
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    // 點選類遊戲沒有連續狀態；離線的人不擋「全員完成」提前公布
    this.logic.connected.delete(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    if (this.logic.phase === 'playing' && !this.logic.hasFinished(playerId)) this.announce([playerId])
    else this.ctx.sendToPlayers({ prompt: '等下一題…', locked: true, rows: ROWS, cols: COLS }, [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '053-rotate-fit',
  thumbnail: '🔄',
  instructions: [
    '大螢幕上每人一張被切成 4 塊的圖，每塊都轉歪了',
    '在手機點對應的格子，那一塊就順時針轉 90°，四塊都轉正就完成',
    `共 ${QUESTIONS} 題、每題 ${ROUND_TIME} 秒，越早完成分數越高（100/80/65…）`,
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '分' },
  create: (ctx) => new RotateFit(ctx),
})
