import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  BEAT_MS,
  BPM,
  generateChart,
  generateMusic,
  JUDGMENT_LABEL,
  KitchenRhythmLogic,
  LEAD_MS,
  type Judgment,
  type Tone,
} from './logic'

const JUDGE_X = 360
const PX_PER_MS = 0.8
const HW_TOP = 100
const HW_ROW = 132 // 三條軌的高度
const LANE_COLOR = ['#ff4d6d', '#3a86ff', '#2ec27e'] // 與手機按鈕顏色相同
const LANE_ICON = ['🔪', '🥄', '🍳']
const LANE_NAME = ['切', '攪', '翻']
const J_COLOR: Record<Judgment | 'break', string> = {
  perfect: '#ffd23f',
  great: '#3ddc84',
  good: '#4cc9f0',
  miss: '#ff6b6b',
  break: '#bbbbbb',
}
const DISHES = ['🥗', '🍲', '🍳', '🥘', '🍜', '🥞', '🍛', '🍝']

class KitchenRhythm implements MiniGame {
  private logic!: KitchenRhythmLogic
  private tones: Tone[] = []
  private toneIdx = 0
  private c!: Canvas2D
  private now = 0
  private startMs = 0
  private started = false
  private pausedAt = 0
  private hitFx = new Map<string, { lane: number; at: number }>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    const chart = generateChart(this.ctx.random)
    this.tones = generateMusic(chart, this.ctx.random)
    this.logic = new KitchenRhythmLogic(
      this.ctx.players.map((p) => p.id),
      chart,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.startMs = this.ctx.now()
    this.started = true
    this.ctx.sendToPlayers({ prompt: '🔴🔪 切　🔵🥄 攪　🟢🍳 翻', locked: false, score: '0 分' })
  }

