import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BEAT_MS, generateChart, HotdogLogic, type HitEvent, type Judge, type Note, type Topping } from './logic'

const EMOJI: Record<Topping, string> = {
  sausage: '🌭',
  ketchup: '🍅',
  onion: '🧅',
  pickle: '🥒',
  cheese: '🧀',
  chili: '🌶️',
  lettuce: '🥬',
  mustard: '🌼',
}
const JUDGE_TEXT: Record<Judge, string> = { perfect: '完美！', great: '很棒！', good: '還行', miss: '失誤' }
const JUDGE_COLOR: Record<Judge, string> = { perfect: '#ffd23f', great: '#3ddc84', good: '#4cc9f0', miss: '#ff4d4d' }
// C 大調五聲音階（旋律）
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659]
const FALL_MS = BEAT_MS * 2 // 配料從上方落到麵包要兩拍
const TOP_Y = 170
const BUN_Y = 900

interface Popup {
  playerId: string
  text: string
  color: string
  at: number // songMs
}

interface Drop {
  playerId: string
  kind: Topping
  half: boolean
  at: number
}

class HotdogCatch implements MiniGame {
  private logic!: HotdogLogic
  private notes!: Note[]
  private c!: Canvas2D
  private now = 0
  private startMs = 0
  private pausedAt = 0
  private started = false
  private playedNote = 0
  private playedBeat = 0
  private popups: Popup[] = []
  private drops: Drop[] = []
  private bounce = new Map<string, number>()
  private lastSent = new Map<string, number>()
  private groundSeed = new Map<string, number[]>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.notes = generateChart(this.ctx.random, this.ctx.duration)
    this.logic = new HotdogLogic(
      this.ctx.players.map((p) => p.id),
      this.notes,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.startMs = this.ctx.now()
    this.started = true
    this.ctx.sendToPlayers({ prompt: '配料掉到麵包上時按下！', locked: false, score: '0 分' })
  }

