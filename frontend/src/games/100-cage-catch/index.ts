import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import { ARENA, CAGE_R, CageCatchLogic, DROP_TIME, RETRACT_TIME } from './logic'
import { CageScene } from './scene3d'
import { PhoneNotifier } from './notifier'

interface Popup {
  x: number
  y: number
  text: string
  color: string
  at: number
}

class CageCatch implements MiniGame {
  private logic!: CageCatchLogic
  private c!: Canvas2D
  private scene?: CageScene
  private phone!: PhoneNotifier
  private now = 0
  private started = false
  private popups: Popup[] = []
  private dust: { x: number; y: number; at: number }[] = []
  private readyShown = new Map<string, boolean>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CageCatchLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.runnerSpeed,
    )
    this.phone = new PhoneNotifier(this.ctx)
    this.scene=new CageScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,0,this.logic)
    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '準備！看看這一段誰是吊籠捕手…', locked: false })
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
        this.readyShown.set(p.id, false)
        this.phone.queue(p.id, { prompt: '🪤 你是吊籠捕手！搖桿移動準心，按「放籠」罩住逃跑方', score, locked: false })
      } else {
        const caught = this.logic.runners.get(p.id)?.caughtAt != null
        this.phone.queue(p.id, {
          prompt: caught ? '🪤 被關進籠子了！等下一段' : `🏃 你是逃跑方！看到地上的陰影就快跑開（按鈕沒作用）`,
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
        this.ctx.audio.whoosh()
        this.readyShown.set(input.playerId, false)
        this.phone.queue(input.playerId, { prompt: `⬇️ 吊籠落下中！收回要 ${RETRACT_TIME} 秒` })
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
        this.popups.push({ x: 830, y: 500, text: '全員落網！', color: '#ffe066', at: now })
      }
      if (ev.segmentStarted) {
        this.ctx.audio.beep(520, 0.2, 'triangle', 0.18)
        this.announceSegment()
      }
      if (ev.playStarted) this.ctx.audio.beep(880, 0.15, 'triangle', 0.2)
      if (ev.landed) {
        this.ctx.audio.hit()
        this.dust.push({ x: ev.landed.x, y: ev.landed.y, at: now })
        if (ev.caught.length === 0) this.popups.push({ x: ev.landed.x, y: ev.landed.y - CAGE_R - 30, text: '落空！', color: '#fff', at: now })
      }
      for (const id of ev.caught) {
        const r = this.logic.runners.get(id)!
        this.popups.push({ x: r.x, y: r.y - 40, text: '抓到了！', color: '#ffd166', at: now })
        this.phone.queue(id, { prompt: '🪤 被關進籠子了！在場邊等下一段', locked: true })
      }
      if (ev.caught.length) this.ctx.audio.fail()
      const h = this.logic.hunterId()
      if (h && this.logic.canDrop(now) && !this.readyShown.get(h)) {
        this.readyShown.set(h, true)
        this.phone.queue(h, { prompt: '🪤 吊籠就緒！對準逃跑方按「放籠」' })
      }
      if (ev.ended || this.logic.isOver(now)) {
        this.logic.finish()
        this.ctx.end()
      }
    }
    this.phone.flush()
    this.popups = this.popups.filter((p) => now - p.at < 1.2)
    this.dust = this.dust.filter((d) => now - d.at < 0.6)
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
    else {draw.clear(g, '#ffb4a2', '#e5989b');this.drawFloor(g)}
    this.drawBench(g)

    const s = this.logic.segment
    const cage = this.logic.cage
    // 落點陰影與角色（3D 模式已改由 3D 地面光環與角色頭頂 3D 名牌顯示）
    if (!active3d) {
      if (cage && !cage.landed) {
        const r = this.logic.shadowRadius(this.now)
        const k = Math.min(1, (this.now - cage.dropAt) / DROP_TIME)
        g.beginPath()
        g.arc(cage.x, cage.y, r, 0, Math.PI * 2)
        g.fillStyle = `rgba(40,20,60,${0.15 + 0.35 * k})`
        g.fill()
        g.setLineDash([16, 10])
        g.strokeStyle = '#ff4d6d'
        g.lineWidth = 5
        g.beginPath()
        g.arc(cage.x, cage.y, CAGE_R, 0, Math.PI * 2)
        g.stroke()
        g.setLineDash([])
      }
      const runners = this.logic.aliveRunners().sort((a, b) => a.y - b.y)
      for (const r of runners) {
        const p = this.ctx.player(r.id)
        if (p) this.drawRunner(g, p, r.x, r.y, r.r)
      }
      if (cage) this.drawCage(g)
    }
    for (const d of this.dust) {
      const k = (this.now - d.at) / 0.6
      const pt = active3d ? this.scene!.projectLogic(d.x, d.y, 0.2) : d
      g.globalAlpha = 1 - k
      g.strokeStyle = '#fff'
      g.lineWidth = 8
      g.beginPath()
      g.arc(pt.x, pt.y, CAGE_R * (active3d ? 0.65 : 1) + k * 80, 0, Math.PI * 2)
      g.stroke()
    }
    g.globalAlpha = 1
    // 準心（3D 模式已改為 3D 地面光環）
    if (!active3d && s && this.logic.phase(this.now) !== 'closed') this.drawAim(g)

    for (const pp of this.popups) {
      const age = (this.now - pp.at) / 1.2
      const pt = active3d ? this.scene!.projectLogic(pp.x, pp.y, 2.0 + age * 1.4) : { x: pp.x, y: pp.y - age * 60 }
      g.globalAlpha = Math.max(0, 1 - age)
      draw.text(g, pp.text, pt.x, pt.y, 42, pp.color, 'center', 900)
    }
    g.globalAlpha = 1
    this.drawHud(g)
  }

  private drawFloor(g: CanvasRenderingContext2D) {
    const w = ARENA.right - ARENA.left
    const h = ARENA.bottom - ARENA.top
    draw.roundRect(g, ARENA.left - 10, ARENA.top - 10, w + 20, h + 20, 34, '#6d597a')
    g.save()
    g.beginPath()
    g.roundRect(ARENA.left, ARENA.top, w, h, 26)
    g.clip()
    const t = 92
    for (let y = ARENA.top; y < ARENA.bottom; y += t) {
      for (let x = ARENA.left; x < ARENA.right; x += t) {
        const odd = (Math.round((x - ARENA.left) / t) + Math.round((y - ARENA.top) / t)) % 2
        g.fillStyle = odd ? '#fff1c1' : '#ffe08a'
        g.fillRect(x, y, t + 1, t + 1)
      }
    }
    g.restore()
  }

  private drawBench(g: CanvasRenderingContext2D) {
    const x = draw.safeRight(ARENA.top, ARENA.bottom) - 270
    const dark = !!this.scene?.engine.renderer, ink = dark ? '#f5e9ff' : '#4a2f5a'
    draw.roundRect(g, x, ARENA.top, 270, ARENA.bottom - ARENA.top, 26, dark ? 'rgba(15,23,42,.8)' : 'rgba(255,255,255,0.35)', '#6d597a', 4)
    draw.text(g, '🪤 籠子區', x + 135, ARENA.top + 36, 30, ink)
    const s = this.logic.segment
    if (this.logic.bench.length === 0) draw.text(g, '還沒有人落網', x + 135, ARENA.top + 90, 22, dark ? '#cbb8dc' : 'rgba(74,47,90,0.6)', 'center', 600)
    this.logic.bench.forEach((id, i) => {
      const p = this.ctx.player(id)
      if (!p) return
      const y = ARENA.top + 100 + i * 108
      draw.roundRect(g, x + 14, y - 40, 242, 80, 20, 'rgba(109,89,122,0.25)')
      draw.avatar(g, p, x + 58, y, 30)
      // 籠子欄杆
      g.strokeStyle = ink
      g.lineWidth = 3
      for (let k = -2; k <= 2; k++) {
        g.beginPath()
        g.moveTo(x + 58 + k * 12, y - 34)
        g.lineTo(x + 58 + k * 12, y + 34)
        g.stroke()
      }
      draw.text(g, p.name, x + 100, y - 12, 24, ink, 'left', 800, 148)
      const r = this.logic.runners.get(id)
      if (r?.caughtAt != null && s) draw.text(g, `撐了 ${(r.caughtAt - s.playStart).toFixed(1)} 秒`, x + 100, y + 18, 20, dark ? '#ffb4a8' : '#9d0208', 'left', 700)
    })
  }

  private drawRunner(g: CanvasRenderingContext2D, p: RosterPlayer, x: number, y: number, r: number) {
    g.beginPath()
    g.ellipse(x, y + r * 0.9, r * 0.9, r * 0.35, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(0,0,0,0.18)'
    g.fill()
    const hop = Math.abs(Math.sin(this.now * 10 + x * 0.01)) * 4
    draw.avatar(g, p, x, y - hop, r)
    const lw = Math.min(120, p.name.length * 18 + 24)
    draw.roundRect(g, x - lw / 2, y + r + 6, lw, 26, 13, 'rgba(60,30,70,0.6)')
    draw.text(g, p.name, x, y + r + 19, 18, '#fff', 'center', 700, Math.max(40, lw - 12))
  }

  /** 俯視的圓形吊籠：落下時從大縮小（越高看起來越大），落地後收回時往上放大淡出 */
  private drawCage(g: CanvasRenderingContext2D) {
    const c = this.logic.cage!
    let scale = 1
    let alpha = 1
    if (!c.landed) {
      const k = Math.min(1, (this.now - c.dropAt) / DROP_TIME)
      scale = 1.9 - 0.9 * k * k
      alpha = 0.35 + 0.65 * k
    } else {
      const k = Math.min(1, (this.now - c.landAt) / RETRACT_TIME)
      if (k >= 1) return
      scale = 1 + (k > 0.6 ? (k - 0.6) * 2.2 : 0)
      alpha = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1
    }
    const R = CAGE_R * scale
    g.save()
    g.globalAlpha = alpha
    // 吊索
    g.strokeStyle = '#4a2f5a'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(c.x, 0)
    g.lineTo(c.x, c.y)
    g.stroke()
    // 外圈與欄杆
    g.beginPath()
    g.arc(c.x, c.y, R, 0, Math.PI * 2)
    g.fillStyle = 'rgba(255,255,255,0.12)'
    g.fill()
    g.lineWidth = 10
    g.strokeStyle = '#c77dff'
    g.stroke()
    g.lineWidth = 5
    g.strokeStyle = '#7b2cbf'
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      g.beginPath()
      g.moveTo(c.x + Math.cos(a) * R, c.y + Math.sin(a) * R)
      g.lineTo(c.x + Math.cos(a) * R * 0.18, c.y + Math.sin(a) * R * 0.18)
      g.stroke()
    }
    g.beginPath()
    g.arc(c.x, c.y, R * 0.55, 0, Math.PI * 2)
    g.stroke()
    g.beginPath()
    g.arc(c.x, c.y, R * 0.18, 0, Math.PI * 2)
    g.fillStyle = '#ffd166'
    g.fill()
    g.restore()
  }

  private drawAim(g: CanvasRenderingContext2D) {
    const a = this.logic.aim
    const hunter = this.ctx.player(this.logic.hunterId() ?? '')
    const ready = this.logic.canDrop(this.now)
    const col = ready ? '#ff4d6d' : 'rgba(109,89,122,0.6)'
    g.strokeStyle = col
    g.lineWidth = 5
    g.setLineDash(ready ? [] : [10, 10])
    g.beginPath()
    g.arc(a.x, a.y, CAGE_R, 0, Math.PI * 2)
    g.stroke()
    g.setLineDash([])
    g.beginPath()
    g.moveTo(a.x - 30, a.y)
    g.lineTo(a.x + 30, a.y)
    g.moveTo(a.x, a.y - 30)
    g.lineTo(a.x, a.y + 30)
    g.stroke()
    if (hunter) {
      draw.avatar(g, hunter, a.x + CAGE_R * 0.72, a.y - CAGE_R * 0.72, 24)
    }
    const c = this.logic.cage
    if (!ready && c && this.logic.phase(this.now) === 'play') {
      const ratio = Math.min(1, (this.now - c.dropAt) / (c.readyAt - c.dropAt))
      g.beginPath()
      g.arc(a.x, a.y, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.strokeStyle = '#7b2cbf'
      g.lineWidth = 7
      g.stroke()
    }
  }

  private drawHud(g: CanvasRenderingContext2D) {
    const s = this.logic.segment
    const total = this.logic.segments.length
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    if (s) {
      // 3D 場景的背景是深色石牆，深紫字看不見：底板加深、文字改亮色
      const dark = !!this.scene?.engine.renderer
      const ink = dark ? '#f5e9ff' : '#4a2f5a', alert = dark ? '#ffb4a8' : '#9d0208'
      if (dark) {
        draw.roundRect(g, 22, 14, 300, 98, 22, 'rgba(15,23,42,.8)')
        draw.roundRect(g, 1340, 14, 480, 98, 22, 'rgba(15,23,42,.8)')
      }
      const left = s.closedAt !== null ? 0 : Math.max(0, s.end - this.now)
      draw.text(g, `第 ${s.index + 1}/${total} 段`, 40, 46, 34, ink, 'left')
      draw.text(g, `本段剩 ${Math.ceil(left)} 秒`, 40, 88, 24, ink, 'left', 700)
      const measure = draw.canvasMeasure(g, 800)
      const hunterLine = (name: string) => `🪤 捕手：${name}`
      const fittedHunter = draw.fitLabel((name, size) => measure(hunterLine(name), size), this.name(s.hunterId), 440, 32, 16)
      draw.text(g, hunterLine(fittedHunter.text), 1800, 46, fittedHunter.size, ink, 'right', 800)
      draw.text(g, `還在逃：${this.logic.aliveRunners().length} 人`, 1800, 88, 24, alert, 'right', 700)
    }
    const phase = this.logic.phase(this.now)
    if (phase === 'intro' && s) {
      const hunter = this.ctx.player(s.hunterId)
      draw.roundRect(g, 430, 400, 800, 230, 36, 'rgba(74,47,90,0.9)', '#ffd166', 6)
      draw.text(g, `第 ${s.index + 1} 段`, 830, 450, 36, '#ffd166')
      if (hunter) draw.avatar(g, hunter, 600, 540, 50)
      const introLine = (name: string) => `${name} 操作吊籠！`
      const measure = draw.canvasMeasure(g, 800)
      const fittedIntro = draw.fitLabel((name, size) => measure(introLine(name), size), this.name(s.hunterId), 540, 48, 22)
      draw.text(g, introLine(fittedIntro.text), 930, 520, fittedIntro.size, '#fff', 'center', 800)
      draw.text(g, `其他人快躲！ ${Math.ceil(s.playStart - this.now)}`, 930, 585, 32, '#ffd166', 'center', 700)
    } else if (phase === 'closed') {
      draw.roundRect(g, 480, 470, 700, 130, 32, 'rgba(74,47,90,0.88)', '#ffd166', 5)
      draw.text(g, '本段結束！換下一位捕手…', 830, 535, 40, '#fff')
    } else if (!this.started) {
      draw.text(g, '🪤 吊籠捕手', 830, 560, 72, '#4a2f5a')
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

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '100-cage-catch',
  thumbnail: '🪤',
  instructions: [
    '回合分成好幾段，每段輪一個人當吊籠捕手，其他人在場上躲',
    `捕手用搖桿移動準心、按「放籠」：吊籠 ${DROP_TIME} 秒後落地，地上陰影會越縮越小，籠內的人出局`,
    `吊籠收回要 ${RETRACT_TIME} 秒；捕手抓越多人、逃跑方撐越久分越高，各段加總排名`,
  ],
  controller: { type: 'joystick', actionButton: '放籠' },
  scoring: { unit: '分' },
  create: (ctx) => new CageCatch(ctx),
})
