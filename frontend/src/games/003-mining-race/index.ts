import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { generateVein, MiningLogic, ORES, type Side } from './logic'

const SURFACE = 210 // 地表 y
const BOTTOM = 1060
const CELL = 46 // 每一格礦坑的高度
const CAM_OFFSET = 470 // 角色在畫面中的大約位置（距地表）
const SIDE_LABEL: Record<Side, string> = { L: '⛏ 左', R: '右 ⛏' }

interface Popup {
  id: string
  value: number
  t: number
}

class MiningRace implements MiniGame {
  private logic!: MiningLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private ended = false
  private lastHit = new Map<string, number>()
  private cam = new Map<string, number>()
  private popups: Popup[] = []
  // 手機提示：每人最多 300ms 一次；有變化但還沒送的放在 dirty，於 update 補送
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    const vein = generateVein(this.ctx.random)
    this.logic = new MiningLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      vein,
    )
    this.ctx.players.forEach((p) => this.cam.set(p.id, 0))
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '左右交替敲！先按哪邊都可以', score: '💰 0 元・深度 0', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'press') return
    const side = String(input.inputData?.id ?? '')
    const v = this.logic.hit(input.playerId, side, this.ctx.inputTime(input), this.now)
    if (v === null) return
    this.lastHit.set(input.playerId, this.now)
    if (v > 0) {
      this.popups.push({ id: input.playerId, value: v, t: this.now })
      if (v >= 100) this.ctx.audio.success()
      else this.ctx.audio.beep(500 + v * 8, 0.08, 'triangle', 0.25)
    } else {
      this.ctx.audio.beep(140, 0.04, 'square', 0.12)
    }
    this.dirty.add(input.playerId)
    this.flush(input.playerId)
  }

  private flush(id: string) {
    const last = this.lastSent.get(id) ?? -1
    if (this.now - last < 0.3) return
    const m = this.logic.miners.get(id)
    if (!m) return
    this.lastSent.set(id, this.now)
    this.dirty.delete(id)
    const next = this.logic.nextSide(id)
    this.ctx.sendToPlayers(
      {
        prompt: next ? `下一下按「${SIDE_LABEL[next]}」` : '左右交替敲！',
        score: `💰 ${m.value} 元・深度 ${m.depth}`,
      },
      [id],
    )
  }

  update(dt: number, now: number) {
    this.now = now
    for (const id of [...this.dirty]) this.flush(id)
    // 鏡頭平滑跟隨
    this.ctx.players.forEach((p) => {
      const m = this.logic.miners.get(p.id)!
      const target = Math.max(0, m.depth * CELL - CAM_OFFSET)
      const cur = this.cam.get(p.id) ?? 0
      this.cam.set(p.id, cur + (target - cur) * Math.min(1, dt * 10))
    })
    this.popups = this.popups.filter((p) => now - p.t < 0.9)
    if (this.logic.isOver(now) && !this.ended) {
      this.ended = true
      this.ctx.sendToPlayers({ prompt: '⏰ 時間到！', locked: true })
      this.ctx.end()
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    // 天空
    draw.clear(g, '#6fd3ff', '#bdeeff')
    // 遠山
    g.fillStyle = '#9bd88a'
    g.beginPath()
    g.moveTo(0, SURFACE)
    for (let x = 0; x <= 1920; x += 120) g.lineTo(x, SURFACE - 40 - Math.abs(Math.sin(x / 300)) * 50)
    g.lineTo(1920, SURFACE)
    g.fill()
    // 地底底色
    const grad = g.createLinearGradient(0, SURFACE, 0, BOTTOM)
    grad.addColorStop(0, '#a8703f')
    grad.addColorStop(1, '#4a2c1a')
    g.fillStyle = grad
    g.fillRect(0, SURFACE, 1920, 1080 - SURFACE)
    // 草皮
    g.fillStyle = '#3ddc84'
    g.fillRect(0, SURFACE - 12, 1920, 16)

    const n = this.ctx.players.length
    const left = 30
    const colW = (1920 - left * 2) / n
    this.ctx.players.forEach((p, i) => this.drawShaft(p.id, left + i * colW, colW))

    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
  }

  private drawShaft(id: string, x0: number, colW: number) {
    const { g } = this.c
    const p = this.ctx.player(id)!
    const m = this.logic.miners.get(id)!
    const cam = this.cam.get(id) ?? 0
    const cx = x0 + colW / 2
    const shaftW = Math.min(170, colW * 0.62)
    const sx = cx - shaftW / 2

    // 名字與分數（地表上方）
    const nameSize = Math.min(32, colW / 7)
    draw.roundRect(g, x0 + 6, 82, colW - 12, 74, 18, 'rgba(255,255,255,0.8)', p.hex, 4)
    draw.text(g, p.name, cx, 104, nameSize, '#2a1d5c')
    draw.text(g, `💰 ${m.value}`, cx, 136, Math.min(30, colW / 7), '#b07800')

    // 地底區域裁切，讓每條礦坑各自捲動
    g.save()
    g.beginPath()
    g.rect(x0, SURFACE + 4, colW, BOTTOM - SURFACE)
    g.clip()

    // 岩層條紋（跟著鏡頭捲動）
    const stripe = 140
    const first = Math.floor(cam / stripe)
    for (let k = first; k < first + 10; k++) {
      const y = SURFACE + k * stripe - cam
      g.fillStyle = k % 2 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)'
      g.fillRect(x0, y, colW, stripe)
    }
    // 欄位分隔
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.fillRect(x0, SURFACE, 3, BOTTOM - SURFACE)

    // 礦坑格子
    const vein = this.logic.vein
    const startK = Math.max(0, Math.floor(cam / CELL) - 1)
    const endK = Math.min(vein.length, startK + Math.ceil((BOTTOM - SURFACE) / CELL) + 3)
    for (let k = startK; k < endK; k++) {
      const y = SURFACE + k * CELL - cam
      if (k < m.depth) {
        // 已挖開：隧道
        g.fillStyle = '#2b1a10'
        g.fillRect(sx, y, shaftW, CELL + 1)
        g.fillStyle = 'rgba(255,200,120,0.08)'
        g.fillRect(sx + 4, y, 6, CELL + 1)
      } else {
        const v = vein[k]
        draw.roundRect(g, sx + 2, y + 2, shaftW - 4, CELL - 4, 8, k % 2 ? '#94603a' : '#8a5a32')
        if (v > 0) this.drawOre(cx, y + CELL / 2, Math.min(CELL * 0.42, shaftW * 0.25), v)
      }
    }
    // 深度刻度
    for (let d = Math.ceil(startK / 10) * 10; d < endK; d += 10) {
      if (d === 0) continue
      const y = SURFACE + d * CELL - cam
      g.fillStyle = 'rgba(255,255,255,0.5)'
      g.fillRect(sx - 14, y - 1, 10, 3)
      if (colW > 200) draw.text(g, `${d}`, sx - 20, y, 20, 'rgba(255,255,255,0.7)', 'right', 700)
    }

    // 角色：在最下面那一格挖開的格子裡，挖的瞬間往下敲
    const since = this.now - (this.lastHit.get(id) ?? -9)
    const knock = since < 0.1 ? Math.sin((since / 0.1) * Math.PI) * 8 : 0
    const ay = m.depth === 0 ? SURFACE - 30 : SURFACE + m.depth * CELL - cam - CELL / 2
    const r = Math.min(30, colW * 0.14)
    draw.avatar(g, p, cx, ay - 6 + knock, r)
    // 鎬子：依上一次的邊左右擺
    const pickSide = m.lastSide === 'R' ? 1 : -1
    g.save()
    g.translate(cx + pickSide * r * 1.1, ay + knock)
    g.rotate(pickSide * (since < 0.1 ? 0.9 : 0.3))
    g.font = `${Math.round(r * 1.1)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('⛏', 0, 0)
    g.restore()
    // 碎石
    if (since < 0.18) {
      for (let j = 0; j < 5; j++) {
        const a = j * 1.3 + m.depth
        const dist = (since / 0.18) * 40
        g.fillStyle = '#c99a6b'
        g.fillRect(cx + Math.cos(a) * dist, ay + CELL * 0.4 - Math.abs(Math.sin(a)) * dist, 6, 6)
      }
    }

    // +N 跳字
    for (const pop of this.popups) {
      if (pop.id !== id) continue
      const age = this.now - pop.t
      const ore = ORES[pop.value]
      g.globalAlpha = Math.max(0, 1 - age / 0.9)
      draw.text(g, `+${pop.value}`, cx + shaftW * 0.35, ay - 30 - age * 90, Math.min(46, colW / 4), ore.color)
      g.globalAlpha = 1
    }
    g.restore()

    // 深度（下方）
    draw.roundRect(g, cx - 70, BOTTOM - 46, 140, 40, 14, 'rgba(0,0,0,0.45)')
    draw.text(g, `深度 ${m.depth}`, cx, BOTTOM - 26, 24, '#fff', 'center', 700)
  }

  /** 礦石：一顆多邊形寶石，顏色依價值 */
  private drawOre(x: number, y: number, s: number, v: number) {
    const { g } = this.c
    const ore = ORES[v]
    g.save()
    g.translate(x, y)
    if (v >= 50) {
      g.shadowColor = ore.glow
      g.shadowBlur = 14
    }
    g.beginPath()
    if (v === 100) {
      // 鑽石：菱形
      g.moveTo(0, -s)
      g.lineTo(s * 0.9, -s * 0.2)
      g.lineTo(0, s)
      g.lineTo(-s * 0.9, -s * 0.2)
    } else {
      // 其他：不規則礦塊
      g.moveTo(-s, -s * 0.3)
      g.lineTo(-s * 0.4, -s * 0.85)
      g.lineTo(s * 0.5, -s * 0.7)
      g.lineTo(s, s * 0.1)
      g.lineTo(s * 0.4, s * 0.8)
      g.lineTo(-s * 0.6, s * 0.7)
    }
    g.closePath()
    g.fillStyle = ore.color
    g.fill()
    g.shadowBlur = 0
    g.lineWidth = 3
    g.strokeStyle = 'rgba(0,0,0,0.35)'
    g.stroke()
    // 亮點
    g.fillStyle = 'rgba(255,255,255,0.75)'
    g.beginPath()
    g.arc(-s * 0.3, -s * 0.3, s * 0.16, 0, Math.PI * 2)
    g.fill()
    g.restore()
    // 兩側小礦點，讓礦脈更好辨認
    g.fillStyle = ore.color
    g.fillRect(x - s * 2.2, y + s * 0.2, 6, 6)
    g.fillRect(x + s * 2, y - s * 0.4, 6, 6)
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 敲擊是離散輸入，沒有連續狀態；斷線的人停在目前深度
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '003-mining-race',
  thumbnail: '⛏️',
  instructions: [
    '手機上「⛏ 左」「右 ⛏」兩顆按鈕要左右交替敲',
    '每敲一下往下挖一格，同一顆連按不算',
    '挖到銅 10、銀 25、金 50、鑽石 100 元，越深越值錢',
    '時間到礦石總價值最高的人獲勝',
  ],
  controller: {
    type: 'multi-button',
    buttons: [
      { id: 'L', label: '⛏ 左', color: '#ff8c1a' },
      { id: 'R', label: '右 ⛏', color: '#3a86ff' },
    ],
    columns: 2,
  },
  scoring: { unit: '元' },
  create: (ctx) => new MiningRace(ctx),
})
