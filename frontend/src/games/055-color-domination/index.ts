import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { boardSize, ColorDominationLogic, makeStars, MIN_GAP_MS, STAR_LIFE } from './logic'

const BOARD_TOP = 96
const BOARD_BOTTOM = 1050
const LABEL = 34

class ColorDomination implements MiniGame {
  private logic!: ColorDominationLogic
  private c!: Canvas2D
  private now = 0
  private pop = new Map<number, number>() // 格子最近一次換主人的時間（畫彈跳）
  private starFx: { cell: number; at: number; hex: string }[] = []
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    const { cols, rows } = boardSize(this.ctx.players.length)
    this.logic = new ColorDominationLogic(
      this.ctx.players.map((p) => p.id),
      cols,
      rows,
      this.ctx.duration,
      makeStars(this.ctx.random, this.ctx.duration, cols * rows),
    )
    this.c = this.ctx.createCanvas()
  }

  private prompt() {
    return '看大螢幕，點格子塗成你的顏色！別人的格子點兩下搶過來'
  }

  start() {
    const { rows, cols } = this.logic
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, rows, cols, score: '0 格' })
  }

  /** 點擊當下的遊戲時間（扣掉網路延遲） */
  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tap') return
    const d = input.inputData ?? {}
    // 優先用 row/col（手機若還沒收到新的欄數，cell 編號會對不上）
    const cell = d.row !== undefined && d.col !== undefined ? this.logic.cellAt(Number(d.row), Number(d.col)) : Number(d.cell)
    const id = input.playerId
    const res = this.logic.tap(id, cell, this.ctx.inputTime(input), this.inputGameTime(input), this.ctx.gameTime())
    if (res.kind === 'ignored' || res.kind === 'own') return
    res.changed.forEach((k) => this.pop.set(k, this.now))
    if (res.kind === 'star') {
      this.starFx.push({ cell, at: this.now, hex: this.ctx.player(id)?.hex ?? '#fff' })
      this.ctx.audio.success()
    } else if (res.kind === 'steal') this.ctx.audio.hit()
    else if (res.kind === 'crack') this.ctx.audio.beep(220, 0.06, 'square', 0.15)
    else this.ctx.audio.beep(660 + Math.random() * 200, 0.04, 'triangle', 0.12)
    this.dirty.add(id)
    res.losers.forEach((l) => this.dirty.add(l))
  }

  update(_dt: number, now: number) {
    this.now = now
    this.dirty.forEach((id) => {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      this.ctx.sendToPlayers({ score: `${this.logic.count(id)} 格` }, [id])
    })
    this.starFx = this.starFx.filter((f) => now - f.at < 0.8)
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    draw.clear(g, '#fff4d6', '#ffd1e3')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🎨 色塊佔地', 40, 47, 40, '#5a2d82', 'left')
    draw.text(g, '⭐ = 周圍一圈都變你的', 1880, 47, 30, '#5a2d82', 'right')

    // 棋盤
    const size = Math.floor(Math.min((BOARD_BOTTOM - BOARD_TOP - LABEL) / L.rows, 760 / L.cols))
    const bw = size * L.cols
    const x0 = 960 - bw / 2 + LABEL / 2
    const y0 = BOARD_TOP + LABEL
    draw.roundRect(g, x0 - LABEL - 12, BOARD_TOP - 12, bw + LABEL + 24, size * L.rows + LABEL + 24, 22, '#ffffff', '#5a2d82', 5)
    for (let c = 0; c < L.cols; c++) draw.text(g, `${c + 1}`, x0 + size * c + size / 2, BOARD_TOP + LABEL / 2, 24, '#5a2d82')
    for (let r = 0; r < L.rows; r++) draw.text(g, String.fromCharCode(65 + r), x0 - LABEL / 2, y0 + size * r + size / 2, 24, '#5a2d82')

    const hexOf = (id: string | null) => (id ? (this.ctx.player(id)?.hex ?? '#999') : null)
    L.cells.forEach((cell, k) => {
      const r = Math.floor(k / L.cols)
      const c = k % L.cols
      const since = this.now - (this.pop.get(k) ?? -9)
      const s = since < 0.2 ? 1 + Math.sin((since / 0.2) * Math.PI) * 0.12 : 1
      const cx = x0 + size * c + size / 2
      const cy = y0 + size * r + size / 2
      const inner = (size - 6) * s
      const hex = hexOf(cell.owner)
      draw.roundRect(g, cx - inner / 2, cy - inner / 2, inner, inner, 10, hex ?? ((r + c) % 2 ? '#f1ecff' : '#faf7ff'), hex ? '#ffffff' : 'rgba(90,45,130,0.15)', 3)
      if (!hex) draw.text(g, `${String.fromCharCode(65 + r)}${c + 1}`, cx, cy, size * 0.22, 'rgba(90,45,130,0.35)', 'center', 700)
      if (cell.crack) {
        g.save()
        g.strokeStyle = 'rgba(30,20,40,0.85)'
        g.lineWidth = Math.max(3, size * 0.04)
        g.lineJoin = 'round'
        g.beginPath()
        g.moveTo(cx - inner * 0.38, cy - inner * 0.32)
        g.lineTo(cx - inner * 0.08, cy - inner * 0.05)
        g.lineTo(cx - inner * 0.2, cy + inner * 0.12)
        g.lineTo(cx + inner * 0.36, cy + inner * 0.36)
        g.moveTo(cx - inner * 0.08, cy - inner * 0.05)
        g.lineTo(cx + inner * 0.3, cy - inner * 0.3)
        g.stroke()
        g.restore()
      }
    })

    // ⭐
    for (const st of L.activeStars(this.now)) {
      const r = Math.floor(st.cell / L.cols)
      const c = st.cell % L.cols
      const cx = x0 + size * c + size / 2
      const cy = y0 + size * r + size / 2
      const left = (st.end - this.now) / STAR_LIFE
      const pulse = 1 + Math.sin(this.now * 12) * 0.1
      g.beginPath()
      g.arc(cx, cy, size * 0.46, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left)
      g.strokeStyle = '#ffb800'
      g.lineWidth = 6
      g.stroke()
      g.font = `${Math.round(size * 0.62 * pulse)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('⭐', cx, cy)
    }
    for (const f of this.starFx) {
      const r = Math.floor(f.cell / L.cols)
      const c = f.cell % L.cols
      const age = (this.now - f.at) / 0.8
      g.globalAlpha = 1 - age
      g.beginPath()
      g.arc(x0 + size * c + size / 2, y0 + size * r + size / 2, size * (0.5 + age * 1.8), 0, Math.PI * 2)
      g.strokeStyle = f.hex
      g.lineWidth = 10
      g.stroke()
      g.globalAlpha = 1
    }

    // 兩側計分卡
    const n = this.ctx.players.length
    const leftCount = Math.ceil(n / 2)
    const total = L.cells.length
    const panelW = Math.min(430, x0 - LABEL - 12 - 60)
    this.ctx.players.forEach((p, i) => {
      const side = i < leftCount ? 0 : 1
      const idx = side ? i - leftCount : i
      const count = side ? n - leftCount : leftCount
      const h = Math.min(220, (BOARD_BOTTOM - BOARD_TOP) / Math.max(1, count))
      const x = side ? 1920 - 30 - panelW : 30
      const y = BOARD_TOP + idx * h
      const cnt = L.count(p.id)
      draw.roundRect(g, x, y + 6, panelW, h - 12, 20, '#ffffff', p.hex, 6)
      const r = Math.min(36, h * 0.2)
      draw.avatar(g, p, x + r + 18, y + h * 0.36, r)
      draw.text(g, p.name, x + r * 2 + 32, y + h * 0.36, Math.min(32, h * 0.17), '#3a2050', 'left')
      draw.text(g, `${cnt}`, x + panelW - 20, y + h * 0.36, Math.min(54, h * 0.28), p.hex, 'right', 900)
      const barY = y + h * 0.66
      draw.roundRect(g, x + 18, barY, panelW - 36, Math.min(22, h * 0.12), 10, '#eee6f5')
      if (cnt > 0) draw.roundRect(g, x + 18, barY, Math.max(20, (panelW - 36) * (cnt / total)), Math.min(22, h * 0.12), 10, p.hex)
    })
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 點擊遊戲沒有連續狀態；離線的人的格子留在棋盤上，別人可以搶
  }

  onPlayerReconnected(playerId: string) {
    const { rows, cols } = this.logic
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, rows, cols, score: `${this.logic.count(playerId)} 格` }, [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '055-color-domination',
  thumbnail: '🎨',
  instructions: [
    '大家共用大螢幕上的棋盤，在手機點同一個座標（例如 C4）就塗成你的顏色',
    '別人的格子要點兩下：第一下出現裂痕、第二下搶過來；自己的裂痕點一下可以修好',
    `⭐ 出現時搶先點到，周圍一圈全變你的！每次點擊至少隔 ${MIN_GAP_MS / 1000} 秒，時間到格子最多的人獲勝`,
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: 8, cols: 6 },
  scoring: { unit: '格' },
  create: (ctx) => new ColorDomination(ctx),
})
