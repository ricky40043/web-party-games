import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { FIELD, moverLeft, TowerStackLogic, type Block } from './logic'

/** 第一塊方塊開始移動的時間（秒），給大家看清楚 */
const FIRST_MOVE = 0.6

interface Falling {
  id: string
  block: Block
  row: number
  t0: number
}

class TowerStack implements MiniGame {
  private logic!: TowerStackLogic
  private c!: Canvas2D
  private now = 0
  /** 伺服器時鐘（ms）對應到遊戲時間 0 的位置，每格重新校正（暫停後也會跟著移動） */
  private zeroMs = 0
  private falling: Falling[] = []
  private flash = new Map<string, { text: string; t: number; color: string }>()
  private cam = new Map<string, number>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TowerStackLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      FIRST_MOVE,
    )
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.zeroMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.sendToPlayers({ prompt: '方塊對準下面那層時按下！', locked: false, score: '0 層' })
  }

  private gameTimeOf(input: PlayerInput) {
    return (this.ctx.inputTime(input) - this.zeroMs) / 1000
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const id = input.playerId
    const res = this.logic.press(id, this.gameTimeOf(input), this.now)
    if (!res) return
    const tower = this.logic.towers.get(id)!
    const row = tower.blocks.length - (res.kind === 'collapse' ? 0 : 1)
    if (res.kind === 'collapse') {
      this.falling.push({ id, block: res.cut, row, t0: this.now })
      this.flash.set(id, { text: '💥 倒塌！', t: this.now, color: '#ff4d4d' })
      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ prompt: `💥 倒塌了！共 ${this.logic.layers(id)} 層`, locked: true }, [id])
      this.lastSent.set(id, this.now)
      return
    }
    if (res.kind === 'perfect') {
      this.flash.set(id, { text: '✨ 完美！', t: this.now, color: '#ffc12e' })
      this.ctx.audio.success()
    } else {
      this.falling.push({ id, block: res.cut, row, t0: this.now })
      this.ctx.audio.hit()
    }
    const last = this.lastSent.get(id) ?? -1
    if (this.now - last >= 0.3) {
      this.lastSent.set(id, this.now)
      this.ctx.sendToPlayers({ score: `${this.logic.layers(id)} 層` }, [id])
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    this.zeroMs = this.ctx.now() - now * 1000
    this.falling = this.falling.filter((f) => now - f.t0 < 1.4)
    if (this.logic.isOver(now)) this.ctx.end()
    this.render()
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#8fd3ff', '#fff3c4')
    // 遠山
    g.fillStyle = 'rgba(80,160,120,0.35)'
    g.beginPath()
    g.moveTo(0, 1080)
    for (let x = 0; x <= 1920; x += 120) g.lineTo(x, 900 - Math.abs(Math.sin(x / 300)) * 140)
    g.lineTo(1920, 1080)
    g.fill()
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '疊疊高塔', 40, 47, 40, '#24406b', 'left')

    const cells = draw.grid(this.ctx.players.length, 96, 1064, 24, 1896)
    this.ctx.players.forEach((p, i) => this.renderTower(p.id, cells[i]))
  }

  private renderTower(id: string, cell: { x: number; y: number; w: number; h: number; cx: number }) {
    const { g } = this.c
    const p = this.ctx.player(id)!
    const tower = this.logic.towers.get(id)!
    const pad = 10
    draw.roundRect(g, cell.x + pad, cell.y + pad, cell.w - pad * 2, cell.h - pad * 2, 24, 'rgba(255,255,255,0.45)', p.hex, 5)

    g.save()
    g.beginPath()
    g.roundRect(cell.x + pad, cell.y + pad, cell.w - pad * 2, cell.h - pad * 2, 24)
    g.clip()

    const fx = cell.x + 34
    const fw = cell.w - 68
    const sc = fw / FIELD
    const groundY = cell.y + cell.h - 34
    const topArea = cell.y + 96
    const bh = Math.max(14, Math.min(34, (groundY - topArea) / 12))
    const visibleRows = Math.floor((groundY - topArea) / bh)
    const n = tower.blocks.length // 下一塊在第 n 列
    const want = Math.max(0, n + 2 - visibleRows)
    const cam = (this.cam.get(id) ?? 0) + (want - (this.cam.get(id) ?? 0)) * 0.15
    this.cam.set(id, cam)
    const rowY = (row: number) => groundY - (row + 1 - cam) * bh

    // 地面
    g.fillStyle = '#6bbf59'
    g.fillRect(cell.x, groundY + cam * bh, cell.w, cell.h)

    const shade = (row: number) => (row % 2 ? 0.82 : 1)
    const drawBlock = (b: Block, y: number, row: number, alpha = 1) => {
      g.globalAlpha = alpha
      draw.roundRect(g, fx + b.left * sc, y, Math.max(2, b.width * sc), bh - 2, 6, row === 0 ? '#8a6a4a' : p.hex)
      if (row > 0) {
        g.fillStyle = `rgba(255,255,255,${1 - shade(row)})`
        g.fillRect(fx + b.left * sc, y, Math.max(2, b.width * sc), bh - 2)
        g.fillStyle = 'rgba(255,255,255,0.35)'
        g.fillRect(fx + b.left * sc + 4, y + 3, Math.max(0, b.width * sc - 8), 4)
      }
      g.globalAlpha = 1
    }

    tower.blocks.forEach((b, row) => {
      const y = rowY(row)
      if (y > cell.y + cell.h || y < cell.y - bh) return
      drawBlock(b, y, row)
    })

    // 移動中的方塊
    const m = tower.mover
    if (m && this.now >= m.startT && !this.logic.isOver(this.now)) {
      const left = moverLeft(m, this.now)
      drawBlock({ left, width: m.width }, rowY(n), n)
      // 下層的對齊參考線
      const top = tower.blocks[n - 1]
      g.strokeStyle = 'rgba(0,0,0,0.25)'
      g.setLineDash([6, 6])
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(fx + top.left * sc, rowY(n))
      g.lineTo(fx + top.left * sc, rowY(n) + bh)
      g.moveTo(fx + (top.left + top.width) * sc, rowY(n))
      g.lineTo(fx + (top.left + top.width) * sc, rowY(n) + bh)
      g.stroke()
      g.setLineDash([])
    }

    // 掉落的碎塊
    this.falling
      .filter((f) => f.id === id)
      .forEach((f) => {
        const t = this.now - f.t0
        const y = rowY(f.row) + 900 * t * t
        drawBlock(f.block, y, f.row, Math.max(0, 1 - t / 1.4))
      })
    g.restore()

    // 名牌與層數
    draw.avatar(g, p, cell.x + 52, cell.y + 52, 28)
    draw.text(g, p.name, cell.x + 92, cell.y + 52, 28, '#24406b', 'left')
    draw.text(g, `${this.logic.layers(id)} 層`, cell.x + cell.w - 30, cell.y + 52, 34, '#24406b', 'right', 900)

    const fl = this.flash.get(id)
    if (fl && (tower.collapsed || this.now - fl.t < 0.8)) {
      const a = tower.collapsed ? 1 : 1 - (this.now - fl.t) / 0.8
      g.globalAlpha = Math.max(0, a)
      draw.text(g, fl.text, cell.cx, cell.y + 130, Math.min(54, cell.w / 7), fl.color, 'center', 900)
      g.globalAlpha = 1
    }
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態；斷線的人方塊繼續移動，不按就停在原層數
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '016-tower-stack',
  thumbnail: '🏗️',
  instructions: [
    '方塊在塔頂左右來回移動，按下手機按鈕放下',
    '與下層重疊的部分留下、超出的切掉；對準就是「完美」不切',
    '越疊越快，方塊沒放到塔上就倒塌！比誰疊得最高（同層數比剩下的寬度）',
  ],
  controller: { type: 'single-button', label: '放下！' },
  scoring: { unit: '層' },
  create: (ctx) => new TowerStack(ctx),
})
