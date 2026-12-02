import {
  defineGame,
  draw,
  type Canvas2D,
  type GameContext,
  type GameResult,
  type MiniGame,
  type PlayerInput,
  type RosterPlayer,
} from '@/sdk'
import {
  BIKE_END,
  FINISH,
  STAGE_INFO,
  SWIM_END,
  TriathlonLogic,
  type Athlete,
  type FeedbackTag,
  type TriathlonStage,
} from './logic'

const TRACK_LEFT = 248
const TRACK_RIGHT = 1812
const TRACK_W = TRACK_RIGHT - TRACK_LEFT
const LANE_TOP = 154
const LANE_BOTTOM = 1054

const PROMPT_THROTTLE = 0.35

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  age: number
  life: number
}

interface FloatingTag {
  x: number
  y: number
  text: string
  color: string
  age: number
  life: number
}

const FEEDBACK_LABEL: Record<FeedbackTag, { canvas: string; color: string; phone: string }> = {
  first: { canvas: '出發！', color: '#ffffff', phone: '出發！維持穩定節奏！' },
  'swim-good': { canvas: '👍 節奏穩！', color: '#9ef0ff', phone: '👍 節奏剛剛好！繼續保持！' },
  'swim-choke': { canvas: '💦 嗆水！放慢', color: '#ff8787', phone: '💦 太急嗆水了！放慢到 0.35~0.75 秒！' },
  'swim-slow': { canvas: '🌊 再快一點', color: '#ffe066', phone: '🌊 稍微加快節奏（0.35~0.75 秒）！' },
  'bike-boost': { canvas: '🔥 全速衝刺！', color: '#ffd43b', phone: '🔥 踩踏動能全開！繼續連揮！' },
  'bike-cruise': { canvas: '🚴 連揮加速！', color: '#c5f6fa', phone: '🚴 快速連揮累積踩踏動能！' },
  'run-strong': { canvas: '💥 超大步！', color: '#ffe066', phone: '💥 超強大步幅！繼續大力揮！' },
  'run-medium': { canvas: '🏃 不錯！', color: '#b2f2bb', phone: '🏃 再大力一點跨更大步！' },
  'run-weak': { canvas: '💪 再用力！', color: '#ffa8a8', phone: '💪 力道太輕！用力大揮或按久蓄力！' },
}

const MEDALS = ['🥇', '🥈', '🥉']

function xOf(meters: number): number {
  return TRACK_LEFT + (TRACK_W * Math.max(0, Math.min(FINISH, meters))) / FINISH
}

