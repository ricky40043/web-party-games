import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  ANSWER_SEC,
  figureParts,
  FRAME,
  LETTERS,
  makeQuestions,
  QUESTIONS,
  REVEAL_SEC,
  ShadowMatchLogic,
  VARIANT_LABEL,
  type Figure,
} from './logic'

const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff9f1c']

type Phase = 'wait' | 'ask' | 'reveal' | 'done'

/** 把圖形畫在 (x, y) 起、邊長 size 的正方形內；fill 指定時整個塗成同一色（剪影） */
function drawFigure(g: CanvasRenderingContext2D, f: Figure, x: number, y: number, size: number, fill?: string) {
  const k = size / FRAME
  for (const p of figureParts(f)) {
    g.beginPath()
    if (p.kind === 'circle') g.arc(x + p.cx * k, y + p.cy * k, p.r * k, 0, Math.PI * 2)
    else if (p.kind === 'rect') g.rect(x + p.x * k, y + p.y * k, p.w * k, p.h * k)
    else {
      g.moveTo(x + p.pts[0][0] * k, y + p.pts[0][1] * k)
      g.lineTo(x + p.pts[1][0] * k, y + p.pts[1][1] * k)
      g.lineTo(x + p.pts[2][0] * k, y + p.pts[2][1] * k)
      g.closePath()
    }
    g.fillStyle = fill ?? p.color
    g.fill()
    if (!fill) {
      g.lineWidth = Math.max(2, k * 0.12)
      g.strokeStyle = 'rgba(0,0,0,0.35)'
      g.stroke()
    }
  }
}

class ShadowMatch implements MiniGame {
  private logic!: ShadowMatchLogic
  private c!: Canvas2D
  private now = 0
  private phase: Phase = 'wait'
  private phaseAt = 0
  private closeTimer: (() => void) | null = null

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ShadowMatchLogic(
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
    this.setPhase('ask')
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({
      prompt: `第 ${this.logic.index + 1} 題：哪一個和黑影一模一樣？`,
      buttons: LETTERS.map((l, i) => ({ id: l, label: l, color: OPTION_COLORS[i] })),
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
    const letter = LETTERS[q.answerIndex]
    this.ctx.audio.success()
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const prompt = !a ? `沒作答，答案是 ${letter}` : a.correct ? `答對！+${a.points}` : `答錯，答案是 ${letter}`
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
    const choice = LETTERS.indexOf(String(input.inputData?.id) as (typeof LETTERS)[number])
    const r = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input))
    if (r === 'ignored') return
    this.ctx.sendToPlayers({ prompt: `你選了 ${LETTERS[choice]}，等待公布…`, locked: true }, [input.playerId])
    if (this.logic.allAnswered()) this.reveal()
  }

  update(_dt: number, now: number) {
    this.now = now
    if (now >= this.ctx.duration) this.finish()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#fff3b0', '#ffc2d1')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const q = this.logic.question
    draw.text(g, `第 ${Math.max(0, this.logic.index) + 1} / ${QUESTIONS} 題`, 60, 46, 36, '#5a189a', 'left')

    if (q) {
      // 黑影
      draw.roundRect(g, 700, 96, 520, 420, 36, 'rgba(255,255,255,0.92)', '#5a189a', 6)
      drawFigure(g, q.figure, 760, 106, 400, '#111')
      draw.text(g, '找出這個影子！', 1440, 230, 54, '#5a189a')
      draw.text(g, '只有一個完全吻合', 1440, 300, 36, '#7b2cbf')
      if (this.phase === 'ask') {
        const left = Math.max(0, ANSWER_SEC - (this.now - this.phaseAt))
        draw.roundRect(g, 1260, 360, 360, 22, 11, 'rgba(0,0,0,0.15)')
        draw.roundRect(g, 1260, 360, Math.max(22, 360 * (left / ANSWER_SEC)), 22, 11, left < 1.5 ? '#ff4d4d' : '#2ec27e')
      }
      // 四個候選
      const showAns = this.phase === 'reveal' || this.phase === 'done'
      q.options.forEach((o, i) => {
        const x = 120 + i * 430
        const y = 545
        const isAns = i === q.answerIndex
        g.save()
        if (showAns && !isAns) g.globalAlpha = 0.4
        draw.roundRect(g, x, y, 390, 380, 32, '#ffffff', showAns && isAns ? '#2ec27e' : OPTION_COLORS[i], showAns && isAns ? 14 : 8)
        drawFigure(g, o.figure, x + 45, y + 30, 300)
        g.restore()
        draw.roundRect(g, x - 14, y - 22, 76, 76, 38, OPTION_COLORS[i], '#fff', 5)
        draw.text(g, LETTERS[i], x + 24, y + 16, 46, '#fff')
        if (showAns) draw.text(g, isAns ? '✔ ' + VARIANT_LABEL[o.variant] : VARIANT_LABEL[o.variant], x + 195, y + 350, 32, isAns ? '#2b8a3e' : '#c92a2a')
      })
    }

    // 底部玩家列
    const n = this.ctx.players.length
    const slot = 1840 / n
    const y = 1010
    this.ctx.players.forEach((p, i) => {
      const cx = 40 + slot * i + slot / 2
      draw.roundRect(g, cx - slot / 2 + 8, y - 54, slot - 16, 108, 24, 'rgba(255,255,255,0.9)', p.hex, 5)
      draw.avatar(g, p, cx - slot / 2 + 56, y, 34)
      const tx = cx - slot / 2 + 100
      draw.text(g, p.name, tx, y - 22, Math.min(28, slot * 0.12), '#333', 'left')
      draw.text(g, `${this.logic.totals.get(p.id) ?? 0} 分`, tx, y + 20, Math.min(30, slot * 0.13), '#7b2cbf', 'left')
      const a = this.logic.answers.get(p.id)
      let mark = ''
      if (this.phase === 'ask') mark = a ? '✅' : '🤔'
      else if (this.phase === 'reveal' || this.phase === 'done') mark = !a ? '💤' : a.correct ? `+${a.points}` : `✖${LETTERS[a.choice]}`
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
  gameId: '049-shadow-match',
  thumbnail: '👤',
  instructions: [
    '大螢幕上方有一個黑色影子，下面有 A～D 四個彩色圖形',
    '只有一個的影子完全吻合！小心少零件、零件換位置、左右相反的陷阱',
    '在手機上選 A～D，答對越早分數越高（100、70、50…），答錯 0 分；共 8 題',
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new ShadowMatch(ctx),
})