  private songMs() {
    if (!this.started) return 0
    return (this.pausedAt || this.ctx.now()) - this.startMs
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'beat') return
    if (this.logic.isOver(this.now, this.ctx.duration)) return
    const ev = this.logic.hit(input.playerId, this.ctx.inputTime(input) - this.startMs)
    if (!ev) return
    this.handle(ev)
  }

  private handle(ev: HitEvent) {
    const t = this.songMs()
    const p = this.logic.players.get(ev.playerId)!
    if (ev.type === 'stray') {
      this.popups.push({ playerId: ev.playerId, text: '太早／太晚 -50', color: '#ff9f9f', at: t })
    } else {
      this.popups.push({ playerId: ev.playerId, text: JUDGE_TEXT[ev.judge], color: JUDGE_COLOR[ev.judge], at: t })
      if (ev.judge === 'miss') {
        this.drops.push({ playerId: ev.playerId, kind: ev.note.kind, half: false, at: t })
      } else {
        this.bounce.set(ev.playerId, t)
        if (ev.judge === 'good') this.drops.push({ playerId: ev.playerId, kind: ev.note.kind, half: true, at: t })
        this.ctx.audio.beep(ev.judge === 'perfect' ? 1047 : ev.judge === 'great' ? 880 : 660, 0.05, 'sine', 0.04)
      }
    }
    const last = this.lastSent.get(ev.playerId) ?? -1e9
    if (t - last >= 300) {
      this.lastSent.set(ev.playerId, t)
      this.ctx.sendToPlayers({ score: `${p.score} 分 · ${p.combo} 連擊` }, [ev.playerId])
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.started && !this.pausedAt) {
      const t = this.songMs()
      this.playMusic(t)
      this.logic.sweep(t).forEach((ev) => this.handle(ev))
      this.popups = this.popups.filter((p) => t - p.at < 700)
      this.drops = this.drops.filter((d) => t - d.at < 900)
    }
    if (this.logic.isOver(now, this.ctx.duration)) {
      this.ctx.sendToPlayers({ prompt: '時間到！', locked: true })
      this.ctx.end()
    }
    this.render()
  }

  /** 合成伴奏：每拍鼓聲＋音符出現時的旋律 */
  private playMusic(t: number) {
    const durMs = this.ctx.duration * 1000
    while (this.playedBeat * BEAT_MS <= t && this.playedBeat * BEAT_MS < durMs) {
      const b = this.playedBeat++
      if (b % 2 === 0) this.ctx.audio.beep(90, 0.14, 'sine', 0.16)
      else this.ctx.audio.beep(1800, 0.03, 'square', 0.025)
    }
    while (this.playedNote < this.notes.length && this.notes[this.playedNote].t <= t) {
      const n = this.notes[this.playedNote++]
      this.ctx.audio.beep(SCALE[n.pitch], 0.16, 'triangle', 0.07)
    }
  }

  private drawTopping(kind: Topping, x: number, y: number, size: number, half = false) {
    const { g } = this.c
    g.save()
    if (half) {
      g.beginPath()
      g.rect(x - size, y - size, size, size * 2)
      g.clip()
    }
    if (kind === 'sausage') {
      draw.roundRect(g, x - size * 0.75, y - size * 0.2, size * 1.5, size * 0.4, size * 0.2, '#c0502e', '#7a2a12', 3)
    } else if (kind === 'ketchup') {
      g.strokeStyle = '#e8202a'
      g.lineWidth = size * 0.14
      g.lineCap = 'round'
      g.beginPath()
      for (let i = 0; i <= 12; i++) {
        const px = x - size * 0.7 + (size * 1.4 * i) / 12
        const py = y + Math.sin(i * 1.4) * size * 0.12
        if (i === 0) g.moveTo(px, py)
        else g.lineTo(px, py)
      }
      g.stroke()
    } else if (kind === 'mustard') {
      g.strokeStyle = '#ffd21f'
      g.lineWidth = size * 0.12
      g.lineCap = 'round'
      g.beginPath()
      for (let i = 0; i <= 12; i++) {
        const px = x - size * 0.7 + (size * 1.4 * i) / 12
        const py = y + Math.cos(i * 1.6) * size * 0.12
        if (i === 0) g.moveTo(px, py)
        else g.lineTo(px, py)
      }
      g.stroke()
    } else {
      g.font = `${Math.round(size)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(EMOJI[kind], x, y)
    }
    g.restore()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#ffe29a', '#ff9e6b')
    const t = this.songMs()
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const n = this.ctx.players.length
    const left = 30
    const colW = (1920 - left * 2) / n
    const size = Math.min(64, colW * 0.32)
    // 地板
    g.fillStyle = '#8fd16a'
    g.fillRect(0, 1000, 1920, 80)

    this.ctx.players.forEach((p, i) => {
      const cx = left + colW * i + colW / 2
      const st = this.logic.players.get(p.id)!
      // 欄位底色
      draw.roundRect(g, left + colW * i + 8, 90, colW - 16, 905, 24, i % 2 ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.15)')
      draw.text(g, p.name, cx, 120, Math.min(34, colW * 0.14), '#5a2a00')
      draw.text(g, `${st.score}`, cx, 160, Math.min(40, colW * 0.16), '#c2185b')
      // 判定線
      g.setLineDash([12, 10])
      g.strokeStyle = 'rgba(120,60,0,0.45)'
      g.lineWidth = 4
      g.beginPath()
      g.moveTo(left + colW * i + 20, BUN_Y)
      g.lineTo(left + colW * (i + 1) - 20, BUN_Y)
      g.stroke()
      g.setLineDash([])

      // 熱狗：麵包＋疊起來的配料（太高就壓縮間距，會左右搖晃）
      const since = t - (this.bounce.get(p.id) ?? -1e9)
      const squash = since < 120 ? Math.sin((since / 120) * Math.PI) * 8 : 0
      const bunW = Math.min(colW * 0.8, 200)
      const bunTop = BUN_Y + 10 + squash
      draw.roundRect(g, cx - bunW / 2, bunTop, bunW, 46, 23, '#e8a85a', '#a4652a', 4)
      draw.roundRect(g, cx - bunW / 2 + 8, bunTop - 6, bunW - 16, 22, 11, '#f6c47e')
      const avail = BUN_Y - 230
      const step = Math.min(size * 0.42, avail / Math.max(1, st.stack.length))
      const sway = Math.min(30, st.stack.length * 0.8)
      st.stack.forEach((it, k) => {
        const h = k * step
        const dx = Math.sin(this.now * 3 + k * 0.15) * sway * (k / Math.max(1, st.stack.length))
        this.drawTopping(it.kind, cx + dx, bunTop - 6 - h, size * 0.8, it.half)
      })

      // 落下中的配料（這位玩家還沒判定的）
      for (let k = 0; k < this.notes.length; k++) {
        const note = this.notes[k]
        const ahead = note.t - t
        if (ahead > FALL_MS) break
        if (st.judged[k]) continue
        const y = BUN_Y - (ahead / FALL_MS) * (BUN_Y - TOP_Y)
        if (y > 1060) continue
        if (note.sync) {
          g.beginPath()
          g.arc(cx, y, size * 0.62, 0, Math.PI * 2)
          g.fillStyle = 'rgba(255,92,168,0.35)'
          g.fill()
        }
        this.drawTopping(note.kind, cx, y, size)
      }

      // 掉到地上的配料
      let seeds = this.groundSeed.get(p.id)
      if (!seeds) {
        seeds = Array.from({ length: 16 }, (_, k) => ((k * 37 + i * 11) % 100) / 100)
        this.groundSeed.set(p.id, seeds)
      }
      st.ground.slice(-12).forEach((kind, k) => {
        this.drawTopping(kind, cx - colW * 0.38 + seeds![k] * colW * 0.76, 1030 + (k % 2) * 14, size * 0.55)
      })
      if (st.combo >= 5) draw.text(g, `${st.combo} 連擊`, cx, 205, Math.min(30, colW * 0.12), '#ff5ca8')
    })

    // 掉落動畫（Good 掉一半、Miss 整個掉）
    this.drops.forEach((d) => {
      const i = this.ctx.players.findIndex((p) => p.id === d.playerId)
      if (i < 0) return
      const cx = left + colW * i + colW / 2
      const k = (t - d.at) / 900
      const x = cx + (d.half ? colW * 0.2 : colW * 0.1) * k
      const y = BUN_Y + (1030 - BUN_Y) * k * k
      g.globalAlpha = 1 - k * 0.5
      this.drawTopping(d.kind, x, y, size * 0.8, d.half)
      g.globalAlpha = 1
    })
    // 判定文字
    this.popups.forEach((pp) => {
      const i = this.ctx.players.findIndex((p) => p.id === pp.playerId)
      if (i < 0) return
      const k = (t - pp.at) / 700
      g.globalAlpha = 1 - k
      draw.text(g, pp.text, left + colW * i + colW / 2, 300 - k * 40, Math.min(44, colW * 0.17), pp.color)
      g.globalAlpha = 1
    })
    if (!this.started) draw.text(g, '看準節拍接配料！', 960, 540, 72, '#5a2a00')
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
    // 單次點擊遊戲沒有連續狀態；斷線的人之後的配料都會掉到地上
  }

  getResult() {
    if (!this.logic.isOver(this.now, this.ctx.duration)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '035-hotdog-catch',
  thumbnail: '🌭',
  instructions: [
    '配料會跟著節拍從上方掉下來',
    '掉到自己的麵包（虛線）時按下手機按鈕接住',
    '完美／很棒疊上熱狗、還行掉一半、失誤掉地上；亂按會扣分',
    '連擊越多加成越高，總分最高的人獲勝',
  ],
  controller: { type: 'rhythm', lanes: 1 },
  scoring: { unit: '分' },
  create: (ctx) => new HotdogCatch(ctx),
})
