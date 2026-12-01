import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { AIR, JumpRopeLogic } from './logic'

const HAND_Y = 600
const FEET_Y = 880
const LEFT_X = 210
const RIGHT_X = 1710

class JumpRope implements MiniGame {
  private logic!: JumpRopeLogic
  private c!: Canvas2D
  private now = 0
  private zeroMs = 0
  private lastBeatIdx = 0
  private halfCued = -1
  private trippedAt = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new JumpRopeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.zeroMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.sendToPlayers({ prompt: '繩子甩到腳下時按「跳」！太早太晚都會絆倒', locked: false, score: '跳過 0 下' })
  }

  private gameTimeOf(input: PlayerInput) {
    return (this.ctx.inputTime(input) - this.zeroMs) / 1000
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    this.logic.press(input.playerId, this.gameTimeOf(input), this.now)
  }

  update(_dt: number, now: number) {
    this.now = now
    this.zeroMs = this.ctx.now() - now * 1000
    const over = this.logic.isOver(now)
    if (!over) {
      // 節拍提示音：繩子過頭頂「預備」、甩到腳下「啪」
      const { index, phase } = this.logic.ropePhase(now)
      if (index > this.lastBeatIdx) {
        this.lastBeatIdx = index
        this.ctx.audio.beep(330, 0.07, 'square', 0.09)
      }
      if (phase >= 0.5 && this.halfCued !== index) {
        this.halfCued = index
        this.ctx.audio.beep(880, 0.04, 'sine', 0.05)
      }
    }
    const resolvedBefore = this.logic.resolved
    const outs = this.logic.update(now)
    outs.forEach((id) => {
      this.trippedAt.set(id, now)
      const j = this.logic.jumpers.get(id)!
      this.ctx.sendToPlayers({ prompt: `😵 被絆倒了！跳過 ${j.cleared} 下`, locked: true, score: `跳過 ${j.cleared} 下` }, [id])
    })
    if (outs.length) this.ctx.audio.fail()
    if (this.logic.resolved > resolvedBefore) {
      // 每拍最多一次（≥0.6 秒），更新存活者的個人次數
      this.logic.alive().forEach((id) => {
        this.ctx.sendToPlayers({ score: `跳過 ${this.logic.jumpers.get(id)!.cleared} 下` }, [id])
      })
    }
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#7fd8ff', '#c9f2ff')
    // 草地與操場線
    g.fillStyle = '#5cc26a'
    g.fillRect(0, 760, 1920, 320)
    g.fillStyle = 'rgba(255,255,255,0.5)'
    g.fillRect(0, 960, 1920, 8)
    // 太陽
    g.beginPath()
    g.arc(1740, 170, 70, 0, Math.PI * 2)
    g.fillStyle = '#ffd84d'
    g.fill()
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '跳繩大賽', 40, 47, 40, '#1d3a6b', 'left')

    const over = this.logic.isOver(this.now)
    const { phase } = this.logic.ropePhase(this.now)
    const c = Math.cos(phase * Math.PI * 2)
    const back = Math.sin(phase * Math.PI * 2) > 0

    // 甩繩的兩個人（甩繩角色手部隨繩子轉）
    this.drawTurner(LEFT_X - 70, phase, false)
    this.drawTurner(RIGHT_X + 70, phase, true)

    if (back && !over) this.drawRope(c, true)

    const n = this.ctx.players.length
    const span = RIGHT_X - LEFT_X - 220
    const gap = span / Math.max(1, n)
    const r = Math.min(56, gap * 0.32)
    this.ctx.players.forEach((p, i) => {
      const x = LEFT_X + 110 + gap * (i + 0.5)
      const j = this.logic.jumpers.get(p.id)!
      const out = j.outAt !== null
      let lift = 0
      if (!out) {
        const air = this.now - j.lastJump
        if (air >= 0 && air < AIR) lift = Math.sin((air / AIR) * Math.PI) * 120
      }
      // 影子
      g.fillStyle = 'rgba(0,0,0,0.18)'
      g.beginPath()
      g.ellipse(x, FEET_Y + 6, r * (1 - lift / 300), 10, 0, 0, Math.PI * 2)
      g.fill()
      g.save()
      if (out) {
        g.globalAlpha = 0.55
        g.translate(x, FEET_Y - r)
        g.rotate(Math.PI / 2.4)
        g.translate(-x, -(FEET_Y - r))
      }
      // 腿
      g.strokeStyle = '#333'
      g.lineWidth = 8
      g.lineCap = 'round'
      const footY = FEET_Y - lift
      g.beginPath()
      g.moveTo(x - r * 0.3, footY - r * 0.9)
      g.lineTo(x - r * 0.35, footY)
      g.moveTo(x + r * 0.3, footY - r * 0.9)
      g.lineTo(x + r * 0.35, footY)
      g.stroke()
      draw.avatar(g, p, x, footY - r * 0.9 - r, r)
      g.restore()
      if (out) draw.text(g, '💫', x, FEET_Y - r * 3, r, '#000')
      draw.text(g, p.name, x, FEET_Y + 40, Math.min(30, gap * 0.16), out ? 'rgba(30,50,90,0.5)' : '#1d3a6b')
      draw.text(g, `${j.cleared}`, x, FEET_Y + 82, 34, out ? 'rgba(30,50,90,0.5)' : '#e2366e', 'center', 900)
    })

    if (!back && !over) this.drawRope(c, false)

    // 中央資訊
    const alive = this.logic.alive().length
    draw.roundRect(g, 660, 110, 600, 90, 45, 'rgba(255,255,255,0.75)')
    draw.text(g, `已甩 ${this.logic.resolved} 圈・還有 ${alive} 人`, 960, 155, 40, '#1d3a6b')
    if (!over && phase > 0.82) {
      g.globalAlpha = (phase - 0.82) / 0.18
      draw.text(g, '跳！', 960, 300, 110, '#ff4d8d', 'center', 900)
      g.globalAlpha = 1
    }
    if (over) {
      const winners = this.logic.alive()
      const msg =
        winners.length === 1 ? `🏆 ${this.ctx.player(winners[0])?.name ?? ''} 撐到最後！` : winners.length ? '⏰ 時間到！' : '全員絆倒！'
      draw.text(g, msg, 960, 300, 80, '#ff8a00', 'center', 900)
    }
  }

  private drawRope(c: number, behind: boolean) {
    const { g } = this.c
    const midY = HAND_Y + c * (FEET_Y + 14 - HAND_Y)
    const ctrlY = 2 * midY - HAND_Y
    g.strokeStyle = behind ? 'rgba(200,40,90,0.45)' : '#e02a6e'
    g.lineWidth = behind ? 8 : 12
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(LEFT_X, HAND_Y)
    g.quadraticCurveTo(960, ctrlY, RIGHT_X, HAND_Y)
    g.stroke()
  }

  private drawTurner(x: number, phase: number, flip: boolean) {
    const { g } = this.c
    const a = phase * Math.PI * 2
    const handX = (flip ? RIGHT_X : LEFT_X) + Math.sin(a) * 18 * (flip ? -1 : 1)
    const handY = HAND_Y + Math.cos(a) * 18
    g.strokeStyle = '#333'
    g.lineWidth = 10
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(x, FEET_Y)
    g.lineTo(x, HAND_Y - 30)
    g.moveTo(x, HAND_Y - 20)
    g.lineTo(handX, handY)
    g.stroke()
    g.beginPath()
    g.arc(x, HAND_Y - 80, 46, 0, Math.PI * 2)
    g.fillStyle = '#ffe0b3'
    g.fill()
    g.strokeStyle = '#fff'
    g.lineWidth = 5
    g.stroke()
    draw.text(g, '😄', x, HAND_Y - 78, 54)
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態；斷線的人不跳就會在下一拍被絆倒
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '026-jump-rope',
  thumbnail: '🪢',
  instructions: [
    '大家一起跳同一條大繩，繩子甩到腳下的瞬間按「跳」',
    '太早跳會先落地、太晚跳或沒跳都會被絆倒出局；繩子會越甩越快',
    '最後留下的人獲勝，比誰跳過的次數最多',
  ],
  controller: { type: 'single-button', label: '跳！' },
  scoring: { unit: '下' },
  create: (ctx) => new JumpRope(ctx),
})
