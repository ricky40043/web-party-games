import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { FireworkLogic, heightAt, makeShots, SHOTS } from './logic'

const GROUND_Y = 960
const SKY_TOP = 170
const BURST_SEC = 1.5

class Firework implements MiniGame {
  private logic!: FireworkLogic
  private c!: Canvas2D
  private now = 0
  private zeroMs = 0
  private launched = -1
  private stars: { x: number; y: number; r: number }[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    const shots = makeShots(this.ctx.random)
    this.logic = new FireworkLogic(
      this.ctx.players.map((p) => p.id),
      shots,
      this.ctx.duration,
    )
    this.stars = Array.from({ length: 90 }, () => ({
      x: this.ctx.random() * 1920,
      y: 90 + this.ctx.random() * 700,
      r: 1 + this.ctx.random() * 2.5,
    }))
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.zeroMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.sendToPlayers({ prompt: '煙火升到最高點的瞬間按下引爆！', locked: false, score: '0 分' })
  }

  private gameTimeOf(input: PlayerInput) {
    return (this.ctx.inputTime(input) - this.zeroMs) / 1000
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const id = input.playerId
    const res = this.logic.press(id, this.gameTimeOf(input), this.now)
    if (!res) return
    if (res.hit.points >= 80) this.ctx.audio.success()
    else this.ctx.audio.hit()
    // 每人每發最多一次（每發至少 2 秒）
    this.ctx.sendToPlayers(
      { score: `第 ${res.shot + 1} 發 +${res.hit.points}（共 ${this.logic.total(id)} 分）` },
      [id],
    )
  }

  update(_dt: number, now: number) {
    this.now = now
    this.zeroMs = this.ctx.now() - now * 1000
    const next = this.launched + 1
    if (next < SHOTS && now >= this.logic.shots[next].launch) {
      this.launched = next
      this.ctx.audio.whoosh()
      this.ctx.sendToPlayers({ prompt: `🎆 第 ${next + 1} / ${SHOTS} 發升空！最高點按下` })
    }
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#0b1a4a', '#3a1f6b')
    this.stars.forEach((s, i) => {
      g.globalAlpha = 0.5 + 0.5 * Math.sin(this.now * 2 + i)
      g.fillStyle = '#fff'
      g.beginPath()
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      g.fill()
    })
    g.globalAlpha = 1
    // 城市剪影與地面
    g.fillStyle = '#1a1035'
    for (let x = 0; x < 1920; x += 90) {
      const h = 40 + ((x * 37) % 110)
      g.fillRect(x, GROUND_Y - h, 80, h)
    }
    g.fillStyle = '#2b5a3a'
    g.fillRect(0, GROUND_Y, 1920, 1080 - GROUND_Y)

    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '煙火時機', 40, 47, 40, '#fff', 'left')
    const cur = this.logic.shotAt(this.now)
    const label = cur >= 0 ? `第 ${cur + 1} / ${SHOTS} 發` : this.launched + 1 >= SHOTS ? '表演結束' : `下一發：第 ${this.launched + 2} 發`
    draw.text(g, label, 1880, 47, 36, '#ffd84d', 'right')

    const n = this.ctx.players.length
    const colW = 1840 / n
    const usable = GROUND_Y - SKY_TOP
    this.ctx.players.forEach((p, i) => {
      const cx = 40 + colW * (i + 0.5)
      const row = this.logic.hits.get(p.id)!
      // 分隔線
      if (i > 0) {
        g.strokeStyle = 'rgba(255,255,255,0.08)'
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(40 + colW * i, SKY_TOP - 40)
        g.lineTo(40 + colW * i, GROUND_Y)
        g.stroke()
      }
      // 發射台
      draw.roundRect(g, cx - 26, GROUND_Y - 24, 52, 30, 8, '#6b4a2a')

      this.logic.shots.forEach((s, k) => {
        const hit = row[k]
        if (hit) {
          const age = this.now - hit.t
          if (age >= 0 && age < BURST_SEC) this.drawBurst(cx, GROUND_Y - heightAt(s, hit.t) * usable, age, p.hex, hit.points, colW)
          return
        }
        if (this.now < s.launch || this.now > s.end) return
        // 還在飛的火箭
        const y = GROUND_Y - heightAt(s, this.now) * usable
        const rising = this.now < s.apex
        g.strokeStyle = 'rgba(255,200,120,0.6)'
        g.lineWidth = 4
        g.beginPath()
        g.moveTo(cx, y + 18)
        g.lineTo(cx, Math.min(GROUND_Y, y + (rising ? 90 : 30)))
        g.stroke()
        draw.roundRect(g, cx - 9, y - 22, 18, 40, 6, p.hex, '#fff', 3)
        g.beginPath()
        g.moveTo(cx - 9, y - 20)
        g.lineTo(cx, y - 36)
        g.lineTo(cx + 9, y - 20)
        g.fillStyle = '#fff'
        g.fill()
      })

      // 名牌與總分
      draw.avatar(g, p, cx, GROUND_Y + 44, Math.min(32, colW * 0.18))
      const name = p.name.length > 6 && colW < 260 ? p.name.slice(0, 6) + '…' : p.name
      draw.text(g, `${name}  ${this.logic.total(p.id)}`, cx, SKY_TOP - 50, Math.min(32, colW / 8), '#fff')
      // 每發的成績小點
      for (let k = 0; k < SHOTS; k++) {
        const h = row[k]
        const done = h || this.now > this.logic.shots[k].end
        const x = cx + (k - 2) * Math.min(34, colW / 6)
        g.beginPath()
        g.arc(x, SKY_TOP - 14, 10, 0, Math.PI * 2)
        g.fillStyle = h ? (h.points >= 80 ? '#ffd84d' : h.points > 0 ? '#7ad7ff' : '#888') : done ? '#444' : 'rgba(255,255,255,0.2)'
        g.fill()
      }
    })
  }

  private drawBurst(x: number, y: number, age: number, color: string, points: number, colW: number) {
    const { g } = this.c
    const t = age / BURST_SEC
    const radius = (40 + points * 1.6) * Math.min(1, colW / 260 + 0.3) * Math.min(1, age / 0.35)
    const count = 14 + Math.round(points / 6)
    g.globalAlpha = Math.max(0, 1 - t)
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2
      const px = x + Math.cos(a) * radius
      const py = y + Math.sin(a) * radius + 60 * t * t
      g.strokeStyle = k % 2 ? color : '#fff6c8'
      g.lineWidth = 4
      g.beginPath()
      g.moveTo(x + Math.cos(a) * radius * 0.55, y + Math.sin(a) * radius * 0.55 + 40 * t * t)
      g.lineTo(px, py)
      g.stroke()
      g.beginPath()
      g.arc(px, py, 5, 0, Math.PI * 2)
      g.fillStyle = color
      g.fill()
    }
    draw.text(g, `+${points}`, x, y - radius - 24 - age * 30, 40, points >= 80 ? '#ffd84d' : '#fff', 'center', 900)
    g.globalAlpha = 1
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態；斷線期間沒按的發數就是 0 分
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '030-firework',
  thumbnail: '🎆',
  instructions: [
    `共 ${SHOTS} 發煙火，每發高度和速度都不同`,
    '煙火升到最高點的瞬間按下引爆，每發只能按一次',
    '越接近最高點分數越高（滿分 100，差 0.5 秒以上 0 分），比 5 發總分',
  ],
  controller: { type: 'single-button', label: '引爆！' },
  scoring: { unit: '分' },
  create: (ctx) => new Firework(ctx),
})