class MiniTriathlonGame implements MiniGame {
  private logic!: TriathlonLogic
  private c!: Canvas2D
  private started = false
  private paused = false
  private endCalled = false
  private lastPromptSent = new Map<string, number>()
  private particles: Particle[] = []
  private floats: FloatingTag[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TriathlonLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  start() {
    this.started = true
    this.paused = false
    const swim = STAGE_INFO.swim
    this.ctx.sendToPlayers({
      prompt: `${swim.icon} ${swim.name}：${swim.tip}`,
      score: `${swim.icon} 0 / ${FINISH} m`,
      locked: false,
    })
  }

  pause() {
    this.paused = true
  }

  resume() {
    this.paused = false
  }

  onPlayerDisconnected(playerId: string) {
    // 揮動為一次性離散事件；斷線後角色靠慣性自然減速停下
    this.logic.markDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.markReconnected(playerId)
    const a = this.logic.getAthlete(playerId)
    if (!a) return
    if (a.finishedAt !== null) {
      this.ctx.sendToPlayers(
        {
          prompt: `🏁 第 ${a.finishRank} 名完賽！${a.finishedAt.toFixed(2)} 秒`,
          score: `${this.logic.scoreOf(a)} 分`,
          locked: true,
        },
        [playerId],
      )
    } else {
      const info = STAGE_INFO[a.stage]
      this.ctx.sendToPlayers(
        {
          prompt: `${info.icon} ${info.name}：${info.tip}`,
          score: `${info.icon} ${Math.floor(a.x)} / ${FINISH} m`,
          locked: false,
        },
        [playerId],
      )
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.paused) return
    if (input.inputType !== 'swing') return

    const id = input.playerId
    const power = Number(input.inputData?.power ?? 0.5)
    const fallback = Boolean(input.inputData?.fallback)
    const ev = this.logic.swing(id, this.ctx.inputTime(input), power, fallback)
    if (!ev) return

    const a = this.logic.getAthlete(id)!
    const lane = this.laneOf(id)
    const px = xOf(a.x)
    const py = lane ? lane.y : 540

    // 音效與視覺特效
    if (ev.stage === 'swim') {
      if (ev.tag === 'swim-choke') {
        this.ctx.audio.beep(210, 0.12, 'sawtooth', 0.2)
        this.spawnBurst(px + 12, py, '#b5f3ff', 10, 120)
      } else if (ev.tag === 'swim-good') {
        this.ctx.audio.beep(620 + a.swimStreak * 30, 0.07, 'sine', 0.24)
        this.spawnBurst(px - 18, py, '#ffffff', 7, 110)
      } else {
        this.ctx.audio.tick()
        this.spawnBurst(px - 14, py, '#d0f4ff', 5, 90)
      }
    } else if (ev.stage === 'bike') {
      this.ctx.audio.beep(420 + a.cadence * 360, 0.05, 'triangle', 0.2)
      if (a.cadence >= 0.7) {
        this.spawnBurst(px - 26, py + 10, '#ffd43b', 7, 150)
      }
    } else {
      if (ev.tag === 'run-strong') {
        this.ctx.audio.whoosh()
        this.ctx.audio.beep(740, 0.07, 'triangle', 0.24)
        this.spawnBurst(px - 16, py + 12, '#ffe066', 12, 180)
      } else if (ev.tag === 'run-medium') {
        this.ctx.audio.beep(520, 0.06, 'triangle', 0.18)
        this.spawnBurst(px - 12, py + 12, '#ffd8a8', 5, 110)
      } else {
        this.ctx.audio.tick()
      }
    }

    // 飄字回饋（避免洗畫面，每次揮動只發一個簡短標籤）
    if (ev.tag && ev.tag !== 'first') {
      const fb = FEEDBACK_LABEL[ev.tag]
      this.floats.push({
        x: Math.min(px + 18, TRACK_RIGHT - 70),
        y: py - (lane ? Math.min(34, lane.h * 0.3) : 28),
        text: fb.canvas,
        color: fb.color,
        age: 0,
        life: 0.7,
      })
    }

    // 節流更新手機提示（≥ 0.35 秒）
    const last = this.lastPromptSent.get(id) ?? -1
    if (this.logic.now - last >= PROMPT_THROTTLE && ev.tag) {
      this.lastPromptSent.set(id, this.logic.now)
      const info = STAGE_INFO[a.stage]
      const fb = FEEDBACK_LABEL[ev.tag]
      this.ctx.sendToPlayers(
        {
          prompt: `${info.icon} ${info.name}｜${fb.phone}`,
          score: `${info.icon} ${Math.floor(a.x)} / ${FINISH} m`,
        },
        [id],
      )
    }
  }

  update(dt: number, _now: number) {
    if (this.started && !this.paused && !this.logic.ended) {
      const events = this.logic.step(dt)
      for (const ev of events) {
        const lane = this.laneOf(ev.playerId)
        const px = xOf(ev.x)
        const py = lane ? lane.y : 540

        if (ev.type === 'stage-change') {
          const info = STAGE_INFO[ev.stage]
          this.ctx.audio.beep(880, 0.12, 'triangle', 0.28)
          this.spawnBurst(px, py, ev.stage === 'bike' ? '#ffd43b' : '#ff6b6b', 18, 230)
          this.floats.push({
            x: Math.min(px + 24, TRACK_RIGHT - 90),
            y: py - 24,
            text: `${info.icon} 換項：${info.name}！`,
            color: '#ffe066',
            age: 0,
            life: 1.25,
          })
          // 換段屬關鍵狀態，立刻通知手機
          this.lastPromptSent.set(ev.playerId, this.logic.now)
          this.ctx.sendToPlayers(
            {
              prompt: `🔄 進入${info.icon}${info.name}！${info.tip}`,
              score: `${info.icon} ${Math.floor(ev.x)} / ${FINISH} m`,
            },
            [ev.playerId],
          )
        } else if (ev.type === 'finish') {
          const a = this.logic.getAthlete(ev.playerId)!
          const score = this.logic.scoreOf(a)
          this.ctx.audio.success()
          this.spawnBurst(TRACK_RIGHT, py, '#ffe066', 26, 280)
          this.spawnBurst(TRACK_RIGHT, py, '#ff5ca8', 18, 240)
          this.floats.push({
            x: TRACK_RIGHT - 95,
            y: py - 22,
            text: `${MEDALS[(ev.rank ?? 1) - 1] ?? `#${ev.rank}`} 完賽！`,
            color: '#ffe066',
            age: 0,
            life: 1.8,
          })
          // 完賽屬關鍵狀態，立刻鎖定手機並顯示成績
          this.lastPromptSent.set(ev.playerId, this.logic.now)
          this.ctx.sendToPlayers(
            {
              prompt: `🏁 第 ${ev.rank} 名衝線！（${(ev.finishedAt ?? this.logic.now).toFixed(2)} 秒）`,
              score: `${score} 分`,
              locked: true,
            },
            [ev.playerId],
          )
        }
      }

      if (this.logic.ended && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    }

    // 更新粒子與飄字特效
    if (!this.paused) {
      const fxDt = Math.min(dt, 0.05)
      for (const p of this.particles) {
        p.age += fxDt
        p.x += p.vx * fxDt
        p.y += p.vy * fxDt
        p.vx *= Math.exp(-3.2 * fxDt)
        p.vy *= Math.exp(-3.2 * fxDt)
      }
      this.particles = this.particles.filter((p) => p.age < p.life)

      for (const f of this.floats) {
        f.age += fxDt
        f.y -= 42 * fxDt
      }
      this.floats = this.floats.filter((f) => f.age < f.life)
    }

    this.render()
  }

  getResult(): GameResult | null {
    return this.logic.getResult()
  }

  destroy() {
    this.particles = []
    this.floats = []
  }

  // ==================== 輔助方法 ====================

  private laneOf(playerId: string) {
    const idx = this.ctx.players.findIndex((p) => p.id === playerId)
    if (idx < 0) return null
    return draw.lanes(this.ctx.players.length, LANE_TOP, LANE_BOTTOM)[idx]
  }

  private spawnBurst(x: number, y: number, color: string, count: number, maxSpeed: number) {
    for (let i = 0; i < count; i++) {
      const ang = this.ctx.random() * Math.PI * 2
      const sp = 40 + this.ctx.random() * maxSpeed
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        r: 3 + this.ctx.random() * 4.5,
        color: i % 4 === 0 ? '#ffffff' : color,
        age: 0,
        life: 0.35 + this.ctx.random() * 0.35,
      })
    }
  }

