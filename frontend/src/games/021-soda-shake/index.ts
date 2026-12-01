import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BURST, SAFE_HIGH, SAFE_LOW, SodaShakeLogic, zoneOf } from './logic'

interface Bubble {
  x: number // 0..1（瓶身內相對位置）
  y: number
  r: number
  v: number
}

const ZONE_COLOR = { low: '#7fd8ff', mid: '#ffd84d', safe: '#3ddc84', danger: '#ff8a3d', burst: '#ff4d4d' } as const

class SodaShake implements MiniGame {
  private logic!: SodaShakeLogic
  private c!: Canvas2D
  private now = 0
  private wobble = new Map<string, number>() // 最近一次搖晃的遊戲時間
  private bubbles = new Map<string, Bubble[]>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SodaShakeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
    this.ctx.players.forEach((p) => this.bubbles.set(p.id, []))
  }

  start() {
    this.ctx.sendToPlayers({ prompt: '搖晃汽水！看大螢幕的壓力計，快爆之前停手', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'shake') return
    const power = Number(input.inputData?.power ?? 0.6)
    const r = this.logic.shake(input.playerId, power, this.ctx.inputTime(input), this.now)
    if (!r) return
    this.wobble.set(input.playerId, this.now)
    const list = this.bubbles.get(input.playerId)!
    for (let i = 0; i < 3; i++) list.push({ x: this.ctx.random(), y: 1, r: 4 + this.ctx.random() * 8, v: 0.4 + this.ctx.random() * 0.8 })
    if (list.length > 60) list.splice(0, list.length - 60)
    if (r === 'burst') {
      this.ctx.audio.fail()
      this.lastSent.set(input.playerId, this.now)
      this.ctx.sendToPlayers({ prompt: '💥 爆開了！這回合 0 分', locked: true }, [input.playerId])
      return
    }
    const b = this.logic.bottles.get(input.playerId)!
    // 壓力刻意不送到手機，只在大螢幕顯示
    this.ctx.audio.beep(300 + b.pressure * 6, 0.04, 'sine', 0.03)
  }

  update(dt: number, now: number) {
    this.now = now
    this.logic.tick(dt, now)
    this.bubbles.forEach((list) => {
      list.forEach((b) => (b.y -= b.v * dt))
      for (let i = list.length - 1; i >= 0; i--) if (list[i].y < 0) list.splice(i, 1)
    })
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#ffb3d9', '#7a5cff')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🥤 搖到綠色安全高區就停手！超過 100 會爆開', 960, 100, 34, '#fff')
    const cells = draw.grid(this.ctx.players.length, 130, 1060)
    this.ctx.players.forEach((p, i) => this.drawBottle(cells[i], p))
  }

  private drawBottle(cell: ReturnType<typeof draw.grid>[number], p: GameContext['players'][number]) {
    const { g } = this.c
    const b = this.logic.bottles.get(p.id)!
    const zone = zoneOf(b)
    draw.roundRect(g, cell.x + 10, cell.y + 10, cell.w - 20, cell.h - 20, 28, 'rgba(255,255,255,0.18)', p.hex, 6)
    // 名字與頭像
    const nameSize = Math.min(34, cell.h * 0.07)
    draw.avatar(g, p, cell.x + 50, cell.y + 50, Math.min(30, cell.h * 0.06))
    draw.text(g, p.name, cell.x + 90, cell.y + 50, nameSize, '#fff', 'left')

    // 瓶子
    const bh = cell.h * 0.62
    const bw = Math.min(cell.w * 0.28, bh * 0.42)
    const bx = cell.cx - cell.w * 0.12
    const by = cell.y + cell.h * 0.2 + bh / 2
    const since = this.now - (this.wobble.get(p.id) ?? -9)
    const shakeAmp = b.burst ? 0 : since < 0.25 ? (1 - since / 0.25) * 10 : b.pressure > SAFE_HIGH ? 3 : 0
    const ox = Math.sin(this.now * 60) * shakeAmp
    const rot = Math.sin(this.now * 45) * shakeAmp * 0.008
    g.save()
    g.translate(bx + ox, by)
    g.rotate(rot)
    // 瓶頸與瓶蓋
    draw.roundRect(g, -bw * 0.18, -bh / 2 - bh * 0.12, bw * 0.36, bh * 0.16, 8, 'rgba(220,250,255,0.85)')
    if (!b.burst) draw.roundRect(g, -bw * 0.24, -bh / 2 - bh * 0.18, bw * 0.48, bh * 0.08, 6, '#ff4d6d')
    // 瓶身
    draw.roundRect(g, -bw / 2, -bh / 2, bw, bh, bw * 0.3, 'rgba(220,250,255,0.55)', '#fff', 4)
    // 汽水液面
    const fill = b.burst ? 0.25 : 0.7
    const liquidTop = bh / 2 - bh * fill
    g.save()
    g.beginPath()
    g.roundRect(-bw / 2 + 6, -bh / 2 + 6, bw - 12, bh - 12, bw * 0.26)
    g.clip()
    g.fillStyle = b.burst ? '#ffcf6b' : '#ff9f43'
    g.fillRect(-bw / 2, liquidTop, bw, bh)
    // 氣泡：壓力越高越多
    for (const bub of this.bubbles.get(p.id)!) {
      const yy = liquidTop + (bh / 2 - liquidTop) * bub.y
      g.beginPath()
      g.arc(-bw / 2 + 8 + (bw - 16) * bub.x, yy, bub.r, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255,255,255,0.7)'
      g.fill()
    }
    const fizz = Math.floor(b.pressure / 8)
    for (let k = 0; k < fizz; k++) {
      const fx = ((k * 37 + Math.floor(this.now * 7) * 13) % 100) / 100
      const fy = (k * 53 + this.now * 80 * (1 + (k % 3))) % (bh / 2 - liquidTop)
      g.beginPath()
      g.arc(-bw / 2 + 8 + (bw - 16) * fx, bh / 2 - 8 - fy, 3 + (k % 3), 0, Math.PI * 2)
      g.fillStyle = 'rgba(255,255,255,0.55)'
      g.fill()
    }
    g.restore()
    // 標籤
    draw.roundRect(g, -bw / 2, -bh * 0.05, bw, bh * 0.16, 0, p.hex)
    draw.text(g, 'SODA', 0, bh * 0.03, Math.max(14, bw * 0.2), '#fff')
    g.restore()

    if (b.burst) {
      // 噴發的泡沫
      const t = this.now - (b.burstAt ?? this.now)
      for (let k = 0; k < 18; k++) {
        const ang = -Math.PI / 2 + ((k / 17) - 0.5) * 1.6
        const dist = Math.min(1, t * 2.5) * bh * (0.25 + (k % 5) * 0.08)
        g.beginPath()
        g.arc(bx + Math.cos(ang) * dist, by - bh / 2 - bh * 0.12 + Math.sin(ang) * dist, 6 + (k % 4) * 3, 0, Math.PI * 2)
        g.fillStyle = 'rgba(255,255,255,0.85)'
        g.fill()
      }
      draw.text(g, '💥', bx, by - bh * 0.62, Math.min(80, cell.h * 0.18))
    }

    // 壓力計
    const gx = cell.cx + cell.w * 0.18
    const gw = Math.min(56, cell.w * 0.12)
    const gTop = cell.y + cell.h * 0.18
    const gH = cell.h * 0.62
    const max = 110
    const yOf = (v: number) => gTop + gH * (1 - Math.min(max, v) / max)
    draw.roundRect(g, gx - gw / 2, gTop, gw, gH, 12, 'rgba(0,0,0,0.35)', '#fff', 3)
    // 安全高區與爆炸線
    g.fillStyle = 'rgba(61,220,132,0.55)'
    g.fillRect(gx - gw / 2 + 3, yOf(SAFE_HIGH), gw - 6, yOf(SAFE_LOW) - yOf(SAFE_HIGH))
    g.fillStyle = 'rgba(255,77,77,0.6)'
    g.fillRect(gx - gw / 2 + 3, yOf(max), gw - 6, yOf(BURST) - yOf(max))
    const shown = b.burst ? max : b.pressure
    draw.roundRect(g, gx - gw / 4, yOf(shown), gw / 2, Math.max(4, gTop + gH - yOf(shown) - 3), 6, ZONE_COLOR[zone])
    const tick = Math.max(14, Math.min(22, cell.h * 0.045))
    draw.text(g, '100', gx + gw / 2 + 6, yOf(BURST), tick, '#fff', 'left')
    draw.text(g, `${SAFE_LOW}`, gx + gw / 2 + 6, yOf(SAFE_LOW), tick, '#bfffd8', 'left')
    draw.text(g, `${SAFE_HIGH}`, gx + gw / 2 + 6, yOf(SAFE_HIGH), tick, '#bfffd8', 'left')
    // 數值
    const label = b.burst ? '爆開！' : b.pressure.toFixed(1)
    draw.text(g, label, cell.cx, cell.y + cell.h - 42, Math.min(44, cell.h * 0.09), ZONE_COLOR[zone])
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 搖晃是離散輸入；斷線的人汽水會自然洩壓
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '021-soda-shake',
  thumbnail: '🥤',
  instructions: [
    '搖晃手機（或連打按鈕）幫汽水加壓，壓力會慢慢自己洩掉',
    `壓力只顯示在大螢幕：綠色安全高區是 ${SAFE_LOW}～${SAFE_HIGH}，超過 ${BURST} 會爆開變 0 分`,
    '時間到時的壓力就是分數，搖到高區就要停手！',
  ],
  controller: { type: 'shake', safetyNotice: true },
  scoring: { unit: '壓力' },
  create: (ctx) => new SodaShake(ctx),
})
