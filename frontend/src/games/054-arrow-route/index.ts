import { defineGame, draw, type Canvas2D, type ControllerButton, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ArrowRouteLogic, MAZE_SIZES, MAZE_TIME, WALL, type Dir, type TickEvent } from './logic'

const BUTTONS: ControllerButton[] = [
  { id: 'up', label: '⬆️ 上', color: '#3a86ff' },
  { id: 'down', label: '⬇️ 下', color: '#2ec27e' },
  { id: 'left', label: '⬅️ 左', color: '#ff8c1a' },
  { id: 'right', label: '➡️ 右', color: '#ff4d6d' },
]
const DIRS = new Set<string>(['up', 'down', 'left', 'right'])
const AREA = { x: 40, y: 120, w: 1380, h: 930 }
const PANEL_X = 1460

class ArrowRoute implements MiniGame {
  private logic!: ArrowRouteLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  /** 角色畫面位置（格座標，平滑移動） */
  private pos = new Map<string, { x: number; y: number }>()
  private bumpAt = new Map<string, number>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ArrowRouteLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
    this.snapPositions()
    this.render()
  }

  start() {
    this.started = true
    this.sendMazeStart()
  }

  private sendMazeStart() {
    const L = this.logic
    this.ctx.sendToPlayers({
      prompt: `迷宮 ${L.mazeIdx + 1} / ${L.mazes.length}：帶角色走到 🏁`,
      locked: false,
      buttons: BUTTONS,
      score: `還差 ${L.maze.dist[L.maze.start]} 步`,
    })
  }

  private snapPositions() {
    const m = this.logic.maze
    this.ctx.players.forEach((p) => {
      const w = this.logic.walkers.get(p.id)!
      this.pos.set(p.id, { x: w.cell % m.cols, y: Math.floor(w.cell / m.cols) })
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'press') return
    const dir = String(input.inputData?.id)
    if (!DIRS.has(dir)) return
    const id = input.playerId
    const r = this.logic.press(id, dir as Dir, this.ctx.inputTime(input), this.now)
    if (r === 'ignored') return
    if (r === 'bump') {
      this.bumpAt.set(id, this.now)
      this.ctx.audio.beep(160, 0.08, 'square', 0.15)
      return
    }
    if (r === 'finish') {
      const w = this.logic.walkers.get(id)!
      this.ctx.audio.success()
      this.ctx.sendToPlayers({ prompt: `🏁 第 ${w.finishOrder} 個到達！等其他人…`, locked: true, score: '到達！' }, [id])
      return
    }
    this.ctx.audio.beep(520 + Math.random() * 80, 0.04, 'sine', 0.08)
    const last = this.lastSent.get(id) ?? -1
    if (this.now - last >= 0.3) {
      this.lastSent.set(id, this.now)
      const w = this.logic.walkers.get(id)!
      this.ctx.sendToPlayers({ score: `還差 ${this.logic.maze.dist[w.cell]} 步` }, [id])
    }
  }

  private handle(ev: TickEvent) {
    if (ev === 'mazeEnd') {
      this.ctx.audio.whoosh()
      this.ctx.sendToPlayers({ prompt: '下一個迷宮準備中…', locked: true })
    } else if (ev === 'mazeStart') {
      this.snapPositions()
      this.lastSent.clear()
      this.sendMazeStart()
    } else if (ev === 'over') {
      this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
      this.ctx.end()
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started) this.handle(this.logic.tick(now))
    // 角色平滑移動到所在格
    const m = this.logic.maze
    const k = Math.min(1, dt * 18)
    this.logic.walkers.forEach((w, id) => {
      const p = this.pos.get(id)!
      p.x += (w.cell % m.cols - p.x) * k
      p.y += (Math.floor(w.cell / m.cols) - p.y) * k
    })
    this.render()
  }

  private layout() {
    const m = this.logic.maze
    const cell = Math.floor(Math.min(AREA.w / m.cols, AREA.h / m.rows))
    const x0 = AREA.x + (AREA.w - cell * m.cols) / 2
    const y0 = AREA.y + (AREA.h - cell * m.rows) / 2
    return { cell, x0, y0 }
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    const m = L.maze
    draw.clear(g, '#7bdff2', '#5a4fcf')
    draw.text(g, `🧭 迷宮 ${L.mazeIdx + 1} / ${L.mazes.length}`, 50, 47, 40, '#fff', 'left')
    draw.timerBar(g, L.phase === 'play' ? L.remaining(this.now) : L.phase === 'break' ? MAZE_TIME : 0, MAZE_TIME)

    const { cell, x0, y0 } = this.layout()
    // 地板
    draw.roundRect(g, x0 - 14, y0 - 14, cell * m.cols + 28, cell * m.rows + 28, 20, '#2b2257')
    draw.roundRect(g, x0, y0, cell * m.cols, cell * m.rows, 6, '#fff4d6')
    // 起點、出口
    g.fillStyle = 'rgba(76,201,240,0.35)'
    g.fillRect(x0, y0, cell, cell)
    const ex = m.exit % m.cols
    const ey = Math.floor(m.exit / m.cols)
    const pulse = 0.45 + Math.sin(this.now * 5) * 0.15
    g.fillStyle = `rgba(61,220,132,${pulse})`
    g.fillRect(x0 + ex * cell, y0 + ey * cell, cell, cell)
    g.font = `${Math.round(cell * 0.6)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('🏁', x0 + ex * cell + cell / 2, y0 + ey * cell + cell / 2)
    // 牆
    g.strokeStyle = '#2b2257'
    g.lineWidth = Math.max(6, cell * 0.12)
    g.lineCap = 'round'
    g.beginPath()
    for (let c = 0; c < m.walls.length; c++) {
      const x = x0 + (c % m.cols) * cell
      const y = y0 + Math.floor(c / m.cols) * cell
      const w = m.walls[c]
      if (w & WALL.up) (g.moveTo(x, y), g.lineTo(x + cell, y))
      if (w & WALL.left) (g.moveTo(x, y), g.lineTo(x, y + cell))
      if (w & WALL.right && c % m.cols === m.cols - 1) (g.moveTo(x + cell, y), g.lineTo(x + cell, y + cell))
      if (w & WALL.down) (g.moveTo(x, y + cell), g.lineTo(x + cell, y + cell))
    }
    g.stroke()

    // 角色：同一格的人排開
    const groups = new Map<number, string[]>()
    this.ctx.players.forEach((p) => {
      const w = L.walkers.get(p.id)!
      groups.set(w.cell, [...(groups.get(w.cell) ?? []), p.id])
    })
    this.ctx.players.forEach((p) => {
      const w = L.walkers.get(p.id)!
      const group = groups.get(w.cell)!
      const k = group.indexOf(p.id)
      const n = group.length
      const spread = n > 1 ? cell * (n > 4 ? 0.26 : 0.2) : 0
      const ox = n > 1 ? Math.cos((k / n) * Math.PI * 2 - Math.PI / 2) * spread : 0
      const oy = n > 1 ? Math.sin((k / n) * Math.PI * 2 - Math.PI / 2) * spread : 0
      const pos = this.pos.get(p.id)!
      const r = cell * (n > 4 ? 0.18 : n > 1 ? 0.24 : 0.34)
      const bump = this.now - (this.bumpAt.get(p.id) ?? -9)
      const shake = bump < 0.25 ? Math.sin(bump * 60) * cell * 0.05 : 0
      const cx = x0 + pos.x * cell + cell / 2 + ox + shake
      const cy = y0 + pos.y * cell + cell / 2 + oy
      g.globalAlpha = L.connected.has(p.id) ? 1 : 0.4
      draw.avatar(g, p, cx, cy, r)
      if (bump < 0.25) {
        g.beginPath()
        g.arc(cx, cy, r + 6, 0, Math.PI * 2)
        g.strokeStyle = draw.palette.red
        g.lineWidth = 5
        g.stroke()
      }
      g.globalAlpha = 1
    })

    this.renderPanel(g)

    if (L.phase === 'break') {
      g.fillStyle = 'rgba(20,10,60,0.6)'
      g.fillRect(AREA.x, AREA.y, AREA.w, AREA.h)
      draw.text(g, `迷宮 ${L.mazeIdx + 1} 完成！`, AREA.x + AREA.w / 2, 480, 84, '#fff')
      draw.text(g, `下一個迷宮 ${Math.ceil(L.remaining(this.now))} 秒後開始`, AREA.x + AREA.w / 2, 590, 46, draw.palette.gold)
    }
  }

  private renderPanel(g: CanvasRenderingContext2D) {
    const L = this.logic
    const last = L.phase === 'play' ? null : L.history[L.history.length - 1]
    const ranked = [...this.ctx.players].sort((a, b) => (L.totals.get(b.id) ?? 0) - (L.totals.get(a.id) ?? 0))
    const rowH = Math.min(116, 930 / ranked.length)
    ranked.forEach((p, i) => {
      const y = 120 + i * rowH
      const w = L.walkers.get(p.id)!
      const h = rowH - 10
      draw.roundRect(g, PANEL_X, y, 420, h, 18, 'rgba(255,255,255,0.88)', p.hex, 5)
      draw.avatar(g, p, PANEL_X + 44, y + h / 2, Math.min(30, h * 0.34))
      const off = L.connected.has(p.id) ? '' : '（離線）'
      draw.text(g, p.name + off, PANEL_X + 86, y + h * 0.32, Math.min(30, h * 0.3), '#2a1d5c', 'left')
      const status = last
        ? `本關 +${last[p.id]}`
        : w.finishedMs !== null
          ? `🏁 第 ${w.finishOrder} 名`
          : `還差 ${L.maze.dist[w.cell]} 步`
      draw.text(g, status, PANEL_X + 86, y + h * 0.72, Math.min(26, h * 0.26), w.finishedMs !== null || last ? '#1f9d55' : '#555', 'left', 700)
      draw.text(g, `${L.totals.get(p.id) ?? 0}`, PANEL_X + 400, y + h / 2, Math.min(40, h * 0.4), '#2a1d5c', 'right')
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    // 斷線的人停在原地，不擋「全員到達」
    this.logic.disconnect(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.reconnect(playerId)
    if (!this.started) return
    const L = this.logic
    const w = L.walkers.get(playerId)
    const canMove = L.phase === 'play' && w?.finishedMs === null
    this.ctx.sendToPlayers(
      {
        prompt: canMove ? `迷宮 ${L.mazeIdx + 1} / ${L.mazes.length}：帶角色走到 🏁` : '等待中…',
        locked: !canMove,
        buttons: BUTTONS,
      },
      [playerId],
    )
  }

  getResult() {
    if (!this.logic.isOver()) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '054-arrow-route',
  thumbnail: '🧭',
  instructions: [
    '用手機的 ↑↓←→ 帶自己的角色走迷宮，每按一下走一格',
    '撞牆不會動，而且 0.3 秒內不能再走，別亂按！',
    `共 ${MAZE_SIZES.length} 個迷宮、每個 ${MAZE_TIME} 秒，越早走到 🏁 名次分越高`,
  ],
  controller: { type: 'multi-button', buttons: BUTTONS, columns: 2 },
  scoring: { unit: '分' },
  create: (ctx) => new ArrowRoute(ctx),
})
