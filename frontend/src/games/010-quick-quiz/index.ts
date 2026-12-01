import { defineGame, draw, type Canvas2D, type ControllerButton, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ANSWER_SEC, pickQuestions, QuickQuizLogic, REVEAL_SEC, ROUND_SIZE, WRONG_PENALTY } from './logic'
import { QUESTIONS } from './questions'

/** 選項顏色：主畫面與手機按鈕一致 */
const CHOICE_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#f4a100']
const CHOICE_MARKS = ['▲', '●', '■', '◆']

class QuickQuiz implements MiniGame {
  private logic!: QuickQuizLogic
  private c!: Canvas2D
  private now = 0
  /** 每人最近一次作答的遊戲時間，用來畫彈跳 */
  private answeredAt = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    const items = pickQuestions(QUESTIONS, this.ctx.random, ROUND_SIZE)
    this.logic = new QuickQuizLogic(
      this.ctx.players.map((p) => p.id),
      items,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.advance(0)
  }

  private advance(now: number) {
    const ev = this.logic.tick(now, this.ctx.now())
    if (ev === 'next') this.sendQuestion()
    else if (ev === 'reveal') this.sendReveal()
    else if (ev === 'end') {
      this.ctx.sendToPlayers({ prompt: '作答結束！', locked: true })
      this.ctx.end()
    }
  }

  private sendQuestion() {
    const item = this.logic.current!
    const buttons: ControllerButton[] = item.choices.map((label, i) => ({
      id: String(i),
      label: `${CHOICE_MARKS[i]} ${label}`,
      color: CHOICE_COLORS[i],
    }))
    this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({ prompt: item.question, buttons, columns: 1, locked: false })
  }

