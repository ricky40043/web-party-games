import { defineGame, draw, type Canvas2D, type ControllerButton, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  ANSWER_SEC,
  GRID_COLS,
  GRID_ROWS,
  ITEM_NAMES,
  ObservationLogic,
  QUESTION_COUNT,
  REVEAL_SEC,
  TOTAL_SEC,
  VIEW_SEC,
  type Question,
  type Scene,
} from './logic'

const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#f4a100']
const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"'

class ObservationTest implements MiniGame {
  private logic!: ObservationLogic
  private c!: Canvas2D
  private now = 0

  constructor(private ctx: GameContext) {
    // 5 題 ×（看 4 + 答 8 + 公布 3）= 75 秒；全員答完會提早進下一題
    ctx.duration = TOTAL_SEC
  }

  initialize() {
    this.logic = new ObservationLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.advance()
  }

  private buttonsFor(q: Question): ControllerButton[] {
    return q.options.map((label, i) => ({
      id: String(i),
      label,
      color: OPTION_COLORS[i % OPTION_COLORS.length],
      hint: ITEM_NAMES[label],
    }))
  }

  private totalText(id: string) {
    return `總分 ${this.logic.players.get(id)?.total ?? 0}`
  }

  /** 推進階段並通知手機 */
  private advance() {
    const ev = this.logic.tick(this.now, this.ctx.now())
    if (!ev) return
    const q = this.logic.question
    const n = this.logic.index + 1
    if (ev === 'view') {
      this.ctx.audio.whoosh()
      this.ctx.sendToPlayers({ prompt: `第 ${n} 題：👀 仔細看主畫面！`, buttons: [], locked: true })
    } else if (ev === 'answer' && q) {
      this.ctx.audio.tick()
      this.ctx.sendToPlayers({ prompt: q.prompt, buttons: this.buttonsFor(q), locked: false })
    } else if (ev === 'reveal' && q) {
      this.ctx.audio.success()
      const right = q.options[q.answer]
      this.logic.players.forEach((p, id) => {
        const mark = !p.answered ? '⌛ 沒作答' : p.answered.points > 0 ? `✅ +${p.answered.points}` : '❌ 答錯'
        this.ctx.sendToPlayers(
          { prompt: `正解：${right}`, buttons: [], locked: true, score: `${mark}（${this.totalText(id)}）` },
          [id],
        )
      })
    } else if (ev === 'done') {
      this.ctx.sendToPlayers({ prompt: '測驗結束！看主畫面', buttons: [], locked: true })
      this.ctx.end()
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const choice = Number(input.inputData?.id)
    const pts = this.logic.answer(input.playerId, choice, this.ctx.inputTime(input))
    if (pts === null) return
    this.ctx.audio.beep(660, 0.08)
    // 這一下讓全員答完的話，下一個 frame 就會公布，不用再送一次
    if (!this.logic.allAnswered()) {
      this.ctx.sendToPlayers({ prompt: '已作答，等待公布…', locked: true }, [input.playerId])
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    this.advance()
    this.render()
  }

  // ---------- 繪圖 ----------

  private drawScene(scene: Scene, x: number, y: number, w: number, h: number, highlight?: string) {
    const { g } = this.c
    const cw = w / GRID_COLS
    const ch = h / GRID_ROWS
    const pad = Math.min(cw, ch) * 0.05
    draw.roundRect(g, x - 12, y - 12, w + 24, h + 24, 24, 'rgba(255,255,255,0.9)')
    scene.cellColors.forEach((color, i) => {
      const cx = x + (i % GRID_COLS) * cw
      const cy = y + Math.floor(i / GRID_COLS) * ch
      draw.roundRect(g, cx + pad, cy + pad, cw - pad * 2, ch - pad * 2, 16, color)
    })
    const size = Math.min(cw, ch) * 0.55
    for (const it of scene.items) {
      const cx = x + (it.cell % GRID_COLS) * cw + cw / 2 + it.jx * cw * 0.12
      const cy = y + Math.floor(it.cell / GRID_COLS) * ch + ch / 2 + it.jy * ch * 0.12
      if (highlight && it.emoji === highlight) {
        g.beginPath()
        g.arc(cx, cy, size * 0.75, 0, Math.PI * 2)
        g.strokeStyle = draw.palette.red
        g.lineWidth = 6
        g.stroke()
      }
      g.save()
      g.translate(cx, cy)
      g.rotate(it.rot)
      g.font = `${Math.round(size)}px ${EMOJI_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(it.emoji, 0, size * 0.05)
      g.restore()
    }
  }

  private drawOptions(q: Question, x: number, y: number, w: number, h: number, reveal: boolean) {
    const { g } = this.c
    const n = q.options.length
    const cols = n <= 2 ? n : 2
    const rows = Math.ceil(n / cols)
    const gap = 20
    const bw = (w - gap * (cols - 1)) / cols
    const bh = (h - gap * (rows - 1)) / rows
    q.options.forEach((label, i) => {
      const bx = x + (i % cols) * (bw + gap)
      const by = y + Math.floor(i / cols) * (bh + gap)
      const isRight = i === q.answer
      const fill = reveal && !isRight ? 'rgba(255,255,255,0.18)' : OPTION_COLORS[i % OPTION_COLORS.length]
      draw.roundRect(g, bx, by, bw, bh, 24, fill, reveal && isRight ? '#fff' : undefined, 8)
      const isEmoji = !!ITEM_NAMES[label]
      g.font = `${Math.round(Math.min(bh * 0.5, 90))}px ${isEmoji ? EMOJI_FONT : '"PingFang TC","Noto Sans TC",system-ui,sans-serif'}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = '#fff'
      if (isEmoji) g.fillText(label, bx + bw / 2, by + bh / 2)
      else draw.text(g, label, bx + bw / 2, by + bh / 2, Math.min(bh * 0.5, 90), '#fff')
      if (reveal && isRight) draw.text(g, '✔ 正解', bx + bw - 90, by + 34, 30, '#fff')
    })
  }

  /** 玩家狀態列：作答中只顯示「已作答」，公布時顯示得分 */
  private drawPlayers(x: number, y: number, w: number, h: number, reveal: boolean) {
    const { g } = this.c
    const players = this.ctx.players
    const rowH = Math.min(90, h / players.length)
    players.forEach((p, i) => {
      const st = this.logic.players.get(p.id)!
      const cy = y + rowH * i + rowH / 2
      draw.roundRect(g, x, cy - rowH / 2 + 4, w, rowH - 8, 18, 'rgba(0,0,0,0.25)')
      const r = rowH * 0.32
      draw.avatar(g, p, x + 16 + r, cy, r)
      draw.text(g, p.name, x + 36 + r * 2, cy, Math.min(32, rowH * 0.38), '#fff', 'left')
      let mark: string
      let color = '#fff'
      if (reveal) {
        if (!st.answered) mark = '⌛'
        else if (st.answered.points > 0) {
          mark = `+${st.answered.points}`
          color = draw.palette.green
        } else {
          mark = '✗'
          color = draw.palette.red
        }
      } else mark = st.answered ? '✔ 已作答' : st.active ? '思考中…' : '離線'
      draw.text(g, mark, x + w - 170, cy, Math.min(32, rowH * 0.38), color, 'right')
      draw.text(g, `${st.total}`, x + w - 20, cy, Math.min(34, rowH * 0.4), draw.palette.gold, 'right')
    })
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#47c6ff', '#7b5cff')
    const L = this.logic
    const q = L.question
    const t = this.now - L.phaseStart
    const total = L.phase === 'view' ? VIEW_SEC : L.phase === 'answer' ? ANSWER_SEC : REVEAL_SEC
    if (L.phase === 'view' || L.phase === 'answer' || L.phase === 'reveal') draw.timerBar(g, total - t, total)
    if (q) draw.text(g, `第 ${L.index + 1} / ${QUESTION_COUNT} 題`, 40, 46, 38, '#fff', 'left')

    if (L.phase === 'idle' || !q) {
      draw.text(g, '準備好你的眼睛 👀', 960, 540, 80)
      return
    }
    if (L.phase === 'view') {
      draw.text(g, '👀 記住畫面上的東西！', 1880, 46, 38, '#fff', 'right')
      this.drawScene(q.scene, 160, 120, 1600, 920)
      return
    }
    if (L.phase === 'answer') {
      draw.roundRect(g, 60, 110, 1100, 940, 40, 'rgba(0,0,0,0.25)')
      draw.text(g, '❓', 610, 260, 140)
      draw.text(g, q.prompt, 610, 430, 64, '#fff')
      this.drawOptions(q, 100, 520, 1020, 490, false)
      this.drawPlayers(1200, 110, 680, 940, false)
      return
    }
    if (L.phase === 'reveal') {
      this.drawScene(q.scene, 60, 130, 1140, 600, q.target)
      draw.text(g, q.prompt, 630, 800, 46, '#fff')
      this.drawOptions(q, 60, 850, 1140, 200, true)
      this.drawPlayers(1240, 110, 640, 940, true)
      return
    }
    // done
    draw.text(g, '🎉 測驗結束！', 960, 400, 96)
    draw.text(g, '看看誰的眼睛最利', 960, 540, 56, '#fff')
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.setActive(playerId, false)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setActive(playerId, true)
    const q = this.logic.question
    const st = this.logic.players.get(playerId)
    if (this.logic.phase === 'answer' && q && !st?.answered) {
      this.ctx.sendToPlayers({ prompt: q.prompt, buttons: this.buttonsFor(q), locked: false }, [playerId])
    } else {
      this.ctx.sendToPlayers({ prompt: '等待下一題…', buttons: [], locked: true, score: this.totalText(playerId) }, [playerId])
    }
  }

  getResult() {
    if (!this.logic.isOver()) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '008-observation-test',
  thumbnail: '🔍',
  instructions: [
    `每題主畫面先顯示一幅圖 ${VIEW_SEC} 秒，記住上面有什麼`,
    `圖蓋掉後回答問題，在手機上點選答案（限時 ${ANSWER_SEC} 秒，每題只能答一次）`,
    `答對越快分數越高（最高 100、最低 30），答錯 0 分；共 ${QUESTION_COUNT} 題`,
  ],
  controller: { type: 'multi-button', buttons: [] },
  scoring: { unit: '分' },
  create: (ctx) => new ObservationTest(ctx),
})
