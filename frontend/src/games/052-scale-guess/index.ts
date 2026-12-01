import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ANSWER_SEC, makeQuestions, QUESTIONS, questionText, REVEAL_SEC, ScaleGuessLogic, type Clue } from './logic'

const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff9f1c']
const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji"'

type Phase = 'wait' | 'ask' | 'reveal' | 'done'

/** 一座天平：中心 cx、支點高度 py；重的那邊往下沉 */
function drawScale(g: CanvasRenderingContext2D, cx: number, py: number, clue: Clue, items: string[]) {
  const half = 180
  const tilt = clue.rel === '>' ? -0.17 : clue.rel === '<' ? 0.17 : 0
  // 底座與支柱
  draw.roundRect(g, cx - 90, py + 220, 180, 26, 13, '#6d4c41')
  g.fillStyle = '#8d6e63'
  g.fillRect(cx - 10, py, 20, 222)
  g.beginPath()
  g.moveTo(cx - 26, py + 14)
  g.lineTo(cx + 26, py + 14)
  g.lineTo(cx, py - 18)
  g.closePath()
  g.fillStyle = '#ffb703'
  g.fill()
  // 橫桿
  g.save()
  g.translate(cx, py)
  g.rotate(tilt)
  draw.roundRect(g, -half - 10, -9, half * 2 + 20, 18, 9, '#ffd166', '#b5651d', 4)
  g.restore()
  const ends = [-1, 1].map((s) => ({ x: cx + s * half * Math.cos(tilt), y: py + s * half * Math.sin(tilt) }))
  const sides = [clue.left, clue.right]
  ends.forEach((e, k) => {
    const panY = e.y + 100
    g.strokeStyle = '#b5651d'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(e.x, e.y)
    g.lineTo(e.x - 80, panY)
    g.moveTo(e.x, e.y)
    g.lineTo(e.x + 80, panY)
    g.stroke()
    g.beginPath()
    g.ellipse(e.x, panY, 95, 22, 0, 0, Math.PI)
    g.fillStyle = '#e9c46a'
    g.fill()
    g.lineWidth = 4
    g.stroke()
    const list = sides[k]
    const size = list.length >= 4 ? 40 : 50
    const gap = size * 0.95
    g.font = `${size}px ${EMOJI_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    list.forEach((it, i) => g.fillText(items[it], e.x + (i - (list.length - 1) / 2) * gap, panY + 2))
  })
  // 關係符號
  draw.roundRect(g, cx - 34, py + 140, 68, 64, 20, '#ffffff', '#5a189a', 4)
  draw.text(g, clue.rel, cx, py + 172, 46, '#5a189a')
}

class ScaleGuess implements MiniGame {
  private logic!: ScaleGuessLogic
  private c!: Canvas2D
  private now = 0
  private phase: Phase = 'wait'
  private phaseAt = 0
  private closeTimer: (() => void) | null = null

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ScaleGuessLogic(
      this.ctx.players.map((p) => p.id),
      makeQuestions(this.ctx.random),
    )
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
    if (!this.logic.begin(this.ctx.now())) return this.finish()
    const q = this.logic.question!
    this.setPhase('ask')
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({
      prompt: `第 ${this.logic.index + 1} 題：${questionText(q)}`,
      buttons: q.options.map((o, i) => ({ id: String(i), label: o, color: OPTION_COLORS[i] })),
      columns: 2,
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
    const q = this.logic.question!
    const ans = q.options[q.answerIndex]
    this.ctx.audio.success()
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const prompt = !a ? `沒作答，答案是 ${ans}` : a.correct ? `答對！+${a.points}` : `答錯，答案是 ${ans}`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` }, [p.id])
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
    const choice = Number(input.inputData?.id)
    const r = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input))
    if (r === 'ignored') return
    this.ctx.sendToPlayers({ prompt: `你選了 ${this.logic.question!.options[choice]}，等待公布…`, locked: true }, [input.playerId])
    if (this.logic.allAnswered()) this.reveal()
  }

  update(_dt: number, now: number) {
    this.now = now
    if (now >= this.ctx.duration) this.finish()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#d8f3dc', '#b7e4c7')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `第 ${Math.max(0, this.logic.index) + 1} / ${QUESTIONS} 題`, 60, 46, 36, '#1b4332', 'left')
    const q = this.logic.question
    if (q) {
      draw.text(g, questionText(q), 960, 130, 72, '#1b4332')
      if (this.phase === 'ask') {
        const left = Math.max(0, ANSWER_SEC - (this.now - this.phaseAt))
        draw.roundRect(g, 660, 180, 600, 18, 9, 'rgba(0,0,0,0.15)')
        draw.roundRect(g, 660, 180, Math.max(18, 600 * (left / ANSWER_SEC)), 18, 9, left < 2 ? '#ff4d4d' : '#2ec27e')
      }
      const k = q.clues.length
      const panel = 1840 / k
      q.clues.forEach((c, i) => {
        const cx = 40 + panel * i + panel / 2
        draw.roundRect(g, cx - panel / 2 + 14, 220, panel - 28, 390, 30, 'rgba(255,255,255,0.6)')
        drawScale(g, cx, 300, c, q.items)
      })
      const showAns = this.phase === 'reveal' || this.phase === 'done'
      const m = q.options.length
      const bw = 300
      const gap = 40
      const x0 = 960 - (m * bw + (m - 1) * gap) / 2
      q.options.forEach((o, i) => {
        const x = x0 + i * (bw + gap)
        const isAns = i === q.answerIndex
        g.save()
        if (showAns && !isAns) g.globalAlpha = 0.35
        draw.roundRect(g, x, 650, bw, 190, 32, OPTION_COLORS[i], showAns && isAns ? '#ffd23f' : '#fff', showAns && isAns ? 14 : 6)
        if (q.ask.type === 'heaviest') {
          g.font = `110px ${EMOJI_FONT}`
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.fillText(o, x + bw / 2, 750)
        } else draw.text(g, o, x + bw / 2, 745, 120, '#fff')
        g.restore()
      })
      if (showAns) {
        const weights = q.items.map((it, i) => `${it} ${q.weights[i]}`).join('　')
        draw.text(g, `重量：${weights}`, 960, 895, 38, '#1b4332')
      } else draw.text(g, '看天平推理，用手機作答！越早答對分數越高', 960, 895, 36, '#2d6a4f')
    }

    // 底部玩家列
    const n = this.ctx.players.length
    const slot = 1840 / n
    const y = 1010
    this.ctx.players.forEach((p, i) => {
      const cx = 40 + slot * i + slot / 2
      draw.roundRect(g, cx - slot / 2 + 8, y - 54, slot - 16, 108, 24, 'rgba(255,255,255,0.92)', p.hex, 5)
      draw.avatar(g, p, cx - slot / 2 + 56, y, 34)
      const tx = cx - slot / 2 + 100
      draw.text(g, p.name, tx, y - 22, Math.min(28, slot * 0.12), '#333', 'left')
      draw.text(g, `${this.logic.totals.get(p.id) ?? 0} 分`, tx, y + 20, Math.min(30, slot * 0.13), '#7b2cbf', 'left')
      const a = this.logic.answers.get(p.id)
      let mark = ''
      if (this.phase === 'ask') mark = a ? '✅' : '🤔'
      else if (this.phase === 'reveal' || this.phase === 'done') mark = !a ? '💤' : a.correct ? `+${a.points}` : '✖'
      if (mark) draw.text(g, mark, cx + slot / 2 - 24, y, Math.min(34, slot * 0.14), a?.correct ? '#2b8a3e' : '#c92a2a', 'right')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人沒答就是 0 分
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '052-scale-guess',
  thumbnail: '⚖️',
  instructions: [
    '大螢幕會顯示幾座天平：往下沉的那邊比較重，水平代表一樣重',
    '根據天平推理，回答「哪個最重？」或「1 個 🍎 等於幾個 🍇？」',
    '在手機上選答案，答對越早分數越高（100、70、50…），答錯 0 分；共 6 題',
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new ScaleGuess(ctx),
})
