import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ArchRivalLogic, BODY, HALF, type ArchEvent } from './logic'
import { ArchScene } from './scene3d'

const CX = 960
const CY = 600
const GROUND = 1010

interface FallFx {
  id: string
  x: number
  y: number
  at: number
  side: number
}

class ArchRival implements MiniGame {
  private logic!: ArchRivalLogic
  private c!: Canvas2D
  private scene?: ArchScene
  private now = 0
  private started = false
  private falls: FallFx[] = []
  private lastScore = new Map<string, number>()
  private flash = { text: '', at: -9 }

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ArchRivalLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.maxTurns,
    )
    this.scene=new ArchScene(this.ctx)
    this.c=this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,0,this.logic,this.falls)
    this.render()
  }

  start() {
    this.started = true
    this.announce()
  }

  private name(id: string) {
    return this.ctx.player(id)?.name ?? '?'
  }

  /** 每段開始時分別告訴橋主與逃跑方要做什麼 */
  private announce() {
    const lead = this.logic.lead
    const others = this.ctx.players.map((p) => p.id).filter((id) => id !== lead)
    this.ctx.sendToPlayers(
      { prompt: '👑 你是橋主！左右傾斜手機讓整座橋傾斜，把大家甩下去', locked: false, score: `第 ${this.logic.segIndex + 1} / ${this.logic.turns} 段` },
      [lead],
    )
    if (others.length)
      this.ctx.sendToPlayers(
        { prompt: `橋主是 ${this.name(lead)}！左右傾斜手機在橋上走動，別滑出橋端`, locked: false, score: '存活中' },
        others,
      )
    this.flash = { text: `第 ${this.logic.segIndex + 1} 段　👑 橋主：${this.name(lead)}`, at: this.now }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tilt') return
    // 體感與替代搖桿（fallback）送來的都是 tilt {x, y}，一樣處理
    const d = input.inputData ?? {}
    this.logic.setTilt(input.playerId, Number(d.x) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.logic.over) {
      const events = this.logic.step(Math.min(0.05, Math.max(0, dt)), now)
      this.handle(events)
      this.syncScores()
    }
    if (this.started && this.logic.isOver(now)) this.ctx.end()
    this.falls=this.falls.filter(f=>now-f.at<=1.6)
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic,this.falls)
    this.render()
  }

  private handle(events: ArchEvent[]) {
    for (const e of events) {
      if (e.type === 'fall') {
        const pos = ArchRivalLogic.toScreen(e.side * HALF, this.logic.angle, CX, CY)
        this.falls.push({ id: e.id, x: pos.x, y: pos.y, at: this.now, side: e.side })
        this.ctx.audio.fail()
        this.ctx.sendToPlayers({ prompt: '😵 掉下去了！等下一段再上橋', locked: true, score: '本段出局' }, [e.id])
      } else if (e.type === 'go') {
        this.ctx.audio.whoosh()
      } else if (e.type === 'segmentEnd') {
        this.ctx.audio.success()
      } else if (e.type === 'segmentStart') {
        this.falls = []
        this.announce()
      }
    }
  }

  /** 手機上的累計分數，同一人至少 1 秒更新一次就好 */
  private syncScores() {
    const s = this.logic.scores()
    for (const p of this.ctx.players) {
      const last = this.lastScore.get(p.id) ?? -9
      if (this.now - last < 1) continue
      this.lastScore.set(p.id, this.now)
      const w = this.logic.walkers.find((x) => x.id === p.id)
      if (w && !w.alive) continue
      this.ctx.sendToPlayers({ score: `累計 ${Math.round(s[p.id] ?? 0)} 分` }, [p.id])
    }
  }

  private render() {
    const { g } = this.c
    if (this.scene?.engine.renderer) {
      this.scene.engine.canvas.dataset.previewStage =
        (this.started && !this.logic.over && !this.logic.inPrep(this.now) ? String(this.logic.segIndex + 1) : 'transition')
    }
    const active3d=!!this.scene?.engine.renderer
    const angle=this.logic.angle
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else {
    draw.clear(g, '#7fd3ff', '#d9f3ff')
    // 遠山與河谷
    g.fillStyle = '#9ad08a'
    g.beginPath()
    g.moveTo(0, 820)
    for (let x = 0; x <= 1920; x += 80) g.lineTo(x, 760 + Math.sin(x / 210) * 60)
    g.lineTo(1920, 1080)
    g.lineTo(0, 1080)
    g.fill()
    g.fillStyle = '#3aa0e8'
    g.fillRect(0, GROUND, 1920, 70)
    for (let x = 0; x < 1920; x += 120) {
      g.fillStyle = 'rgba(255,255,255,0.45)'
      g.fillRect(x + ((this.now * 60) % 120), GROUND + 24, 50, 6)
    }

    const left = ArchRivalLogic.toScreen(-HALF - 40, angle, CX, CY)
    const right = ArchRivalLogic.toScreen(HALF + 40, angle, CX, CY)
    // 兩端的拱柱：高度隨橋傾斜升降
    for (const end of [left, right]) {
      draw.roundRect(g, end.x - 34, end.y + 10, 68, GROUND - end.y - 10, 10, '#b07a4a', '#7a4f2b', 5)
      g.fillStyle = '#7a4f2b'
      for (let y = end.y + 50; y < GROUND; y += 60) g.fillRect(end.x - 34, y, 68, 6)
    }
    // 拱形橋身
    g.save()
    g.translate(CX, CY)
    g.rotate(angle)
    g.strokeStyle = '#8b5a2b'
    g.lineWidth = 16
    g.beginPath()
    g.moveTo(-HALF - 40, 20)
    g.quadraticCurveTo(0, 190, HALF + 40, 20)
    g.stroke()
    for (let x = -HALF; x <= HALF; x += 90) {
      const y = 20 + 170 * (1 - (x / (HALF + 40)) ** 2) * 0.5
      g.fillStyle = '#8b5a2b'
      g.fillRect(x - 4, 10, 8, y)
    }
    draw.roundRect(g, -HALF - 40, -6, (HALF + 40) * 2, 28, 10, '#e0a463', '#8b5a2b', 5)
    for (let x = -HALF; x < HALF; x += 60) {
      g.fillStyle = 'rgba(120,70,30,0.35)'
      g.fillRect(x, -4, 4, 24)
    }
    // 橋端的危險標示
    g.fillStyle = '#ff4d4d'
    g.fillRect(-HALF - 40, -10, 40, 8)
    g.fillRect(HALF, -10, 40, 8)
    g.restore()

    }
    // 逃跑方：站得近的人名字往上錯開，不互蓋
    const taken: { x: number; y: number }[] = []
    for (const w of [...this.logic.walkers].sort((a, b) => a.s - b.s)) {
      if (!w.alive) continue
      const p = this.ctx.player(w.id)
      if (!p) continue
      const pos = ArchRivalLogic.toScreen(w.s, angle, CX, CY)
      const lift = BODY + 10
      const x = pos.x + Math.sin(angle) * lift
      const y = pos.y - Math.cos(angle) * lift
      if(!active3d)draw.avatar(g,p,x,y,BODY+4)
      const tx = active3d ? pos.x : x
      let ty = active3d ? pos.y - 222 : y - 62
      while (taken.some((o) => Math.abs(o.x - tx) < 168 && Math.abs(o.y - ty) < 28)) ty -= 30
      taken.push({ x: tx, y: ty })
      draw.text(g, p.name, tx, ty, 24, '#1b2a4a', 'center', 800, 160)
    }
    // 掉落動畫
    for (const f of active3d ? [] : this.falls) {
      const t = this.now - f.at
      if (t > 1.6) continue
      const p = this.ctx.player(f.id)
      if (!p) continue
      const x = f.x + f.side * 160 * t
      const y = f.y - 40 + 900 * t * t - 200 * t
      if (y < GROUND + 40) draw.avatar(g, p, x, y, BODY + 4)
      else draw.text(g, '💦', x, GROUND, 70)
    }

    // 橋主面板
    const lead = this.ctx.player(this.logic.lead)
    draw.roundRect(g, 30, 90, 520, 150, 24, 'rgba(255,255,255,0.85)', '#ffc12e', 6)
    if (lead) {
      draw.avatar(g, lead, 100, 165, 44)
      draw.text(g, `👑 橋主 ${lead.name}`, 160, 135, 34, '#3b2a00', 'left', 800, 375)
      const deg = Math.round((angle * 180) / Math.PI)
      const maxDeg = Math.round((this.logic.maxAngle(this.now) * 180) / Math.PI)
      draw.text(g, `傾角 ${deg}°（上限 ${maxDeg}°）`, 160, 190, 28, '#5a4a20', 'left')
    }
    draw.text(g, `第 ${Math.min(this.logic.segIndex + 1, this.logic.turns)} / ${this.logic.turns} 段`, 290, 270, 30, '#1b2a4a')

    // 計分板：排在橋下方的空地，不蓋住站在橋右端的人
    const s = this.logic.scores()
    const rows = [...this.ctx.players].sort((a, b) => (s[b.id] ?? 0) - (s[a.id] ?? 0))
    const cols = Math.min(4, rows.length)
    const cell = 440
    const left = 960 - (cols * cell) / 2
    const top = 1068 - Math.ceil(rows.length / 4) * 54
    draw.roundRect(g, left - 10, top - 8, cols * cell + 20, 1076 - top, 20, 'rgba(255,255,255,0.85)')
    rows.forEach((p, i) => {
      const x = left + (i % 4) * cell
      const y = top + Math.floor(i / 4) * 54 + 26
      draw.avatar(g, p, x + 32, y, 20)
      const w = this.logic.walkers.find((x) => x.id === p.id)
      const tag = p.id === this.logic.lead ? '👑' : w && !w.alive ? '💦' : ''
      draw.text(g, `${tag}${p.name}`, x + 62, y, 26, '#1b2a4a', 'left', 800, 270)
      draw.text(g, `${Math.round(s[p.id] ?? 0)} 分`, x + cell - 20, y, 26, '#d9480f', 'right')
    })

    // 段落提示
    if (this.started && !this.logic.over && this.logic.inPrep(this.now)) {
      // 放在橋下方的空地，不蓋住橋上的人
      draw.roundRect(g, 560, 780, 800, 150, 30, 'rgba(27,19,64,0.8)')
      draw.text(g, this.flash.text, 960, 825, 40, '#ffc12e')
      const left = Math.ceil(-this.logic.activeTime(this.now))
      draw.text(g, `準備…${left}`, 960, 885, 36, '#fff')
    }
    if (this.logic.over) {
      draw.roundRect(g, 610, 320, 700, 120, 30, 'rgba(27,19,64,0.85)')
      draw.text(g, '比賽結束！', 960, 380, 56, '#ffc12e')
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.release(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '096-arch-rival',
  thumbnail: '🌉',
  instructions: [
    '每段輪一人當 👑 橋主：左右傾斜手機，讓整座長橋跟著傾斜',
    '其他人站在橋上，左右傾斜手機走動；橋一斜就會往低處滑，滑出橋端就掉下去',
    '橋主依甩下的人數得分、其他人依撐住的秒數得分，各段相加比個人總分',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new ArchRival(ctx),
})
