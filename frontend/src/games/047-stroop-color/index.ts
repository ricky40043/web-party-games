import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ANSWER_MS, BUTTON_HEX, COLOR_HEX, COLOR_NAME, makeRound, QUESTIONS, REVEAL_SEC, StroopLogic, WRONG_PENALTY, type Question } from './logic'

type Phase = 'wait' | 'ask' | 'reveal' | 'done'

class StroopColor implements MiniGame {
  private logic!: StroopLogic
  private round: Question[] = []
  private c!: Canvas2D
  private now = 0
  private phase: Phase = 'wait'
  private phaseAt = 0
  private askAtMs = 0
  private closeTimer: (() => void) | null = null

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new StroopLogic(this.ctx.players.map((p) => p.id))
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
    if (q.reverse) this.ctx.audio.beep(880, 0.15, 'square', 0.25)
    else this.ctx.audio.tick()
    this.ctx.sendToPlayers({
      prompt: q.reverse ? '⚠️ 反轉！選「字」的意思' : '這個字是什麼「顏色」？',
      buttons: q.buttons.map((b) => ({ id: b.id, label: COLOR_NAME[b.id], color: BUTTON_HEX[b.bg] })),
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
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const prompt = !a ? `太慢了！答案是「${COLOR_NAME[q.answer]}」` : a.correct ? `答對！+${a.points}` : `中陷阱了 ${WRONG_PENALTY}，答案是「${COLOR_NAME[q.answer]}」`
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
    const value = String(input.inputData?.id ?? '')
    const res = this.logic.answer(input.playerId, value, this.ctx.inputTime(input) - this.askAtMs)
    if (res === 'ignored') return
    if (res === 'wrong') this.ctx.audio.fail()
    else this.ctx.audio.hit()
    const a = this.logic.answers.get(input.playerId)!
    this.ctx.sendToPlayers({ prompt: a.correct ? `答對！+${a.points}` : `中陷阱了 ${WRONG_PENALTY}`, locked: true }, [input.playerId])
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
    const q = this.logic.question
    const reverse = !!q?.reverse && this.phase === 'ask'
    draw.clear(g, reverse ? '#ffb4a2' : '#fde2e4', reverse ? '#ff6b6b' : '#cddafd')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const num = Math.min(QUESTIONS, Math.max(0, this.logic.index) + 1)
    draw.roundRect(g, 40, 22, 280, 50, 25, 'rgba(0,0,0,0.25)')
    draw.text(g, `第 ${num} / ${QUESTIONS} 題`, 180, 48, 30)

    if (q) {
      // 題目指示
      if (q.reverse) {
        const wob = this.phase === 'ask' ? Math.sin(this.now * 18) * 0.02 : 0
        g.save()
        g.translate(960, 160)
        g.rotate(wob)
        draw.roundRect(g, -720, -62, 1440, 124, 62, '#ff8c1a', '#fff', 8)
        draw.text(g, '⚠️ 反轉！這次回答「字」的意思', 0, 4, 72, '#fff', 'center', 900)
        g.restore()
      } else {
        draw.roundRect(g, 360, 98, 1200, 124, 62, 'rgba(255,255,255,0.9)')
        draw.text(g, '這個字是什麼「顏色」？', 960, 164, 72, '#2a1d5c', 'center', 900)
      }

      // 顏色字卡
      draw.roundRect(g, 560, 260, 800, 460, 50, '#1b1340', 'rgba(255,255,255,0.9)', 8)
      draw.text(g, COLOR_NAME[q.word], 960, 500, 340, COLOR_HEX[q.ink], 'center', 900)

      if (this.phase === 'ask') {
        const left = Math.max(0, ANSWER_MS / 1000 - (this.now - this.phaseAt))
        draw.roundRect(g, 560, 745, 800, 26, 13, 'rgba(0,0,0,0.2)')
        draw.roundRect(g, 560, 745, Math.max(26, 800 * (left / (ANSWER_MS / 1000))), 26, 13, left < 1 ? '#ff4d4d' : '#2ec27e')
        draw.text(g, `已作答 ${this.logic.answers.size} / ${this.ctx.players.length}`, 960, 810, 34, '#2a1d5c')
      } else {
        draw.roundRect(g, 610, 740, 700, 90, 45, COLOR_HEX[q.answer], '#fff', 6)
        draw.text(g, `答案：${COLOR_NAME[q.answer]}`, 960, 786, 54, q.answer === 'yellow' ? '#3b2a00' : '#fff', 'center', 900)
      }
    }
    if (this.phase === 'done') draw.text(g, '🎉 全部完成！', 960, 870, 50, '#2a1d5c')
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
      const total = this.logic.totals.get(p.id) ?? 0
      draw.text(g, p.name, tx, y - 24, Math.min(28, slot * 0.11), '#333', 'left')
      draw.text(g, `${total} 分`, tx, y + 18, Math.min(32, slot * 0.13), total < 0 ? '#c92a2a' : '#7b2cbf', 'left', 900)
      const a = this.logic.answers.get(p.id)
      if (!a) {
        if (this.phase === 'ask') draw.text(g, '🤔', left + slot - 24, y + 18, Math.min(30, slot * 0.12), '#999', 'right')
        return
      }
      draw.text(
        g,
        a.correct ? `+${a.points}` : `${a.points}`,
        left + slot - 24,
        y + 18,
        Math.min(30, slot * 0.12),
        a.correct ? '#2b8a3e' : '#c92a2a',
        'right',
        900,
      )
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 離散作答，沒有連續狀態；斷線的人沒答就是 0 分，3 秒到照樣下一題
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '047-stroop-color',
  thumbnail: '🎨',
  instructions: [
    '大螢幕的字會用「別的顏色」寫，例如用藍色寫「紅」',
    '在手機上按「字的顏色」！按鈕看文字，不要被按鈕底色騙了',
    `出現「⚠️ 反轉」時改回答字的意思；每題 3 秒，答對 100～40 分，答錯扣 ${-WRONG_PENALTY} 分`,
  ],
  controller: { type: 'multi-button', buttons: [], columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new StroopColor(ctx),
})
