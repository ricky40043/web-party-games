import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BEAT_MS, generateChart, SandwichLogic, type HitEvent, type Ingredient, type Judge, type Kind, type Note } from './logic'

const EMOJI: Record<Kind, string> = {
  lettuce: '🥬',
  tomato: '🍅',
  cheese: '🧀',
  ham: '🍖',
  egg: '🍳',
  cucumber: '🥒',
  bacon: '🥓',
  onion: '🧅',
  bread: '🍞',
}
const JUDGE_TEXT: Record<Judge, string> = { perfect: '完美！', great: '很棒！', good: '還行', miss: '失誤' }
const JUDGE_COLOR: Record<Judge, string> = { perfect: '#ffd23f', great: '#3ddc84', good: '#4cc9f0', miss: '#ff4d4d' }
const LANE_COLOR = ['#ff4d6d', '#3a86ff'] // 跟手機 RhythmPad 的按鈕同色
const SCALE = [294, 330, 370, 440, 494, 587, 659, 740] // D 大調五聲
const TRAVEL_MS = BEAT_MS * 3 // 食材在輸送帶上滑三拍抵達麵包
const PLATE_X = 470
const BELT_END = 1880

interface Popup {
  playerId: string
  text: string
  color: string
  at: number
}

interface Burst {
  playerId: string
  layers: Ingredient[]
  at: number
}

class SandwichStack implements MiniGame {
  private logic!: SandwichLogic
  private notes!: Note[]
  private c!: Canvas2D
  private now = 0
  private startMs = 0
  private pausedAt = 0
  private started = false
  private playedNote = 0
  private playedBeat = 0
  private popups: Popup[] = []
  private bursts: Burst[] = []
  private finished = new Map<string, number>() // 完成動畫時間
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.notes = generateChart(this.ctx.random, this.ctx.duration)
    this.logic = new SandwichLogic(
      this.ctx.players.map((p) => p.id),
      this.notes,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.startMs = this.ctx.now()
    this.started = true
    this.ctx.sendToPlayers({ prompt: '左：放料　右：蓋吐司', locked: false, score: '0 分' })
  }

