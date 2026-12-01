import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ConstellationLogic, FIELD_ASPECT, FINISH_POINTS, QUESTION_TIME, QUESTIONS, REVEAL_TIME, type Puzzle } from './logic'

interface Cursor {
  x: number
  y: number
  down: boolean
  at: number
}

const TOP = 96
const BOTTOM = 1050

class Constellation implements MiniGame {
  private logic!: ConstellationLogic
  private c!: Canvas2D
  private now = 0
  private cursors = new Map<string, Cursor>()
  private flash = new Map<string, { at: number; ok: boolean; star: number }>()
  private status = new Map<string, string>() // 等著送到手機的個人狀態
  private lastSent = new Map<string, number>()
  private bg: { x: number; y: number; r: number; tw: number }[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ConstellationLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
    for (let i = 0; i < 120; i++) this.bg.push({ x: this.ctx.random() * 1920, y: this.ctx.random() * 1080, r: 0.8 + this.ctx.random() * 1.8, tw: this.ctx.random() * 6 })
  }

  private roundPrompt() {
    const L = this.logic
    const pz = L.puzzle
    return `第 ${L.round + 1} / ${QUESTIONS} 題：找出「${pz.shape.name}」，依 1→${pz.order.length} 的順序點星星（觸控板 = 大螢幕上你的星空）`
  }

  start() {
    this.logic.phaseStart = this.now
    this.announce()
  }

