import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ANSWER_MS, flashSeconds, FlashCountLogic, makeQuestion, QUESTIONS, type Question } from './logic'

const REVEAL = 1.15 // 公布秒數（6 題最壞情況剛好塞進 50 秒）
const AREA = { x: 140, y: 150, w: 1640, h: 760 }
const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff9f1c']

type Phase = 'wait' | 'flash' | 'ask' | 'reveal' | 'done'

class FlashCount implements MiniGame {
  private logic!: FlashCountLogic
  private c!: Canvas2D
  private now = 0
  private phase: Phase = 'wait'
  private phaseAt = 0
  private askAtMs = 0
  private closeTimer: (() => void) | null = null

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FlashCountLogic(this.ctx.players.map((p) => p.id))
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
    this.logic.begin(makeQuestion(q, this.ctx.random))
    this.setPhase('flash')
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({ prompt: `第 ${q + 1} 題：看清楚！👀`, buttons: [], locked: true })
    this.ctx.after(flashSeconds(q), () => this.phase === 'flash' && this.ask())
  }

  private ask() {
    const q = this.logic.question!
    this.setPhase('ask')
    this.logic.openAnswers()
    this.askAtMs = this.ctx.now()
    this.ctx.audio.tick()
    this.ctx.sendToPlayers({
      prompt: `剛才有幾個${q.target}？`,
      buttons: q.options.map((v, i) => ({ id: String(v), label: String(v), color: OPTION_COLORS[i] })),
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
    this.ctx.audio.success()
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const prompt = !a ? `沒作答，答案是 ${q.count}` : a.points > 0 ? `答對！+${a.points}` : `答錯，答案是 ${q.count}`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` }, [p.id])
    })
    this.ctx.after(REVEAL, () => {
      if (this.phase !== 'reveal') return
      if (this.logic.finished) this.finish()
      else this.nextQuestion()
    })
  }

  private finish() {
    if (this.phase === 'done') return
    if (this.phase === 'ask') this.logic.close()
    this.phase = 'done'
    this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', buttons: [], locked: true })
    this.ctx.end()
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'ask') return
    const value = Number(input.inputData?.id)
    if (!Number.isFinite(value)) return
    const elapsed = this.ctx.inputTime(input) - this.askAtMs
    if (!this.logic.answer(input.playerId, value, elapsed)) return
    this.ctx.sendToPlayers({ prompt: `你選了 ${value}，等待公布…`, locked: true }, [input.playerId])
    if (this.logic.allAnswered()) this.reveal()
  }

  update(_dt: number, now: number) {
    this.now = now
    if (now >= this.ctx.duration) this.finish()
    this.render()
  }

  private drawItems(g: CanvasRenderingContext2D, q: Question, highlight: boolean) {
    q.items.forEach((it) => {
      const x = AREA.x + it.x * AREA.w
      const y = AREA.y + it.y * AREA.h
      const isTarget = it.emoji === q.target
      g.save()
      g.globalAlpha = highlight && !isTarget ? 0.25 : 1
      g.translate(x, y)
      g.rotate(it.rot)
      g.font = `${Math.round(96 * it.size)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(it.emoji, 0, 0)
      g.restore()
      if (highlight && isTarget) {
        g.beginPath()
        g.arc(x, y, 64 * it.size, 0, Math.PI * 2)
        g.lineWidth = 8
        g.strokeStyle = '#ff2d55'
        g.stroke()
      }
    })
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#8be9fd', '#c3a6ff')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const q = this.logic.question
    const num = Math.max(0, this.logic.index) + 1
    draw.text(g, `第 ${num} / ${QUESTIONS} 題`, 60, 46, 36, '#2a1d5c', 'left')

    if (q && this.phase === 'flash') {
      draw.roundRect(g, AREA.x - 40, AREA.y - 40, AREA.w + 80, AREA.h + 80, 40, 'rgba(255,255,255,0.75)')
      this.drawItems(g, q, false)
    } else if (q && this.phase === 'ask') {
      draw.text(g, `剛才有幾個 ${q.target} ？`, 960, 260, 110, '#2a1d5c')
      const left = Math.max(0, ANSWER_MS / 1000 - (this.now - this.phaseAt))
      draw.roundRect(g, 560, 360, 800, 26, 13, 'rgba(0,0,0,0.2)')
      draw.roundRect(g, 560, 360, Math.max(26, 800 * (left / (ANSWER_MS / 1000))), 26, 13, left < 2 ? '#ff4d4d' : '#2ec27e')
      q.options.forEach((v, i) => {
        const x = 330 + i * 330
        draw.roundRect(g, x, 460, 270, 230, 36, OPTION_COLORS[i], '#fff', 8)
        draw.text(g, String(v), x + 135, 575, 130, '#fff')
      })
      draw.text(g, '用手機作答！越快分數越高', 960, 760, 40, '#2a1d5c')
    } else if (q && (this.phase === 'reveal' || this.phase === 'done')) {
      draw.roundRect(g, AREA.x - 40, AREA.y - 40, AREA.w + 80, AREA.h + 80, 40, 'rgba(255,255,255,0.75)')
      this.drawItems(g, q, true)
      draw.roundRect(g, 660, 90, 600, 90, 45, '#ff2d55')
      draw.text(g, `答案：${q.count} 個 ${q.target}`, 960, 136, 54, '#fff')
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
      else if (this.phase === 'reveal' || this.phase === 'done') mark = !a ? '💤' : a.points > 0 ? `+${a.points}` : `✖${a.value}`
      if (mark) draw.text(g, mark, cx + slot / 2 - 24, y, Math.min(34, slot * 0.14), a && a.points > 0 ? '#2b8a3e' : '#c92a2a', 'right')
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
  gameId: '024-flash-count',
  thumbnail: '🔢',
  instructions: [
    '大螢幕會快速閃過一群東西，只出現一下下！',
    '接著問「剛才有幾個某某？」，在手機上選出數量',
    '答對越快分數越高（100～40 分），答錯 0 分；共 6 題',
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new FlashCount(ctx),
})
