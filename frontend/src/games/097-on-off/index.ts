import { defineGame, draw, teams, type Canvas2D, type ControllerButton, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  CHOOSE_SEC,
  INTRO_SEC,
  OnOffLogic,
  REVEAL_SEC,
  ROUNDS_PER_SEGMENT,
  SEGMENT_SEC,
  TILE_IDS,
  TILES,
  isTile,
  segmentsThatFit,
  tileName,
  type RoundOutcome,
  type TileId,
} from './logic'
import { OnOffScene } from './scene3d'

type Phase = 'wait' | 'intro' | 'choose' | 'reveal' | 'done'

const TILE_W = 380
const TILE_X = [330, 750, 1170, 1590]
const TILE_TOP = 430
const TILE_H = 330

const hiderButtons: ControllerButton[] = TILES.map((t) => ({ id: t.id, label: `站${t.name}色`, color: t.color }))
const keeperButtons: ControllerButton[] = TILES.map((t) => ({ id: t.id, label: `關掉${t.name}色`, hint: '🔌 開關', color: t.color }))

class OnOff implements MiniGame {
  private logic!: OnOffLogic
  private c!: Canvas2D
  private scene?: OnOffScene
  private ids: string[] = []
  private keepers: string[] = []
  private seg = -1
  private round = 0
  private phase: Phase = 'wait'
  private phaseEnd = 0
  private now = 0
  private finished = false
  private picks = new Map<string, TileId>()
  private last: RoundOutcome | null = null
  private revealAt = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    this.ids = this.ctx.players.map((p) => p.id)
    this.logic = new OnOffLogic(this.ids, this.ctx.options?.keeperPoints)
    this.keepers = teams.rotation(this.ids, segmentsThatFit(this.ids.length, this.ctx.duration), this.ctx.random)
    this.scene=new OnOffScene(this.ctx)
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
    this.round = 0
    this.last = null
    this.logic.beginSegment(this.keeper)
    this.phase = 'intro'
    this.phaseEnd = this.now + INTRO_SEC
    const k = this.ctx.player(this.keeper)
    this.ctx.sendToPlayers(
      { prompt: '🔌 你是開關手！猜他們站哪塊，把那塊關掉', buttons: keeperButtons, locked: true, score: this.scoreText(this.keeper) },
      [this.keeper],
    )
    this.hiders().forEach((id) =>
      this.ctx.sendToPlayers(
        { prompt: `🟥🟦🟩🟨 ${k?.name ?? '開關手'}要關地板了！選一塊安全的站上去`, buttons: hiderButtons, locked: true, score: this.scoreText(id) },
        [id],
      ),
    )
    this.ctx.audio.whoosh()
  }

  private beginChoose() {
    if (this.logic.alive.size === 0) return this.beginSegment(this.seg + 1)
    this.phase = 'choose'
    this.phaseEnd = this.now + CHOOSE_SEC
    this.picks.clear()
    this.last = null
    this.ctx.sendToPlayers({ prompt: '🔌 要關掉哪一塊？', locked: false }, [this.keeper])
    this.ctx.sendToPlayers({ prompt: '🏃 站哪一塊？', locked: false }, [...this.logic.alive])
    this.ctx.audio.beep(600, 0.08)
  }

  onPlayerInput(input: PlayerInput) {
    if (this.phase !== 'choose' || input.inputType !== 'press') return
    const id = input.playerId
    const tile = input.inputData?.id
    if (!isTile(tile) || this.picks.has(id)) return
    if (id !== this.keeper && !this.logic.alive.has(id)) return
    this.picks.set(id, tile)
    this.ctx.audio.tick()
    const msg = id === this.keeper ? `🔒 準備關掉${tileName(tile)}色，等待揭曉…` : `🔒 你站在${tileName(tile)}色，等待揭曉…`
    this.ctx.sendToPlayers({ prompt: msg, locked: true }, [id])
    if (this.picks.has(this.keeper) && [...this.logic.alive].every((h) => this.picks.has(h))) this.phaseEnd = this.now
  }

  private reveal() {
    const rand = () => TILE_IDS[Math.floor(this.ctx.random() * TILE_IDS.length)]
    const off = this.picks.get(this.keeper) ?? rand()
    const choices: Record<string, TileId> = {}
    // 沒選的人慌張亂跑：隨機一塊
    this.logic.alive.forEach((id) => (choices[id] = this.picks.get(id) ?? rand()))
    this.last = this.logic.resolveRound(off, choices)
    this.phase = 'reveal'
    this.phaseEnd = this.now + REVEAL_SEC
    this.revealAt = this.now
    const o = this.last
    this.ctx.sendToPlayers(
      { prompt: o.fell.length ? `🔌 關掉${tileName(off)}色，掉下去 ${o.fell.length} 人！` : `😣 關掉${tileName(off)}色，沒人在上面`, locked: true, score: this.scoreText(this.keeper) },
      [this.keeper],
    )
    o.fell.forEach((id) => this.ctx.sendToPlayers({ prompt: '😱 掉下去了！本段在旁邊觀戰', locked: true, score: this.scoreText(id) }, [id]))
    o.safe.forEach((id) => this.ctx.sendToPlayers({ prompt: '😎 安全 +1', locked: true, score: this.scoreText(id) }, [id]))
    if (o.fell.length) this.ctx.audio.fail()
    else this.ctx.audio.success()
  }

  private advance() {
    if (this.phase === 'intro') this.beginChoose()
    else if (this.phase === 'choose') this.reveal()
    else if (this.phase === 'reveal') {
      this.round++
      if (this.round < ROUNDS_PER_SEGMENT) this.beginChoose()
      else this.beginSegment(this.seg + 1)
    }
  }

  private finish() {
    if (this.finished) return
    this.finished = true
    this.phase = 'done'
    this.ctx.sendToPlayers({ prompt: '🎉 結束！看大螢幕', locked: true })
    this.ctx.audio.success()
    this.ctx.end()
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.phase !== 'wait' && !this.finished) {
      if (now >= this.ctx.duration) this.finish()
      else if (now >= this.phaseEnd) this.advance()
    }
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.phase,this.logic,this.last,this.revealAt)
    this.render()
  }

  // ───────────────────────── 繪圖 ─────────────────────────
  private render() {
    const { g } = this.c
    if (this.scene?.engine.renderer) {
      this.scene.engine.canvas.dataset.previewStage =
        (this.phase === 'choose' || this.phase === 'reveal' ? String(this.seg + 1) : 'transition')
    }
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#7c5cff', '#2b1d6b')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    this.renderScores(g)

    // 深淵
    g.fillStyle = '#120a33'
    if(!active3d)g.fillRect(100, TILE_TOP + 40, 1720, 560)
    const o = this.phase === 'reveal' ? this.last : null
    const t = o ? Math.min(1, (this.now - this.revealAt) / 0.4) : 0

    TILES.forEach((tile, i) => {
      const x = TILE_X[i] - TILE_W / 2
      const isOff = o?.off === tile.id && t >= 1
      g.globalAlpha = isOff ? 0.25 : 1
      if(!active3d)draw.roundRect(g, x, TILE_TOP + (isOff ? 60 : 0), TILE_W, TILE_H, 30, tile.color, '#fff', 6)
      g.globalAlpha = 1
      draw.text(g, `${tile.name}`, TILE_X[i], TILE_TOP + TILE_H - 50 + (isOff ? 60 : 0), 56, 'rgba(255,255,255,0.85)')
      if (isOff) draw.text(g, '🔌 關！', TILE_X[i], TILE_TOP - 40, 52, '#ffdd55')
    })

    if (o) {
      // 揭曉：大家站上地板，被關的掉下去
      TILES.forEach((tile, i) => {
        const here = Object.keys(o.choices).filter((id) => o.choices[id] === tile.id)
        const cols = Math.min(3, Math.max(1, here.length))
        const r = here.length > 3 ? 36 : 46
        here.forEach((id, k) => {
          const p = this.ctx.player(id)
          if (!p) return
          const x = TILE_X[i] + ((k % cols) - (cols - 1) / 2) * r * 2.3
          let y = TILE_TOP + 90 + Math.floor(k / cols) * r * 2.1
          const falling = o.fell.includes(id) && t >= 1
          if (falling) {
            const ft = Math.min(1, (this.now - this.revealAt - 0.4) / 0.8)
            y += ft * ft * 500
            g.globalAlpha = 1 - ft * 0.7
          }
          if(!active3d)draw.avatar(g, p, x, y, r)
          g.globalAlpha = 1
          if (t >= 1 && o.safe.includes(id)) draw.text(g, '+1', x, y - r - 16, 30, '#fff')
        })
      })
    } else {
      // 等待區：存活挑戰者，選好的打勾（看不到選哪塊）
      const alive = [...this.logic.alive]
      const gap = Math.min(170, 1700 / Math.max(1, alive.length))
      alive.forEach((id, k) => {
        const p = this.ctx.player(id)
        if (!p) return
        const x = 960 + (k - (alive.length - 1) / 2) * gap
        if(!active3d)draw.avatar(g, p, x, 300, 42)
        if (this.phase === 'choose' && this.picks.has(id)) draw.text(g, '✅', x + 34, 268, 34)
      })
    }

    const kp = this.keeper ? this.ctx.player(this.keeper) : undefined
    if (kp && this.phase !== 'done') {
      if(!active3d)draw.avatar(g, kp, 140, 960, 50)
      const ready = this.phase === 'choose' && this.picks.has(this.keeper) ? ' ✅' : ''
      const nameLine = draw.fitNameLine(draw.canvasMeasure(g, 800), kp.name, (n) => `開關手 ${n} 🔌${ready}`, 1000, 38)
      draw.text(g, nameLine.text, 210, 960, nameLine.size, '#fff', 'left')
      draw.text(g, `第 ${this.seg + 1}/${this.keepers.length} 段・第 ${Math.min(this.round + 1, ROUNDS_PER_SEGMENT)}/${ROUNDS_PER_SEGMENT} 輪`, 1860, 960, 34, '#fff', 'right')
    }
    if (this.phase === 'choose') {
      draw.text(g, `用手機選地板！${Math.max(0, this.phaseEnd - this.now).toFixed(1)}`, 960, 1030, 38, '#ffdd55')
    } else if (this.phase === 'intro' && kp) {
      draw.roundRect(g, 460, 440, 1000, 200, 40, 'rgba(20,10,50,0.9)')
      draw.text(g, `🔌 開關手：${kp.name}`, 960, 510, 62, '#ffdd55', 'center', 800, 940)
      draw.text(g, '其他人選地板站好，被關掉就掉下去！', 960, 585, 38, '#fff')
    } else if (this.phase === 'done') {
      draw.roundRect(g, 510, 440, 900, 200, 40, 'rgba(20,10,50,0.9)')
      draw.text(g, '🎉 結束！', 960, 540, 80, '#ffdd55')
    }
  }

  private renderScores(g: CanvasRenderingContext2D) {
    const n = this.ids.length
    const w = Math.min(230, 1840 / n)
    const x0 = 960 - (w * n) / 2
    this.ctx.players.forEach((p, i) => {
      const x = x0 + i * w
      const isK = p.id === this.keeper && this.phase !== 'done'
      const out = !isK && this.phase !== 'done' && this.seg >= 0 && !this.logic.alive.has(p.id)
      draw.roundRect(g, x + 6, 90, w - 12, 70, 20, isK ? 'rgba(255,221,85,0.9)' : out ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.55)')
      draw.avatar(g, p, x + 40, 125, 24)
      draw.text(g, `${isK ? '🔌' : out ? '😵' : ''}${p.name}`, x + 72, 110, 22, '#1b1340', 'left', 800, w - 86)
      draw.text(g, `${this.logic.score(p.id).toFixed(1)} 分`, x + 72, 140, 24, '#3b2a7a', 'left')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 沒有連續輸入；斷線的人沒選時揭曉會被放到隨機地板
  }

  getResult() {
    if (!this.finished && this.now < this.ctx.duration) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '097-on-off',
  thumbnail: '🔌',
  instructions: [
    '場上有紅藍綠黃 4 塊地板；每段輪一位開關手，其他人是挑戰者',
    '每輪挑戰者在手機選一塊站上去，開關手同時選一塊關掉；站在被關地板上的人掉下去，本段出局',
    `開關手讓越多人掉下去越高分；挑戰者每撐過一輪 +1，每段 ${ROUNDS_PER_SEGMENT} 輪，最後比總分`,
  ],
  controller: { type: 'multi-button', buttons: hiderButtons, columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new OnOff(ctx),
})
