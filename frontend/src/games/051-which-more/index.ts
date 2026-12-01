import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ANSWER_SEC, CHOICE_LABEL, QUESTIONS, REVEAL_SEC, SHOW_SEC, WhichMoreLogic, makeQuestions, type Choice, type Side } from './logic'

const CHOICE_COLOR: Record<Choice, string> = { left: '#ff4d6d', right: '#3a86ff', same: '#9b5de5' }
const AREAS = {
  left: { x: 60, y: 120, w: 870, h: 790, bg: 'rgba(255,240,245,0.92)', edge: '#ff4d6d' },
  right: { x: 990, y: 120, w: 870, h: 790, bg: 'rgba(235,244,255,0.92)', edge: '#3a86ff' },
}

type Phase = 'wait' | 'show' | 'cover' | 'reveal' | 'done'

class WhichMore implements MiniGame {
  private logic!: WhichMoreLogic
  private c!: Canvas2D
  private now = 0
  private phase: Phase = 'wait'
  private phaseAt = 0
  private askAtMs = 0
  private timers: (() => void)[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new WhichMoreLogic(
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

  private clearTimers() {
    this.timers.forEach((t) => t())
    this.timers = []
  }

  private nextQuestion() {
    if (!this.logic.begin()) return this.finish()
    const q = this.logic.question!
    this.setPhase('show')
    this.askAtMs = this.ctx.now()
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({
      prompt: `第 ${this.logic.index + 1} 題：哪邊比較多？`,
      buttons: q.choices.map((c) => ({ id: c, label: CHOICE_LABEL[c], color: CHOICE_COLOR[c] })),
      columns: q.choices.length,
      locked: false,
    })
    this.timers.push(
      this.ctx.after(SHOW_SEC, () => {
        if (this.phase !== 'show') return
        this.setPhase('cover')
        this.ctx.audio.tick()
      }),
      this.ctx.after(ANSWER_SEC, () => this.reveal()),
    )
  }

  private reveal() {
    if (this.phase !== 'show' && this.phase !== 'cover') return
    this.clearTimers()
    this.logic.close()
    this.setPhase('reveal')
    const q = this.logic.question!
    const ans = CHOICE_LABEL[q.answer]
    this.ctx.audio.success()
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const prompt = !a ? `沒作答，答案是「${ans}」` : a.points > 0 ? `答對！+${a.points}` : `答錯，答案是「${ans}」`
      this.ctx.sendToPlayers({ prompt, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` }, [p.id])
    })
    this.timers.push(
      this.ctx.after(REVEAL_SEC, () => {
        if (this.phase !== 'reveal') return
        if (this.logic.finished) this.finish()
        else this.nextQuestion()
      }),
    )
  }

  private finish() {
    if (this.phase === 'done') return
    this.clearTimers()
    this.logic.close()
    this.phase = 'done'
    this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', buttons: [], locked: true })
    this.ctx.end()
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || (this.phase !== 'show' && this.phase !== 'cover')) return
    const choice = String(input.inputData?.id) as Choice
    const elapsed = this.ctx.inputTime(input) - this.askAtMs
    if (!this.logic.answer(input.playerId, choice, elapsed)) return
    this.ctx.sendToPlayers({ prompt: `你選了「${CHOICE_LABEL[choice]}」，等待公布…`, locked: true }, [input.playerId])
    if (this.logic.allAnswered()) this.reveal()
  }

  update(_dt: number, now: number) {
    this.now = now
    if (now >= this.ctx.duration) this.finish()
    this.render()
  }

  private drawSide(g: CanvasRenderingContext2D, side: Side, key: 'left' | 'right', covered: boolean, win: boolean) {
    const a = AREAS[key]
    draw.roundRect(g, a.x, a.y, a.w, a.h, 40, a.bg, win ? '#2ec27e' : a.edge, win ? 14 : 6)
    if (covered) {
      draw.roundRect(g, a.x + 10, a.y + 10, a.w - 20, a.h - 20, 32, '#5a189a')
      for (let i = 0; i < 6; i++) draw.roundRect(g, a.x + 40 + i * 140, a.y + 10, 60, a.h - 20, 0, 'rgba(255,255,255,0.06)')
      draw.text(g, '？', a.x + a.w / 2, a.y + a.h / 2, 260, 'rgba(255,255,255,0.85)')
      return
    }
    const pad = 60
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (const it of side.items) {
      g.save()
      g.translate(a.x + pad + it.x * (a.w - pad * 2), a.y + pad + it.y * (a.h - pad * 2))
      g.rotate(it.rot)
      g.font = `${Math.round(78 * it.size)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
      g.fillText(side.emoji, 0, 0)
      g.restore()
    }
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#caffbf', '#9bf6ff')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `第 ${Math.max(0, this.logic.index) + 1} / ${QUESTIONS} 題`, 60, 46, 36, '#1d3557', 'left')
    const q = this.logic.question
    if (q) {
      const reveal = this.phase === 'reveal' || this.phase === 'done'
      const covered = this.phase === 'cover'
      this.drawSide(g, q.left, 'left', covered, reveal && q.answer !== 'right')
      this.drawSide(g, q.right, 'right', covered, reveal && q.answer !== 'left')
      draw.roundRect(g, 900, 470, 120, 120, 60, '#ffd23f', '#fff', 6)
      draw.text(g, reveal && q.answer === 'same' ? '＝' : 'VS', 960, 530, 46, '#5a189a')
      if (this.phase === 'show') {
        const left = Math.max(0, SHOW_SEC - (this.now - this.phaseAt))
        draw.roundRect(g, 760, 74, 400, 20, 10, 'rgba(0,0,0,0.15)')
        draw.roundRect(g, 760, 74, Math.max(20, 400 * (left / SHOW_SEC)), 20, 10, '#ff9f1c')
      }
      if (covered) draw.text(g, '蓋起來了！快在手機上作答', 960, 860, 44, '#ffd23f')
      if (reveal) {
        draw.roundRect(g, AREAS.left.x + 300, 80, 270, 90, 45, '#ff4d6d', '#fff', 5)
        draw.text(g, `${q.left.count} 個`, AREAS.left.x + 435, 125, 54, '#fff')
        draw.roundRect(g, AREAS.right.x + 300, 80, 270, 90, 45, '#3a86ff', '#fff', 5)
        draw.text(g, `${q.right.count} 個`, AREAS.right.x + 435, 125, 54, '#fff')
      }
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
      if (this.phase === 'show' || this.phase === 'cover') mark = a ? '✅' : '🤔'
      else if (this.phase === 'reveal' || this.phase === 'done') mark = !a ? '💤' : a.points > 0 ? `+${a.points}` : '✖'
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
  gameId: '051-which-more',
  thumbnail: '⚖️',
  instructions: [
    '大螢幕左右兩邊各有一堆東西，只給你看 2.5 秒就蓋起來！',
    '用手機選「左邊多」或「右邊多」，偶爾會多一個「一樣多」',
    '小心：東西小、擠在一起的那邊不一定比較少！答對越快分數越高（100～40 分）；共 10 題',
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new WhichMore(ctx),
})
