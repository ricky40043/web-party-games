import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { GREEN_HI, GREEN_LO, RADISHES, RadishPullLogic, type PullOutcome } from './logic'

const OUTCOME_TEXT: Record<PullOutcome, string> = {
  pulled: '🥕 拔起來了！',
  early: '太早放開，縮回去了',
  slip: '拉太猛，滑手了！',
  broken: '💥 繩子斷了！',
}

class RadishPull implements MiniGame {
  private logic!: RadishPullLogic
  private c!: Canvas2D
  private now = 0
  private flash = new Map<string, { text: string; at: number; good: boolean }>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RadishPullLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '按住拉繩，張力到綠區就放開！', locked: false, score: `0 / ${RADISHES} 根` })
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const at = this.ctx.inputTime(input)
    if (input.inputType === 'press') {
      this.logic.press(id, at, this.now)
      return
    }
    if (input.inputType !== 'release') return
    const r = this.logic.release(id, at, this.now)
    if (r) this.report(id, r.outcome, r.tension)
  }

  private report(id: string, outcome: PullOutcome, tension: number) {
    this.flash.set(id, { text: `${OUTCOME_TEXT[outcome]} ${Math.round(tension)}%`, at: this.now, good: outcome === 'pulled' })
    if (outcome === 'pulled') this.ctx.audio.success()
    else if (outcome === 'broken') this.ctx.audio.fail()
    else this.ctx.audio.whoosh()
    const n = this.logic.pulled(id)
    if (this.logic.done(id)) {
      this.ctx.sendToPlayers({ prompt: `完成！拔起 ${n} 根`, locked: true, score: `${n} / ${RADISHES} 根` }, [id])
    } else if (this.now - (this.lastSent.get(id) ?? -9) >= 0.3) {
      // 同一人最多每 300ms 更新一次手機（快速亂點時不洗訊息）
      this.lastSent.set(id, this.now)
      this.ctx.sendToPlayers({ prompt: OUTCOME_TEXT[outcome], score: `${n} / ${RADISHES} 根` }, [id])
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    const serverNow = this.ctx.now()
    this.ctx.players.forEach((p) => {
      const t = this.logic.checkOverhold(p.id, serverNow)
      if (t !== null) this.report(p.id, 'broken', t)
    })
    if (this.logic.isOver(now)) this.ctx.end()
    this.render(serverNow)
  }

  private render(serverNow: number) {
    const { g } = this.c
    draw.clear(g, '#9be7ff', '#8a5a2b')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🥕 拔蘿蔔', 40, 47, 40, '#1b3a00', 'left')
    const lanes = draw.lanes(this.ctx.players.length, 100, 1060)
    const fieldX = 300
    const barX = 1440
    const barW = 420
    this.ctx.players.forEach((p, i) => {
      const lane = lanes[i]
      const u = this.logic.pullers.get(p.id)!
      const size = Math.min(56, lane.h * 0.42)
      // 土壤
      draw.roundRect(g, 20, lane.top + 6, 1880, lane.h - 12, 18, i % 2 ? '#7a4e22' : '#8b5a2b')
      g.fillStyle = '#5fbf3a'
      g.fillRect(fieldX - 20, lane.top + 6, 1080, lane.h * 0.22)
      draw.avatar(g, p, 20 + size * 0.9, lane.y, size * 0.7)
      draw.text(g, p.name, 40 + size * 1.7, lane.y - size * 0.3, Math.min(32, lane.h * 0.26), '#fff', 'left')
      draw.text(g, `${this.logic.pulled(p.id)} 根`, 40 + size * 1.7, lane.y + size * 0.45, Math.min(28, lane.h * 0.22), '#ffe27a', 'left')
      // 5 根蘿蔔
      const gap = 1040 / RADISHES
      const holding = u.pressAt !== null
      const held = holding ? serverNow - u.pressAt! : 0
      const tension = holding ? this.logic.tension(p.id, held) : 0
      for (let k = 0; k < RADISHES; k++) {
        const x = fieldX + gap * k + gap / 2
        const groundY = lane.top + 6 + lane.h * 0.22
        if (k < u.results.length) {
          // 已處理：拔起放旁邊、斷掉打叉
          if (u.results[k] === 'pulled') draw.text(g, '🥕', x, lane.y, size * 1.1)
          else draw.text(g, '❌', x, lane.y, size * 0.9)
          continue
        }
        const lift = k === u.index && holding ? Math.min(1, tension / 100) * lane.h * 0.18 : 0
        const shake = k === u.index && holding ? Math.sin(this.now * 50) * Math.min(6, tension / 15) : 0
        // 葉子露出地面，蘿蔔埋在土裡
        draw.text(g, '🌿', x + shake, groundY - size * 0.4 - lift, size * 0.9)
        g.fillStyle = '#ff8a2a'
        g.beginPath()
        g.ellipse(x + shake, groundY + size * 0.35 - lift, size * 0.28, size * 0.45, 0, 0, Math.PI * 2)
        g.fill()
        if (k === u.index) {
          g.strokeStyle = p.hex
          g.lineWidth = 5
          g.strokeRect(x - gap / 2 + 8, lane.top + 10, gap - 16, lane.h - 20)
        }
      }
      // 張力條
      const by = lane.y - Math.min(22, lane.h * 0.18)
      const bh = Math.min(44, lane.h * 0.36)
      draw.roundRect(g, barX, by, barW, bh, 10, 'rgba(0,0,0,0.35)')
      g.fillStyle = 'rgba(61,220,132,0.55)'
      g.fillRect(barX + (barW * GREEN_LO) / 100, by, (barW * (GREEN_HI - GREEN_LO)) / 100, bh)
      if (holding) {
        const ratio = Math.min(1, tension / 100)
        const col = tension > GREEN_HI ? '#ff4d4d' : tension >= GREEN_LO ? '#3ddc84' : '#ffc12e'
        draw.roundRect(g, barX + 3, by + 3, Math.max(8, (barW - 6) * ratio), bh - 6, 8, col)
      }
      g.strokeStyle = '#fff'
      g.lineWidth = 3
      g.strokeRect(barX, by, barW, bh)
      draw.text(g, '張力', barX - 14, lane.y, Math.min(26, lane.h * 0.2), '#fff', 'right')
      // 回饋
      const f = this.flash.get(p.id)
      if (f && this.now - f.at < 1.2) {
        draw.text(g, f.text, barX + barW / 2, by + bh + Math.min(22, lane.h * 0.16), Math.min(24, lane.h * 0.18), f.good ? '#c6ffd9' : '#ffd0d0')
      } else if (this.logic.done(p.id)) {
        draw.text(g, '✅ 完成', barX + barW / 2, by + bh + Math.min(22, lane.h * 0.16), Math.min(24, lane.h * 0.18), '#fff')
      }
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected(playerId: string) {
    this.logic.cancel(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '031-radish-pull',
  thumbnail: '🥕',
  instructions: [
    '按住按鈕拉繩子，張力條會上升（每根速度不同）',
    `張力在綠區（${GREEN_LO}～${GREEN_HI}%）時放開就拔起來；太早放開要重拉，超過 100% 繩子會斷`,
    `每人 ${RADISHES} 根，拔起最多的人獲勝；同數量比誰最接近綠區中心`,
  ],
  controller: { type: 'hold-release', label: '按住拉' },
  scoring: { unit: '分' },
  create: (ctx) => new RadishPull(ctx),
})
