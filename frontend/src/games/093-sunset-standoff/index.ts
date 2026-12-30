import { defineGame, draw, teams, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  AIM_SEC,
  INTRO_SEC,
  REVEAL_SEC,
  ROUNDS_PER_SEGMENT,
  SEGMENT_SEC,
  SIDE_ARROWS,
  SIDE_NAMES,
  StandoffLogic,
  segmentsThatFit,
  sweepPos,
  zoneOf,
  type RoundOutcome,
  type Side,
} from './logic'
import { SunsetScene } from './scene3d'

type Phase = 'wait' | 'intro' | 'aim' | 'reveal' | 'done'

const ZONE_X = [400, 960, 1520]
const ZONE_W = 520
const COVER = ['🌵', '🛢️', '🪨']
const SWEEP_LEFT = 150
const SWEEP_RIGHT = 1770
const FIELD_Y = 640

class SunsetStandoff implements MiniGame {
  private logic!: StandoffLogic
  private c!: Canvas2D
  private scene?: SunsetScene
  private ids: string[] = []
  private keepers: string[] = []
  private seg = -1
  private round = 0
  private phase: Phase = 'wait'
  private phaseEnd = 0
  private now = 0
  private aimStartMs = 0
  private period = 1.5
  private sweepPhase = 0
  private locks = new Map<string, Side>()
  private last: RoundOutcome | null = null
  private revealAt = 0
  private finished = false

  constructor(private ctx: GameContext) {}

  initialize() {
    this.ids = this.ctx.players.map((p) => p.id)
    this.logic = new StandoffLogic(this.ids, this.ctx.options?.keeperPoints)
    this.keepers = teams.rotation(this.ids, segmentsThatFit(this.ids.length, this.ctx.duration), this.ctx.random)
    this.scene = new SunsetScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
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
    this.round = 0
    this.last = null
    this.phase = 'intro'
    this.phaseEnd = this.now + INTRO_SEC
    const k = this.ctx.player(this.keeper)
    this.ctx.sendToPlayers({ prompt: '🎯 你是守門員！準星掃到想丟水球的位置就按', locked: true, score: this.scoreText(this.keeper) }, [this.keeper])
    this.hiders().forEach((id) =>
      this.ctx.sendToPlayers({ prompt: `🏃 ${k?.name ?? '守門員'}要丟水球了！準星掃到想躲的位置就按`, locked: true, score: this.scoreText(id) }, [id]),
    )
    this.ctx.audio.whoosh()
  }

  private beginAim() {
    this.phase = 'aim'
    this.phaseEnd = this.now + AIM_SEC
    this.locks.clear()
    this.last = null
    this.aimStartMs = this.ctx.now()
    // 每輪速度與起點不同，避免背節奏
    this.period = 1.2 + this.ctx.random() * 0.6
    this.sweepPhase = this.ctx.random()
    this.ctx.sendToPlayers({ prompt: '🎈 看大螢幕的準星，到了想丟的位置就按！', locked: false }, [this.keeper])
    this.ctx.sendToPlayers({ prompt: '🌵 看大螢幕的準星，到了想躲的位置就按！', locked: false }, this.hiders())
    this.ctx.audio.beep(660, 0.08)
  }

  onPlayerInput(input: PlayerInput) {
    if (this.phase !== 'aim' || input.inputType !== 'press') return
    const id = input.playerId
    if (!this.ids.includes(id) || this.locks.has(id)) return
    const t = Math.max(0, Math.min(AIM_SEC, (this.ctx.inputTime(input) - this.aimStartMs) / 1000))
    const side = zoneOf(sweepPos(t, this.period, this.sweepPhase))
    this.locks.set(id, side)
    this.ctx.audio.tick()
    const verb = id === this.keeper ? '瞄準' : '躲在'
    this.ctx.sendToPlayers({ prompt: `🔒 ${verb}${SIDE_NAMES[side]} ${SIDE_ARROWS[side]}，等待揭曉…`, locked: true }, [id])
    if (this.locks.size >= this.ids.length) this.phaseEnd = this.now
  }

