import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  BeatDrummerLogic,
  BPM,
  generateChart,
  generateMusic,
  JUDGMENT_LABEL,
  type Judgment,
  type Tone,
} from './logic'

const JUDGE_X = 470 // 判定線
const PX_PER_MS = 0.85 // 音符移動速度
const LANE_COLOR = ['#ff4d6d', '#3a86ff'] // 與手機按鈕顏色相同
const LANE_NAME = ['咚', '噠']
const J_COLOR: Record<Judgment | 'break', string> = {
  perfect: '#ffd23f',
  great: '#3ddc84',
  good: '#4cc9f0',
  miss: '#ff6b6b',
  break: '#bbbbbb',
}

class BeatDrummer implements MiniGame {
  private logic!: BeatDrummerLogic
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
    this.logic = new BeatDrummerLogic(
      this.ctx.players.map((p) => p.id),
      chart,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.startMs = this.ctx.now()
    this.started = true
    this.ctx.sendToPlayers({ prompt: '🔴 左邊＝大鼓「咚」　🔵 右邊＝小鼓「噠」', locked: false, score: '0 分' })
  }

  /** 曲目時間（ms，伺服器時鐘） */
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
    const last = this.lastSent.get(id) ?? -1e9
    const t = this.songMs()
    if (t - last < 300) return
    this.lastSent.set(id, t)
    const p = this.logic.players.get(id)!
    this.ctx.sendToPlayers({ score: `${p.score} 分・連擊 ${p.combo}` }, [id])
  }

  update(_dt: number, now: number) {
    this.now = now
    const song = this.songMs()
    if (this.started) {
      this.logic.sweep(song)
      // 合成伴奏：時間到就播（落後太多的直接略過，避免一次爆音）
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
    draw.clear(g, '#ff9a3c', '#7a2e8f')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `🥁 節拍鼓手　BPM ${BPM}`, 40, 47, 34, '#fff', 'left')
    // 拍點閃光
    const beatPhase = (((song - 2000) % 600) + 600) % 600
    const pulse = song > 0 ? Math.max(0, 1 - beatPhase / 200) : 0
    const lanes = draw.lanes(this.ctx.players.length, 96, 1066)
    this.ctx.players.forEach((pl, i) => {
      const L = lanes[i]
      const st = this.logic.players.get(pl.id)!
      draw.roundRect(g, 10, L.top + 4, 1900, L.h - 8, 18, 'rgba(20,10,40,0.55)', pl.hex, 3)
      const subH = (L.h - 16) / 2
      // 兩條小軌：上 = 小鼓、下 = 大鼓
      for (let lane = 0; lane < 2; lane++) {
        const y = this.subY(L.top, subH, lane)
        g.fillStyle = lane === 0 ? 'rgba(255,77,109,0.12)' : 'rgba(58,134,255,0.12)'
        g.fillRect(JUDGE_X - 40, y - subH / 2 + 2, 1440, subH - 4)
      }
      // 判定線
      g.fillStyle = `rgba(255,255,255,${0.5 + pulse * 0.5})`
      g.fillRect(JUDGE_X - 3, L.top + 8, 6, L.h - 16)
      for (let lane = 0; lane < 2; lane++) {
        const y = this.subY(L.top, subH, lane)
        g.beginPath()
        g.arc(JUDGE_X, y, subH * 0.42, 0, Math.PI * 2)
        g.strokeStyle = LANE_COLOR[lane]
        g.lineWidth = 4
        g.stroke()
      }
      // 打擊光圈
      const fx = this.hitFx.get(pl.id)
      if (fx && song - fx.at < 180) {
        const k = (song - fx.at) / 180
        g.beginPath()
        g.arc(JUDGE_X, this.subY(L.top, subH, fx.lane), subH * (0.45 + k * 0.4), 0, Math.PI * 2)
        g.fillStyle = `rgba(255,255,255,${0.6 * (1 - k)})`
        g.fill()
      }
      // 音符
      for (const n of this.logic.chart) {
        const x = JUDGE_X + (n.t - song) * PX_PER_MS
        if (x > 1930) break
        if (x < JUDGE_X - 260) continue
        const j = st.judged.get(n.id)
        if (j && j !== 'miss') continue
        const y = this.subY(L.top, subH, n.lane)
        const r = subH * (n.lane === 0 ? 0.4 : 0.34)
        g.globalAlpha = j === 'miss' ? 0.3 : 1
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fillStyle = LANE_COLOR[n.lane]
        g.fill()
        g.lineWidth = 3
        g.strokeStyle = '#fff'
        g.stroke()
        draw.text(g, LANE_NAME[n.lane], x, y + 1, Math.max(14, r * 1.1), '#fff')
        g.globalAlpha = 1
      }
      // 左側資訊
      g.fillStyle = 'rgba(20,10,40,0.85)'
      g.fillRect(14, L.top + 8, JUDGE_X - 70, L.h - 16)
      const fs = Math.min(30, L.h * 0.26)
      const ar = Math.min(34, L.h * 0.3)
      draw.avatar(g, pl, 30 + ar, L.y, ar)
      draw.text(g, pl.name, 80 + ar, L.y - fs * 0.6, fs, '#fff', 'left')
      draw.text(g, `${st.score}`, 80 + ar, L.y + fs * 0.6, fs, '#ffd23f', 'left')
      if (st.combo >= 2) draw.text(g, `${st.combo} 連擊`, JUDGE_X - 70, L.y + fs * 0.6, fs * 0.8, st.combo >= 10 ? '#ff9de2' : '#fff', 'right')
      if (st.last && song - st.last.at < 700) {
        const a = 1 - (song - st.last.at) / 700
        g.globalAlpha = a
        const label = st.last.judgment === 'break' ? '連擊中斷' : JUDGMENT_LABEL[st.last.judgment]
        draw.text(g, label, JUDGE_X + 130, L.top + 8 + fs * 0.6, fs, J_COLOR[st.last.judgment])
        g.globalAlpha = 1
      }
    })
    if (song < 2000 && this.started) draw.text(g, `${Math.ceil((2000 - song) / 600)}`, 1100, 540, 160, '#fff')
    if (this.started && song > this.logic.lastNoteMs + 300) draw.text(g, '🎉 演奏結束！', 1100, 540, 110, '#fff')
  }

  private subY(top: number, subH: number, lane: number) {
    // 小鼓在上、大鼓在下
    return top + 8 + subH * (lane === 1 ? 0.5 : 1.5)
  }

  pause() {
    this.pausedAt = this.ctx.now()
  }
  resume() {
    // 曲目時間跟著暫停，判定與畫面一起往後延
    if (this.started && this.pausedAt) this.startMs += this.ctx.now() - this.pausedAt
    this.pausedAt = 0
  }
  onPlayerDisconnected() {
    // 節奏遊戲沒有連續輸入；斷線的人之後的音符自然記為 Miss
  }

  getResult() {
    if (!this.started || !this.logic.isOver(this.songMs(), this.now, this.ctx.duration)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '018-beat-drummer',
  thumbnail: '🥁',
  instructions: [
    '手機左鍵＝大鼓「咚」（紅），右鍵＝小鼓「噠」（藍）',
    '鼓點移到左邊的判定圈時敲下去，越準分數越高',
    'Perfect 300、Great 200、Good 100；連擊 10 下以上每拍再加 10%',
    '亂敲不扣分，但會中斷連擊',
  ],
  controller: { type: 'rhythm', lanes: 2, buttons: [{ id: '0', label: '咚' }, { id: '1', label: '噠' }] },
  scoring: { unit: '分' },
  create: (ctx) => new BeatDrummer(ctx),
})
