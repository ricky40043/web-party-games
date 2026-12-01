import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { CopyClapLogic, makePattern, NOTE_COUNTS, patternLength, ROUNDS, type Judgement } from './logic'

const INTRO = 0.9 // 每輪開頭「仔細聽」
const DEMO_TAIL = 0.6 // 示範最後一個音之後的停頓
const PLAY_SLACK = 2.5 // 玩家作答時間 = 節奏長度 + 這個
const RESULT = 1.8 // 每輪公布
const LANE_FREQ = [880, 220]
const LANE_COLOR = ['#ff4d6d', '#3a86ff']
const LANE_NAME = ['高音', '低音']

type Phase = 'wait' | 'intro' | 'demo' | 'play' | 'result' | 'done'

class CopyClap implements MiniGame {
  private logic!: CopyClapLogic
  private c!: Canvas2D
  private now = 0
  private phase: Phase = 'wait'
  private lit: [number, number] = [-9, -9] // 每顆鼓亮到何時（遊戲秒）
  private lastTapAt = new Map<string, number>()
  private playEnd: (() => void) | null = null
  private demoNote = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CopyClapLogic(this.ctx.players.map((p) => p.id))
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.beginRound()
  }

  private setPhase(p: Phase) {
    this.phase = p
  }

  private beginRound() {
    const r = this.logic.round + 1
    const pattern = makePattern(NOTE_COUNTS[r], this.ctx.random)
    this.logic.startRound(pattern)
    this.lastTapAt.clear()
    this.demoNote = -1
    this.setPhase('intro')
    this.ctx.sendToPlayers({ prompt: `第 ${r + 1} 輪：仔細聽…`, locked: true })
    this.ctx.after(INTRO, () => {
      if (this.phase === 'done') return
      this.setPhase('demo')
      pattern.forEach((note, i) => {
        this.ctx.after(note.t / 1000, () => {
          if (this.phase !== 'demo') return
          this.demoNote = i
          this.lit[note.lane] = this.ctx.gameTime() + 0.22
          this.ctx.audio.beep(LANE_FREQ[note.lane], 0.18, note.lane === 0 ? 'triangle' : 'square', 0.12)
        })
      })
      this.ctx.after(patternLength(pattern) / 1000 + DEMO_TAIL, () => this.phase === 'demo' && this.openPlay())
    })
  }

  private openPlay() {
    this.setPhase('play')
    this.logic.openInput()
    this.ctx.sendToPlayers({ prompt: `換你！第 ${this.logic.round + 1} 輪（左高音・右低音）`, locked: false })
    this.ctx.audio.tick()
    this.playEnd = this.ctx.after(patternLength(this.logic.pattern) / 1000 + PLAY_SLACK, () => this.closeRound())
  }

  private closeRound() {
    if (this.phase !== 'play') return
    this.playEnd?.()
    this.playEnd = null
    const res = this.logic.closeRound()
    this.setPhase('result')
    this.ctx.audio.success()
    this.ctx.players.forEach((p) => {
      const j = res.get(p.id)!
      this.ctx.sendToPlayers(
        { prompt: `本輪 +${j.points} 分（完美 ${j.perfect}）`, locked: true, score: `總分 ${this.logic.totals.get(p.id)}` },
        [p.id],
      )
    })
    this.ctx.after(RESULT, () => {
      if (this.phase === 'done') return
      if (this.logic.finished) {
        this.setPhase('done')
        this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
        this.ctx.end()
      } else this.beginRound()
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'beat' || this.phase !== 'play') return
    const lane = Number(input.inputData?.lane)
    if (!this.logic.tap(input.playerId, lane, this.ctx.inputTime(input))) return
    this.lastTapAt.set(input.playerId, this.now)
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.phase === 'play' && this.logic.everyoneDone()) {
      // 大家都拍完了，最後一下之後再等一下（可能還有人在補拍）就收卷
      const last = Math.max(...[...this.lastTapAt.values()])
      if (now - last > 0.9) this.closeRound()
    }
    if (now >= this.ctx.duration && this.phase !== 'done') {
      if (this.phase === 'play') this.closeRound()
      this.phase = 'done'
      this.ctx.end()
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#ffb347', '#ff6f91')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const round = Math.max(0, this.logic.round) + 1
    const title =
      this.phase === 'intro' || this.phase === 'demo'
        ? `第 ${round} / ${ROUNDS} 輪・仔細聽 👂`
        : this.phase === 'play'
          ? `換你們拍！👏（${this.logic.pattern.length} 下）`
          : this.phase === 'result'
            ? `第 ${round} 輪結果`
            : this.phase === 'done'
              ? '結束！'
              : '跟我拍拍'
    draw.text(g, title, 960, 120, 56, '#fff')

    // 兩顆鼓
    ;[0, 1].forEach((lane) => {
      const x = lane === 0 ? 700 : 1220
      const y = 330
      const on = this.now < this.lit[lane]
      const r = on ? 150 : 135
      if (on) {
        g.beginPath()
        g.arc(x, y, r + 30, 0, Math.PI * 2)
        g.fillStyle = 'rgba(255,255,255,0.45)'
        g.fill()
      }
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fillStyle = on ? '#fff3b0' : LANE_COLOR[lane]
      g.fill()
      g.lineWidth = 12
      g.strokeStyle = '#5b2a00'
      g.stroke()
      g.beginPath()
      g.arc(x, y, r * 0.7, 0, Math.PI * 2)
      g.lineWidth = 4
      g.strokeStyle = 'rgba(91,42,0,0.35)'
      g.stroke()
      draw.text(g, lane === 0 ? '🔔' : '🥁', x, y - 10, 90)
      draw.text(g, `${LANE_NAME[lane]}（${lane === 0 ? '左' : '右'}）`, x, y + r + 34, 34, '#fff')
    })

    // 示範／公布時顯示節奏譜
    if (this.phase === 'demo' || this.phase === 'result' || this.phase === 'play') {
      this.drawScore(g, 960, 540)
    }

    // 玩家卡片
    const cells = draw.grid(this.ctx.players.length, 600, 1060, 40, 1880)
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const pad = 10
      const x = cell.x + pad
      const y = cell.y + pad
      const w = cell.w - pad * 2
      const h = cell.h - pad * 2
      draw.roundRect(g, x, y, w, h, 22, 'rgba(255,255,255,0.88)', p.hex, 6)
      const ar = Math.min(40, h * 0.22)
      draw.avatar(g, p, x + ar + 16, y + ar + 14, ar)
      draw.text(g, p.name, x + ar * 2 + 30, y + ar + 14, Math.min(32, h * 0.16), '#333', 'left')
      draw.text(g, `${this.logic.totals.get(p.id) ?? 0} 分`, x + w - 18, y + ar + 14, Math.min(36, h * 0.18), '#d6336c', 'right')
      const rowY = y + h * 0.7
      if (this.phase === 'result' || this.phase === 'done') {
        const j = this.logic.lastRound.get(p.id)
        if (j) this.drawJudgement(g, j, x + 18, rowY, w - 36, h)
      } else if (this.phase === 'play') {
        const taps = this.logic.taps.get(p.id) ?? []
        const n = this.logic.pattern.length
        const step = Math.min(34, (w - 36) / Math.max(n, taps.length, 1))
        for (let k = 0; k < Math.max(n, taps.length); k++) {
          const cx = x + 18 + step * k + step / 2
          g.beginPath()
          g.arc(cx, rowY, step * 0.36, 0, Math.PI * 2)
          if (k < taps.length) {
            g.fillStyle = LANE_COLOR[taps[k].lane]
            g.fill()
          } else {
            g.lineWidth = 3
            g.strokeStyle = '#bbb'
            g.stroke()
          }
        }
      } else {
        draw.text(g, '👂 聽…', x + w / 2, rowY, Math.min(30, h * 0.16), '#888')
      }
    })
  }

  /** 節奏譜：兩行（高／低），示範時亮到目前的音 */
  private drawScore(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const p = this.logic.pattern
    const len = Math.max(1, patternLength(p))
    const width = 900
    const left = cx - width / 2
    draw.roundRect(g, left - 30, cy - 40, width + 60, 80, 20, 'rgba(0,0,0,0.18)')
    p.forEach((note, i) => {
      const x = left + (note.t / len) * width
      const y = cy + (note.lane === 0 ? -16 : 16)
      const shown = this.phase !== 'demo' || i <= this.demoNote
      g.beginPath()
      g.arc(x, y, 14, 0, Math.PI * 2)
      g.fillStyle = shown ? LANE_COLOR[note.lane] : 'rgba(255,255,255,0.35)'
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#fff'
      g.stroke()
    })
  }

  private drawJudgement(g: CanvasRenderingContext2D, j: Judgement, x: number, y: number, w: number, h: number) {
    const marks = j.perNote.map((v) => (v === 3 ? '🌟' : v === 2 ? '⭐' : v === 1 ? '👍' : '❌'))
    const size = Math.min(30, h * 0.15, (w - 110) / Math.max(1, marks.length))
    marks.forEach((m, k) => draw.text(g, m, x + size * k + size / 2, y, size))
    const extra = j.extra ? ` 多${j.extra}` : ''
    draw.text(g, `+${j.points}${extra}`, x + w, y, Math.min(32, h * 0.16), '#2b8a3e', 'right')
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 離散輸入，沒有連續狀態要歸零；斷線的人這輪沒拍就是 0 分
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '020-copy-clap',
  thumbnail: '👏',
  instructions: [
    '先聽大螢幕示範一段節奏：左鼓高音、右鼓低音',
    '手機顯示「換你！」後照著拍，從你的第一下開始對拍子',
    '同一顆鼓且時間越準分數越高（3／2／1 分），拍錯鼓不給分、多拍扣 1 分',
    '共 4 輪，一輪比一輪長',
  ],
  controller: { type: 'rhythm', lanes: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new CopyClap(ctx),
})