  private songMs() {
    if (!this.started) return 0
    return (this.pausedAt || this.ctx.now()) - this.startMs
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'beat') return
    if (this.logic.isOver(this.now, this.ctx.duration)) return
    const lane = Number(input.inputData?.lane)
    const ev = this.logic.hit(input.playerId, lane, this.ctx.inputTime(input) - this.startMs)
    if (ev) this.handle(ev)
  }

  private handle(ev: HitEvent) {
    const t = this.songMs()
    const p = this.logic.players.get(ev.playerId)!
    if (ev.type === 'stray') {
      this.popups.push({ playerId: ev.playerId, text: ev.lane === 1 ? '蓋錯時機！' : '太早／太晚 -50', color: '#ff9f9f', at: t })
    } else {
      this.popups.push({ playerId: ev.playerId, text: JUDGE_TEXT[ev.judge], color: JUDGE_COLOR[ev.judge], at: t })
      if (ev.judge !== 'miss') this.ctx.audio.beep(ev.judge === 'perfect' ? 1175 : ev.judge === 'great' ? 988 : 784, 0.05, 'sine', 0.04)
      if (ev.completed) {
        this.finished.set(ev.playerId, t)
        this.popups.push({ playerId: ev.playerId, text: '🥪 +500', color: '#ffd23f', at: t + 150 })
        this.ctx.audio.success()
      }
    }
    if (ev.broke) {
      const group = ev.type === 'judge' ? ev.note.group : this.lastBroken(ev.playerId)
      const layers = group >= 0 ? p.sandwiches[group].layers.slice() : []
      this.bursts.push({ playerId: ev.playerId, layers, at: t })
      this.popups.push({ playerId: ev.playerId, text: '💥 散掉了！', color: '#ff4d4d', at: t + 150 })
      this.ctx.audio.fail()
    }
    const last = this.lastSent.get(ev.playerId) ?? -1e9
    if (t - last >= 300) {
      this.lastSent.set(ev.playerId, t)
      this.ctx.sendToPlayers({ score: `${p.score} 分 · 🥪×${p.completed}` }, [ev.playerId])
    }
  }

  private lastBroken(id: string) {
    const p = this.logic.players.get(id)!
    for (let g = p.sandwiches.length - 1; g >= 0; g--) if (p.sandwiches[g].broken) return g
    return -1
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.started && !this.pausedAt) {
      const t = this.songMs()
      this.playMusic(t)
      this.logic.sweep(t).forEach((ev) => this.handle(ev))
      this.popups = this.popups.filter((p) => t - p.at < 800)
      this.bursts = this.bursts.filter((b) => t - b.at < 900)
    }
    if (this.logic.isOver(now, this.ctx.duration)) {
      this.ctx.sendToPlayers({ prompt: '時間到！', locked: true })
      this.ctx.end()
    }
    this.render()
  }

  private playMusic(t: number) {
    const durMs = this.ctx.duration * 1000
    while (this.playedBeat * BEAT_MS <= t && this.playedBeat * BEAT_MS < durMs) {
      const b = this.playedBeat++
      if (b % 2 === 0) this.ctx.audio.beep(85, 0.14, 'sine', 0.16)
      else this.ctx.audio.beep(160, 0.06, 'triangle', 0.06)
      this.ctx.audio.beep(2200, 0.02, 'square', 0.02)
    }
    while (this.playedNote < this.notes.length && this.notes[this.playedNote].t <= t) {
      const n = this.notes[this.playedNote++]
      if (n.kind === 'bread') this.ctx.audio.beep(147, 0.25, 'sawtooth', 0.05)
      else this.ctx.audio.beep(SCALE[n.pitch], 0.14, 'triangle', 0.07)
    }
  }

  private emoji(kind: Kind, x: number, y: number, size: number) {
    const { g } = this.c
    g.font = `${Math.round(size)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(EMOJI[kind], x, y)
  }

  private slice(x: number, y: number, w: number, h: number) {
    draw.roundRect(this.c.g, x - w / 2, y - h / 2, w, h, h / 2, '#f3c27a', '#a8692c', 3)
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#bdf0ff', '#ffd6a5')
    const t = this.songMs()
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '左鍵放料　右鍵蓋吐司', 1600, 47, 28, '#5a2a00')
    const lanes = draw.lanes(this.ctx.players.length, 96, 1066)
    this.ctx.players.forEach((p, i) => {
      const lane = lanes[i]
      const st = this.logic.players.get(p.id)!
      const h = lane.h
      const size = Math.min(56, h * 0.42)
      const beltY = lane.top + h * 0.62
      draw.roundRect(g, 12, lane.top + 4, 1896, h - 8, 18, i % 2 ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.3)')
      // 名字＋分數＋完成數
      draw.avatar(g, p, 48, lane.y, Math.min(30, h * 0.28))
      draw.text(g, p.name, 90, lane.y - h * 0.18, Math.min(30, h * 0.24), '#3b2300', 'left')
      draw.text(g, `${st.score} 分`, 90, lane.y + h * 0.18, Math.min(28, h * 0.22), '#c2185b', 'left')
      draw.text(g, `🥪×${st.completed}`, 330, lane.y, Math.min(34, h * 0.28), '#3b2300')

      // 輸送帶
      draw.roundRect(g, PLATE_X - 40, beltY + size * 0.45, BELT_END - PLATE_X + 40, Math.max(10, h * 0.12), 8, '#5f6b7a')
      const stripe = ((t / BEAT_MS) * 60) % 60
      g.fillStyle = 'rgba(255,255,255,0.35)'
      for (let x = BELT_END - stripe; x > PLATE_X - 30; x -= 60) g.fillRect(x, beltY + size * 0.45 + 2, 6, Math.max(6, h * 0.12 - 4))
      // 判定點（麵包正上方）
      g.beginPath()
      g.arc(PLATE_X, beltY, size * 0.7, 0, Math.PI * 2)
      g.strokeStyle = 'rgba(90,42,0,0.5)'
      g.lineWidth = 4
      g.setLineDash([8, 6])
      g.stroke()
      g.setLineDash([])

      // 盤子上正在做的三明治
      const cur = this.logic.currentGroup(p.id, t)
      const doneAt = this.finished.get(p.id)
      const plateY = lane.top + h - 14
      const layerH = Math.min(14, (h * 0.55) / 6)
      if (doneAt !== undefined && t - doneAt < 500) {
        // 完成：整份往左滑走
        const k = (t - doneAt) / 500
        const x = PLATE_X - 40 - k * 60
        g.globalAlpha = 1 - k
        this.slice(x, plateY - layerH, 120, layerH * 1.6)
        this.emoji('bread', x, plateY - layerH * 3, size * 0.9)
        g.globalAlpha = 1
      }
      const s = cur >= 0 ? st.sandwiches[cur] : undefined
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.ellipse(PLATE_X, plateY, 90, 10, 0, 0, Math.PI * 2)
      g.fill()
      this.slice(PLATE_X, plateY - layerH * 0.8, 130, layerH * 1.6)
      if (s && !s.broken) {
        s.layers.forEach((kind, k) => this.emoji(kind, PLATE_X + ((k % 2) * 2 - 1) * 6, plateY - layerH * (2 + k * 1.1), size * 0.55))
      } else if (s?.broken) {
        draw.text(g, '散掉了', PLATE_X, plateY - layerH * 3, Math.min(24, h * 0.2), '#d62828')
      }

      // 輸送帶上的食材／吐司（這位玩家還沒判定的）
      for (let k = 0; k < this.notes.length; k++) {
        const note = this.notes[k]
        const ahead = note.t - t
        if (ahead > TRAVEL_MS) break
        if (st.judged[k]) continue
        const x = PLATE_X + (ahead / TRAVEL_MS) * (BELT_END - PLATE_X)
        if (x < PLATE_X - 160) continue
        g.beginPath()
        g.arc(x, beltY, size * 0.6, 0, Math.PI * 2)
        g.fillStyle = note.lane === 0 ? 'rgba(255,77,109,0.3)' : 'rgba(58,134,255,0.38)'
        g.fill()
        g.strokeStyle = LANE_COLOR[note.lane]
        g.lineWidth = 3
        g.stroke()
        this.emoji(note.kind, x, beltY, size * (note.lane === 1 ? 0.95 : 0.8))
      }
    })

    // 散掉的動畫
    this.bursts.forEach((b) => {
      const i = this.ctx.players.findIndex((p) => p.id === b.playerId)
      if (i < 0) return
      const lane = lanes[i]
      const k = (t - b.at) / 900
      g.globalAlpha = 1 - k
      const items: Kind[] = [...b.layers, 'bread']
      items.forEach((kind, j) => {
        const ang = -Math.PI / 2 + (j - items.length / 2) * 0.6
        this.emoji(kind, PLATE_X + Math.cos(ang) * 140 * k, lane.y + Math.sin(ang) * 60 * k + 120 * k * k, Math.min(40, lane.h * 0.35))
      })
      g.globalAlpha = 1
    })
    this.popups.forEach((pp) => {
      const i = this.ctx.players.findIndex((p) => p.id === pp.playerId)
      if (i < 0 || t < pp.at) return
      const lane = lanes[i]
      const k = (t - pp.at) / 800
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, PLATE_X + 250, lane.y - lane.h * 0.15 - k * 20, Math.min(40, lane.h * 0.32), pp.color)
      g.globalAlpha = 1
    })
    if (!this.started) draw.text(g, '跟著節拍做三明治！', 960, 540, 72, '#5a2a00')
  }

  pause() {
    if (this.started && !this.pausedAt) this.pausedAt = this.ctx.now()
  }

  resume() {
    if (!this.pausedAt) return
    this.startMs += this.ctx.now() - this.pausedAt
    this.pausedAt = 0
  }

  onPlayerDisconnected() {
    // 單次點擊遊戲沒有連續狀態；斷線的人之後的食材都會失誤
  }

  getResult() {
    if (!this.logic.isOver(this.now, this.ctx.duration)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '036-sandwich-stack',
  thumbnail: '🥪',
  instructions: [
    '食材會跟著節拍在輸送帶上滑到麵包正上方',
    '紅色（左鍵）：食材到虛線圈時按下放料',
    '藍色（右鍵）：每 4 個料後的吐司到了才按，蓋錯時機整份散掉',
    '判定分＋每完成一份三明治 +500，總分最高獲勝',
  ],
  controller: { type: 'rhythm', lanes: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new SandwichStack(ctx),
})
