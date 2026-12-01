import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ANSWER_SEC, makePuzzle, MiniLogicLogic, QUESTIONS, REVEAL_SEC } from './logic'

const NUM_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e']
const CELL = 200
const GRID_X = 260
const GRID_Y = 170

type Phase = 'wait' | 'ask' | 'reveal' | 'done'

class MiniLogic implements MiniGame {
  private logic!: MiniLogicLogic
  private c!: Canvas2D
  private now = 0
  private phase: Phase = 'wait'
  private phaseAt = 0
  private closeTimer: (() => void) | null = null

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new MiniLogicLogic(this.ctx.players.map((p) => p.id))
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.nextQuestion()
  }

  private setPhase(p: Phase) {
    this.phase = p
    this.phaseAt = this.ctx.gameTime()
  }

  private nextQuestion() {
    const q = this.logic.index + 1
    this.logic.begin(makePuzzle(q, this.ctx.random), this.ctx.now())
    this.setPhase('ask')
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({
      prompt: `第 ${q + 1} 題：「?」要填幾？`,
      buttons: [1, 2, 3].map((v, i) => ({ id: String(v), label: String(v), color: NUM_COLORS[i] })),
      columns: 3,
      locked: false,
    })
    this.closeTimer = this.ctx.after(ANSWER_SEC, () => this.reveal())
  }

  private reveal() {
    if (this.phase !== 'ask') return
    this.closeTimer?.()
    this.closeTimer = null
    this.logic.close()
    this.setPhase('reveal')
    const p = this.logic.puzzle!
    const anyRight = [...this.logic.answers.values()].some((a) => a.correct)
    if (anyRight) this.ctx.audio.success()
    else this.ctx.audio.fail()
    this.ctx.players.forEach((pl) => {
      const a = this.logic.answers.get(pl.id)
      const prompt = !a ? `沒作答，答案是 ${p.answer}` : a.correct ? `答對！+${a.points}` : `答錯，答案是 ${p.answer}`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(pl.id)}` }, [pl.id])
    })
    this.ctx.after(REVEAL_SEC, () => {
      if (this.phase !== 'reveal') return
      if (this.logic.finished) this.finish()
      else this.nextQuestion()
    })
  }

  private finish() {
    if (this.phase === 'done') return
    this.logic.close()
    this.phase = 'done'
    this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', buttons: [], locked: true })
    this.ctx.end()
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'ask') return
    const value = Number(input.inputData?.id)
    const res = this.logic.answer(input.playerId, value, this.ctx.inputTime(input))
    if (res === 'ignored') return
    if (res === 'wrong') {
      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ prompt: `你選了 ${value}…答錯了，這題鎖住`, locked: true }, [input.playerId])
    } else {
      this.ctx.audio.tick()
      this.ctx.sendToPlayers({ prompt: `你選了 ${value}，等待公布…`, locked: true }, [input.playerId])
    }
    if (this.logic.allAnswered()) this.reveal()
  }

  update(_dt: number, now: number) {
    this.now = now
    if (now >= this.ctx.duration && this.phase !== 'done') this.finish()
    this.render()
  }

  // ---------- 繪圖 ----------

  private render() {
    const { g } = this.c
    draw.clear(g, '#a0f0d0', '#7ab8ff')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const num = Math.min(QUESTIONS, Math.max(0, this.logic.index) + 1)
    draw.roundRect(g, 40, 22, 280, 50, 25, 'rgba(0,0,0,0.25)')
    draw.text(g, `第 ${num} / ${QUESTIONS} 題`, 180, 48, 30)

    const p = this.logic.puzzle
    if (p) this.drawGrid(g)
    this.drawSide(g)
    this.drawPlayers(g)
  }

  private drawGrid(g: CanvasRenderingContext2D) {
    const p = this.logic.puzzle!
    const reveal = this.phase === 'reveal' || this.phase === 'done'
    draw.roundRect(g, GRID_X - 30, GRID_Y - 30, CELL * 3 + 60, CELL * 3 + 60, 40, '#ffffff', 'rgba(0,0,0,0.12)', 6)
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const x = GRID_X + c * CELL
        const y = GRID_Y + r * CELL
        const v = p.board[r][c]
        const isAsk = p.ask.r === r && p.ask.c === c
        if (isAsk) {
          const pulse = reveal ? 0 : Math.sin(this.now * 6) * 6
          draw.roundRect(g, x + 10 - pulse, y + 10 - pulse, CELL - 20 + pulse * 2, CELL - 20 + pulse * 2, 28, reveal ? '#2ec27e' : '#ffd23f', '#ff8c1a', 8)
          draw.text(g, reveal ? String(p.answer) : '?', x + CELL / 2, y + CELL / 2 + 6, 130, reveal ? '#fff' : '#7a3b00', 'center', 900)
        } else if (v === 0) {
          draw.roundRect(g, x + 10, y + 10, CELL - 20, CELL - 20, 28, '#e9ecef', '#ced4da', 4)
          if (reveal) draw.text(g, String(p.solution[r][c]), x + CELL / 2, y + CELL / 2 + 6, 110, '#adb5bd', 'center', 900)
        } else {
          draw.roundRect(g, x + 10, y + 10, CELL - 20, CELL - 20, 28, '#f1f3ff')
          draw.text(g, String(v), x + CELL / 2, y + CELL / 2 + 6, 120, NUM_COLORS[v - 1], 'center', 900)
        }
      }
    }
    // 格線
    g.strokeStyle = '#3b2a7a'
    g.lineWidth = 4
    for (let i = 1; i < 3; i++) {
      g.beginPath()
      g.moveTo(GRID_X + i * CELL, GRID_Y + 6)
      g.lineTo(GRID_X + i * CELL, GRID_Y + CELL * 3 - 6)
      g.moveTo(GRID_X + 6, GRID_Y + i * CELL)
      g.lineTo(GRID_X + CELL * 3 - 6, GRID_Y + i * CELL)
      g.stroke()
    }
  }

  private drawSide(g: CanvasRenderingContext2D) {
    const x = 1000
    draw.roundRect(g, x, 140, 820, 640, 40, 'rgba(255,255,255,0.85)')
    draw.text(g, '🧩 數字小方塊', x + 410, 220, 64, '#3b2a7a', 'center', 900)
    draw.text(g, '每一列、每一欄', x + 410, 320, 46, '#3b2a7a')
    draw.text(g, '都要有 1、2、3 各一個', x + 410, 385, 46, '#3b2a7a')
    if (this.phase === 'ask') {
      draw.text(g, '「?」要填幾？用手機作答！', x + 410, 490, 44, '#e8590c')
      const left = Math.max(0, ANSWER_SEC - (this.now - this.phaseAt))
      draw.roundRect(g, x + 60, 560, 700, 28, 14, 'rgba(0,0,0,0.15)')
      draw.roundRect(g, x + 60, 560, Math.max(28, 700 * (left / ANSWER_SEC)), 28, 14, left < 1.5 ? '#ff4d4d' : '#2ec27e')
      draw.text(g, `已作答 ${this.logic.answers.size} / ${this.ctx.players.length}`, x + 410, 650, 36, '#555')
      draw.text(g, '越快答對分數越高，答錯 0 分', x + 410, 720, 32, '#777')
    } else if (this.phase === 'reveal' || this.phase === 'done') {
      const p = this.logic.puzzle
      if (p) draw.text(g, `答案是 ${p.answer}！`, x + 410, 520, 90, '#2b8a3e', 'center', 900)
      if (this.phase === 'done') draw.text(g, '🎉 全部完成！', x + 410, 680, 56, '#3b2a7a')
    } else {
      draw.text(g, '準備好了嗎？', x + 410, 520, 56, '#3b2a7a')
    }
  }

  private drawPlayers(g: CanvasRenderingContext2D) {
    const n = this.ctx.players.length
    const slot = 1840 / n
    const y = 1000
    const best = Math.max(...this.ctx.players.map((p) => this.logic.totals.get(p.id) ?? 0))
    this.ctx.players.forEach((p, i) => {
      const left = 40 + slot * i
      const cx = left + slot / 2
      draw.roundRect(g, left + 8, y - 62, slot - 16, 124, 24, 'rgba(255,255,255,0.92)', p.hex, 5)
      const r = Math.min(36, slot * 0.14)
      draw.avatar(g, p, left + 20 + r, y, r)
      const total = this.logic.totals.get(p.id) ?? 0
      if (total === best && total > 0) draw.text(g, '👑', left + 20 + r, y - r - 6, 28)
      const tx = left + 32 + r * 2
      draw.text(g, p.name, tx, y - 24, Math.min(28, slot * 0.11), '#333', 'left')
      draw.text(g, `${total} 分`, tx, y + 18, Math.min(32, slot * 0.13), '#7b2cbf', 'left', 900)
      const a = this.logic.answers.get(p.id)
      let mark = ''
      let color = '#999'
      if (this.phase === 'ask') {
        mark = a ? '✅' : '🤔'
      } else if (this.phase === 'reveal' || this.phase === 'done') {
        if (!a) mark = '💤'
        else if (a.correct) {
          mark = `+${a.points}`
          color = '#2b8a3e'
        } else {
          mark = `✖${a.value}`
          color = '#c92a2a'
        }
      }
      if (mark) draw.text(g, mark, cx + slot / 2 - 22, y + 18, Math.min(30, slot * 0.12), color, 'right', 900)
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人這題沒答就是 0 分，時間到照樣公布
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '046-mini-logic',
  thumbnail: '🧩',
  instructions: [
    '大螢幕出現 3×3 數字方格：每一列、每一欄都要有 1、2、3 各一個',
    '推理出「?」那格是幾，在手機上按 1、2 或 3',
    `答對依先後得 100 / 80 / 65… 分，答錯 0 分並鎖住；共 ${QUESTIONS} 題`,
  ],
  controller: { type: 'multi-button', buttons: [], columns: 3 },
  scoring: { unit: '分' },
  create: (ctx) => new MiniLogic(ctx),
})
