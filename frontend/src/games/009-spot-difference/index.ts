import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  cellLabel,
  COLORS,
  COLS,
  REVEAL_TIME,
  ROUND_TIME,
  ROUNDS,
  ROWS,
  SpotLogic,
  WRONG_LOCK,
  type Cell,
} from './logic'

const CELL = 128
const LABEL = 46
const PANEL_W = LABEL + CELL * COLS
const PANEL_H = LABEL + CELL * ROWS
const PANEL_Y = 150
const PANEL_X = [(1920 / 2 - PANEL_W) / 2 + 10, 1920 / 2 + (1920 / 2 - PANEL_W) / 2 - 10]

/** 畫一個圖案（中心 cx,cy，大小 s） */
function shape(g: CanvasRenderingContext2D, c: Cell, cx: number, cy: number, s: number) {
  if (c.shape === 'none') return
  const offsets = c.count === 2 ? [-0.24, 0.24] : [0]
  const size = c.count === 2 ? s * 0.62 : s
  for (const ox of offsets) {
    g.save()
    g.translate(cx + ox * s * 1.3, cy)
    g.rotate((c.rot * Math.PI) / 2)
    g.fillStyle = COLORS[c.color]
    g.strokeStyle = 'rgba(0,0,0,0.35)'
    g.lineWidth = 3
    const r = size / 2
    g.beginPath()
    switch (c.shape) {
      case 'circle':
        g.arc(0, 0, r, 0, Math.PI * 2)
        break
      case 'square':
        g.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7)
        break
      case 'diamond':
        g.moveTo(0, -r)
        g.lineTo(r * 0.75, 0)
        g.lineTo(0, r)
        g.lineTo(-r * 0.75, 0)
        g.closePath()
        break
      case 'triangle':
        g.moveTo(0, -r)
        g.lineTo(r * 0.95, r * 0.8)
        g.lineTo(-r * 0.95, r * 0.8)
        g.closePath()
        break
      case 'star':
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5
          const rr = i % 2 ? r * 0.45 : r
          g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
        }
        g.closePath()
        break
      case 'heart':
        g.moveTo(0, r * 0.85)
        g.bezierCurveTo(-r * 1.3, -r * 0.1, -r * 0.6, -r * 1.1, 0, -r * 0.45)
        g.bezierCurveTo(r * 0.6, -r * 1.1, r * 1.3, -r * 0.1, 0, r * 0.85)
        g.closePath()
        break
      case 'arrow':
        // 指向右
        g.moveTo(r, 0)
        g.lineTo(r * 0.1, -r * 0.85)
        g.lineTo(r * 0.1, -r * 0.35)
        g.lineTo(-r, -r * 0.35)
        g.lineTo(-r, r * 0.35)
        g.lineTo(r * 0.1, r * 0.35)
        g.lineTo(r * 0.1, r * 0.85)
        g.closePath()
        break
      case 'moon':
        g.arc(0, 0, r, Math.PI * 0.5, Math.PI * 1.5)
        g.arc(-r * 0.35, 0, r * 0.75, Math.PI * 1.5, Math.PI * 0.5, true)
        g.closePath()
        break
    }
    g.fill()
    g.stroke()
    g.restore()
  }
}

