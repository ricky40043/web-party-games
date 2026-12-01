import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  ARROWS,
  BEAT_MS,
  BPM,
  DanceCopyLogic,
  generateChart,
  generateMusic,
  JUDGMENT_LABEL,
  LEAD_MS,
  type Judgment,
  type Note,
  type Tone,
} from './logic'

const LANE_COLOR = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f'] // 與手機按鈕顏色相同（左到右）
const HW_LEFT = 1060
const HW_RIGHT = 1880
const HW_TOP = 100
const HW_BOTTOM = 640
const TARGET_Y = 175
const PX_PER_MS = 0.32 // 箭頭往上捲的速度
const J_COLOR: Record<Judgment | 'break', string> = {
  perfect: '#ffd23f',
  great: '#3ddc84',
  good: '#4cc9f0',
  miss: '#ff6b6b',
  break: '#bbbbbb',
}

class DanceCopy implements MiniGame {
  private logic!: DanceCopyLogic
  private tones: Tone[] = []
  private toneIdx = 0
  private c!: Canvas2D
  private now = 0
  private startMs = 0
  private started = false
  private pausedAt = 0
  private hitFx = new Map<string, number>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    const chart = generateChart(this.ctx.random)
    this.tones = generateMusic(chart, this.ctx.random)
    this.logic = new DanceCopyLogic(
      this.ctx.players.map((p) => p.id),
      chart,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.startMs = this.ctx.now()
    this.started = true
    this.ctx.sendToPlayers({ prompt: '🔴↑　🔵↓　🟢←　🟡→（雙押要同時按兩顆）', locked: false, score: '0 分' })
  }