  // ==================== 繪製 ====================

  private render() {
    const { g } = this.c
    const L = this.logic
    const remaining = Math.max(0, this.ctx.duration - L.now)

    // 整體深藍活潑背景
    draw.clear(g, '#1c2b59', '#101836')

    // 頂部 HUD
    draw.timerBar(g, remaining, this.ctx.duration)
    draw.text(g, '🏊 迷你三項', 36, 46, 40, '#ffffff', 'left', 900)
    const finCount = L.finishedPlayersCount()
    draw.text(
      g,
      `🏁 ${finCount} / ${this.ctx.players.length} 完賽`,
      1884,
      46,
      30,
      finCount > 0 ? '#ffe066' : '#a5d8ff',
      'right',
      800,
    )

    // 三段區段標頭條
    this.drawStageHeaders(g)

    // 跑道與選手
    const lanes = draw.lanes(this.ctx.players.length, LANE_TOP, LANE_BOTTOM)
    const ranks = L.rankings()
    const rankMap = new Map<string, number>()
    ranks.forEach((id, i) => rankMap.set(id, i + 1))

    // 先畫三段賽道底圖與每條跑道
    this.drawTrackBackground(g, lanes)

    // 畫每位選手與左側名牌
    this.ctx.players.forEach((rp, i) => {
      const lane = lanes[i]
      const a = L.getAthlete(rp.id)!
      const rank = rankMap.get(rp.id) ?? i + 1
      this.drawNameplate(g, rp, a, rank, lane)
      this.drawAthlete(g, rp, a, lane)
    })

    // 畫粒子特效
    for (const p of this.particles) {
      const alpha = Math.max(0, 1 - p.age / p.life)
      g.save()
      g.globalAlpha = alpha
      g.beginPath()
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      g.fillStyle = p.color
      g.fill()
      g.restore()
    }

    // 畫飄字回饋
    for (const f of this.floats) {
      const alpha = Math.max(0, 1 - f.age / f.life)
      g.save()
      g.globalAlpha = alpha
      draw.text(g, f.text, f.x, f.y, 24, f.color, 'center', 900)
      g.restore()
    }
  }

