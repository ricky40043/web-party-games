import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import {
  ARENA,
  BEAM_COOLDOWN,
  BEAM_R,
  BEAM_TIME,
  UFO_R,
  UfoCatchLogic,
} from './logic'
import { UfoScene } from './scene3d'
import { PhoneNotifier } from './notifier'

interface Popup {
  x: number
  y: number
  text: string
  color: string
  at: number
}

interface Star {
  x: number
  y: number
  r: number
  tw: number
}

class UfoCatch implements MiniGame {
  private logic!: UfoCatchLogic
  private c!: Canvas2D
  private scene?: UfoScene
  private phone!: PhoneNotifier
  private now = 0
  private started = false
  private popups: Popup[] = []
  private stars: Star[] = []
  private flowers: { x: number; y: number; c: string }[] = []
  private beamReadyShown = new Map<string, boolean>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new UfoCatchLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    (this.ctx.options?.beamCooldownMs ?? 2500) / 1000,
    )
    this.phone = new PhoneNotifier(this.ctx)
    for (let i = 0; i < 26; i++) {
      this.flowers.push({
        x: ARENA.left + 30 + this.ctx.random() * (ARENA.right - ARENA.left - 60),
        y: ARENA.top + 30 + this.ctx.random() * (ARENA.bottom - ARENA.top - 60),
        c: ['#ffd6e8', '#fff3b0', '#ffffff', '#c3f0ff'][i % 4],
      })
    }
    for (let i = 0; i < 40; i++) {
      this.stars.push({ x: this.ctx.random() * 1920, y: this.ctx.random() * 110, r: 1 + this.ctx.random() * 2.5, tw: this.ctx.random() * 6 })
    }
    this.scene=new UfoScene(this.ctx,this.flowers)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,0,this.logic)
    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '準備！看看這一段誰駕駛飛碟…', locked: false })
  }

  private name(id: string | null) {
    return (id && this.ctx.player(id)?.name) || '？'
  }

  private announceSegment(only?: string) {
    const s = this.logic.segment
    if (!s) return
    const total = this.logic.segments.length
    for (const p of this.ctx.players) {
      if (only && p.id !== only) continue
      const score = `第 ${s.index + 1}/${total} 段・總分 ${this.logic.ledger.total(p.id)}`
      if (p.id === s.hunterId) {
        this.phone.queue(p.id, {
          prompt: '🛸 你是飛碟駕駛！搖桿移動，按「光束」把人吸上來',
          score,
          locked: false,
        })
        this.beamReadyShown.set(p.id, false)
      } else {
        const caught = this.logic.runners.get(p.id)?.caughtAt != null
        this.phone.queue(p.id, {
          prompt: caught ? '🛸 被飛碟抓走了！在場邊等下一段' : `🏃 你是逃跑方！躲開 ${this.name(s.hunterId)} 的飛碟光束（按鈕沒作用）`,
          score,
          locked: caught,
        })
      }
    }
  }

  onPlayerInput(input: PlayerInput) {
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (!this.started) return
    if (input.inputType === 'press' && (d.id === 'a' || d.id === undefined)) {
      if (this.logic.pressAction(input.playerId, this.now)) {
        this.ctx.audio.beep(320, 0.5, 'sawtooth', 0.12)
        this.ctx.audio.beep(640, 0.6, 'sine', 0.1)
        this.beamReadyShown.set(input.playerId, false)
        this.phone.queue(input.playerId, { prompt: `⚡ 光束發射！冷卻 ${this.logic.beamCooldownMs} 秒` })
      }
    }
  }

  update(_dt: number, now: number) {
    const dt = Math.min(0.05, Math.max(0, now - this.now))
    this.now = now
    if (this.started && !this.logic.ended) {
      const ev = this.logic.step(dt, now)
      if (ev.segmentClosed && ev.segmentClosed.closedAt! < ev.segmentClosed.end - 0.01) {
        this.ctx.audio.success()
        this.popups.push({ x: 830, y: 560, text: '全員被抓！', color: '#ffe066', at: now })
      }
      if (ev.segmentStarted) {
        this.ctx.audio.whoosh()
        this.announceSegment()
      }
      if (ev.playStarted) this.ctx.audio.beep(880, 0.15, 'triangle', 0.2)
      for (const id of ev.caught) {
        const r = this.logic.runners.get(id)!
        this.popups.push({ x: r.x, y: r.y - 40, text: '被抓了！', color: '#b8ff6b', at: now })
        this.ctx.audio.fail()
        this.phone.queue(id, { prompt: '🛸 被飛碟抓走了！在場邊等下一段', locked: true })
      }
      // 主角的光束就緒提示
      const h = this.logic.hunterId()
      if (h && this.logic.phase(now) === 'play') {
        const ready = this.logic.beamCooldown(now) <= 0
        if (ready && !this.beamReadyShown.get(h)) {
          this.beamReadyShown.set(h, true)
          this.phone.queue(h, { prompt: '🛸 光束就緒！靠近逃跑方再按「光束」' })
        }
      }
      if (ev.ended || this.logic.isOver(now)) {
        this.logic.finish()
        this.ctx.end()
      }
    }
    this.phone.flush()
    this.popups = this.popups.filter((p) => now - p.at < 1.2)
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic)
    this.render()
  }

  // ---------- 繪圖 ----------

  private render() {
    const { g } = this.c
    if (this.scene?.engine.renderer) {
      const segment = this.logic.segment
      this.scene.engine.canvas.dataset.previewStage =
        (segment && segment.closedAt === null && this.now >= segment.playStart ? String(segment.index + 1) : 'transition')
    }
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else {
    draw.clear(g, '#1b1650', '#3a2b8f')
    for (const s of this.stars) {
      g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(this.now * 1.5 + s.tw))
      g.fillStyle = '#fff'
      g.beginPath()
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1
    this.drawField(g)
    }
    this.drawBench(g)

    const s = this.logic.segment
    // 逃跑方（3D 模式已由角色內建 3D 頭頂名牌顯示）
    const runners = [...this.logic.runners.values()].filter((r) => r.caughtAt === null).sort((a, b) => a.y - b.y)
    if (!active3d) {
      for (const r of runners) {
        const p = this.ctx.player(r.id)
        if (p) this.drawRunner(g, p, r.x, r.y, r.r)
      }
    }
    // 飛碟
    if(s){
      if(!active3d)this.drawUfo(g)
      else {
        const u=this.logic.ufo,cd=this.logic.beamCooldown(this.now),beam=this.logic.beamActive(this.now)
        const pt=this.scene!.projectLogic(u.x,u.y,5.6)
        draw.text(g,this.name(s.hunterId),pt.x,pt.y-24,24,'#fff', 'center', 800, 200)
        const label=beam?'光束發射！':cd>0?`冷卻 ${cd.toFixed(1)}s`:'光束就緒'
        draw.roundRect(g,pt.x-74,pt.y-8,148,28,12,'rgba(15,23,42,0.82)')
        draw.text(g,label,pt.x,pt.y+6,20,beam?'#e8ff9e':'#fff')
      }
    }

    for (const pp of this.popups) {
      const age = (this.now - pp.at) / 1.2
      const pt = active3d ? this.scene!.projectLogic(pp.x, pp.y, 2.2 + age * 1.5) : { x: pp.x, y: pp.y - age * 60 }
      g.globalAlpha = Math.max(0, 1 - age)
      draw.text(g, pp.text, pt.x, pt.y, 40, pp.color, 'center', 900)
    }
    g.globalAlpha = 1

    this.drawHud(g)
  }

  private drawField(g: CanvasRenderingContext2D) {
    const w = ARENA.right - ARENA.left
    const h = ARENA.bottom - ARENA.top
    draw.roundRect(g, ARENA.left - 10, ARENA.top - 10, w + 20, h + 20, 34, '#8a5a2b')
    g.save()
    g.beginPath()
    g.roundRect(ARENA.left, ARENA.top, w, h, 26)
    g.clip()
    const grad = g.createLinearGradient(0, ARENA.top, 0, ARENA.bottom)
    grad.addColorStop(0, '#7fd66b')
    grad.addColorStop(1, '#4fb85a')
    g.fillStyle = grad
    g.fillRect(ARENA.left, ARENA.top, w, h)
    // 麥田條紋
    g.fillStyle = 'rgba(255,255,255,0.07)'
    for (let x = ARENA.left; x < ARENA.right; x += 120) g.fillRect(x, ARENA.top, 60, h)
    // 麥田圈
    const cx = (ARENA.left + ARENA.right) / 2
    const cy = (ARENA.top + ARENA.bottom) / 2
    g.strokeStyle = 'rgba(255,255,200,0.35)'
    g.lineWidth = 14
    for (const rr of [90, 200, 320]) {
      g.beginPath()
      g.arc(cx, cy, rr, 0, Math.PI * 2)
      g.stroke()
    }
    for (const f of this.flowers) {
      g.fillStyle = f.c
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        g.beginPath()
        g.arc(f.x + Math.cos(a) * 6, f.y + Math.sin(a) * 6, 5, 0, Math.PI * 2)
        g.fill()
      }
      g.fillStyle = '#ffb703'
      g.beginPath()
      g.arc(f.x, f.y, 4, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }

  private drawBench(g: CanvasRenderingContext2D) {
    const x = draw.safeRight(ARENA.top, ARENA.bottom) - 270
    draw.roundRect(g, x, ARENA.top, 270, ARENA.bottom - ARENA.top, 26, 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.4)', 3)
    draw.text(g, '🛸 飛碟船艙', x + 135, ARENA.top + 36, 30, '#fff')
    const bench = this.logic.bench
    if (bench.length === 0) draw.text(g, '還沒有人被抓', x + 135, ARENA.top + 90, 22, 'rgba(255,255,255,0.6)', 'center', 600)
    bench.forEach((id, i) => {
      const p = this.ctx.player(id)
      if (!p) return
      const y = ARENA.top + 100 + i * 108
      draw.roundRect(g, x + 14, y - 40, 242, 80, 20, 'rgba(184,255,107,0.18)')
      draw.avatar(g, p, x + 58, y, 30)
      draw.text(g, p.name, x + 100, y - 12, 24, '#fff', 'left', 800, 148)
      const r = this.logic.runners.get(id)
      const s = this.logic.segment
      if (r?.caughtAt != null && s) draw.text(g, `撐了 ${(r.caughtAt - s.playStart).toFixed(1)} 秒`, x + 100, y + 18, 20, '#b8ff6b', 'left', 700)
    })
  }

  private drawRunner(g: CanvasRenderingContext2D, p: RosterPlayer, x: number, y: number, r: number) {
    g.beginPath()
    g.ellipse(x, y + r * 0.9, r * 0.9, r * 0.35, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(0,0,0,0.2)'
    g.fill()
    const hop = Math.abs(Math.sin(this.now * 10 + x * 0.01)) * 4
    draw.avatar(g, p, x, y - hop, r)
    const lw = Math.min(120, p.name.length * 18 + 24)
    draw.roundRect(g, x - lw / 2, y + r + 6, lw, 26, 13, 'rgba(0,0,0,0.5)')
    draw.text(g, p.name, x, y + r + 19, 18, '#fff', 'center', 700, Math.max(40, lw - 12))
  }

  private drawUfo(g: CanvasRenderingContext2D) {
    const u = this.logic.ufo
    const hunter = this.ctx.player(this.logic.hunterId() ?? '')
    const beam = this.logic.beamActive(this.now)
    const float = Math.sin(this.now * 3) * 6
    // 地面陰影／瞄準圈
    g.beginPath()
    g.arc(u.x, u.y, BEAM_R, 0, Math.PI * 2)
    g.fillStyle = beam ? 'rgba(200,255,120,0.45)' : 'rgba(0,0,0,0.16)'
    g.fill()
    g.setLineDash(beam ? [] : [14, 10])
    g.strokeStyle = beam ? '#e8ff9e' : 'rgba(255,255,255,0.6)'
    g.lineWidth = beam ? 6 : 3
    g.stroke()
    g.setLineDash([])
    // 光束
    const top = u.y - 120 + float
    if (beam) {
      const k = (this.now - this.logic.beamStart) / BEAM_TIME
      const grad = g.createLinearGradient(0, top, 0, u.y)
      grad.addColorStop(0, 'rgba(230,255,150,0.85)')
      grad.addColorStop(1, 'rgba(180,255,100,0.25)')
      g.fillStyle = grad
      g.beginPath()
      g.moveTo(u.x - 38, top + 20)
      g.lineTo(u.x + 38, top + 20)
      g.lineTo(u.x + BEAM_R, u.y)
      g.lineTo(u.x - BEAM_R, u.y)
      g.closePath()
      g.fill()
      g.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`
      g.lineWidth = 4
      for (let i = 0; i < 3; i++) {
        const rr = ((k * 3 + i / 3) % 1) * BEAM_R
        g.beginPath()
        g.ellipse(u.x, u.y - rr * 0.3, rr, rr * 0.3, 0, 0, Math.PI * 2)
        g.stroke()
      }
    }
    // 飛碟本體
    g.save()
    g.translate(u.x, top)
    g.beginPath()
    g.ellipse(0, 0, UFO_R * 1.25, UFO_R * 0.42, 0, 0, Math.PI * 2)
    g.fillStyle = '#c0c8d8'
    g.fill()
    g.lineWidth = 5
    g.strokeStyle = '#ffffff'
    g.stroke()
    g.beginPath()
    g.ellipse(0, 6, UFO_R * 1.25, UFO_R * 0.22, 0, 0, Math.PI)
    g.fillStyle = '#8e99b5'
    g.fill()
    // 艙罩
    g.beginPath()
    g.arc(0, -8, UFO_R * 0.55, Math.PI, 0)
    g.fillStyle = hunter?.hex ?? '#4cc9f0'
    g.fill()
    g.strokeStyle = '#fff'
    g.lineWidth = 4
    g.stroke()
    g.font = '40px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(hunter?.emoji ?? '👽', 0, -22)
    // 燈
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + this.now * 3
      const lx = Math.cos(a) * UFO_R * 1.05
      if (Math.sin(a) < 0) continue
      g.beginPath()
      g.arc(lx, 4, 7, 0, Math.PI * 2)
      g.fillStyle = i % 2 ? '#ffd166' : '#ff5ca8'
      g.fill()
    }
    g.restore()
    // 冷卻環
    const cd = this.logic.beamCooldown(this.now)
    if (cd > 0 && !beam) {
      const ratio = 1 - Math.min(1, cd / this.logic.beamCooldownMs)
      g.beginPath()
      g.arc(u.x, top - 70, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.strokeStyle = '#ffd166'
      g.lineWidth = 7
      g.stroke()
    } else if (!beam && this.logic.phase(this.now) === 'play') {
      draw.text(g, '⚡', u.x, top - 70, 34)
    }
    if (hunter) draw.text(g, hunter.name, u.x, top + 52, 22, '#fff', 'center', 800, 180)
  }

  private drawHud(g: CanvasRenderingContext2D) {
    const s = this.logic.segment
    const total = this.logic.segments.length
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    if (s) {
      draw.roundRect(g, 22, 14, 300, 98, 22, 'rgba(15, 23, 42, 0.82)')
      draw.roundRect(g, 1300, 14, 520, 98, 22, 'rgba(15, 23, 42, 0.82)')
      const left = s.closedAt !== null ? 0 : Math.max(0, s.end - this.now)
      draw.text(g, `第 ${s.index + 1}/${total} 段`, 40, 46, 34, '#ffe066', 'left')
      draw.text(g, `本段剩 ${Math.ceil(left)} 秒`, 40, 88, 24, '#fff', 'left', 700)
      const alive = this.logic.aliveRunners().length
      const measure = draw.canvasMeasure(g, 800)
      const driverLine = (name: string) => `🛸 駕駛：${name}`
      const fittedDriver = draw.fitLabel((name, size) => measure(driverLine(name), size), this.name(s.hunterId), 480, 32, 16)
      draw.text(g, driverLine(fittedDriver.text), 1800, 46, fittedDriver.size, '#fff', 'right', 800)
      draw.text(g, `還在逃：${alive} 人`, 1800, 88, 24, '#b8ff6b', 'right', 700)
    }
    const phase = this.logic.phase(this.now)
    if (phase === 'intro' && s) {
      const hunter = this.ctx.player(s.hunterId)
      draw.roundRect(g, 430, 400, 800, 230, 36, 'rgba(30,20,80,0.88)', '#ffe066', 6)
      draw.text(g, `第 ${s.index + 1} 段`, 830, 450, 36, '#ffe066')
      if (hunter) draw.avatar(g, hunter, 600, 540, 50)
      const introLine = (name: string) => `${name} 駕駛飛碟！`
      const measure = draw.canvasMeasure(g, 800)
      const fittedIntro = draw.fitLabel((name, size) => measure(introLine(name), size), this.name(s.hunterId), 540, 48, 22)
      draw.text(g, introLine(fittedIntro.text), 930, 520, fittedIntro.size, '#fff', 'center', 800)
      draw.text(g, `其他人快逃！ ${Math.ceil(s.playStart - this.now)}`, 930, 585, 32, '#b8ff6b', 'center', 700)
    } else if (phase === 'closed' && s) {
      draw.roundRect(g, 480, 470, 700, 130, 32, 'rgba(30,20,80,0.85)', '#b8ff6b', 5)
      draw.text(g, '本段結束！等下一位駕駛…', 830, 535, 40, '#fff')
    } else if (!this.started) {
      draw.text(g, '🛸 飛碟抓人', 830, 560, 72, '#fff')
    }
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.onDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.announceSegment(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '095-ufo-catch',
  thumbnail: '🛸',
  instructions: [
    '回合分成好幾段，每段輪一個人駕駛飛碟，其他人在麥田裡逃跑',
    `飛碟比較快：按「光束」放下 ${BEAM_TIME} 秒光束，圈內的人被抓上飛碟（冷卻 ${BEAM_COOLDOWN}（預設） 秒）`,
    '駕駛抓越多人分越高、逃跑方撐越久分越高，各段加總排名',
  ],
  controller: { type: 'joystick', actionButton: '光束' },
  scoring: { unit: '分' },
  create: (ctx) => new UfoCatch(ctx),
})