  private sendReveal() {
    const item = this.logic.current
    if (!item) return
    const right = item.choices[item.answerIndex]
    const anyCorrect = [...this.logic.answers.values()].some((a) => a.correct)
    if (anyCorrect) this.ctx.audio.success()
    else this.ctx.audio.fail()
    // 每人一則：正解、本題得分、總分
    this.ctx.players.forEach((p) => {
      const a = this.logic.answers.get(p.id)
      const total = this.logic.stats.get(p.id)!.score
      const gain = !a ? '沒作答' : a.correct ? `答對 +${a.points}` : `答錯 ${WRONG_PENALTY}`
      this.ctx.sendToPlayers({ prompt: `正解：${right}`, locked: true, score: `${gain}｜總分 ${total}` }, [p.id])
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const choice = Number(input.inputData?.id)
    const res = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input))
    if (res === 'ignored') return
    this.answeredAt.set(input.playerId, this.now)
    if (res === 'wrong') {
      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ locked: true, score: `答錯了 ${WRONG_PENALTY}，等待公布…` }, [input.playerId])
    } else {
      this.ctx.audio.tick()
      this.ctx.sendToPlayers({ locked: true, score: '已作答，等待公布…' }, [input.playerId])
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.logic.phase !== 'idle') this.advance(now)
    this.render()
  }

  // ---------- 繪圖 ----------

  private render() {
    const { g } = this.c
    draw.clear(g, '#ffb347', '#ff5ca8')
    this.drawConfetti(g)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    const item = this.logic.current
    const qNo = Math.min(this.logic.index + 1, ROUND_SIZE)
    draw.roundRect(g, 40, 22, 260, 50, 25, 'rgba(0,0,0,0.3)')
    draw.text(g, this.logic.phase === 'idle' ? '準備搶答！' : `第 ${Math.max(1, qNo)} / ${ROUND_SIZE} 題`, 170, 48, 30)

    if (!item && this.logic.phase === 'done') {
      draw.text(g, '🎉 作答結束！', 960, 450, 110, '#fff')
    } else if (!item || this.logic.phase === 'idle') {
      draw.text(g, '⚡ 極速搶答 ⚡', 960, 420, 110, '#fff')
      draw.text(g, '看題目，用手機選答案，越快答對分數越高！', 960, 560, 46, '#fff')
    } else {
      this.drawQuestion(g, item.question)
      this.drawChoices(g, item.choices, item.answerIndex)
    }
    this.drawScoreboard(g)
  }

  private drawConfetti(g: CanvasRenderingContext2D) {
    // 背景的彩色小圓點（以固定座標隨時間漂動，不用亂數，每格一致）
    for (let i = 0; i < 28; i++) {
      const x = (i * 263 + this.now * 30 * ((i % 3) + 1)) % 1980
      const y = (i * 151) % 1080
      g.beginPath()
      g.arc(x - 30, y, 8 + (i % 4) * 4, 0, Math.PI * 2)
      g.fillStyle = `rgba(255,255,255,${0.08 + (i % 3) * 0.04})`
      g.fill()
    }
  }

  private drawQuestion(g: CanvasRenderingContext2D, question: string) {
    draw.roundRect(g, 120, 90, 1680, 230, 36, '#ffffff', 'rgba(0,0,0,0.15)', 6)
    // 題目太長就縮小字級
    let size = 76
    g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    while (g.measureText(question).width > 1560 && size > 40) {
      size -= 4
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    }
    draw.text(g, question, 960, 195, size, '#3b2a7a', 'center', 900)

    // 本題倒數
    const phase = this.logic.phase
    const elapsed = this.now - this.logic.phaseStartedAt
    if (phase === 'question') {
      const left = Math.max(0, ANSWER_SEC - elapsed)
      const ratio = left / ANSWER_SEC
      draw.roundRect(g, 160, 290, 1600, 16, 8, 'rgba(59,42,122,0.15)')
      draw.roundRect(g, 160, 290, Math.max(16, 1600 * ratio), 16, 8, left < 2 ? draw.palette.red : '#7b5cff')
      const answered = this.logic.answers.size
      draw.text(g, `已作答 ${answered} / ${this.ctx.players.length}`, 1760, 120, 26, '#7b5cff', 'right')
    } else if (phase === 'reveal' || phase === 'done') {
      const t = Math.min(1, elapsed / REVEAL_SEC)
      draw.text(g, '公布答案！', 1760, 120, 26, '#ff4d6d', 'right')
      draw.roundRect(g, 160, 290, 1600 * t, 16, 8, 'rgba(255,77,109,0.5)')
    }
  }

  private drawChoices(g: CanvasRenderingContext2D, choices: string[], answerIndex: number) {
    const reveal = this.logic.phase !== 'question'
    const boxW = 820
    const boxH = 200
    const lefts = [120, 980]
    const tops = [350, 575]
    choices.forEach((label, i) => {
      const x = lefts[i % 2]
      const y = tops[Math.floor(i / 2)]
      const isRight = i === answerIndex
      const pulse = reveal && isRight ? 1 + Math.sin(this.now * 10) * 0.015 : 1
      g.save()
      g.translate(x + boxW / 2, y + boxH / 2)
      g.scale(pulse, pulse)
      g.globalAlpha = reveal && !isRight ? 0.35 : 1
      draw.roundRect(g, -boxW / 2, -boxH / 2 + 8, boxW, boxH, 32, 'rgba(0,0,0,0.25)')
      draw.roundRect(g, -boxW / 2, -boxH / 2, boxW, boxH, 32, CHOICE_COLORS[i], reveal && isRight ? '#fff' : undefined, 10)
      draw.text(g, CHOICE_MARKS[i], -boxW / 2 + 70, 0, 56, 'rgba(255,255,255,0.9)')
      let size = 64
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      while (g.measureText(label).width > boxW - 200 && size > 32) {
        size -= 4
        g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      }
      draw.text(g, label, 20, reveal ? -22 : 0, size, '#fff', 'center', 900)
      if (reveal && isRight) draw.text(g, '✅', boxW / 2 - 60, -boxH / 2 + 50, 56)
      g.restore()

      // 公布時：選這個答案的玩家頭像與得分
      if (reveal) {
        const pickers = this.ctx.players.filter((p) => this.logic.answers.get(p.id)?.choice === i)
        const r = pickers.length > 5 ? 20 : 26
        pickers.forEach((p, k) => {
          const a = this.logic.answers.get(p.id)!
          const cx = x + boxW / 2 - ((pickers.length - 1) * (r * 2 + 30)) / 2 + k * (r * 2 + 30)
          const cy = y + boxH - 50
          draw.avatar(g, p, cx, cy, r)
          draw.text(g, a.points > 0 ? `+${a.points}` : `${a.points}`, cx, cy + r + 14, 22, a.points > 0 ? '#fff9c4' : '#2a0010')
        })
      }
    })
  }

  private drawScoreboard(g: CanvasRenderingContext2D) {
    const n = this.ctx.players.length
    const top = 810
    const h = 250
    const left = 40
    const w = (1920 - left * 2) / n
    const ranking = [...this.ctx.players].sort((a, b) => this.logic.stats.get(b.id)!.score - this.logic.stats.get(a.id)!.score)
    const leaderScore = this.logic.stats.get(ranking[0].id)!.score
    this.ctx.players.forEach((p, i) => {
      const s = this.logic.stats.get(p.id)!
      const cx = left + w * i + w / 2
      const ans = this.logic.answers.get(p.id)
      const since = this.now - (this.answeredAt.get(p.id) ?? -9)
      const hop = since < 0.2 ? Math.sin((since / 0.2) * Math.PI) * 18 : 0
      draw.roundRect(g, left + w * i + 8, top, w - 16, h - 20, 26, 'rgba(255,255,255,0.92)', p.hex, 6)
      const r = Math.min(42, w * 0.18)
      draw.avatar(g, p, cx, top + 60 - hop, r)
      if (s.score === leaderScore && s.score > 0) draw.text(g, '👑', cx + r * 0.9, top + 18, 34)
      const nameSize = Math.min(30, (w - 30) / Math.max(2, p.name.length))
      draw.text(g, p.name, cx, top + 125, nameSize, '#3b2a7a')
      draw.text(g, `${s.score}`, cx, top + 175, 44, s.score < 0 ? '#e0304e' : '#3b2a7a', 'center', 900)
      // 作答狀態：作答中只顯示「已答」，不洩漏答案
      if (this.logic.phase === 'question') {
        draw.text(g, ans ? '✅ 已答' : '🤔 思考中', cx, top + 212, 22, ans ? '#2ec27e' : '#999')
      } else if (ans) {
        draw.text(g, ans.correct ? `答對 +${ans.points}` : `答錯 ${ans.points}`, cx, top + 212, 22, ans.correct ? '#2ec27e' : '#e0304e')
      } else if (this.logic.phase === 'reveal') {
        draw.text(g, '沒作答', cx, top + 212, 22, '#999')
      }
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 搶答沒有連續輸入；斷線的人只是這題沒作答，不會卡住流程（7 秒到就公布）
  }

  getResult() {
    if (!this.logic.isOver()) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '010-quick-quiz',
  thumbnail: '⚡',
  instructions: [
    `共 ${ROUND_SIZE} 題，看大螢幕的題目，在手機上點選同顏色的答案`,
    '答對依搶答先後得 100 / 70 / 50 / 30 / 20… 分',
    `答錯扣 ${-WRONG_PENALTY} 分，每題只能作答一次！`,
  ],
  controller: { type: 'multi-button', buttons: [], columns: 1 },
  scoring: { unit: '分' },
  create: (ctx) => new QuickQuiz(ctx),
})