  private drawStageHeaders(g: CanvasRenderingContext2D) {
    const x0 = xOf(0)
    const x1 = xOf(SWIM_END)
    const x2 = xOf(BIKE_END)
    const x3 = xOf(FINISH)
    const y = 94
    const h = 48

    const segments: Array<{ x: number; w: number; bg: string; border: string; stage: TriathlonStage }> = [
      { x: x0, w: x1 - x0 - 4, bg: '#0c8599', border: '#66d9e8', stage: 'swim' },
      { x: x1 + 2, w: x2 - x1 - 4, bg: '#495057', border: '#ffd43b', stage: 'bike' },
      { x: x2 + 2, w: x3 - x2, bg: '#c92a2a', border: '#ffa8a8', stage: 'run' },
    ]

    for (const seg of segments) {
      const info = STAGE_INFO[seg.stage]
      draw.roundRect(g, seg.x, y, seg.w, h, 14, seg.bg, seg.border, 3)
      draw.text(g, `${info.icon} ${info.name}｜${info.shortTip}`, seg.x + seg.w / 2, y + h / 2 + 1, 22, '#ffffff', 'center', 800)
    }

    // 左側標頭
    draw.roundRect(g, 24, y, 212, h, 14, 'rgba(255,255,255,0.1)', 'rgba(255,255,255,0.25)', 2)
    draw.text(g, '選手 / 距離', 130, y + h / 2 + 1, 22, '#dbe4ff', 'center', 800)
  }

