import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { makeRocks, SnowballLogic } from './logic'

const PX_PER_UNIT = 2.4 // 雪道上每單位距離的像素
const LANE_LEFT = 220
const LANE_RIGHT = 1890
const BALL_SCREEN_X = 560 // 鏡頭跟隨時雪球固定在這個位置

class SnowballRoll implements MiniGame {
  private logic!: SnowballLogic
  private c!: Canvas2D
  private now = 0
  private smashFx = new Map<string, number>()
  private crushFx = new Map<string, number>()
  private shown = new Map<string, number>() // 畫面上的平滑距離
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SnowballLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeRocks(this.ctx.random),
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '搖！大石頭前輕輕搖先養大', locked: false, score: '直徑 20.0 cm' })
  }

  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'shake') return
    const d = input.inputData ?? {}
    const res = this.logic.shake(input.playerId, Number(d.power), d.fallback === true, this.inputGameTime(input), this.ctx.gameTime())
    if (!res.ok) return
    if (res.smashed.length) {
      this.smashFx.set(input.playerId, this.now)
      this.ctx.audio.fail()
    } else if (res.crushed.length) {
      this.crushFx.set(input.playerId, this.now)
      this.ctx.audio.hit()
    }
    this.dirty.add(input.playerId)
  }

  update(dt: number, now: number) {
    this.now = now
    this.dirty.forEach((id) => {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      this.ctx.sendToPlayers({ score: `直徑 ${this.logic.diameter(id).toFixed(1)} cm` }, [id])
    })
    this.logic.players.forEach((p, id) => {
      const cur = this.shown.get(id) ?? 0
      this.shown.set(id, cur + (p.x - cur) * Math.min(1, dt * 10))
    })
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#bfe6ff', '#eef8ff')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const lanes = draw.lanes(this.ctx.players.length, 90, 1060)
    this.ctx.players.forEach((pl, i) => {
      const lane = lanes[i]
      const p = this.logic.players.get(pl.id)!
      const sx = this.shown.get(pl.id) ?? 0
      const ground = lane.top + lane.h - 10
      // 雪道
      draw.roundRect(g, LANE_LEFT - 20, lane.top + 4, LANE_RIGHT - LANE_LEFT + 20, lane.h - 8, 16, i % 2 ? '#ffffff' : '#f2f9ff', pl.hex, 3)
      const cam = Math.max(0, sx * PX_PER_UNIT - (BALL_SCREEN_X - LANE_LEFT))
      g.save()
      g.beginPath()
      g.rect(LANE_LEFT - 20, lane.top + 4, LANE_RIGHT - LANE_LEFT + 20, lane.h - 8)
      g.clip()
      // 距離刻度
      for (let m = Math.floor(cam / PX_PER_UNIT / 50) * 50; m * PX_PER_UNIT - cam < LANE_RIGHT; m += 50) {
        const x = LANE_LEFT + m * PX_PER_UNIT - cam
        g.fillStyle = 'rgba(120,170,210,0.35)'
        g.fillRect(x, ground - 4, 3, 8)
        if (m % 200 === 0 && lane.h > 80) draw.text(g, `${m}`, x, ground - 16, 16, 'rgba(70,120,170,0.6)', 'center', 600)
      }
      // 石頭
      const maxR = lane.h * 0.42
      const scaleR = (cm: number) => Math.max(5, Math.min(maxR, cm * Math.min(2.2, lane.h / 60)))
      for (let k = Math.max(0, p.nextRock - 3); k < this.logic.rocks.length; k++) {
        const rock = this.logic.rocks[k]
        const x = LANE_LEFT + rock.x * PX_PER_UNIT - cam
        if (x > LANE_RIGHT + 60) break
        if (x < LANE_LEFT - 60) continue
        const rr = scaleR(this.logic.rockSize(pl.id, k)) * 0.85
        const passed = k < p.nextRock
        g.globalAlpha = passed ? 0.35 : 1
        g.beginPath()
        g.ellipse(x, ground - rr * 0.8, rr * 1.1, rr * 0.85, 0, 0, Math.PI * 2)
        g.fillStyle = '#7d8590'
        g.fill()
        g.fillStyle = '#9aa3ad'
        g.beginPath()
        g.ellipse(x - rr * 0.3, ground - rr * 1.1, rr * 0.4, rr * 0.25, -0.3, 0, Math.PI * 2)
        g.fill()
        g.globalAlpha = 1
      }
      // 雪球
      const br = scaleR(p.r)
      const bx = LANE_LEFT + sx * PX_PER_UNIT - cam
      const by = ground - br
      const smashAge = this.now - (this.smashFx.get(pl.id) ?? -9)
      const wobble = smashAge < 0.4 ? Math.sin(smashAge * 60) * 6 : 0
      g.beginPath()
      g.arc(bx + wobble, by, br, 0, Math.PI * 2)
      g.fillStyle = '#ffffff'
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = pl.hex
      g.stroke()
      // 滾動花紋
      const ang = (sx * PX_PER_UNIT) / Math.max(5, br)
      g.fillStyle = 'rgba(150,190,230,0.6)'
      for (let k = 0; k < 3; k++) {
        const a = ang + (k * Math.PI * 2) / 3
        g.beginPath()
        g.arc(bx + wobble + Math.cos(a) * br * 0.55, by + Math.sin(a) * br * 0.55, Math.max(2, br * 0.12), 0, Math.PI * 2)
        g.fill()
      }
      if (smashAge < 0.6) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2
          const d = smashAge * 220
          g.globalAlpha = 1 - smashAge / 0.6
          g.beginPath()
          g.arc(bx + Math.cos(a) * d, by + Math.sin(a) * d * 0.6, 6, 0, Math.PI * 2)
          g.fillStyle = '#e6f3ff'
          g.fill()
        }
        g.globalAlpha = 1
        draw.text(g, '碎掉一半！', bx, lane.top + 24, Math.min(30, lane.h * 0.25), '#ff4d4d')
      }
      if (this.now - (this.crushFx.get(pl.id) ?? -9) < 0.5) draw.text(g, '壓過去！', bx, lane.top + 24, Math.min(30, lane.h * 0.25), '#2a9d5c')
      g.restore()
      // 名字與大小
      const fs = Math.min(30, lane.h * 0.26)
      draw.avatar(g, pl, 52, lane.y, Math.min(34, lane.h * 0.3))
      draw.text(g, pl.name, 96, lane.y - fs * 0.55, fs * 0.8, '#244a6b', 'left')
      draw.text(g, `⌀ ${this.logic.diameter(pl.id).toFixed(1)}cm`, 96, lane.y + fs * 0.6, fs * 0.8, '#1f6fb2', 'left')
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 搖晃是一下一下的離散輸入，斷線的人雪球就停在原地
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '022-snowball-roll',
  thumbnail: '⛄',
  instructions: [
    '搖晃手機讓雪球往前滾，每滾一下就長大一點',
    '搖越用力滾越遠，但長大的速度一樣——看到大石頭先輕輕搖養大',
    '比石頭大就壓過去沾更多雪，比石頭小會碎掉一半；時間到，雪球最大的人獲勝',
  ],
  controller: { type: 'shake' },
  scoring: { unit: 'cm' },
  create: (ctx) => new SnowballRoll(ctx),
})