  private songMs() {
    return this.started ? this.ctx.now() - this.startMs : 0
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'beat' || !this.started) return
    const at = this.ctx.inputTime(input) - this.startMs
    const r = this.logic.hit(input.playerId, Number(input.inputData?.lane), at)
    if (r.kind === 'judged') this.hitFx.set(input.playerId, this.songMs())
    if (r.kind === 'judged' || r.kind === 'empty') this.pushScore(input.playerId)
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
    draw.clear(g, '#3a0ca3', '#f72585')
    // 舞池地板
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < 3; j++) {
        const lit = (i + j + Math.floor(Math.max(0, song - LEAD_MS) / BEAT_MS)) % 3 === 0
        g.fillStyle = lit ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.05)'
        g.fillRect(40 + i * 82, 520 + j * 40, 80, 38)
      }
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, `💃 舞步模仿　BPM ${BPM}`, 40, 47, 34, '#fff', 'left')
    this.renderDancer(song)
    this.renderHighway(song)
    this.renderPlayers(song)
    if (this.started && song < LEAD_MS) draw.text(g, `${Math.ceil((LEAD_MS - song) / BEAT_MS)}`, 520, 300, 150, '#fff')
    if (this.started && song > this.logic.lastNoteMs + 300) draw.text(g, '🎉 完美謝幕！', 520, 200, 80, '#fff')
  }

  /** 舞者：音符到時跳出那個舞步，下方預告接下來的舞步 */
  private renderDancer(song: number) {
    const { g } = this.c
    const chart = this.logic.chart
    let cur: Note | null = null
    for (const n of chart) {
      if (n.t > song) break
      cur = n
    }
    const active = cur && song - cur.t < 380 ? cur : null
    const k = active ? Math.max(0, 1 - (song - active.t) / 380) : 0
    const lanes = active ? active.lanes : []
    const up = lanes.includes(0)
    const down = lanes.includes(1)
    const left = lanes.includes(2)
    const right = lanes.includes(3)
    const bob = song > 0 ? Math.abs(Math.sin(((song - LEAD_MS) / BEAT_MS) * Math.PI)) * 8 : 0
    const cx = 520 + (right ? 60 : 0) * k - (left ? 60 : 0) * k
    const cy = 360 - (up ? 50 : 0) * k + (down ? 45 : 0) * k + bob
    const hip = { x: cx, y: cy + 60 }
    const neck = { x: cx + ((right ? 12 : 0) - (left ? 12 : 0)) * k, y: cy - 70 }
    g.lineCap = 'round'
    g.lineWidth = 18
    g.strokeStyle = '#fff'
    // 腿
    const spread = down ? 70 * k + 30 : 30
    const footY = 500 - (up ? 40 : 0) * k
    const line = (x1: number, y1: number, x2: number, y2: number) => {
      g.beginPath()
      g.moveTo(x1, y1)
      g.lineTo(x2, y2)
      g.stroke()
    }
    line(hip.x, hip.y, hip.x - spread - (left ? 50 * k : 0), footY)
    line(hip.x, hip.y, hip.x + spread + (right ? 50 * k : 0), footY)
    // 身體
    g.strokeStyle = '#ffd23f'
    g.lineWidth = 26
    line(hip.x, hip.y, neck.x, neck.y)
    // 手臂：預設在腰間擺動
    g.strokeStyle = '#fff'
    g.lineWidth = 16
    const sh = { x: neck.x, y: neck.y + 15 }
    const lArm = up ? [-50, -110] : left ? [-120, -10] : down ? [-80, 60] : [-55, 55]
    const rArm = up ? [50, -110] : right ? [120, -10] : down ? [80, 60] : [55, 55]
    const lerpArm = (a: number[], base: number[]) => [base[0] + (a[0] - base[0]) * Math.max(k, 0.0), base[1] + (a[1] - base[1]) * k]
    const la = active ? lerpArm(lArm, [-55, 55]) : [-55, 55 - bob]
    const ra = active ? lerpArm(rArm, [55, 55]) : [55, 55 - bob]
    line(sh.x, sh.y, sh.x + la[0], sh.y + la[1])
    line(sh.x, sh.y, sh.x + ra[0], sh.y + ra[1])
    // 頭
    g.beginPath()
    g.arc(neck.x, neck.y - 42, 40, 0, Math.PI * 2)
    g.fillStyle = '#ffe0bd'
    g.fill()
    g.lineWidth = 5
    g.strokeStyle = '#fff'
    g.stroke()
    draw.text(g, active ? '😆' : '😊', neck.x, neck.y - 40, 52)
    // 目前舞步大字
    if (active) {
      g.globalAlpha = k
      draw.text(g, active.lanes.map((l) => ARROWS[l]).join(''), 860, 220, 120, LANE_COLOR[active.lanes[0]])
      g.globalAlpha = 1
    }
    // 接下來
    const next = chart.filter((n) => n.t > song).slice(0, 4)
    draw.roundRect(g, 60, 568, 920, 64, 20, 'rgba(0,0,0,0.35)')
    draw.text(g, '接下來', 90, 600, 30, '#fff', 'left')
    next.forEach((n, i) => {
      const x = 300 + i * 170
      n.lanes.forEach((l, j) => draw.text(g, ARROWS[l], x + j * 56 - (n.lanes.length - 1) * 28, 600, 48, LANE_COLOR[l]))
    })
  }

  /** 共用譜面：四欄箭頭由下往上捲到頂端的判定框 */
  private renderHighway(song: number) {
    const { g } = this.c
    const colW = (HW_RIGHT - HW_LEFT) / 4
    draw.roundRect(g, HW_LEFT - 10, HW_TOP - 10, HW_RIGHT - HW_LEFT + 20, HW_BOTTOM - HW_TOP + 20, 24, 'rgba(10,0,40,0.6)')
    const pulse = song > 0 ? Math.max(0, 1 - ((((song - LEAD_MS) % BEAT_MS) + BEAT_MS) % BEAT_MS) / 160) : 0
    for (let l = 0; l < 4; l++) {
      const x = HW_LEFT + colW * l + colW / 2
      draw.roundRect(g, x - 70, TARGET_Y - 50, 140, 100, 22, 'rgba(255,255,255,0.08)', LANE_COLOR[l], 5 + pulse * 4)
      draw.text(g, ARROWS[l], x, TARGET_Y, 64, 'rgba(255,255,255,0.5)')
    }
    g.save()
    g.beginPath()
    g.rect(HW_LEFT - 10, HW_TOP - 10, HW_RIGHT - HW_LEFT + 20, HW_BOTTOM - HW_TOP + 20)
    g.clip()
    for (const n of this.logic.chart) {
      const y = TARGET_Y + (n.t - song) * PX_PER_MS
      if (y > HW_BOTTOM + 60) break
      if (y < HW_TOP - 60) continue
      const xs = n.lanes.map((l) => HW_LEFT + colW * l + colW / 2)
      if (xs.length > 1) {
        // 雙押：用一條橫桿連起來
        g.fillStyle = 'rgba(255,255,255,0.7)'
        g.fillRect(Math.min(...xs), y - 8, Math.abs(xs[1] - xs[0]), 16)
      }
      n.lanes.forEach((l, i) => {
        draw.roundRect(g, xs[i] - 60, y - 44, 120, 88, 20, LANE_COLOR[l], '#fff', 4)
        draw.text(g, ARROWS[l], xs[i], y + 2, 64, '#fff')
      })
    }
    g.restore()
  }

  private renderPlayers(song: number) {
    const { g } = this.c
    const n = this.ctx.players.length
    const cells = draw.grid(n, 670, 1066, 20, 1900)
    this.ctx.players.forEach((pl, i) => {
      const c = cells[i]
      const st = this.logic.players.get(pl.id)!
      const x = c.x + 8
      const y = c.y + 8
      const w = c.w - 16
      const h = c.h - 16
      const flash = song - (this.hitFx.get(pl.id) ?? -1e9) < 150
      draw.roundRect(g, x, y, w, h, 22, flash ? 'rgba(255,255,255,0.35)' : 'rgba(20,0,50,0.55)', pl.hex, 6)
      const s = Math.min(1, h / 180, w / 420)
      const ar = 38 * s
      draw.avatar(g, pl, x + 20 + ar, y + 20 + ar, ar)
      draw.text(g, pl.name, x + 40 + ar * 2, y + 20 + ar * 0.55, 30 * s, '#fff', 'left')
      draw.text(g, `${st.score} 分`, x + 40 + ar * 2, y + 20 + ar * 1.6, 34 * s, '#ffd23f', 'left')
      if (st.combo >= 2)
        draw.text(g, `${st.combo} 連擊${st.combo >= 10 ? ' 🔥' : ''}`, x + w - 20, y + 20 + ar * 0.55, 28 * s, st.combo >= 10 ? '#ff9de2' : '#fff', 'right')
      if (st.last && song - st.last.at < 700) {
        g.globalAlpha = 1 - (song - st.last.at) / 700
        const label = st.last.judgment === 'break' ? '連擊中斷' : JUDGMENT_LABEL[st.last.judgment]
        draw.text(g, label, x + w / 2, y + h - 32 * s, 40 * s, J_COLOR[st.last.judgment])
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
  gameId: '033-dance-copy',
  thumbnail: '💃',
  instructions: [
    '手機四顆鍵由左到右：紅↑、藍↓、綠←、黃→',
    '跟著舞者，箭頭升到上方框框時按下對應的鍵',
    '兩個箭頭連在一起是雙押，兩顆都要按到才算',
    'Perfect 300、Great 200、Good 100；連擊 10 下以上每拍再加 10%，亂按會中斷連擊',
  ],
  controller: { type: 'rhythm', lanes: 4, buttons: [{ id: '0', label: '↑' }, { id: '1', label: '↓' }, { id: '2', label: '←' }, { id: '3', label: '→' }] },
  scoring: { unit: '分' },
  create: (ctx) => new DanceCopy(ctx),
})