  private drawTrackBackground(g: CanvasRenderingContext2D, lanes: Array<{ y: number; h: number; top: number }>) {
    const x0 = xOf(0)
    const x1 = xOf(SWIM_END)
    const x2 = xOf(BIKE_END)
    const x3 = xOf(FINISH)
    const top = LANE_TOP
    const height = LANE_BOTTOM - LANE_TOP

    // 賽道外框
    draw.roundRect(g, x0 - 6, top - 4, TRACK_W + 68, height + 8, 20, '#0e152e', 'rgba(255,255,255,0.2)', 3)

    // 1) 藍色泳池（0～33%）
    const swimGrad = g.createLinearGradient(x0, top, x1, top)
    swimGrad.addColorStop(0, '#1c7ed6')
    swimGrad.addColorStop(1, '#15aabf')
    g.fillStyle = swimGrad
    g.fillRect(x0, top, x1 - x0, height)

    // 2) 柏油單車道（33～66%）
    const bikeGrad = g.createLinearGradient(x1, top, x2, top)
    bikeGrad.addColorStop(0, '#343a40')
    bikeGrad.addColorStop(1, '#495057')
    g.fillStyle = bikeGrad
    g.fillRect(x1, top, x2 - x1, height)

    // 3) 紅色田徑跑道（66～100%）+ 終點後緩衝區
    const runGrad = g.createLinearGradient(x2, top, x3 + 56, top)
    runGrad.addColorStop(0, '#c92a2a')
    runGrad.addColorStop(1, '#e03131')
    g.fillStyle = runGrad
    g.fillRect(x2, top, x3 - x2 + 56, height)

    // 各跑道條紋與專屬路面細節
    lanes.forEach((lane, i) => {
      const ly = lane.top
      const lh = lane.h

      // 交替微調明暗方便辨識各道
      if (i % 2 === 1) {
        g.fillStyle = 'rgba(255,255,255,0.06)'
        g.fillRect(x0, ly, TRACK_W + 56, lh)
      }

      // 泳池動態水波反光
      g.strokeStyle = 'rgba(255,255,255,0.22)'
      g.lineWidth = 2.5
      for (let k = 0; k < 6; k++) {
        const waveX = x0 + 28 + (((k * 85 + this.logic.now * 28 + i * 31) % (x1 - x0 - 40)) + (x1 - x0 - 40)) % (x1 - x0 - 40)
        const waveY = ly + lh * (0.3 + ((k * 23 + i * 17) % 40) / 100)
        g.beginPath()
        g.arc(waveX, waveY, 9, Math.PI * 1.1, Math.PI * 1.9)
        g.stroke()
      }

      // 柏油單車道中央黃色虛線
      g.save()
      g.strokeStyle = 'rgba(255, 212, 59, 0.35)'
      g.lineWidth = 3
      g.setLineDash([18, 16])
      g.beginPath()
      g.moveTo(x1 + 14, lane.y)
      g.lineTo(x2 - 14, lane.y)
      g.stroke()
      g.restore()

      // 跑道底部分道線
      if (i > 0) {
        // 泳池浮標繩（紅白點）
        g.strokeStyle = 'rgba(255,255,255,0.65)'
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(x0, ly)
        g.lineTo(x1, ly)
        g.stroke()
        for (let bx = x0 + 18; bx < x1 - 12; bx += 36) {
          g.fillStyle = (Math.floor(bx / 36) + i) % 2 === 0 ? '#ff6b6b' : '#ffffff'
          g.beginPath()
          g.arc(bx, ly, 4.5, 0, Math.PI * 2)
          g.fill()
        }

        // 單車道白邊線
        g.strokeStyle = 'rgba(255,255,255,0.35)'
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(x1, ly)
        g.lineTo(x2, ly)
        g.stroke()

        // 田徑跑道清晰白線
        g.strokeStyle = 'rgba(255,255,255,0.75)'
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(x2, ly)
        g.lineTo(x3 + 56, ly)
        g.stroke()
      }
    })

    // 轉換區分隔帶（T1：333m、T2：666m）
    for (const [tx, label] of [
      [x1, 'T1'],
      [x2, 'T2'],
    ] as const) {
      g.fillStyle = '#ffd43b'
      g.fillRect(tx - 5, top, 10, height)
      g.fillStyle = '#212529'
      for (let sy = top; sy < top + height; sy += 28) {
        g.fillRect(tx - 5, sy, 10, 14)
      }
      // 頂部小圓標
      g.beginPath()
      g.arc(tx, top + 14, 18, 0, Math.PI * 2)
      g.fillStyle = '#ffd43b'
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#212529'
      g.stroke()
      draw.text(g, label, tx, top + 15, 16, '#212529', 'center', 900)
    }

    // 終點黑白格線（1000m）
    const sq = 16
    for (let sy = top, row = 0; sy < top + height; sy += sq, row++) {
      const sh = Math.min(sq, top + height - sy)
      g.fillStyle = row % 2 === 0 ? '#ffffff' : '#111111'
      g.fillRect(x3 - sq / 2, sy, sq / 2, sh)
      g.fillStyle = row % 2 === 0 ? '#111111' : '#ffffff'
      g.fillRect(x3, sy, sq / 2, sh)
    }
    draw.text(g, '🏁', x3 + 28, top + 24, 28, '#ffffff', 'center', 900)
  }