class SpotDifference implements MiniGame {
  private logic!: SpotLogic
  private c!: Canvas2D
  private now = 0
  private flash = new Map<string, { at: number; ok: boolean; cell: number }>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SpotLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.logic.phaseStart = this.now
    this.announceRound()
  }

  private announceRound() {
    this.ctx.sendToPlayers({
      prompt: `第 ${this.logic.round + 1} / ${ROUNDS} 題：右圖哪一格不一樣？`,
      locked: false,
      rows: ROWS,
      cols: COLS,
    })
    this.ctx.audio.whoosh()
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tap') return
    const id = input.playerId
    const cell = Number(input.inputData?.cell)
    const round = this.logic.round
    const res = this.logic.tap(id, cell, this.ctx.inputTime(input), this.now)
    if (res.result === 'ignored') return
    this.flash.set(id, { at: this.now, ok: res.result === 'correct', cell })
    if (res.result === 'correct') {
      this.ctx.audio.success()
      this.ctx.sendToPlayers(
        { prompt: `✅ 答對！第 ${res.rank} 個找到，等其他人…`, locked: true, score: `${this.logic.total(id)} 分` },
        [id],
      )
      return
    }
    this.ctx.audio.fail()
    this.ctx.sendToPlayers({ prompt: `❌ ${cellLabel(cell)} 不對，鎖定 ${WRONG_LOCK} 秒`, locked: true }, [id])
    this.ctx.after(WRONG_LOCK, () => {
      // 還在同一題、還沒答對、還沒公布答案才解鎖
      if (this.logic.round !== round || this.logic.phase !== 'playing' || this.logic.hasFound(id)) return
      this.ctx.sendToPlayers({ prompt: '再找找看！', locked: false }, [id])
    })
  }

  update(_dt: number, now: number) {
    this.now = now
    const ev = this.logic.advance(now)
    if (ev === 'reveal') {
      this.ctx.audio.tick()
      this.ctx.sendToPlayers({ prompt: `答案是 ${cellLabel(this.logic.puzzle.answer)}！`, locked: true })
    } else if (ev === 'next') {
      this.flash.clear()
      this.announceRound()
    } else if (ev === 'over') {
      this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
      this.ctx.end()
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    draw.clear(g, '#ffd6e8', '#9bdcff')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `第 ${Math.min(L.round + 1, ROUNDS)} / ${ROUNDS} 題`, 60, 47, 40, '#3b2a7a', 'left')
    const phaseLeft = L.phase === 'playing' ? ROUND_TIME - (this.now - L.phaseStart) : REVEAL_TIME - (this.now - L.phaseStart)
    draw.text(
      g,
      L.phase === 'reveal' ? `答案：${cellLabel(L.puzzle.answer)}` : `本題剩 ${Math.max(0, Math.ceil(phaseLeft))} 秒`,
      1860,
      47,
      40,
      L.phase === 'reveal' ? '#d6336c' : '#3b2a7a',
      'right',
    )
    draw.text(g, '找出右圖不一樣的那一格，在手機點同一個座標！', 960, 112, 34, '#3b2a7a')

    const pz = L.puzzle
    ;[pz.left, pz.right].forEach((cells, side) => {
      const x0 = PANEL_X[side]
      draw.roundRect(g, x0 - 14, PANEL_Y - 14, PANEL_W + 28, PANEL_H + 28, 24, '#ffffff', '#3b2a7a', 5)
      draw.text(g, side === 0 ? '左圖' : '右圖', x0 + LABEL / 2, PANEL_Y + LABEL / 2, 22, '#3b2a7a')
      for (let col = 0; col < COLS; col++) {
        draw.text(g, `${col + 1}`, x0 + LABEL + CELL * col + CELL / 2, PANEL_Y + LABEL / 2, 30, '#3b2a7a')
      }
      for (let row = 0; row < ROWS; row++) {
        draw.text(g, String.fromCharCode(65 + row), x0 + LABEL / 2, PANEL_Y + LABEL + CELL * row + CELL / 2, 30, '#3b2a7a')
        for (let col = 0; col < COLS; col++) {
          const x = x0 + LABEL + CELL * col
          const y = PANEL_Y + LABEL + CELL * row
          g.fillStyle = (row + col) % 2 ? '#f3f0ff' : '#fffaf0'
          g.fillRect(x, y, CELL, CELL)
          g.strokeStyle = 'rgba(59,42,122,0.2)'
          g.lineWidth = 2
          g.strokeRect(x, y, CELL, CELL)
          shape(g, cells[row * COLS + col], x + CELL / 2, y + CELL / 2, CELL * 0.62)
        }
      }
      if (L.phase !== 'playing') {
        const a = pz.answer
        const x = x0 + LABEL + CELL * (a % COLS)
        const y = PANEL_Y + LABEL + CELL * Math.floor(a / COLS)
        const pulse = 1 + Math.sin(this.now * 10) * 0.04
        g.save()
        g.translate(x + CELL / 2, y + CELL / 2)
        g.scale(pulse, pulse)
        draw.roundRect(g, -CELL / 2 - 6, -CELL / 2 - 6, CELL + 12, CELL + 12, 16, undefined, '#ff2d6f', 10)
        g.restore()
      }
    })

    // 玩家狀態列
    const n = this.ctx.players.length
    const top = PANEL_Y + PANEL_H + 40
    const w = Math.min(230, 1840 / n)
    const startX = 960 - (w * n) / 2
    this.ctx.players.forEach((p, i) => {
      const x = startX + w * i
      const found = L.hasFound(p.id)
      const locked = L.isLocked(p.id, this.now)
      const fl = this.flash.get(p.id)
      const recent = fl && this.now - fl.at < 0.6
      const bg = found ? '#c8f7d8' : recent && !fl!.ok ? '#ffd0d0' : '#ffffff'
      draw.roundRect(g, x + 8, top, w - 16, 1060 - top, 22, bg, p.hex, 6)
      draw.avatar(g, p, x + w / 2, top + 58, 40)
      draw.text(g, p.name, x + w / 2, top + 126, Math.min(30, w * 0.14), '#2a1d5c')
      draw.text(g, `${L.total(p.id)} 分`, x + w / 2, top + 168, 34, '#3b2a7a')
      const status = found ? `✅ 第 ${L.finds[L.round].findIndex((f) => f.playerId === p.id) + 1}` : locked ? '🔒 鎖定中' : L.phase === 'playing' ? '🔍 找找看' : ''
      draw.text(g, status, x + w / 2, top + 210, 24, locked ? '#d62828' : '#555', 'center', 700)
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    // 離線的人不擋「全員答對」提前公布
    this.logic.connected.delete(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    const L = this.logic
    const locked = L.phase !== 'playing' || L.hasFound(playerId) || L.isLocked(playerId, this.now)
    this.ctx.sendToPlayers({ prompt: `第 ${L.round + 1} / ${ROUNDS} 題：右圖哪一格不一樣？`, locked, rows: ROWS, cols: COLS }, [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '009-spot-difference',
  thumbnail: '🔍',
  instructions: [
    '大螢幕有左右兩張圖，右圖恰好有一格不一樣',
    '在手機上點那一格的座標（例如 B4），越早答對分數越高',
    `點錯會被鎖 ${WRONG_LOCK} 秒；共 ${ROUNDS} 題，每題 ${ROUND_TIME} 秒`,
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '分' },
  create: (ctx) => new SpotDifference(ctx),
})
