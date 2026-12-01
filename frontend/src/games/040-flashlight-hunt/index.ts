import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BEAM_R, FlashlightLogic, HOLD, METEOR_VALUE, type Star } from './logic'

const SEND_GAP_MS = 320

interface Popup {
  x: number
  y: number
  text: string
  color: string
  at: number
}

class FlashlightHunt implements MiniGame {
  private logic!: FlashlightLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private popups: Popup[] = []
  private bgStars: { x: number; y: number; r: number; tw: number }[] = []
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private meteorAnnounced = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FlashlightLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    // 遠方極暗的背景星點（裝飾，不能收集）
    for (let i = 0; i < 90; i++) {
      this.bgStars.push({ x: this.ctx.random() * 1920, y: 90 + this.ctx.random() * 760, r: 0.8 + this.ctx.random() * 1.6, tw: this.ctx.random() * 6 })
    }
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '傾斜手機移動手電筒，照住星星 0.6 秒就收集！', score: '0 分', locked: false })
  }

  private send(id: string, state: ControllerState) {
    const nowMs = this.ctx.now()
    const last = this.lastSent.get(id) ?? -Infinity
    const queued = this.pending.get(id)
    if (queued) {
      Object.assign(queued, state)
      return
    }
    if (nowMs - last >= SEND_GAP_MS) {
      this.lastSent.set(id, nowMs)
      this.ctx.sendToPlayers(state, [id])
      return
    }
    this.pending.set(id, { ...state })
    this.ctx.setTimeout(() => {
      const s = this.pending.get(id)
      this.pending.delete(id)
      if (!s) return
      this.lastSent.set(id, this.ctx.now())
      this.ctx.sendToPlayers(s, [id])
    }, SEND_GAP_MS - (nowMs - last))
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tilt') return
    const d = input.inputData ?? {}
    this.logic.setTilt(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started) {
      for (const c of this.logic.step(dt, now)) {
        const p = this.ctx.player(c.playerId)
        const meteor = c.star.kind === 'meteor'
        this.popups.push({ x: c.star.x, y: c.star.y, text: `+${c.value}`, color: meteor ? '#ffd23f' : p?.hex ?? '#fff', at: now })
        if (meteor) this.ctx.audio.success()
        else this.ctx.audio.beep(880 + Math.min(8, this.logic.beams.get(c.playerId)!.stars) * 40, 0.12, 'triangle', 0.18)
        const b = this.logic.beams.get(c.playerId)!
        this.send(c.playerId, { score: `${b.score} 分`, prompt: meteor ? `🌠 抓到流星！+${METEOR_VALUE}` : '⭐ 收集一顆星星！' })
      }
      const m = this.logic.meteor()
      if (m && m.id !== this.meteorAnnounced) {
        this.meteorAnnounced = m.id
        this.ctx.audio.whoosh()
      }
    }
    this.popups = this.popups.filter((p) => now - p.at < 1)
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private drawStarShape(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
    g.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const rr = i % 2 ? r * 0.45 : r
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
    }
    g.closePath()
    g.fillStyle = color
    g.fill()
  }

  private drawStar(g: CanvasRenderingContext2D, s: Star) {
    const t = this.now
    if (s.kind === 'meteor') {
      // 尾巴
      const len = 140
      const sp = Math.hypot(s.vx, s.vy) || 1
      const tx = s.x - (s.vx / sp) * len
      const ty = s.y - (s.vy / sp) * len
      const grad = g.createLinearGradient(s.x, s.y, tx, ty)
      grad.addColorStop(0, 'rgba(255,220,90,0.95)')
      grad.addColorStop(1, 'rgba(255,220,90,0)')
      g.strokeStyle = grad
      g.lineWidth = 14
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(s.x, s.y)
      g.lineTo(tx, ty)
      g.stroke()
      this.drawStarShape(g, s.x, s.y, 34, '#ffd23f')
      draw.text(g, '+3', s.x, s.y + 52, 28, '#ffe48a')
    } else {
      const pulse = 1 + Math.sin(t * 4 + s.id) * 0.08
      g.shadowColor = '#fff6a8'
      g.shadowBlur = 24
      this.drawStarShape(g, s.x, s.y, 26 * pulse, '#fff6a8')
      g.shadowBlur = 0
    }
  }

  private render() {
    const { g } = this.c
    // 夜空
    const grad = g.createLinearGradient(0, 0, 0, 1080)
    grad.addColorStop(0, '#0a0b2e')
    grad.addColorStop(1, '#1a1446')
    g.fillStyle = grad
    g.fillRect(0, 0, 1920, 1080)
    for (const b of this.bgStars) {
      g.globalAlpha = 0.15 + 0.12 * Math.sin(this.now * 2 + b.tw)
      g.fillStyle = '#fff'
      g.beginPath()
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1
    // 月亮
    g.fillStyle = 'rgba(255,240,200,0.18)'
    g.beginPath()
    g.arc(1780, 160, 50, 0, Math.PI * 2)
    g.fill()
    // 山丘剪影
    g.fillStyle = '#0d0a24'
    g.beginPath()
    g.moveTo(0, 1080)
    for (let x = 0; x <= 1920; x += 40) g.lineTo(x, 990 - Math.sin(x / 260) * 40 - Math.sin(x / 90) * 10)
    g.lineTo(1920, 1080)
    g.closePath()
    g.fill()

    const players = this.ctx.players
    // 光圈（加亮混合，互不阻擋）
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (const p of players) {
      const b = this.logic.beams.get(p.id)!
      const rg = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, BEAM_R)
      rg.addColorStop(0, 'rgba(255,255,230,0.35)')
      rg.addColorStop(0.7, hexA(p.hex, 0.28))
      rg.addColorStop(1, hexA(p.hex, 0.05))
      g.fillStyle = rg
      g.beginPath()
      g.arc(b.x, b.y, BEAM_R, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()

    // 星星：只在光圈內畫（以所有光圈的聯集為裁切範圍）
    g.save()
    g.beginPath()
    for (const p of players) {
      const b = this.logic.beams.get(p.id)!
      g.moveTo(b.x + BEAM_R, b.y)
      g.arc(b.x, b.y, BEAM_R, 0, Math.PI * 2)
    }
    g.clip()
    for (const s of this.logic.stars) this.drawStar(g, s)
    g.restore()

    // 流星在黑暗中只露出一點微光，提示大家去追
    const m = this.logic.meteor()
    if (m) {
      g.fillStyle = `rgba(255,210,80,${0.25 + 0.15 * Math.sin(this.now * 10)})`
      g.beginPath()
      g.arc(m.x, m.y, 6, 0, Math.PI * 2)
      g.fill()
      draw.text(g, '🌠 金色流星出現了！+3', 960, 1040, 34, '#ffd23f')
    }

    // 照射進度環
    for (const s of this.logic.stars) {
      for (const p of players) {
        const pr = this.logic.progress(s, p.id)
        if (pr <= 0) continue
        g.strokeStyle = p.hex
        g.lineWidth = 7
        g.beginPath()
        g.arc(s.x, s.y, s.kind === 'meteor' ? 48 : 40, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2)
        g.stroke()
      }
    }

    // 光圈邊框與名字
    for (const p of players) {
      const b = this.logic.beams.get(p.id)!
      g.strokeStyle = p.hex
      g.lineWidth = 5
      g.beginPath()
      g.arc(b.x, b.y, BEAM_R, 0, Math.PI * 2)
      g.stroke()
      draw.text(g, p.name, b.x, b.y + BEAM_R + 24, 26, p.hex)
    }

    for (const pp of this.popups) {
      const k = this.now - pp.at
      g.globalAlpha = 1 - k
      draw.text(g, pp.text, pp.x, pp.y - 40 - k * 60, 54, pp.color)
      g.globalAlpha = 1
    }

    // 計分板：避開中間的倒數條，左右各放一半
    const n = players.length
    const half = Math.ceil(n / 2)
    const w = Math.min(280, 590 / half)
    players.forEach((p, i) => {
      const left = i < half
      const j = left ? i : i - half
      const x = left ? 40 + j * w : 1880 - (n - half - j) * w
      draw.roundRect(g, x, 22, w - 10, 52, 26, 'rgba(0,0,0,0.45)', p.hex, 3)
      draw.avatar(g, p, x + 26, 48, 20)
      draw.text(g, p.name.slice(0, w > 200 ? 5 : 2), x + 52, 48, 22, '#fff', 'left')
      draw.text(g, `${this.logic.beams.get(p.id)!.score}`, x + w - 30, 48, 28, '#ffd23f', 'right')
    })
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    if (!this.started) draw.text(g, `照住星星 ${HOLD} 秒就能收集`, 960, 540, 56, '#fff6a8')
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.setTilt(playerId, 0, 0)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

function hexA(hex: string, a: number) {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const v = parseInt(full.slice(0, 6), 16)
  if (!Number.isFinite(v)) return `rgba(255,255,255,${a})`
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`
}

export default defineGame({
  gameId: '040-flashlight-hunt',
  thumbnail: '🔦',
  instructions: [
    '傾斜手機移動自己顏色的手電筒光圈（越斜越快）',
    `夜空藏著星星，只有光圈照到才看得見；照住 ${HOLD} 秒就收集 +1`,
    '金色流星會移動，抓到 +3！時間到分數最高的人獲勝',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new FlashlightHunt(ctx),
})