  private announce(targets?: string[]) {
    const n = this.logic.puzzle.order.length
    this.ctx.sendToPlayers({ prompt: this.roundPrompt(), locked: false, score: `已連 0 / ${n} 顆` }, targets)
    if (!targets) this.ctx.audio.whoosh()
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const d = input.inputData ?? {}
    const x = Number(d.x)
    const y = Number(d.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (input.inputType === 'drag') {
      this.cursors.set(id, { x, y, down: Number(d.down) === 1, at: this.now })
      return
    }
    if (input.inputType !== 'tap') return
    this.cursors.set(id, { x, y, down: true, at: this.now })
    const L = this.logic
    const n = L.puzzle.order.length
    const res = L.tap(id, x, y, this.ctx.gameTime())
    switch (res.kind) {
      case 'next':
        this.flash.set(id, { at: this.now, ok: true, star: res.star })
        this.ctx.audio.beep(520 + L.progress.get(id)! * 90, 0.08, 'sine', 0.18)
        this.status.set(id, `✨ 已連 ${L.progress.get(id)} / ${n} 顆`)
        break
      case 'wrong':
        this.flash.set(id, { at: this.now, ok: false, star: res.star })
        this.ctx.audio.fail()
        this.status.set(id, `❌ 點錯了，從第 1 顆重來（已連 0 / ${n}）`)
        break
      case 'done':
        this.ctx.audio.success()
        this.status.delete(id)
        this.ctx.sendToPlayers({ prompt: `🌟 連成了！第 ${res.rank} 名 +${res.points}，等其他人…`, locked: true, score: `共 ${L.totals.get(id)} 分` }, [id])
        this.lastSent.set(id, this.now)
        break
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const ev = this.logic.advance(now)
    if (ev === 'reveal') {
      this.status.clear()
      this.ctx.audio.tick()
      this.ctx.sendToPlayers({ prompt: `答案揭曉：${this.logic.puzzle.shape.emoji} ${this.logic.puzzle.shape.name}`, locked: true })
    } else if (ev === 'next') {
      this.flash.clear()
      this.status.clear()
      this.announce()
    } else if (ev === 'over') {
      this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
      this.ctx.end()
    }
    this.status.forEach((text, id) => {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
      this.status.delete(id)
      this.lastSent.set(id, now)
      this.ctx.sendToPlayers({ score: text }, [id])
    })
    this.render()
  }

  /** 在 (x,y,w,h) 畫星座示意圖（編號與連線） */
  private drawTarget(g: CanvasRenderingContext2D, pz: Puzzle, x: number, y: number, w: number, h: number) {
    const pts = pz.shape.points
    const pad = 46
    const s = Math.min(w - pad * 2, h - pad * 2)
    const ox = x + (w - s) / 2
    const oy = y + (h - s) / 2
    const at = (i: number) => [ox + pts[i][0] * s, oy + pts[i][1] * s] as const
    g.save()
    g.setLineDash([10, 10])
    g.strokeStyle = 'rgba(255,230,140,0.85)'
    g.lineWidth = 5
    g.beginPath()
    pts.forEach((_, i) => (i ? g.lineTo(...at(i)) : g.moveTo(...at(i))))
    g.stroke()
    g.restore()
    pts.forEach((_, i) => {
      const [px, py] = at(i)
      g.beginPath()
      g.arc(px, py, i === 0 ? 16 : 12, 0, Math.PI * 2)
      g.fillStyle = i === 0 ? '#7dffb0' : '#fff6c8'
      g.fill()
      draw.text(g, `${i + 1}`, px + 26, py - 22, 28, i === 0 ? '#7dffb0' : '#ffe27a')
    })
  }

  private drawSky(g: CanvasRenderingContext2D, pid: string, hex: string, x: number, y: number, w: number, h: number) {
    const L = this.logic
    const pz = L.puzzle
    draw.roundRect(g, x, y, w, h, 14, '#0c1238', hex, 4)
    const px = (s: { x: number; y: number }) => [x + s.x * w, y + s.y * h] as const
    const r = Math.max(3, h * 0.014)
    const fl = this.flash.get(pid)
    const recent = fl && this.now - fl.at < 0.5
    if (recent && !fl!.ok) {
      g.globalAlpha = 0.35 * (1 - (this.now - fl!.at) / 0.5)
      draw.roundRect(g, x, y, w, h, 14, '#ff3b5c')
      g.globalAlpha = 1
    }
    // 公布時畫出整個星座
    const reveal = L.phase !== 'playing'
    const done = L.hasFinished(pid)
    const prog = done ? pz.order.length : L.progress.get(pid)!
    const drawPath = (count: number, color: string, lw: number) => {
      if (count < 2) return
      g.strokeStyle = color
      g.lineWidth = lw
      g.lineCap = 'round'
      g.beginPath()
      for (let k = 0; k < count; k++) {
        const [sx, sy] = px(pz.stars[pz.order[k]])
        if (k) g.lineTo(sx, sy)
        else g.moveTo(sx, sy)
      }
      g.stroke()
    }
    if (reveal && !done) drawPath(pz.order.length, 'rgba(255,226,122,0.75)', 3)
    drawPath(prog, hex, Math.max(3, h * 0.012))
    const linked = new Set(pz.order.slice(0, prog))
    pz.stars.forEach((s, i) => {
      const [sx, sy] = px(s)
      const on = linked.has(i)
      if (on) {
        g.beginPath()
        g.arc(sx, sy, r * 2.2, 0, Math.PI * 2)
        g.fillStyle = hex
        g.fill()
      }
      g.beginPath()
      g.arc(sx, sy, r * (on ? 1.3 : 1), 0, Math.PI * 2)
      g.fillStyle = recent && fl!.star === i ? (fl!.ok ? '#7dffb0' : '#ff3b5c') : '#fffbe0'
      g.fill()
    })
    // 游標
    const cur = this.cursors.get(pid)
    if (cur && (cur.down || this.now - cur.at < 0.8)) {
      const [cx, cy] = px(cur)
      g.globalAlpha = cur.down ? 1 : 1 - (this.now - cur.at) / 0.8
      g.beginPath()
      g.arc(cx, cy, Math.max(8, h * 0.035), 0, Math.PI * 2)
      g.strokeStyle = hex
      g.lineWidth = 4
      g.stroke()
      g.beginPath()
      g.arc(cx, cy, 3, 0, Math.PI * 2)
      g.fillStyle = '#fff'
      g.fill()
      g.globalAlpha = 1
    }
    if (done) {
      const rank = L.finishes[L.round].indexOf(pid) + 1
      draw.roundRect(g, x + w / 2 - 80, y + h / 2 - 30, 160, 60, 30, 'rgba(0,0,0,0.55)')
      draw.text(g, `🌟 第 ${rank}`, x + w / 2, y + h / 2, 32, '#ffe27a')
    }
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    draw.clear(g, '#1b2160', '#05081e')
    for (const s of this.bg) {
      g.globalAlpha = 0.35 + 0.3 * Math.sin(this.now * 2 + s.tw)
      g.beginPath()
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      g.fillStyle = '#fff'
      g.fill()
    }
    g.globalAlpha = 1
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const pz = L.puzzle
    draw.text(g, `第 ${Math.min(L.round + 1, QUESTIONS)} / ${QUESTIONS} 題`, 40, 47, 38, '#ffe27a', 'left')
    const left = L.phase === 'playing' ? QUESTION_TIME - (this.now - L.phaseStart) : REVEAL_TIME - (this.now - L.phaseStart)
    draw.text(g, L.phase === 'playing' ? `本題剩 ${Math.max(0, Math.ceil(left))} 秒` : '答案揭曉！', 1880, 47, 36, '#fff', 'right')

    // 左側：目標星座
    const lx = 30
    const lw = 560
    draw.roundRect(g, lx, TOP, lw, BOTTOM - TOP, 26, 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0.35)', 3)
    draw.text(g, '目標星座', lx + lw / 2, TOP + 44, 30, 'rgba(255,255,255,0.75)')
    draw.text(g, `${pz.shape.emoji} ${pz.shape.name}`, lx + lw / 2, TOP + 104, 54, '#ffffff')
    this.drawTarget(g, pz, lx + 20, TOP + 140, lw - 40, 560)
    draw.text(g, '從綠色的 1 號開始，依序點星星', lx + lw / 2, TOP + 730, 26, '#cfe3ff', 'center', 700)
    draw.text(g, '點錯星星要從頭來；點空白處沒關係', lx + lw / 2, TOP + 770, 26, '#cfe3ff', 'center', 700)
    // 本題完成名次
    const fin = L.finishes[L.round] ?? []
    fin.slice(0, 4).forEach((id, i) => {
      const p = this.ctx.player(id)
      if (!p) return
      draw.text(g, `${i + 1}. ${p.name}  +${FINISH_POINTS[i] ?? 1}`, lx + 40, TOP + 820 + i * 34, 26, p.hex, 'left')
    })

    // 右側：每人的星空
    const cells = draw.grid(this.ctx.players.length, TOP, BOTTOM, 620, 1890)
    this.ctx.players.forEach((p, i) => {
      const cell = cells[i]
      const head = Math.min(44, cell.h * 0.1)
      draw.avatar(g, p, cell.x + 16 + head * 0.6, cell.y + head * 0.7, head * 0.6)
      draw.text(g, p.name, cell.x + 24 + head * 1.3, cell.y + head * 0.7, head * 0.62, '#fff', 'left')
      draw.text(g, `${L.totals.get(p.id)} 分`, cell.x + cell.w - 14, cell.y + head * 0.7, head * 0.62, '#ffe27a', 'right')
      const availW = cell.w - 24
      const availH = cell.h - head * 1.5 - 14
      const h = Math.min(availH, availW / FIELD_ASPECT)
      const w = h * FIELD_ASPECT
      this.drawSky(g, p.id, p.hex, cell.cx - w / 2, cell.y + head * 1.5, w, h)
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.connected.delete(playerId)
    this.cursors.delete(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    const L = this.logic
    if (L.phase === 'playing' && !L.hasFinished(playerId)) {
      this.ctx.sendToPlayers({ prompt: this.roundPrompt(), locked: false, score: `已連 ${L.progress.get(playerId)} / ${L.puzzle.order.length} 顆` }, [playerId])
    } else {
      this.ctx.sendToPlayers({ prompt: '等下一題…', locked: true }, [playerId])
    }
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '057-constellation',
  thumbnail: '✨',
  instructions: [
    '手機的觸控板就是大螢幕上你那片星空，手指放上去可以看到自己的游標',
    '找出左邊的目標星座，從 1 號開始依序點星星；點到下一顆就連一條線，點錯星星這題重來',
    `共 ${QUESTIONS} 題，越早連完分數越高（${FINISH_POINTS.slice(0, 3).join('／')}…）`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new Constellation(ctx),
})