  private songMs() {
    return this.started ? this.ctx.now() - this.startMs : 0
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'beat' || !this.started) return
    const at = this.ctx.inputTime(input) - this.startMs
    const r = this.logic.hit(input.playerId, Number(input.inputData?.lane), at)
    if (r.kind === 'judged') this.hitFx.set(input.playerId, { lane: r.lane, at: this.songMs() })
    if (r.kind !== 'ignored') this.pushScore(input.playerId)
  }

  private pushScore(id: string) {
    const t = this.songMs()
    if (t - (this.lastSent.get(id) ?? -1e9) < 300) return
    this.lastSent.set(id, t)
    const p = this.logic.players.get(id)!
    this.ctx.sendToPlayers({ score: `${p.score} 分・連擊 ${p.combo}` }, [id])
  }

  update(_dt: number, now: number) {
    this.now = now
    const song = this.songMs()
    if (this.started) {
      this.logic.sweep(song)
      while (this.toneIdx < this.tones.length && this.tones[this.toneIdx].t <= song) {
        const t = this.tones[this.toneIdx++]
        if (song - t.t < 120) this.ctx.audio.beep(t.freq, t.dur, t.type, t.vol)
      }
      if (this.logic.isOver(song, now, this.ctx.duration)) this.ctx.end()
    }
    this.render(song)
  }

  private render(song: number) {
    const { g } = this.c
    draw.clear(g, '#ffe8c2', '#f6a96b')
    // 磁磚牆
    g.strokeStyle = 'rgba(255,255,255,0.35)'
    g.lineWidth = 2
    for (let x = 0; x < 1920; x += 80) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, 1080)
      g.stroke()
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `👩‍🍳 節奏廚房　BPM ${BPM}`, 40, 47, 34, '#7a3410', 'left')
    this.renderHighway(song)
    this.renderCooks(song)
    if (this.started && song < LEAD_MS) draw.text(g, `${Math.ceil((LEAD_MS - song) / BEAT_MS)}`, 1100, HW_TOP + HW_ROW * 1.5, 150, '#fff')
    if (this.started && song > this.logic.lastNoteMs + 300) draw.text(g, '🍽️ 上菜囉！', 1100, HW_TOP + HW_ROW * 1.5, 110, '#fff')
  }

  /** 共用譜面：三條軌，食材從右邊滑向左邊的砧板 */
  private renderHighway(song: number) {
    const { g } = this.c
    const phase = song > 0 ? Math.max(0, 1 - ((((song - LEAD_MS) % BEAT_MS) + BEAT_MS) % BEAT_MS) / 180) : 0
    draw.roundRect(g, 20, HW_TOP - 10, 1880, HW_ROW * 3 + 20, 26, 'rgba(90,45,20,0.78)')
    for (let lane = 0; lane < 3; lane++) {
      const y = HW_TOP + HW_ROW * lane + HW_ROW / 2
      g.fillStyle = lane % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.1)'
      g.fillRect(JUDGE_X - 60, y - HW_ROW / 2 + 4, 1560, HW_ROW - 8)
      draw.roundRect(g, 36, y - 52, 220, 104, 22, LANE_COLOR[lane], '#fff', 4)
      draw.text(g, `${LANE_ICON[lane]} ${LANE_NAME[lane]}`, 146, y, 50, '#fff')
      g.beginPath()
      g.arc(JUDGE_X, y, 52 + phase * 6, 0, Math.PI * 2)
      g.strokeStyle = '#fff'
      g.lineWidth = 5
      g.stroke()
    }
    for (const n of this.logic.chart) {
      const x = JUDGE_X + (n.t - song) * PX_PER_MS
      if (x > 1930) break
      if (x < JUDGE_X - 120) continue
      const y = HW_TOP + HW_ROW * n.lane + HW_ROW / 2
      g.globalAlpha = x < JUDGE_X - 40 ? Math.max(0, 1 - (JUDGE_X - 40 - x) / 80) : 1
      g.beginPath()
      g.arc(x, y, 46, 0, Math.PI * 2)
      g.fillStyle = LANE_COLOR[n.lane]
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#fff'
      g.stroke()
      g.font = '54px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(LANE_ICON[n.lane], x, y + 3)
      g.globalAlpha = 1
    }
  }

  /** 每人一個料理台：分數、連擊、最近判定 */
  private renderCooks(song: number) {
    const { g } = this.c
    const cells = draw.grid(this.ctx.players.length, HW_TOP + HW_ROW * 3 + 26, 1066, 20, 1900)
    this.ctx.players.forEach((pl, i) => {
      const c = cells[i]
      const st = this.logic.players.get(pl.id)!
      const x = c.x + 8
      const y = c.y + 8
      const w = c.w - 16
      const h = c.h - 16
      draw.roundRect(g, x, y, w, h, 22, '#fffaf2', pl.hex, 6)
      const s = Math.min(1, h / 220, w / 420)
      const ar = 40 * s
      draw.avatar(g, pl, x + 20 + ar, y + 20 + ar, ar)
      draw.text(g, pl.name, x + 40 + ar * 2, y + 20 + ar * 0.6, 32 * s, '#5a2a0a', 'left')
      draw.text(g, `${st.score} 分`, x + 40 + ar * 2, y + 20 + ar * 1.6, 34 * s, '#d9480f', 'left')
      // 鍋子／砧板，打中時跳一下
      const fx = this.hitFx.get(pl.id)
      const since = fx ? song - fx.at : 1e9
      const hop = since < 160 ? Math.sin((since / 160) * Math.PI) * 26 * s : 0
      const icon = fx && since < 400 ? LANE_ICON[fx.lane] : DISHES[i % DISHES.length]
      g.font = `${Math.round(90 * s)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(icon, x + w - 70 * s, y + h * 0.42 - hop)
      if (st.combo >= 2)
        draw.text(g, `${st.combo} 連擊${st.combo >= 10 ? ' 🔥' : ''}`, x + 24, y + h - 30 * s, 30 * s, st.combo >= 10 ? '#e8590c' : '#7a3410', 'left')
      if (st.last && song - st.last.at < 700) {
        g.globalAlpha = 1 - (song - st.last.at) / 700
        const label = st.last.judgment === 'break' ? '連擊中斷' : JUDGMENT_LABEL[st.last.judgment]
        const col = st.last.judgment === 'perfect' ? '#e8a400' : J_COLOR[st.last.judgment]
        draw.text(g, label, x + w / 2, y + h - 30 * s, 40 * s, col)
        g.globalAlpha = 1
      }
    })
  }

  pause() {
    this.pausedAt = this.ctx.now()
  }
  resume() {
    if (this.started && this.pausedAt) this.startMs += this.ctx.now() - this.pausedAt
    this.pausedAt = 0
  }
  onPlayerDisconnected() {
    // 沒有連續輸入；斷線的人之後的音符自然記為 Miss
  }

  getResult() {
    if (!this.started || !this.logic.isOver(this.songMs(), this.now, this.ctx.duration)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '019-kitchen-rhythm',
  thumbnail: '🍳',
  instructions: [
    '手機三顆鍵：紅＝🔪 切、藍＝🥄 攪、綠＝🍳 翻',
    '食材滑到左邊白圈時按下對應的鍵，越準分數越高',
    'Perfect 300、Great 200、Good 100；連擊 10 下以上每拍再加 10%',
    '亂按不扣分，但會中斷連擊',
  ],
  controller: { type: 'rhythm', lanes: 3, buttons: [{ id: '0', label: '🔪 切' }, { id: '1', label: '🥄 攪' }, { id: '2', label: '🍳 翻' }] },
  scoring: { unit: '分' },
  create: (ctx) => new KitchenRhythm(ctx),
})
