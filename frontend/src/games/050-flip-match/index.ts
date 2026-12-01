import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { cellLabel, COLS, FlipMatchLogic, MISS_SHOW, PAIRS, ROWS, TURN_TIME, type TickEvent } from './logic'

const CARD_W = 196
const CARD_H = 186
const GAP = 16
const BOARD_X = 60
const BOARD_Y = 170
const PANEL_X = 1160
const FLIP_ANIM = 0.18

class FlipMatch implements MiniGame {
  private logic!: FlipMatchLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private ended = false
  /** 每張牌最近一次翻面的時間（畫翻轉動畫） */
  private flipAt = new Map<number, number>()
  /** 最近一次配對成功的牌（畫閃光） */
  private matchFlash: { cells: number[]; at: number } | null = null

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FlipMatchLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  start() {
    this.started = true
    this.logic.begin(this.now)
    this.sendTurn()
  }

  private name(id: string) {
    return this.ctx.player(id)?.name ?? '玩家'
  }

  /** 輪到的人解鎖，其他人鎖住並顯示輪到誰 */
  private sendTurn() {
    const cur = this.logic.current
    this.ctx.sendToPlayers({ prompt: '👉 輪到你！翻兩張牌', locked: false, rows: ROWS, cols: COLS }, [cur])
    const others = this.ctx.players.map((p) => p.id).filter((id) => id !== cur)
    if (others.length) this.ctx.sendToPlayers({ prompt: `輪到 ${this.name(cur)}，記住翻出的牌！`, locked: true, rows: ROWS, cols: COLS }, others)
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.ended || input.inputType !== 'tap') return
    const cell = Number(input.inputData?.cell)
    const id = input.playerId
    const r = this.logic.tap(id, cell, this.now)
    if (r.kind === 'ignored') return
    if (r.kind === 'first') {
      this.flipAt.set(r.cell, this.now)
      this.ctx.audio.tick()
      return
    }
    this.flipAt.set(r.cells[1], this.now)
    if (r.kind === 'match') {
      this.ctx.audio.success()
      this.matchFlash = { cells: r.cells, at: this.now }
      const n = this.logic.pairs.get(id) ?? 0
      if (this.logic.isOver(this.now)) return
      this.ctx.sendToPlayers({ prompt: '🎉 配對成功！輪到你再翻兩張', locked: false, score: `${n} 對` }, [id])
    } else {
      this.ctx.audio.fail()
      this.ctx.sendToPlayers({ prompt: '😵 沒配到…換下一位', locked: true }, [id])
    }
  }

  /** before：事件發生前翻開的牌（蓋回時做翻轉動畫） */
  private handle(ev: TickEvent, before: number[]) {
    if (!ev) return
    before.forEach((cell) => this.flipAt.set(cell, this.now))
    if (ev.kind === 'timeout') this.ctx.audio.beep(220, 0.15, 'square', 0.2)
    this.sendTurn()
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const before = this.logic.flipped.slice()
      const ev = this.logic.tick(now)
      this.handle(ev, before)
      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
        this.ctx.end()
      }
    }
    this.render()
  }

  private cardRect(cell: number) {
    const r = Math.floor(cell / COLS)
    const col = cell % COLS
    return { x: BOARD_X + col * (CARD_W + GAP), y: BOARD_Y + r * (CARD_H + GAP) }
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    draw.clear(g, '#ffb86b', '#ff6f91')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🃏 翻牌記憶', 60, 47, 40, '#fff', 'left')
    draw.text(g, `已配對 ${L.matchedCount()} / ${PAIRS}`, 1860, 47, 34, '#fff', 'right')

    // 盤面底板
    draw.roundRect(g, BOARD_X - 24, BOARD_Y - 24, COLS * (CARD_W + GAP) - GAP + 48, ROWS * (CARD_H + GAP) - GAP + 48, 32, 'rgba(255,255,255,0.22)')
    for (let cell = 0; cell < L.cards.length; cell++) this.drawCard(g, cell)

    // 右側：輪到誰＋計分
    const cur = this.ctx.player(L.current)
    draw.roundRect(g, PANEL_X, 110, 720, 300, 32, 'rgba(42,29,92,0.85)')
    draw.text(g, this.ended ? '遊戲結束' : '現在輪到', PANEL_X + 360, 152, 34, 'rgba(255,255,255,0.75)')
    if (cur && !this.ended) {
      draw.avatar(g, cur, PANEL_X + 120, 270, 64)
      draw.text(g, cur.name, PANEL_X + 220, 245, 52, cur.hex, 'left')
      const remain = L.phase === 'miss' ? 0 : L.turnRemaining(this.now)
      const ratio = remain / TURN_TIME
      draw.roundRect(g, PANEL_X + 220, 300, 440, 30, 15, 'rgba(255,255,255,0.2)')
      draw.roundRect(g, PANEL_X + 220, 300, Math.max(30, 440 * ratio), 30, 15, remain < 2 ? draw.palette.red : draw.palette.green)
      const tip = L.phase === 'miss' ? '沒配到！' : L.flipped.length === 1 ? '再翻一張…' : `翻兩張牌（${Math.ceil(remain)} 秒）`
      draw.text(g, tip, PANEL_X + 220, 365, 32, '#fff', 'left')
    }

    const n = this.ctx.players.length
    const rowH = Math.min(78, 620 / n)
    this.ctx.players.forEach((p, i) => {
      const y = 440 + i * rowH
      const isCur = p.id === L.current && !this.ended
      const off = !L.connected.has(p.id)
      draw.roundRect(g, PANEL_X, y, 720, rowH - 8, 18, isCur ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.35)', isCur ? p.hex : undefined, 6)
      g.globalAlpha = off ? 0.45 : 1
      draw.avatar(g, p, PANEL_X + 46, y + (rowH - 8) / 2, Math.min(28, rowH * 0.36))
      draw.text(g, p.name + (off ? '（離線）' : ''), PANEL_X + 92, y + (rowH - 8) / 2, Math.min(34, rowH * 0.45), isCur ? '#2a1d5c' : '#fff', 'left')
      draw.text(g, `${L.pairs.get(p.id) ?? 0} 對`, PANEL_X + 690, y + (rowH - 8) / 2, Math.min(36, rowH * 0.48), isCur ? '#2a1d5c' : '#fff', 'right')
      g.globalAlpha = 1
    })
  }

  private drawCard(g: CanvasRenderingContext2D, cell: number) {
    const L = this.logic
    const card = L.cards[cell]
    const { x, y } = this.cardRect(cell)
    const up = L.isFaceUp(cell)
    const since = this.now - (this.flipAt.get(cell) ?? -9)
    const sx = since < FLIP_ANIM ? Math.abs(Math.cos((1 - since / FLIP_ANIM) * (Math.PI / 2))) : 1
    g.save()
    g.translate(x + CARD_W / 2, y + CARD_H / 2)
    g.scale(Math.max(0.05, sx), 1)
    g.translate(-CARD_W / 2, -CARD_H / 2)
    if (!up) {
      draw.roundRect(g, 0, 0, CARD_W, CARD_H, 22, '#5b3fd1', '#fff', 6)
      draw.roundRect(g, 14, 14, CARD_W - 28, CARD_H - 28, 14, undefined, 'rgba(255,255,255,0.35)', 4)
      draw.text(g, cellLabel(cell), CARD_W / 2, CARD_H / 2, 64, '#fff')
    } else {
      const owner = card.owner ? this.ctx.player(card.owner) : undefined
      const miss = L.phase === 'miss' && L.flipped.includes(cell)
      draw.roundRect(g, 0, 0, CARD_W, CARD_H, 22, owner ? '#fff8e6' : '#ffffff', miss ? draw.palette.red : owner ? owner.hex : draw.palette.gold, 8)
      g.font = `110px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.globalAlpha = owner ? 0.85 : 1
      g.fillText(card.symbol, CARD_W / 2, CARD_H / 2 + 6)
      g.globalAlpha = 1
      draw.text(g, cellLabel(cell), 16, 24, 24, 'rgba(0,0,0,0.35)', 'left')
      if (owner) {
        g.beginPath()
        g.arc(CARD_W - 26, 26, 14, 0, Math.PI * 2)
        g.fillStyle = owner.hex
        g.fill()
      }
    }
    g.restore()
    const f = this.matchFlash
    if (f && f.cells.includes(cell) && this.now - f.at < 0.6) {
      const t = (this.now - f.at) / 0.6
      draw.roundRect(g, x - 10 * t, y - 10 * t, CARD_W + 20 * t, CARD_H + 20 * t, 26, undefined, `rgba(255,255,255,${1 - t})`, 10)
    }
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    const before = this.logic.flipped.slice()
    const ev = this.logic.disconnect(playerId, this.now)
    if (this.started && !this.ended) this.handle(ev, before)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.reconnect(playerId)
    if (!this.started || this.ended) return
    const mine = this.logic.current === playerId && this.logic.phase === 'pick'
    this.ctx.sendToPlayers(
      {
        prompt: mine ? '👉 輪到你！翻兩張牌' : `輪到 ${this.name(this.logic.current)}，記住翻出的牌！`,
        locked: !mine,
        rows: ROWS,
        cols: COLS,
        score: `${this.logic.pairs.get(playerId) ?? 0} 對`,
      },
      [playerId],
    )
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '050-flip-match',
  thumbnail: '🃏',
  instructions: [
    '大家輪流翻牌，輪到你時手機才能點',
    `在手機點兩格翻開兩張牌，相同就得 1 分並可再翻；不同 ${MISS_SHOW} 秒後蓋回換人`,
    `每回合限時 ${TURN_TIME} 秒，配對最多的人獲勝`,
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '對' },
  create: (ctx) => new FlipMatch(ctx),
})