  private reveal() {
    const rand = (): Side => Math.floor(this.ctx.random() * 3) as Side
    const throwSide = this.locks.get(this.keeper) ?? rand()
    const choices: Record<string, Side> = {}
    // 沒鎖定的人慌張亂跑：隨機位置
    this.hiders().forEach((id) => (choices[id] = this.locks.get(id) ?? rand()))
    this.last = this.logic.resolveRound(this.keeper, throwSide, choices)
    this.phase = 'reveal'
    this.phaseEnd = this.now + REVEAL_SEC
    this.revealAt = this.now
    const o = this.last
    this.ctx.sendToPlayers(
      { prompt: o.wet.length ? `🎈 命中 ${o.wet.length} 人！` : '😣 撲空了…', locked: true, score: this.scoreText(this.keeper) },
      [this.keeper],
    )
    o.wet.forEach((id) => this.ctx.sendToPlayers({ prompt: '💦 被淋濕了！', locked: true, score: this.scoreText(id) }, [id]))
    o.dry.forEach((id) => this.ctx.sendToPlayers({ prompt: '😎 躲過了 +1', locked: true, score: this.scoreText(id) }, [id]))
    if (o.wet.length) this.ctx.audio.hit()
    else this.ctx.audio.fail()
  }

  private advance() {
    if (this.phase === 'intro') this.beginAim()
    else if (this.phase === 'aim') this.reveal()
    else if (this.phase === 'reveal') {
      this.round++
      if (this.round < ROUNDS_PER_SEGMENT) this.beginAim()
      else this.beginSegment(this.seg + 1)
    }
  }

