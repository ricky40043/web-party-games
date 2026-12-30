import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import { HIT_TARGET,
  CRATE_W,
  CraneBlameLogic,
  FALL_TIME,
  HIT_COST,
  PLAT,
  PLAT_BOTTOM,
  PLAT_TOP,
  RAIL_Y,
  RELOAD,
  RUNNER_R,
  STUN,
  type Crate,
} from './logic'
import { CraneScene } from './scene3d'
import { PhoneNotifier } from './notifier'

const HANG_Y = RAIL_Y + 150 // 吊在鉤子下的木箱中心
const CRATE_H = 120

interface Popup {
  x: number
  y: number
  text: string
  color: string
  at: number
}

interface Chip {
  x: number
  y: number
  vx: number
  vy: number
  at: number
}

class CraneBlame implements MiniGame {
  private logic!: CraneBlameLogic
  private c!: Canvas2D
  private scene?: CraneScene
  private phone!: PhoneNotifier
  private now = 0
  private started = false
  private popups: Popup[] = []
  private chips: Chip[] = []
  private shakeUntil = 0
  private readyShown = new Map<string, boolean>()
  private clouds: { x: number; y: number; s: number }[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CraneBlameLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.hitsPerRunner ?? HIT_TARGET,
    )
    this.phone = new PhoneNotifier(this.ctx)
    for (let i = 0; i < 6; i++) this.clouds.push({ x: this.ctx.random() * 1920, y: 330 + this.ctx.random() * 250, s: 0.6 + this.ctx.random() * 0.8 })
    this.scene=new CraneScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,0,this.logic)
    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '準備！看看這一段誰操作起重機…', locked: false })
  }

  private name(id: string | null) {
    return (id && this.ctx.player(id)?.name) || '？'
  }

  private runnerY(lane: number) {
    return PLAT_TOP + 45 + lane * (PLAT_BOTTOM - PLAT_TOP - 90)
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
        this.phone.queue(p.id, { prompt: '🏗️ 你是起重機手！搖桿左右移動吊鉤，按「放箱」砸人', score, locked: false })
      } else {
        this.phone.queue(p.id, { prompt: '🏃 你是工人！搖桿左右移動，看到地上的陰影快閃開（按鈕沒作用）', score, locked: false })
      }
    }
  }

  onPlayerInput(input: PlayerInput) {
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(input.playerId, Number(d.x) || 0)
      return
    }
    if (!this.started) return
    if (input.inputType === 'press' && (d.id === 'a' || d.id === undefined)) {
      if (this.logic.pressAction(input.playerId, this.now)) {
        this.ctx.audio.whoosh()
        this.readyShown.set(input.playerId, false)
      }
    }
  }

  update(_dt: number, now: number) {
    const dt = Math.min(0.05, Math.max(0, now - this.now))
    this.now = now
    if (this.started && !this.logic.ended) {
      const ev = this.logic.step(dt, now)
      if (ev.segmentStarted) {
        this.ctx.audio.beep(440, 0.2, 'square', 0.12)
        this.announceSegment()
      }
      if (ev.playStarted) this.ctx.audio.beep(880, 0.15, 'triangle', 0.2)
      for (const c of ev.landed) {
        this.ctx.audio.hit()
        this.shakeUntil = now + 0.18
        for (let i = 0; i < 10; i++) {
          this.chips.push({
            x: c.x + (this.ctx.random() - 0.5) * CRATE_W,
            y: PLAT_TOP + 30,
            vx: (this.ctx.random() - 0.5) * 500,
            vy: -200 - this.ctx.random() * 400,
            at: now,
          })
        }
      }
      for (const id of ev.hits) {
        const r = this.logic.runners.get(id)!
        this.popups.push({ x: r.x, y: this.runnerY(r.lane) - 70, text: `砸中！-${HIT_COST} 秒`, color: '#ff4d4d', at: now })
        this.phone.queue(id, { prompt: `💫 被木箱砸到，暈 ${STUN} 秒！`, score: `本段被砸 ${r.hits} 次` })
        this.ctx.after(STUN, () => {
          if (this.logic.runners.get(id) === r) this.phone.queue(id, { prompt: '🏃 醒了！繼續閃避木箱' })
        })
      }
      if (ev.hits.length) this.ctx.audio.fail()
      const h = this.logic.hunterId()
      if (h && this.logic.canDrop(now) && !this.readyShown.get(h)) {
        this.readyShown.set(h, true)
        this.phone.queue(h, { prompt: '📦 木箱裝好了！對準工人按「放箱」', score: `本段砸中 ${this.logic.hunterHits()} 次` })
      }
      if (ev.ended || this.logic.isOver(now)) {
        this.logic.finish()
        this.ctx.end()
      }
    }
    this.phone.flush()
    for (const ch of this.chips) {
      ch.vy += 1600 * dt
      ch.x += ch.vx * dt
      ch.y += ch.vy * dt
    }
    this.chips = this.chips.filter((c) => now - c.at < 0.7)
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
    g.save()
    if (this.now < this.shakeUntil) g.translate((this.ctx.random() - 0.5) * 10, (this.ctx.random() - 0.5) * 10)
    if(!active3d){
    const sky = g.createLinearGradient(0, 0, 0, 1080)
    sky.addColorStop(0, '#6ec6ff')
    sky.addColorStop(0.7, '#bde6ff')
    sky.addColorStop(1, '#ffe8b0')
    g.fillStyle = sky
    g.fillRect(-20, -20, 1960, 1120)
    for (const c of this.clouds) this.drawCloud(g, (c.x + this.now * 12 * c.s) % 2100 - 100, c.y, c.s)
    // 遠景大樓
    g.fillStyle = 'rgba(70,110,150,0.25)'
    for (let i = 0; i < 12; i++) {
      const h = 120 + ((i * 97) % 200)
      g.fillRect(i * 170 - 20, PLAT_TOP - h, 130, h)
    }

    this.drawPlatform(g)
    }
    this.drawShadows(g)
    const runners = [...this.logic.runners.values()].sort((a, b) => a.lane - b.lane)
    for (const r of runners) {
      const p = this.ctx.player(r.id)
      if(p){
        if(!active3d)this.drawRunner(g,p,r.x,this.runnerY(r.lane),this.now<r.stunUntil,r.hits)
        else{
          const line=draw.fitNameLine(draw.canvasMeasure(g,800),p.name,(n)=>`${n}${r.hits?' ×'+r.hits:''}`,190,20,14)
          this.tag(g,line.text,r.x,this.runnerY(r.lane)+45,line.size,p.hex)
        }
      }
    }
    if(!active3d){for(const c of this.logic.crates)this.drawCrate(g,c);this.drawCrane(g)}
    else if(this.logic.segment){
      const x=this.logic.hookX
      this.tag(g,draw.fitLabel(draw.canvasMeasure(g,800),this.name(this.logic.hunterId()),260,24,17).text,x,RAIL_Y-82,24,'#ffd23f')
      this.tag(g,this.logic.canDrop(this.now)?'放箱就緒':`裝填 ${Math.max(0,this.logic.readyAt-this.now).toFixed(1)}s`,x,HANG_Y+84,24,'#ffd23f')
    }
    g.fillStyle = '#c68642'
    for (const ch of this.chips) g.fillRect(ch.x - 6, ch.y - 4, 12, 8)
    for (const pp of this.popups) {
      const age = (this.now - pp.at) / 1.2
      g.globalAlpha = Math.max(0, 1 - age)
      draw.text(g, pp.text, pp.x, pp.y - age * 50, 34, pp.color, 'center', 900)
    }
    g.globalAlpha = 1
    g.restore()
    this.drawHud(g)
  }

  private drawCloud(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
    g.fillStyle = 'rgba(255,255,255,0.85)'
    for (const [dx, dy, r] of [
      [0, 0, 40],
      [40, -18, 50],
      [90, 0, 40],
    ]) {
      g.beginPath()
      g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2)
      g.fill()
    }
  }

  private drawPlatform(g: CanvasRenderingContext2D) {
    // 平台頂面
    g.fillStyle = '#9aa5b1'
    g.beginPath()
    g.moveTo(PLAT.left + 40, PLAT_TOP)
    g.lineTo(PLAT.right - 40, PLAT_TOP)
    g.lineTo(PLAT.right, PLAT_BOTTOM)
    g.lineTo(PLAT.left, PLAT_BOTTOM)
    g.closePath()
    g.fill()
    g.strokeStyle = 'rgba(255,255,255,0.25)'
    g.lineWidth = 3
    for (let k = 1; k < 4; k++) {
      const y = PLAT_TOP + ((PLAT_BOTTOM - PLAT_TOP) * k) / 4
      g.beginPath()
      g.moveTo(PLAT.left + 40 - (40 * k) / 4, y)
      g.lineTo(PLAT.right - 40 + (40 * k) / 4, y)
      g.stroke()
    }
    // 黃黑警示條
    g.save()
    g.beginPath()
    g.rect(PLAT.left, PLAT_BOTTOM, PLAT.right - PLAT.left, 36)
    g.clip()
    g.fillStyle = '#ffd23f'
    g.fillRect(PLAT.left, PLAT_BOTTOM, PLAT.right - PLAT.left, 36)
    g.fillStyle = '#222'
    for (let x = PLAT.left - 40; x < PLAT.right; x += 60) {
      g.beginPath()
      g.moveTo(x, PLAT_BOTTOM + 36)
      g.lineTo(x + 30, PLAT_BOTTOM + 36)
      g.lineTo(x + 66, PLAT_BOTTOM)
      g.lineTo(x + 36, PLAT_BOTTOM)
      g.closePath()
      g.fill()
    }
    g.restore()
    g.fillStyle = '#5c6b7a'
    g.fillRect(PLAT.left, PLAT_BOTTOM + 36, PLAT.right - PLAT.left, 60)
  }

  /** 白字深底的小牌子：不管背景是天空、街景還是地面都看得清楚 */
  private tag(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, edge: string) {
    const w = [...text].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 1 : 0.6), 0) * size + 24
    draw.roundRect(g, x - w / 2, y - size * 0.75, w, size * 1.5, size * 0.75, 'rgba(15,23,42,0.85)', edge, 2.5)
    draw.text(g, text, x, y + 1, size, '#fff')
  }
  private drawShadows(g: CanvasRenderingContext2D) {
    for (const c of this.logic.crates) {
      if (c.landed) continue
      const k = Math.min(1, Math.max(0, (this.now - c.dropAt) / FALL_TIME))
      const w = CRATE_W * (0.6 + 0.4 * k)
      g.fillStyle = `rgba(30,20,40,${0.15 + 0.45 * k})`
      g.beginPath()
      g.roundRect(c.x - w / 2, PLAT_TOP + 6, w, PLAT_BOTTOM - PLAT_TOP - 12, 18)
      g.fill()
      g.strokeStyle = '#ff1f3d'
      g.lineWidth = 8
      g.setLineDash([22, 10])
      g.strokeRect(c.x - CRATE_W / 2, PLAT_TOP + 4, CRATE_W, PLAT_BOTTOM - PLAT_TOP - 8)
      g.setLineDash([])
      draw.text(g, '⚠️', c.x, PLAT_TOP - 30, 40)
    }
  }

  private crateBox(g: CanvasRenderingContext2D, x: number, y: number, alpha = 1) {
    g.save()
    g.globalAlpha = alpha
    draw.roundRect(g, x - CRATE_W / 2, y - CRATE_H / 2, CRATE_W, CRATE_H, 10, '#d9a066', '#8c5a2b', 6)
    g.strokeStyle = '#8c5a2b'
    g.lineWidth = 8
    g.beginPath()
    g.moveTo(x - CRATE_W / 2 + 10, y - CRATE_H / 2 + 10)
    g.lineTo(x + CRATE_W / 2 - 10, y + CRATE_H / 2 - 10)
    g.moveTo(x + CRATE_W / 2 - 10, y - CRATE_H / 2 + 10)
    g.lineTo(x - CRATE_W / 2 + 10, y + CRATE_H / 2 - 10)
    g.stroke()
    g.restore()
  }

  private drawCrate(g: CanvasRenderingContext2D, c: Crate) {
    const groundY = (PLAT_TOP + PLAT_BOTTOM) / 2 - CRATE_H / 2 + 20
    if (!c.landed) {
      const k = Math.min(1, Math.max(0, (this.now - c.dropAt) / FALL_TIME))
      this.crateBox(g, c.x, HANG_Y + (groundY - HANG_Y) * k * k)
    } else {
      const age = (this.now - c.landAt) / 0.8
      this.crateBox(g, c.x, groundY, Math.max(0, 1 - age))
    }
  }

  private drawCrane(g: CanvasRenderingContext2D) {
    // 軌道桁架
    g.fillStyle = '#ff9f1c'
    g.fillRect(40, RAIL_Y - 22, 1840, 44)
    g.strokeStyle = '#c96f00'
    g.lineWidth = 5
    for (let x = 40; x < 1880; x += 60) {
      g.beginPath()
      g.moveTo(x, RAIL_Y - 22)
      g.lineTo(x + 30, RAIL_Y + 22)
      g.lineTo(x + 60, RAIL_Y - 22)
      g.stroke()
    }
    // 支柱
    g.fillStyle = '#ff9f1c'
    g.fillRect(40, RAIL_Y, 34, PLAT_TOP - RAIL_Y + 200)
    g.fillRect(1846, RAIL_Y, 34, PLAT_TOP - RAIL_Y + 200)
    const s = this.logic.segment
    if (!s) return
    const x = this.logic.hookX
    const hunter = this.ctx.player(s.hunterId)
    // 吊車小屋
    draw.roundRect(g, x - 70, RAIL_Y - 60, 140, 70, 14, '#ffd23f', '#b07d00', 5)
    if (hunter) draw.avatar(g, hunter, x, RAIL_Y - 26, 26)
    // 鋼索與鉤子
    g.strokeStyle = '#333'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(x, RAIL_Y + 10)
    g.lineTo(x, HANG_Y - CRATE_H / 2 - 10)
    g.stroke()
    g.beginPath()
    g.arc(x, HANG_Y - CRATE_H / 2 - 18, 12, 0, Math.PI)
    g.stroke()
    // 等待中的木箱（裝填完成才顯示），裝填進度條
    if (this.logic.canDrop(this.now)) {
      this.crateBox(g, x, HANG_Y)
    } else if (this.logic.phase(this.now) === 'play') {
      const ratio = 1 - Math.max(0, this.logic.readyAt - this.now) / RELOAD
      draw.roundRect(g, x - 60, HANG_Y - 12, 120, 24, 12, 'rgba(0,0,0,0.3)')
      draw.roundRect(g, x - 58, HANG_Y - 10, Math.max(20, 116 * ratio), 20, 10, '#ffd23f')
    }
    if (hunter) draw.text(g, hunter.name.slice(0, 6), x, RAIL_Y - 82, 22, '#5a3d00', 'center', 800)
  }

  private drawRunner(g: CanvasRenderingContext2D, p: RosterPlayer, x: number, y: number, stunned: boolean, hits: number) {
    g.beginPath()
    g.ellipse(x, y + RUNNER_R * 0.9, RUNNER_R, RUNNER_R * 0.3, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.fill()
    g.save()
    g.translate(x, y)
    if (stunned) g.scale(1.2, 0.75)
    // 工地安全帽
    draw.avatar(g, p, 0, 0, RUNNER_R)
    g.beginPath()
    g.arc(0, -RUNNER_R * 0.55, RUNNER_R * 0.85, Math.PI, 0)
    g.fillStyle = '#ffd23f'
    g.fill()
    g.restore()
    if (stunned) {
      for (let i = 0; i < 3; i++) {
        const a = this.now * 6 + (i * Math.PI * 2) / 3
        draw.text(g, '⭐', x + Math.cos(a) * 34, y - 52 + Math.sin(a) * 10, 22)
      }
    }
    const label = hits > 0 ? `${p.name.slice(0, 5)} ×${hits}` : p.name.slice(0, 6)
    const lw = Math.min(150, label.length * 18 + 24)
    draw.roundRect(g, x - lw / 2, y + RUNNER_R + 6, lw, 26, 13, hits > 0 ? 'rgba(200,30,30,0.75)' : 'rgba(0,0,0,0.5)')
    draw.text(g, label, x, y + RUNNER_R + 19, 18, '#fff', 'center', 700)
  }

  private drawHud(g: CanvasRenderingContext2D) {
    const s = this.logic.segment
    const total = this.logic.segments.length
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    if (s) {
      const left = s.closedAt !== null ? 0 : Math.max(0, s.end - this.now)
      // 背景有明有暗，深色字要有底色才看得清
      draw.roundRect(g, 20, 20, 330, 52, 26, 'rgba(255,255,255,0.8)')
      draw.roundRect(g, 1260, 20, 560, 52, 26, 'rgba(255,255,255,0.8)')
      draw.text(g, `第 ${s.index + 1}/${total} 段・剩 ${Math.ceil(left)} 秒`, 40, 46, 32, '#123', 'left')
      const nameLine = draw.fitNameLine(draw.canvasMeasure(g, 800), this.name(s.hunterId), (n) => `🏗️ ${n}：砸中 ${this.logic.hunterHits()} 次`, 520, 30)
      draw.text(g, nameLine.text, 1800, 46, nameLine.size, '#123', 'right')
    }
    const phase = this.logic.phase(this.now)
    if (phase === 'intro' && s) {
      const hunter = this.ctx.player(s.hunterId)
      draw.roundRect(g, 560, 445, 800, 230, 36, 'rgba(20,40,60,0.9)', '#ffd23f', 6)
      draw.text(g, `第 ${s.index + 1} 段`, 960, 495, 36, '#ffd23f')
      if (hunter) draw.avatar(g, hunter, 730, 585, 50)
      draw.text(g, `${this.name(s.hunterId)} 操作起重機！`, 1060, 565, 46, '#fff', 'center', 800, 540)
      draw.text(g, `工人們注意頭上！ ${Math.ceil(s.playStart - this.now)}`, 1060, 630, 32, '#ffd23f', 'center', 700)
    } else if (!this.started) {
      draw.text(g, '🏗️ 起重機危機', 960, 560, 72, '#123')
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
  gameId: '098-crane-blame',
  thumbnail: '🏗️',
  instructions: [
    '回合分成好幾段，每段輪一個人在上方操作起重機，其他人是下方平台的工人',
    `起重機手左右移動吊鉤、按「放箱」：木箱 ${FALL_TIME} 秒後落地，平台上會先出現陰影`,
    `被砸中暈 ${STUN} 秒並扣存活分；起重機手砸越多次、工人被砸越少分越高，各段加總排名`,
  ],
  controller: { type: 'joystick', actionButton: '放箱' },
  scoring: { unit: '分' },
  create: (ctx) => new CraneBlame(ctx),
})