  private drawNameplate(
    g: CanvasRenderingContext2D,
    rp: RosterPlayer,
    a: Athlete,
    rank: number,
    lane: { y: number; h: number; top: number },
  ) {
    const pad = Math.min(6, lane.h * 0.06)
    const boxH = lane.h - pad * 2
    const boxY = lane.top + pad
    const isFinished = a.finishedAt !== null

    const bg = isFinished ? 'rgba(255, 212, 59, 0.22)' : a.disconnected ? 'rgba(255,255,255,0.06)' : 'rgba(18, 28, 62, 0.88)'
    const border = isFinished ? '#ffd43b' : rp.hex
    draw.roundRect(g, 24, boxY, 212, boxH, 14, bg, border, isFinished ? 4 : 3)

    const rankText = MEDALS[rank - 1] ?? `#${rank}`
    const nameSize = Math.min(26, Math.max(17, boxH * 0.3))
    const subSize = Math.min(20, Math.max(14, boxH * 0.24))

    g.save()
    if (a.disconnected) g.globalAlpha = 0.55
    draw.text(g, rankText, 48, lane.y - boxH * 0.16, Math.min(26, boxH * 0.3), '#ffd43b', 'center', 900)
    draw.text(g, rp.name.slice(0, 7), 74, lane.y - boxH * 0.16, nameSize, '#ffffff', 'left', 800)

    const info = STAGE_INFO[a.stage]
    const sub = isFinished
      ? `🏁 ${a.finishedAt!.toFixed(2)}s`
      : a.disconnected
        ? '⚠️ 斷線'
        : `${info.icon} ${Math.floor(a.x)} m`
    const subColor = isFinished ? '#ffe066' : '#a5d8ff'
    draw.text(g, sub, 40, lane.y + boxH * 0.22, subSize, subColor, 'left', 700)
    g.restore()
  }