  private finish() {
    if (this.finished) return
    this.finished = true
    this.phase = 'done'
    this.ctx.sendToPlayers({ prompt: '🌅 對決結束！看大螢幕', locked: true })
    this.ctx.audio.success()
    this.ctx.end()
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.phase !== 'wait' && !this.finished) {
      if (now >= this.ctx.duration) this.finish()
      else if (now >= this.phaseEnd) this.advance()
    }
    const cross=this.phase==='aim'?this.crossPos():0
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.phase,this.keeper,this.phase==='aim'?zoneOf(cross):-1,this.last,this.revealAt)
    this.render(cross)
  }

  // ───────────────────────── 繪圖 ─────────────────────────
  private render(cross: number) {
    const { g } = this.c
    if (this.scene?.engine.renderer) {
      this.scene.engine.canvas.dataset.previewStage =
        (this.phase === 'aim' || this.phase === 'reveal' ? String(this.seg + 1) : 'transition')
    }
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else {
    draw.clear(g, '#ff7b54', '#ffd56b')
    // 夕陽
    const sun = g.createRadialGradient(960, 520, 40, 960, 520, 260)
    sun.addColorStop(0, '#fff3b0')
    sun.addColorStop(1, 'rgba(255,190,90,0)')
    g.fillStyle = sun
    g.beginPath()
    g.arc(960, 520, 260, 0, Math.PI * 2)
    g.fill()
    // 地面
    g.fillStyle = '#d98b4a'
    g.fillRect(0, 520, draw.W, 560)
    g.fillStyle = '#c4773a'
    for (let x = 0; x < draw.W; x += 160) g.fillRect(x + ((x / 160) % 2) * 60, 700 + ((x / 160) % 3) * 90, 70, 10)

    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    this.renderScores(g)

    // 三個掩體區
    const aimZone = this.phase === 'aim' ? zoneOf(cross) : -1
    for (let z = 0; z < 3; z++) {
      const x = ZONE_X[z]
      const hot = z === aimZone || (this.phase === 'reveal' && this.last?.throwSide === z)
      if(!active3d){
      draw.roundRect(g, x - ZONE_W / 2 + 10, 420, ZONE_W - 20, 400, 30, hot ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.14)', 'rgba(255,255,255,0.5)', 4)
      g.font = '170px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(COVER[z], x, 560)
      }
      draw.text(g, SIDE_NAMES[z], x, 790, 40, '#5a2a00')
    }

    if (this.phase === 'reveal' && this.last) {
      if(!active3d)this.renderReveal(g, this.last)
      else if(this.now-this.revealAt>=0.5)draw.text(g,this.last.wet.length?`命中 ${this.last.wet.length} 人！`:'撲空！',ZONE_X[this.last.throwSide],450,52,'#08306b')
    }

    // 守門員
    const kp = this.keeper ? this.ctx.player(this.keeper) : undefined
    if (kp && this.phase !== 'done') {
      if(!active3d)draw.avatar(g, kp, 960, 960, 54)
      draw.text(g, `守門員 ${kp.name} 🎈`, 1040, 960, 40, '#3a1500', 'left', 800, 840)
      draw.text(g, `第 ${this.seg + 1}/${this.keepers.length} 段・第 ${Math.min(this.round + 1, ROUNDS_PER_SEGMENT)}/${ROUNDS_PER_SEGMENT} 輪`, 40, 960, 34, '#3a1500', 'left')
    }

    if (this.phase === 'aim') {
      const x = draw.lerp(SWEEP_LEFT, SWEEP_RIGHT, cross)
      g.strokeStyle = '#e0002a'
      g.lineWidth = 8
      g.beginPath()
      g.arc(x, FIELD_Y, 70, 0, Math.PI * 2)
      g.moveTo(x - 100, FIELD_Y)
      g.lineTo(x + 100, FIELD_Y)
      g.moveTo(x, FIELD_Y - 100)
      g.lineTo(x, FIELD_Y + 100)
      g.stroke()
      draw.text(g, '準星到了就按！誰躲哪裡，揭曉才知道', 960, 375, 38, '#3a1500')
    } else if (this.phase === 'intro' && kp) {
      draw.roundRect(g, 460, 330, 1000, 200, 40, 'rgba(60,20,0,0.85)')
      draw.text(g, `🎯 守門員：${kp.name}`, 960, 400, 64, '#ffd56b', 'center', 800, 940)
      draw.text(g, '其他人躲進掩體，別被水球打中！', 960, 475, 38, '#fff')
    } else if (this.phase === 'done') {
      draw.roundRect(g, 510, 330, 900, 200, 40, 'rgba(60,20,0,0.85)')
      draw.text(g, '🌅 對決結束！', 960, 430, 80, '#ffd56b')
    }
  }

  private crossPos() {
    return sweepPos(Math.max(0, (this.ctx.now() - this.aimStartMs) / 1000), this.period, this.sweepPhase)
  }

  private renderReveal(g: CanvasRenderingContext2D, o: RoundOutcome) {
    const t = Math.min(1, (this.now - this.revealAt) / 0.5)
    // 躲藏者
    for (let z = 0; z < 3; z++) {
      const here = Object.keys(o.choices).filter((id) => o.choices[id] === z)
      const r = here.length > 4 ? 34 : 44
      here.forEach((id, i) => {
        const p = this.ctx.player(id)
        if (!p) return
        const cols = Math.min(4, here.length)
        const x = ZONE_X[z] + (i % cols - (cols - 1) / 2) * (r * 2.4)
        const y = 680 + Math.floor(i / cols) * r * 2.2
        draw.avatar(g, p, x, y, r)
        if (t >= 1 && o.wet.includes(id)) draw.text(g, '💦', x + r * 0.7, y - r * 0.7, r * 1.1)
        if (t >= 1 && o.dry.includes(id)) draw.text(g, '+1', x, y - r - 18, 30, '#1a5d1a')
      })
    }
    // 水球飛行
    const tx = ZONE_X[o.throwSide]
    if (t < 1) {
      const x = draw.lerp(960, tx, t)
      const y = draw.lerp(900, 640, t) - Math.sin(t * Math.PI) * 260
      draw.text(g, '🎈', x, y, 90)
    } else {
      g.fillStyle = 'rgba(80,170,255,0.45)'
      g.beginPath()
      g.arc(tx, 640, 230, 0, Math.PI * 2)
      g.fill()
      draw.text(g, o.wet.length ? `💦 命中 ${o.wet.length} 人！` : '撲空！', tx, 450, 52, '#08306b')
    }
  }

  private renderScores(g: CanvasRenderingContext2D) {
    const n = this.ids.length
    const w = Math.min(230, 1840 / n)
    const x0 = 960 - (w * n) / 2
    this.ctx.players.forEach((p, i) => {
      const x = x0 + i * w
      const isK = p.id === this.keeper && this.phase !== 'done'
      draw.roundRect(g, x + 6, 90, w - 12, 70, 20, isK ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.45)')
      draw.avatar(g, p, x + 40, 125, 24)
      const name = p.name.length > 5 ? p.name.slice(0, 5) + '…' : p.name
      draw.text(g, `${isK ? '🎯' : ''}${name}`, x + 72, 110, 22, '#3a1500', 'left')
      draw.text(g, `${this.logic.score(p.id).toFixed(1)} 分`, x + 72, 140, 24, '#7a2a00', 'left')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 沒有連續輸入；斷線的人沒鎖定時揭曉會被放到隨機位置
  }

  getResult() {
    if (!this.finished && this.now < this.ctx.duration) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '093-sunset-standoff',
  thumbnail: '🌅',
  instructions: [
    '每段輪一位守門員，其他人是躲藏者；大螢幕上的準星會在左、中、右之間來回掃',
    '準星掃到你想要的位置時按下手機按鈕鎖定：躲藏者選躲哪裡，守門員選水球丟哪裡',
    '被水球猜中的人淋濕不得分、守門員得分；沒被猜中的人 +1，每段 4 輪，最後比總分',
  ],
  controller: { type: 'single-button', label: '鎖定！' },
  scoring: { unit: '分' },
  create: (ctx) => new SunsetStandoff(ctx),
})
