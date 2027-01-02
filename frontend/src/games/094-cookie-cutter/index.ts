import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
import { defineGame, draw, teams, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  CookieLogic,
  CUT_SEC,
  CUTS,
  HIT_R,
  INTRO_SEC,
  MOVE_SEC,
  REVEAL_SEC,
  SEGMENT_SEC,
  chord,
  clampToCookie,
  isValidCut,
  segmentsThatFit,
  startPositions,
  type CutOutcome,
  type Pt,
} from './logic'
import { CookieScene } from './scene3d'

type Phase = 'wait' | 'intro' | 'move' | 'cut' | 'reveal' | 'done'

const CX = 960
const CY = 590
const CR = 420 // 餅乾半徑（px）

const toScreen = (p: Pt) => ({ x: CX + (p.x - 0.5) * CR * 2, y: CY + (p.y - 0.5) * CR * 2 })

class CookieCutter implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private buildPhoneVisual(id: string): PhoneVisual | null {
    if (this.phase === 'wait' || this.finished) return null
    return {kind:'cookie',title:id===this.keeper?'畫出切線':'點餅乾移動',markers:Object.entries(this.target).filter(([pid])=>this.logic.alive.has(pid)).map(([pid,p])=>({x:p.x,y:p.y,color:this.ctx.player(pid)?.hex??'#fff',name:this.ctx.player(pid)?.name.slice(0,6)??'',own:pid===id})),cuts:this.cuts}
  }
  onPlayerReconnected(id: string) {
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now,p=>this.buildPhoneVisual(p),[id])
  }
  private logic!: CookieLogic
  private c!: Canvas2D
  private scene?: CookieScene
  private ids: string[] = []
  private keepers: string[] = []
  private seg = -1
  private cut = 0
  private phase: Phase = 'wait'
  private phaseEnd = 0
  private now = 0
  private finished = false
  private target: Record<string, Pt> = {}
  private shown: Record<string, Pt> = {}
  private dragStart: Pt | null = null
  private dragCur: Pt | null = null
  private cuts: [Pt, Pt][] = [] // 本段已切的刀痕
  private last: CutOutcome | null = null
  private chips: Pt[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.ids = this.ctx.players.map((p) => p.id)
    this.logic = new CookieLogic(this.ids, this.ctx.options?.keeperPoints)
    this.keepers = teams.rotation(this.ids, segmentsThatFit(this.ids.length, this.ctx.duration), this.ctx.random)
    for (let i = 0; i < 26; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const r = Math.sqrt(this.ctx.random()) * 0.42
      this.chips.push({ x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r })
    }
    this.scene = new CookieScene(this.ctx,this.chips)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
  }

  start() {
    this.beginSegment(0)
  }

  private get keeper() {
    return this.keepers[this.seg]
  }

  private hiders() {
    return this.ids.filter((id) => id !== this.keeper)
  }

  private scoreText(id: string) {
    return `累積 ${this.logic.score(id).toFixed(1)} 分`
  }

  private beginSegment(i: number) {
    if (i >= this.keepers.length || this.now + SEGMENT_SEC > this.ctx.duration + 0.5) return this.finish()
    this.seg = i
    this.cut = 0
    this.cuts = []
    this.last = null
    this.logic.beginSegment(this.keeper)
    this.target = startPositions(this.hiders(), i * 0.7)
    this.shown = Object.fromEntries(Object.entries(this.target).map(([k, v]) => [k, { ...v }]))
    this.phase = 'intro'
    this.phaseEnd = this.now + INTRO_SEC
    const k = this.ctx.player(this.keeper)
    this.ctx.sendToPlayers({ prompt: `🔪 你是切刀手！共 ${CUTS} 刀，切到越多人越好`, locked: true, score: this.scoreText(this.keeper) }, [this.keeper])
    this.ctx.sendToPlayers({ prompt: `🍪 ${k?.name ?? '切刀手'}要切餅乾了！觸控板＝餅乾，點哪裡就站哪裡`, locked: true }, this.hiders())
    this.hiders().forEach((id) => this.ctx.sendToPlayers({ score: this.scoreText(id) }, [id]))
    this.ctx.audio.whoosh()
  }

  private beginMove() {
    if (this.logic.alive.size === 0) return this.beginSegment(this.seg + 1)
    this.phase = 'move'
    this.phaseEnd = this.now + MOVE_SEC
    this.last = null
    this.ctx.sendToPlayers({ prompt: '👀 看他們站哪裡，等一下就輪你切', locked: true }, [this.keeper])
    const alive = [...this.logic.alive]
    this.ctx.sendToPlayers({ prompt: `🏃 ${MOVE_SEC} 秒內點觸控板移動！（觸控板＝大餅乾）`, locked: false }, alive)
    this.ctx.audio.beep(520, 0.08)
  }

  private beginCut() {
    this.phase = 'cut'
    this.phaseEnd = this.now + CUT_SEC
    this.dragStart = null
    this.dragCur = null
    this.ctx.sendToPlayers({ prompt: '✂️ 在觸控板上畫一條直線切下去！', locked: false }, [this.keeper])
    this.ctx.sendToPlayers({ prompt: '😱 刀子要來了，不能動了！', locked: true }, [...this.logic.alive])
    this.ctx.audio.beep(880, 0.1)
  }

  private commitCut(line: [Pt, Pt] | null) {
    this.last = this.logic.resolveCut(line, this.target)
    if (this.last.line) this.cuts.push(this.last.line)
    this.dragStart = null
    this.dragCur = null
    this.phase = 'reveal'
    this.phaseEnd = this.now + REVEAL_SEC
    const o = this.last
    this.ctx.sendToPlayers(
      { prompt: o.line ? (o.out.length ? `🔪 切到 ${o.out.length} 人！` : '😣 沒切到人') : '⌛ 時間到，這刀沒切', locked: true, score: this.scoreText(this.keeper) },
      [this.keeper],
    )
    o.out.forEach((id) => this.ctx.sendToPlayers({ prompt: '💔 被切到了！本段出局', locked: true, score: this.scoreText(id) }, [id]))
    o.survivors.forEach((id) => this.ctx.sendToPlayers({ prompt: '😎 撐過這一刀 +1', locked: true, score: this.scoreText(id) }, [id]))
    if (o.out.length) this.ctx.audio.hit()
    else this.ctx.audio.whoosh()
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tap' && input.inputType !== 'drag') return
    const d = input.inputData ?? {}
    if (typeof d.x !== 'number' || typeof d.y !== 'number') return
    const p = { x: Math.min(1, Math.max(0, d.x)), y: Math.min(1, Math.max(0, d.y)) }
    const id = input.playerId
    if (id === this.keeper) {
      if (this.phase !== 'cut') return
      if (input.inputType === 'tap') {
        this.dragStart = p
        this.dragCur = p
      } else if (d.down) {
        if (!this.dragStart) this.dragStart = p
        this.dragCur = p
      } else if (this.dragStart) {
        if (isValidCut(this.dragStart, p)) this.commitCut([this.dragStart, p])
        else {
          this.dragStart = null
          this.dragCur = null
        }
      }
      return
    }
    if (this.phase !== 'move' || !this.logic.alive.has(id)) return
    if (input.inputType === 'tap' || d.down) this.target[id] = clampToCookie(p)
  }

  private advance() {
    if (this.phase === 'intro') this.beginMove()
    else if (this.phase === 'move') this.beginCut()
    else if (this.phase === 'cut') {
      // 時間到：手指還按著且夠長就當作切下去
      const s = this.dragStart
      const e = this.dragCur
      this.commitCut(s && e && isValidCut(s, e) ? [s, e] : null)
    } else if (this.phase === 'reveal') {
      this.cut++
      if (this.cut < CUTS) this.beginMove()
      else this.beginSegment(this.seg + 1)
    }
  }

  private finish() {
    if (this.finished) return
    this.finished = true
    this.phase = 'done'
    this.ctx.sendToPlayers({ prompt: '🍪 結束！看大螢幕', locked: true })
    this.ctx.audio.success()
    this.ctx.end()
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.phase !== 'wait' && !this.finished) {
      if (now >= this.ctx.duration) this.finish()
      else if (now >= this.phaseEnd) this.advance()
    }
    // 標記平滑移動到目標
    const k = Math.min(1, dt * 12)
    for (const id of Object.keys(this.target)) {
      const s = (this.shown[id] ??= { ...this.target[id] })
      s.x += (this.target[id].x - s.x) * k
      s.y += (this.target[id].y - s.y) * k
    }
    if(this.scene?.engine.renderer)this.scene.update(dt,this.phase,this.logic,this.shown,this.cuts,this.last,this.dragStart,this.dragCur)
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(now,id=>this.buildPhoneVisual(id))
    this.render()
  }

  // ───────────────────────── 繪圖 ─────────────────────────
  private render() {
    const { g } = this.c
    if (this.scene?.engine.renderer) {
      this.scene.engine.canvas.dataset.previewStage =
        (['move', 'cut', 'reveal'].includes(this.phase) ? String(this.seg + 1) : 'transition')
    }
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else {
    draw.clear(g, '#ffe3c2', '#f4b67a')
    // 桌布格紋
    g.fillStyle = 'rgba(255,90,90,0.12)'
    for (let x = 0; x < draw.W; x += 120) g.fillRect(x, 0, 60, draw.H)
    for (let y = 0; y < draw.H; y += 120) g.fillRect(0, y, draw.W, 60)
    // 餅乾
    g.beginPath()
    g.arc(CX + 10, CY + 16, CR, 0, Math.PI * 2)
    g.fillStyle = 'rgba(90,40,0,0.25)'
    g.fill()
    g.beginPath()
    g.arc(CX, CY, CR, 0, Math.PI * 2)
    const grad = g.createRadialGradient(CX - 120, CY - 140, 60, CX, CY, CR)
    grad.addColorStop(0, '#f6c77b')
    grad.addColorStop(1, '#d68b3c')
    g.fillStyle = grad
    g.fill()
    g.lineWidth = 10
    g.strokeStyle = '#b8702c'
    g.stroke()
    g.fillStyle = '#5a2f12'
    this.chips.forEach((c) => {
      const s = toScreen(c)
      g.beginPath()
      g.ellipse(s.x, s.y, 16, 12, c.x * 6, 0, Math.PI * 2)
      g.fill()
    })
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    // 2D 降級模式才在 2D 畫刀痕、光環與切線；3D 模式全改在 3D 餅乾表面立體呈現以避免透視錯位
    if (!active3d) {
      this.cuts.forEach((l, i) => this.drawChord(g, l, i === this.cuts.length - 1 && this.phase === 'reveal' ? '#fff' : '#6b3410', 10))
      const hitR = HIT_R * CR * 2
      for (const id of Object.keys(this.target)) {
        const p = this.ctx.player(id)
        if (!p) continue
        const s = toScreen(this.shown[id])
        const alive = this.logic.alive.has(id)
        const justOut = this.phase === 'reveal' && this.last?.out.includes(id)
        if (alive || justOut) {
          g.beginPath()
          g.arc(s.x, s.y, hitR, 0, Math.PI * 2)
          g.fillStyle = justOut ? 'rgba(255,40,40,0.35)' : 'rgba(255,255,255,0.25)'
          g.fill()
        }
        g.globalAlpha = alive || justOut ? 1 : 0.35
        draw.avatar(g, p, s.x, s.y, 30)
        g.globalAlpha = 1
        if (!alive) draw.text(g, '💔', s.x + 24, s.y - 24, 34)
      }
      if (this.phase === 'cut' && this.dragStart && this.dragCur) {
        const valid = isValidCut(this.dragStart, this.dragCur)
        if (valid) {
          const ch = chord(this.dragStart, this.dragCur)
          if (ch) {
            g.setLineDash([24, 18])
            this.drawChord(g, ch, 'rgba(220,0,40,0.55)', 6)
            g.setLineDash([])
          }
        }
        const a = toScreen(this.dragStart)
        const b = toScreen(this.dragCur)
        g.strokeStyle = '#e0002a'
        g.lineWidth = 10
        g.lineCap = 'round'
        g.beginPath()
        g.moveTo(a.x, a.y)
        g.lineTo(b.x, b.y)
        g.stroke()
        draw.text(g, '🔪', b.x, b.y, 64)
      }
    } else {
      for (const id of Object.keys(this.target)) {
        if (!this.logic.alive.has(id) && this.shown[id]) {
          const pt = this.scene!.projectCookie(this.shown[id], 1.2)
          draw.text(g, '💔', pt.x, pt.y, 38)
        }
      }
    }

    this.renderSide(g)
  }

  private drawChord(g: CanvasRenderingContext2D, line: [Pt, Pt], color: string, width: number) {
    const ch = chord(line[0], line[1]) ?? line
    const a = toScreen(ch[0])
    const b = toScreen(ch[1])
    g.strokeStyle = color
    g.lineWidth = width
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(a.x, a.y)
    g.lineTo(b.x, b.y)
    g.stroke()
  }

  private renderSide(g: CanvasRenderingContext2D) {
    const kp = this.keeper ? this.ctx.player(this.keeper) : undefined
    // 左側：目前狀態
    draw.roundRect(g, 30, 110, 460, 400, 30, 'rgba(255,255,255,0.75)')
    if (this.phase === 'done') {
      draw.text(g, '🍪 切完了！', 260, 300, 56, '#6b3410')
    } else if (kp) {
      draw.text(g, `第 ${this.seg + 1}/${this.keepers.length} 段`, 260, 150, 34, '#6b3410')
      draw.avatar(g, kp, 260, 235, 52)
      draw.text(g, `🔪 切刀手 ${kp.name}`, 260, 320, 34, '#3a1500', 'center', 800, 430)
      draw.text(g, `第 ${Math.min(this.cut + 1, CUTS)}/${CUTS} 刀`, 260, 375, 34, '#3a1500')
      const remain = Math.max(0, this.phaseEnd - this.now)
      const msg =
        this.phase === 'intro'
          ? '準備開切！'
          : this.phase === 'move'
            ? `快移動！${remain.toFixed(1)}`
            : this.phase === 'cut'
              ? `切刀中…${remain.toFixed(1)}`
              : this.last?.line
                ? this.last.out.length
                  ? `切到 ${this.last.out.length} 人！`
                  : '沒切到！'
                : '這刀沒切'
      draw.text(g, msg, 260, 450, 42, this.phase === 'cut' ? '#e0002a' : '#1a5d1a')
    }
    // 右側：分數
    const n = this.ids.length
    const rowH = Math.min(100, 860 / n)
    const right = draw.safeRight(110, 130 + rowH * n)
    draw.roundRect(g, right - 460, 110, 460, rowH * n + 20, 30, 'rgba(255,255,255,0.75)')
    this.ctx.players.forEach((p, i) => {
      const y = 120 + rowH * i + rowH / 2
      draw.avatar(g, p, right - 410, y, Math.min(30, rowH * 0.36))
      const tag = p.id === this.keeper && this.phase !== 'done' ? '🔪' : this.logic.alive.has(p.id) ? '' : '💔'
      draw.text(g, p.name, right - 365, y, Math.min(30, rowH * 0.34), '#3a1500', 'left', 800, 225)
      if (tag) draw.text(g, tag, right - 115, y, Math.min(28, rowH * 0.32))
      draw.text(g, `${this.logic.score(p.id).toFixed(1)}`, right - 20, y, Math.min(32, rowH * 0.36), '#a14a00', 'right')
    })
    if (this.phase === 'move') draw.text(g, '點手機觸控板決定站哪裡', CX, 1050, 34, '#6b3410')
    if (this.phase === 'cut') draw.text(g, '切刀手在手機上畫直線！', CX, 1050, 34, '#e0002a')
  }

  pause() {}
  resume() {}
  onPlayerDisconnected(playerId: string) {
    // 切刀手斷線：放開正在畫的線
    if (playerId === this.keeper) {
      this.dragStart = null
      this.dragCur = null
    }
  }

  getResult() {
    if (!this.finished && this.now < this.ctx.duration) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '094-cookie-cutter',
  thumbnail: '🍪',
  instructions: [
    '每段輪一位切刀手，其他人站在大餅乾上；手機觸控板就是餅乾，點哪裡就站哪裡',
    `每刀前有 ${MOVE_SEC} 秒移動，接著切刀手在手機畫一條直線，整條線切過餅乾，被切到的人本段出局`,
    `切刀手切到越多人越高分；其他人每撐過一刀 +1，每段 ${CUTS} 刀，最後比總分`,
  ],
  controller: { type: 'touchpad', mode: 'free' },
  scoring: { unit: '分' },
  create: (ctx) => new CookieCutter(ctx),
})