  private drawAthlete(
    g: CanvasRenderingContext2D,
    rp: RosterPlayer,
    a: Athlete,
    lane: { y: number; h: number; top: number },
  ) {
    const x = xOf(a.x)
    const y = lane.y
    const s = Math.min(1, lane.h / 115)
    const since = this.logic.now - a.lastSwingAt
    const swingPulse = since < 0.35 ? Math.sin((since / 0.35) * Math.PI) : 0
    const avatarR = Math.max(17, Math.min(30, lane.h * 0.27))

    g.save()
    if (a.disconnected) g.globalAlpha = 0.55

    if (a.stage === 'swim') {
      // 水花尾跡
      if (a.v > 1) {
        g.strokeStyle = 'rgba(255,255,255,0.65)'
        g.lineWidth = 3 * s
        for (let k = 1; k <= 3; k++) {
          const offset = k * 18 * s + ((this.logic.now * 90) % 14)
          g.beginPath()
          g.moveTo(x - offset, y - 10 * s)
          g.lineTo(x - offset - 12 * s, y - 16 * s)
          g.moveTo(x - offset, y + 10 * s)
          g.lineTo(x - offset - 12 * s, y + 16 * s)
          g.stroke()
        }
      }
      // 划水手臂
      g.strokeStyle = '#ffe8cc'
      g.lineWidth = 7 * s
      g.lineCap = 'round'
      const armReach = (14 + swingPulse * 22) * s
      g.beginPath()
      g.moveTo(x, y - 10 * s)
      g.lineTo(x + armReach, y - 24 * s + swingPulse * 10 * s)
      g.moveTo(x, y + 10 * s)
      g.lineTo(x + (26 * s - armReach * 0.5), y + 24 * s)
      g.stroke()

      // 嗆水氣泡提示
      if (a.chokeTimer > 0) {
        g.strokeStyle = '#ffffff'
        g.fillStyle = 'rgba(181, 243, 255, 0.8)'
        g.lineWidth = 2
        for (let k = 0; k < 3; k++) {
          const bx = x + (16 + k * 9) * s
          const by = y - (14 + k * 7) * s - (0.75 - a.chokeTimer) * 18
          g.beginPath()
          g.arc(bx, by, (5 - k) * s, 0, Math.PI * 2)
          g.fill()
          g.stroke()
        }
      }

      draw.avatar(g, rp, x, y + Math.sin(this.logic.now * 8 + a.x * 0.1) * 2.5 * s, avatarR)
    } else if (a.stage === 'bike') {
      // 高動能尾焰/速度線
      if (a.cadence >= 0.55) {
        g.strokeStyle = a.cadence >= 0.75 ? '#ffd43b' : '#74c0fc'
        g.lineWidth = 4 * s
        g.lineCap = 'round'
        for (let k = -1; k <= 1; k++) {
          g.beginPath()
          g.moveTo(x - 36 * s, y + k * 10 * s)
          g.lineTo(x - (52 + a.cadence * 32) * s, y + k * 10 * s)
          g.stroke()
        }
      }

      // 腳踏車雙輪與車架
      const wheelY = y + 16 * s
      const wheelR = 14 * s
      const wheelRot = a.x * 0.35
      for (const wx of [x - 20 * s, x + 22 * s]) {
        g.beginPath()
        g.arc(wx, wheelY, wheelR, 0, Math.PI * 2)
        g.fillStyle = 'rgba(20,20,25,0.65)'
        g.fill()
        g.lineWidth = 4 * s
        g.strokeStyle = '#e9ecef'
        g.stroke()
        // 輪輻
        g.lineWidth = 2 * s
        g.strokeStyle = '#ffd43b'
        g.beginPath()
        g.moveTo(wx + Math.cos(wheelRot) * wheelR * 0.8, wheelY + Math.sin(wheelRot) * wheelR * 0.8)
        g.lineTo(wx - Math.cos(wheelRot) * wheelR * 0.8, wheelY - Math.sin(wheelRot) * wheelR * 0.8)
        g.stroke()
      }
      // 車架
      g.strokeStyle = rp.hex
      g.lineWidth = 5 * s
      g.lineCap = 'round'
      g.lineJoin = 'round'
      g.beginPath()
      g.moveTo(x - 20 * s, wheelY)
      g.lineTo(x - 2 * s, y + 4 * s)
      g.lineTo(x + 16 * s, y + 2 * s)
      g.lineTo(x + 22 * s, wheelY)
      g.moveTo(x + 14 * s, y - 4 * s)
      g.lineTo(x + 22 * s, y - 4 * s)
      g.stroke()

      draw.avatar(g, rp, x - 2 * s, y - 8 * s, avatarR * 0.92)

      // 頭上小型踩踏動能條
      const bw = 46 * s
      const bx = x - bw / 2
      const by = y - avatarR - 18 * s
      draw.roundRect(g, bx, by, bw, 7 * s, 4, 'rgba(0,0,0,0.55)')
      draw.roundRect(
        g,
        bx,
        by,
        Math.max(4, bw * a.cadence),
        7 * s,
        4,
        a.cadence >= 0.7 ? '#ffd43b' : '#4cc9f0',
      )
    } else {
      // 跑步段：大力衝刺金色光環
      if (swingPulse > 0.1 && a.lastTag === 'run-strong') {
        g.beginPath()
        g.arc(x, y, avatarR + 10 * s * swingPulse, 0, Math.PI * 2)
        g.strokeStyle = `rgba(255, 224, 102, ${swingPulse * 0.85})`
        g.lineWidth = 5 * s
        g.stroke()
      }

      // 擺動雙腳
      const stride = a.v > 0.5 ? Math.sin(a.x * 0.45) * 18 * s : 0
      g.strokeStyle = '#ffffff'
      g.lineWidth = 6 * s
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(x - 4 * s, y + 10 * s)
      g.lineTo(x - 4 * s + stride, y + 26 * s)
      g.moveTo(x + 4 * s, y + 10 * s)
      g.lineTo(x + 4 * s - stride, y + 26 * s)
      g.stroke()

      const bounce = a.v > 0.5 ? Math.abs(Math.sin(a.x * 0.45)) * 6 * s : 0
      draw.avatar(g, rp, x, y - 4 * s - bounce, avatarR)
    }

    // 完賽光輝標記
    if (a.finishedAt !== null) {
      draw.text(g, MEDALS[(a.finishRank ?? 1) - 1] ?? '🏁', x + avatarR + 14 * s, y, Math.min(30, lane.h * 0.34), '#ffe066', 'left', 900)
    }

    g.restore()
  }
}

export default defineGame({
  gameId: '069-mini-triathlon',
  thumbnail: '🏊',
  instructions: [
    '平行 1000 公尺三項賽道：依序挑戰 🏊 游泳 → 🚴 騎車 → 🏃 跑步',
    '游泳要「穩定節奏（0.35～0.75秒）」避嗆水；騎車「快速連揮」衝刺；跑步「大力揮動」跨大步！',
    '先衝線者依剩餘秒數加分，全員完賽或 60 秒時間到分勝負',
  ],
  controller: { type: 'swing', swingDirection: 'any', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new MiniTriathlonGame(ctx),
})
