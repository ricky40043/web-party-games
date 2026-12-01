import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ANSWER_MS, makeRound, MathSprintLogic, QUESTIONS, REVEAL_SEC, type Question } from './logic'

const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff9f1c']

type Phase = 'wait' | 'ask' | 'reveal' | 'done'

class MathSprint implements MiniGame {
  private logic!: MathSprintLogic
  private round: Question[] = []
  private c!: Canvas2D
  private now = 0
  private phase: Phase = 'wait'
  private phaseAt = 0
  private askAtMs = 0
  private closeTimer: (() => void) | null = null

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new MathSprintLogic(this.ctx.players.map((p) => p.id))
    this.round = makeRound(this.ctx.random)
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
    const q = this.round[this.logic.index + 1]
    this.logic.begin(q)
    this.askAtMs = this.ctx.now()
    this.setPhase('ask')
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({
      prompt: `${q.text} = ?`,
      buttons: q.options.map((v, i) => ({ id: String(i), label: String(v), color: OPTION_COLORS[i] })),
      columns: 2,
      locked: false,
    })
    this.closeTimer = this.ctx.after(ANSWER_MS / 1000, () => this.reveal())
  }

  private reveal() {
    if (this.phase !== 'ask') return
    this.closeTimer?.()
    this.closeTimer = null
    this.logic.close()
    this.setPhase('reveal')
    const q = this.logic.question!
    const anyRight = [...this.logic.answers.values()].some((a) => a.correct)
    if (anyRight) this.ctx.audio.success()
    else this.ctx.audio.fail()
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const prompt = !a ? `沒作答，${q.text} = ${q.answer}` : a.correct ? `答對！+${a.points}` : `答錯，${q.text} = ${q.answer}`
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
    const res = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input) - this.askAtMs)
    if (res === 'ignored') return
    this.ctx.audio.tick()
    const value = this.logic.question!.options[choice]
    this.ctx.sendToPlayers({ prompt: `你選了 ${value}，等待公布…`, locked: true }, [input.playerId])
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
    draw.clear(g, '#fff3b0', '#ffb3c6')
    // 背景飄浮的運算符號
    const syms = ['+', '−', '×', '=', '÷']
    for (let i = 0; i < 18; i++) {
      const x = (i * 211 + this.now * 25 * ((i % 3) + 1)) % 2000
      const y = 120 + ((i * 137) % 640)
      draw.text(g, syms[i % syms.length], x - 40, y, 60 + (i % 4) * 20, 'rgba(255,255,255,0.45)', 'center', 900)
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const num = Math.min(QUESTIONS, Math.max(0, this.logic.index) + 1)
    draw.roundRect(g, 40, 22, 280, 50, 25, 'rgba(0,0,0,0.25)')
    draw.text(g, `第 ${num} / ${QUESTIONS} 題`, 180, 48, 30)

    const q = this.logic.question
    if (q) {
      draw.roundRect(g, 1560, 22, 320, 50, 25, 'rgba(255,255,255,0.8)')
      draw.text(g, `🔥 ${q.level}`, 1720, 48, 28, '#c2255c')
      const reveal = this.phase !== 'ask'
      draw.roundRect(g, 260, 110, 1400, 300, 50, '#ffffff', 'rgba(0,0,0,0.12)', 6)
      const eq = reveal ? `${q.text} = ${q.answer}` : `${q.text} = ?`
      draw.text(g, eq, 960, 260, eq.length > 14 ? 130 : 160, reveal ? '#2b8a3e' : '#2a1d5c', 'center', 900)
      if (!reveal) {
        const left = Math.max(0, ANSWER_MS / 1000 - (this.now - this.phaseAt))
        draw.roundRect(g, 360, 430, 1200, 24, 12, 'rgba(0,0,0,0.15)')
        draw.roundRect(g, 360, 430, Math.max(24, 1200 * (left / (ANSWER_MS / 1000))), 24, 12, left < 2 ? '#ff4d4d' : '#2ec27e')
      }
      q.options.forEach((v, i) => {
        const x = 200 + i * 400
        const dim = reveal && i !== q.answerIndex
        g.save()
        g.globalAlpha = dim ? 0.3 : 1
        draw.roundRect(g, x, 490, 320, 220, 36, OPTION_COLORS[i], reveal && !dim ? '#fff' : undefined, 10)
        draw.text(g, String(v), x + 160, 600, 110, '#fff', 'center', 900)
        g.restore()
        if (reveal && !dim) draw.text(g, '✅', x + 290, 510, 56)
      })
      draw.text(
        g,
        this.phase === 'ask' ? `已作答 ${this.logic.answers.size} / ${this.ctx.players.length}・越快答對分數越高` : this.phase === 'done' ? '🎉 衝刺結束！' : '公布答案！',
        960,
        780,
        38,
        '#2a1d5c',
      )
    }
    this.drawPlayers(g)
  }

  private drawPlayers(g: CanvasRenderingContext2D) {
    const n = this.ctx.players.length
    const slot = 1840 / n
    const y = 1000
    this.ctx.players.forEach((p, i) => {
      const left = 40 + slot * i
      draw.roundRect(g, left + 8, y - 62, slot - 16, 124, 24, 'rgba(255,255,255,0.92)', p.hex, 5)
      const r = Math.min(36, slot * 0.14)
      draw.avatar(g, p, left + 20 + r, y, r)
      const tx = left + 32 + r * 2
      draw.text(g, p.name, tx, y - 24, Math.min(28, slot * 0.11), '#333', 'left')
      draw.text(g, `${this.logic.totals.get(p.id) ?? 0} 分`, tx, y + 18, Math.min(32, slot * 0.13), '#7b2cbf', 'left', 900)
      const a = this.logic.answers.get(p.id)
      let mark = ''
      let color = '#999'
      if (this.phase === 'ask') mark = a ? '✅' : '🤔'
      else if (!a) mark = '💤'
      else if (a.correct) {
        mark = `+${a.points}`
        color = '#2b8a3e'
      } else {
        mark = '✖'
        color = '#c92a2a'
      }
      draw.text(g, mark, left + slot - 24, y + 18, Math.min(30, slot * 0.12), color, 'right', 900)
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人沒答就是 0 分，6 秒到照樣公布
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '048-math-sprint',
  thumbnail: '➗',
  instructions: [
    '大螢幕連續出心算題：加減、九九乘法、混合運算，越來越難！',
    '在手機 4 個選項中選出答案，每題 6 秒',
    `答對越快分數越高（100～40 分），答錯 0 分；共 ${QUESTIONS} 題`,
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new MathSprint(ctx),
})
