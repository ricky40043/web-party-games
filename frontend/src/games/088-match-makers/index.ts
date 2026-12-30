import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { CELLS, COLS, LOCK_TIME, MatchMakersLogic, PAIRS, ROWS, SYMBOLS, TILE_COLORS, cellLabel, type Tile } from './logic'
import { MatchScene } from './scene3d'
import { PhoneSync } from './phone'

const GAP = 12
const BOARD_W = 880
const CELL = (BOARD_W - GAP * (COLS - 1)) / COLS
const BOARD_Y = 210

const BASE_PROMPT = '在大螢幕自己隊的牌找出「一模一樣」的兩格，依序點這兩格'

const hcText = (hc = 1) => (hc > 1 ? `人數補正 ×${hc.toFixed(2)}` : '')

class MatchMakers implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.ended) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(id: string): PhoneVisual | null {
    const b=this.logic.boardOf(id);if(!b)return null
return {kind:'grid',title:b.team.name+'｜找出完全相同的兩格',rows:ROWS,cols:COLS,cells:b.tiles.map((t,i)=>t.gone?{text:'✓',muted:true}:{text:SYMBOLS[t.sym],color:TILE_COLORS[t.color],ink:'#172033',detail:'•'.repeat(t.dots),selected:this.logic.pending.get(id)===i})}
  }
  private logic!: MatchMakersLogic
  private c!: Canvas2D
  private scene?: MatchScene
  private phone!: PhoneSync
  private now = 0
  private started = false
  private ended = false
  private flashes: { teamId: string; cells: number[]; at: number; ok: boolean }[] = []
  private newBoardAt = new Map<string, number>()
  /** 已送出鎖定、等著解鎖的人 */
  private lockedSent = new Set<string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new MatchMakersLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.pairCount,
    )
    this.phone = new PhoneSync(this.ctx)
    this.scene = new MatchScene(this.ctx, this.logic)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
    if (this.scene.engine.renderer) this.scene.update(0,0,this.logic)
    this.render()
  }

  start() {
    this.started = true
    for (const t of this.logic.teams) {
      this.ctx.sendToPlayers({ prompt: `你是${t.name}！${BASE_PROMPT}`, locked: false, rows: ROWS, cols: COLS, score: '0 對' }, t.members)
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.ended || input.inputType !== 'tap') return
    const id = input.playerId
    const cell = Number(input.inputData?.cell)
    const r = this.logic.tap(id, cell, this.now)
    const b = this.logic.boardOf(id)
    if (!b) return
    switch (r.kind) {
      case 'select':
        this.ctx.audio.tick()
        this.phone.send(id, { prompt: `已選 ${cellLabel(r.cell)}，再點和它一模一樣的那格（點同一格取消）` }, this.now)
        break
      case 'deselect':
        this.phone.send(id, { prompt: `取消選擇。${BASE_PROMPT}` }, this.now)
        break
      case 'wrong':
        this.ctx.audio.fail()
        this.flashes.push({ teamId: b.team.id, cells: r.cells, at: this.now, ok: false })
        this.lockedSent.add(id)
        this.phone.send(id, { prompt: `😵 ${cellLabel(r.cells[0])} 和 ${cellLabel(r.cells[1])} 不一樣！鎖 ${LOCK_TIME} 秒`, locked: true }, this.now)
        break
      case 'match': {
        this.ctx.audio.success()
        this.flashes.push({ teamId: r.teamId, cells: r.cells, at: this.now, ok: true })
        const n = this.logic.pairs.get(id) ?? 0
        if (r.cleared) {
          this.newBoardAt.set(r.teamId, this.now)
          this.ctx.audio.whoosh()
          for (const m of b.team.members) {
            if (!this.logic.isLocked(m, this.now)) this.phone.send(m, { prompt: `✨ 全部找完！換新盤。${BASE_PROMPT}` }, this.now)
          }
        }
        this.phone.send(id, { prompt: r.cleared ? '🎉 最後一對！換新盤了，繼續找！' : `🎉 找到一對！繼續找`, score: `${n} 對` }, this.now)
        break
      }
      default:
        break
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      for (const id of [...this.lockedSent]) {
        if (!this.logic.isLocked(id, now)) {
          this.lockedSent.delete(id)
          this.phone.send(id, { prompt: `解鎖！${BASE_PROMPT}`, locked: false }, now)
        }
      }
      this.phone.flush(now)
      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.sendToPlayers({ prompt: '時間到！看大螢幕', locked: true })
        this.ctx.end()
      }
    }
    this.flashes = this.flashes.filter((f) => now - f.at < 0.7)
    if (this.scene?.engine.renderer) this.scene.update(dt,now,this.logic)
    this.render()
    this.syncPhoneVisual()
  }

  private cellRect(teamIndex: number, cell: number) {
    const bx = teamIndex === 0 ? 60 : 1920 - 60 - BOARD_W
    const r = Math.floor(cell / COLS)
    const c = cell % COLS
    return { x: bx + c * (CELL + GAP), y: BOARD_Y + r * (CELL + GAP) }
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#7ad7f0', '#a78bfa')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🧩 配對高手', 40, 47, 38, '#fff', 'left')
    draw.text(g, '找出一模一樣的兩格（符號＋顏色＋點數）', 1800, 47, 28, '#fff', 'right')

    L.teams.forEach((t, ti) => {
      const b = L.boards.get(t.id)!
      const bx = ti === 0 ? 60 : 1920 - 60 - BOARD_W
      // 隊伍標題
      draw.roundRect(g, bx - 20, 100, BOARD_W + 40, 92, 26, t.color, '#fff', 5)
      draw.text(g, t.name, bx + 10, hcText(L.handicap[t.id]) ? 132 : 146, 44, '#fff', 'left')
      const hc = L.handicap[t.id] ?? 1
      draw.text(g, `第 ${b.board + 1} 盤｜剩 ${L.remainingPairs(t.id)} 對`, bx + BOARD_W / 2 + 40, 146, 30, '#fff')
      draw.text(g, `${Math.round(L.teamScore(t.id) * 10) / 10} 分`, bx + BOARD_W, 146, 50, '#fff', 'right')
      if (hc > 1) draw.text(g, hcText(hc), bx + 10, 172, 20, 'rgba(255,255,255,0.95)', 'left')
      // 牌面底
      if(!active3d)draw.roundRect(g, bx - 20, BOARD_Y - 14, BOARD_W + 40, ROWS * (CELL + GAP) - GAP + 28, 24, 'rgba(255,255,255,0.3)')
      for (let cell = 0; cell < CELLS; cell++) this.drawTile(g, ti, cell, b.tiles[cell], active3d)
      // 隊員選擇中的格子
      t.members.forEach((m) => {
        const sel = L.pending.get(m)
        const p = this.ctx.player(m)
        if (sel === undefined || !p) return
        const { x, y } = this.cellRect(ti, sel)
        const pulse = 4 + Math.sin(this.now * 10) * 2
        draw.roundRect(g, x - pulse, y - pulse, CELL + pulse * 2, CELL + pulse * 2, 20, undefined, p.hex, 8)
        draw.avatar(g, p, x + CELL - 16, y + 16, 18)
      })
      // 成功／失敗閃光
      for (const f of this.flashes) {
        if (f.teamId !== t.id) continue
        const k = (this.now - f.at) / 0.7
        for (const cell of f.cells) {
          const { x, y } = this.cellRect(ti, cell)
          if (f.ok) {
            draw.roundRect(g, x - 14 * k, y - 14 * k, CELL + 28 * k, CELL + 28 * k, 24, undefined, `rgba(255,255,255,${1 - k})`, 10)
            draw.text(g, '✨', x + CELL / 2, y + CELL / 2 - 30 * k, 60)
          } else {
            g.globalAlpha = 1 - k
            draw.text(g, '✖', x + CELL / 2, y + CELL / 2, 110, draw.palette.red)
            g.globalAlpha = 1
          }
        }
      }
      const nb = this.newBoardAt.get(t.id)
      if (nb !== undefined && this.now - nb < 1.2) {
        const a = 1 - (this.now - nb) / 1.2
        g.globalAlpha = a
        draw.roundRect(g, bx + BOARD_W / 2 - 220, BOARD_Y + 230, 440, 120, 30, '#ffffff')
        draw.text(g, '✨ 新的一盤！', bx + BOARD_W / 2, BOARD_Y + 290, 56, t.color)
        g.globalAlpha = 1
      }
      // 隊員列表
      const n = t.members.length
      const rowW = (BOARD_W + 40) / Math.max(1, n)
      t.members.forEach((m, i) => {
        const p = this.ctx.player(m)
        if (!p) return
        const x = bx - 20 + i * rowW
        const y = 830
        const locked = L.isLocked(m, this.now)
        draw.roundRect(g, x + 4, y, rowW - 8, 200, 22, active3d ? undefined : locked ? 'rgba(60,60,80,0.55)' : 'rgba(255,255,255,0.85)', p.hex, 5)
        if(!active3d)draw.avatar(g, p, x + rowW / 2, y + 54, 36)
        draw.text(g, p.name, x + rowW / 2, y + 116, Math.min(30, rowW / 6), active3d || locked ? '#fff' : '#2a1d5c', 'center', 800, rowW - 24)
        const tip = locked ? `🔒 ${Math.ceil((L.lockedUntil.get(m) ?? 0) - this.now)}` : `${L.pairs.get(m) ?? 0} 對`
        draw.text(g, tip, x + rowW / 2, y + 160, 34, locked ? '#ffd166' : active3d ? '#fff' : '#2a1d5c')
      })
    })
    if (this.ended) {
      const [a, b] = L.teams
      const sa = L.teamScore(a.id)
      const sb = L.teamScore(b.id)
      const msg = sa === sb ? '平手！' : `${sa > sb ? a.name : b.name} 獲勝！`
      draw.roundRect(g, 560, 420, 800, 180, 40, 'rgba(42,29,92,0.92)', '#fff', 6)
      draw.text(g, msg, 960, 510, 80, draw.palette.gold)
    }
  }

  private drawTile(g: CanvasRenderingContext2D, ti: number, cell: number, t: Tile, active3d: boolean) {
    const { x, y } = this.cellRect(ti, cell)
    if (t.gone) {
      if(!active3d)draw.roundRect(g, x, y, CELL, CELL, 18, 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 3)
      draw.text(g, cellLabel(cell), x + CELL / 2, y + CELL / 2, 26, 'rgba(255,255,255,0.45)')
      return
    }
    if(!active3d)draw.roundRect(g, x, y, CELL, CELL, 18, TILE_COLORS[t.color], '#ffffff', 4)
    g.font = `66px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(SYMBOLS[t.sym], x + CELL / 2, y + CELL / 2 - 8)
    // 點數
    const dotR = 8
    const totalW = t.dots * dotR * 2 + (t.dots - 1) * 8
    for (let d = 0; !active3d && d < t.dots; d++) {
      g.beginPath()
      g.arc(x + CELL / 2 - totalW / 2 + dotR + d * (dotR * 2 + 8), y + CELL - 20, dotR, 0, Math.PI * 2)
      g.fillStyle = '#2a1d5c'
      g.fill()
    }
    draw.text(g, cellLabel(cell), x + 8, y + 16, 18, 'rgba(0,0,0,0.45)', 'left')
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.disconnect(playerId)
  }

  onPlayerReconnected(playerId: string) {
    if (!this.started || this.ended) return
    const locked = this.logic.isLocked(playerId, this.now)
    const team = this.logic.boardOf(playerId)?.team
    this.ctx.sendToPlayers(
      { prompt: `你是${team?.name ?? ''}！${BASE_PROMPT}`, locked, rows: ROWS, cols: COLS, score: `${this.logic.pairs.get(playerId) ?? 0} 對` },
      [playerId],
    )
    this.syncPhoneVisual([playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), teams: this.logic.teamMap(), details: this.logic.details() }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '088-match-makers',
  thumbnail: '🧩',
  instructions: [
    `自動分成兩隊，每隊一張 4×6 的圖案牌，裡面預設藏著 ${PAIRS} 對完全相同的圖案`,
    '符號、顏色、點數都一樣才算一對；看大螢幕，在手機上依序點那兩格',
    `配錯會被鎖 ${LOCK_TIME} 秒；隊友可以分頭找，找完自動換新盤`,
    '時間到比隊伍找到的對數，人少的隊伍有補正',
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '對' },
  create: (ctx) => new MatchMakers(ctx),
})
