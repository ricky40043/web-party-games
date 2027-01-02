import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { BingoCannonLogic, CELLS, COOLDOWN_MS, LINES, LINE_POINTS, SIZE, cellLabel } from './logic'
import { BingoScene } from './scene3d'
import { PhoneSync } from './phone'

const CELL = 132
const GAP = 10
const BOARD = SIZE * CELL + (SIZE - 1) * GAP
const BX = 960 - BOARD / 2
const BY = 250
const FLIGHT = 0.25

const PROMPT = '看大螢幕，點格子發射砲彈佔領！連成一線 +3'

interface Shot {
  playerId: string
  team: number
  cell: number
  at: number
  color: string
}

class BingoCannon implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.ended) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(_id: string): PhoneVisual | null {
    return {kind:'grid',title:'連成一線｜🔒已鎖定、⚡裂開',rows:SIZE,cols:SIZE,cells:this.logic.board.map(c=>({text:c.locked?'🔒':c.crackedBy?'⚡':'',color:c.owner?this.logic.teams.find(t=>t.id===c.owner)?.color:undefined,muted:c.locked}))}
  }
  private logic!: BingoCannonLogic
  private c!: Canvas2D
  private scene?: BingoScene
  private phone!: PhoneSync
  private now = 0
  private started = false
  private ended = false
  private shots: Shot[] = []
  private hits: { cell: number; at: number; color: string; big: boolean }[] = []
  private lineFlash: { cells: number[]; at: number; color: string }[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BingoCannonLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.linePoints,
    )
    this.phone = new PhoneSync(this.ctx)
    this.scene=new BingoScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,this.logic,this.shots)
    this.render()
  }

  start() {
    this.started = true
    for (const t of this.logic.teams) {
      this.ctx.sendToPlayers({ prompt: `你是${t.name}！${PROMPT}`, locked: false, rows: SIZE, cols: SIZE, score: '0 格' }, t.members)
    }
  }

  private teamIndex(teamId: string) {
    return this.logic.teams.findIndex((t) => t.id === teamId)
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.ended || input.inputType !== 'tap') return
    const id = input.playerId
    const cell = Number(input.inputData?.cell)
    const r = this.logic.shoot(id, cell, this.ctx.inputTime(input), this.now)
    const p = this.ctx.player(id)
    switch (r.kind) {
      case 'locked':
        this.phone.send(id, { prompt: `🔒 ${cellLabel(r.cell)} 已經連成線鎖定了，換一格！` }, this.now)
        return
      case 'own':
        this.phone.send(id, { prompt: `${cellLabel(r.cell)} 已經是自己隊的，打別格！` }, this.now)
        return
      case 'crack':
      case 'capture': {
        const ti = this.teamIndex(r.teamId)
        const color = this.logic.teams[ti].color
        this.shots.push({ playerId: input.playerId, team: ti, cell: r.cell, at: this.now, color })
        this.ctx.audio.whoosh()
        this.ctx.after(FLIGHT, () => {
          this.hits.push({ cell: r.cell, at: this.now, color, big: r.kind === 'capture' && r.lines.length > 0 })
          if (r.kind === 'capture' && r.lines.length) this.ctx.audio.success()
          else this.ctx.audio.hit()
        })
        if (r.kind === 'crack') {
          this.phone.send(id, { prompt: `💥 ${cellLabel(r.cell)} 裂開了！再打一下就搶過來` }, this.now)
          return
        }
        if (r.lines.length) {
          r.lines.forEach((li) => this.ctx.after(FLIGHT, () => this.lineFlash.push({ cells: LINES[li], at: this.now, color })))
          const team = this.logic.teams[ti]
          team.members.forEach((m) =>
            this.phone.send(m, { prompt: `🎉 ${p?.name ?? ''} 完成賓果線！+${this.logic.linePoints}` }, this.now),
          )
        } else {
          this.phone.send(id, { prompt: r.stolen ? `🏴 搶下 ${cellLabel(r.cell)}！` : `🚩 佔下 ${cellLabel(r.cell)}！` }, this.now)
        }
        this.phone.send(id, { score: `${this.logic.captured.get(id) ?? 0} 格` }, this.now)
        return
      }
      default:
        return
    }
  }

  update(_dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      this.phone.flush(now)
      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.sendToPlayers({ prompt: '結束！看大螢幕', locked: true })
        this.ctx.end()
      }
    }
    this.shots = this.shots.filter((s) => now - s.at < FLIGHT)
    this.hits = this.hits.filter((h) => now - h.at < 0.5)
    this.lineFlash = this.lineFlash.filter((f) => now - f.at < 1.2)
    if(this.scene?.engine.renderer)this.scene.update(now,this.logic,this.shots)
    this.render()
    this.syncPhoneVisual()
  }

  private cellXY(cell: number) {
    const r = Math.floor(cell / SIZE)
    const c = cell % SIZE
    return { x: BX + c * (CELL + GAP), y: BY + r * (CELL + GAP) }
  }

  private cannonXY(team: number) {
    return team === 0 ? { x: 300, y: 930 } : { x: 1620, y: 930 }
  }

  private render() {
    const { g } = this.c
    const L = this.logic
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#ffcf6b', '#ff8a5c')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '💣 賓果砲台', 40, 47, 38, '#fff', 'left')
    draw.text(g, `連線 +${this.logic.linePoints}｜每格 +1`, 1800, 47, 30, '#fff', 'right')

    // 盤面
    if(!active3d)draw.roundRect(g, BX - 24, BY - 24, BOARD + 48, BOARD + 48, 30, 'rgba(255,255,255,0.35)', '#fff', 6)
    for (let cell = 0; cell < CELLS; cell++) {
      const c = L.board[cell]
      const { x, y } = this.cellXY(cell)
      const team = c.owner ? L.teams[this.teamIndex(c.owner)] : null
      if(!active3d)draw.roundRect(g, x, y, CELL, CELL, 18, team ? team.color : '#fffaf0', c.locked ? '#ffd23f' : '#ffffff', c.locked ? 8 : 4)
      if (c.by) {
        const p = this.ctx.player(c.by)
        if (p) draw.avatar(g, p, x + CELL / 2, y + CELL / 2 + 6, 34)
      }
      draw.text(g, cellLabel(cell), x + 10, y + 18, 22, team ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.4)', 'left')
      if (c.locked) draw.text(g, '⭐', x + CELL - 20, y + 20, 24)
      if (c.crackedBy && !c.locked) {
        g.strokeStyle = 'rgba(30,20,20,0.8)'
        g.lineWidth = 5
        g.beginPath()
        g.moveTo(x + 20, y + 30)
        g.lineTo(x + 60, y + 70)
        g.lineTo(x + 50, y + 95)
        g.lineTo(x + 110, y + 115)
        g.stroke()
        const ct = L.teams[this.teamIndex(c.crackedBy)]
        draw.text(g, '💥', x + CELL - 24, y + CELL - 24, 30, ct.color)
      }
    }
    // 連線閃光
    for (const f of this.lineFlash) {
      const k = (this.now - f.at) / 1.2
      const a = this.cellXY(f.cells[0])
      const b = this.cellXY(f.cells[f.cells.length - 1])
      g.save()
      g.globalAlpha = 1 - k
      g.strokeStyle = '#ffffff'
      g.lineWidth = 26 * (1 - k) + 6
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(a.x + CELL / 2, a.y + CELL / 2)
      g.lineTo(b.x + CELL / 2, b.y + CELL / 2)
      g.stroke()
      g.restore()
      if (k < 0.6) draw.text(g, 'BINGO！', 960, BY + BOARD / 2, 120 + 40 * k, f.color)
    }
    // 命中
    for (const h of this.hits) {
      const k = (this.now - h.at) / 0.5
      const { x, y } = this.cellXY(h.cell)
      g.beginPath()
      g.arc(x + CELL / 2, y + CELL / 2, 20 + 80 * k * (h.big ? 1.6 : 1), 0, Math.PI * 2)
      g.strokeStyle = `rgba(255,255,255,${1 - k})`
      g.lineWidth = 10
      g.stroke()
    }

    // 兩隊面板與砲台
    L.teams.forEach((t, ti) => {
      const px = ti === 0 ? 40 : 1360
      draw.roundRect(g, px, 110, 520, 700, 32, 'rgba(255,255,255,0.88)', t.color, 8)
      draw.text(g, t.name, px + 260, 160, 52, t.color)
      draw.text(g, `${L.rawTeamScore(t.id)}`, px + 260, 250, 110, t.color)
      const hc = L.handicap[t.id] ?? 1
      draw.text(g, `${L.lines.get(t.id) ?? 0} 線 × ${this.logic.linePoints} ＋ ${L.cellsOf(t.id)} 格`, px + 260, 330, 30, '#2a1d5c')
      if (hc > 1) draw.text(g, `人數補正 ×${hc.toFixed(2)} → ${(L.teamScore(t.id)).toFixed(1)}`, px + 260, 372, 24, '#7a5cff')
      const n = t.members.length
      const rowH = Math.min(96, 400 / Math.max(1, n))
      t.members.forEach((m, i) => {
        const p = this.ctx.player(m)
        if (!p) return
        const y = 400 + i * rowH + rowH / 2
        draw.avatar(g, p, px + 60, y, Math.min(32, rowH * 0.38))
        draw.text(g, p.name, px + 110, y, Math.min(32, rowH * 0.42), '#2a1d5c', 'left', 800, 215)
        draw.text(g, `${L.captured.get(m) ?? 0} 格｜${L.lineJoins.get(m) ?? 0} 線`, px + 490, y, Math.min(28, rowH * 0.38), '#2a1d5c', 'right')
      })
      if(!active3d){
      // 砲台
      const cn = this.cannonXY(ti)
      const target = this.shots.filter((s) => s.team === ti).at(-1)
      const tc = target ? this.cellXY(target.cell) : { x: 960 - CELL / 2, y: BY + BOARD / 2 - CELL / 2 }
      const ang = Math.atan2(tc.y + CELL / 2 - cn.y, tc.x + CELL / 2 - cn.x)
      g.save()
      g.translate(cn.x, cn.y)
      g.rotate(ang)
      draw.roundRect(g, 0, -22, 120, 44, 14, '#3b3b4f', '#fff', 4)
      g.restore()
      g.beginPath()
      g.arc(cn.x, cn.y, 52, 0, Math.PI * 2)
      g.fillStyle = t.color
      g.fill()
      g.lineWidth = 6
      g.strokeStyle = '#fff'
      g.stroke()
      draw.text(g, '💣', cn.x, cn.y + 4, 48)
      }
    })
    // 飛行中的砲彈
    for (const s of active3d?[]:this.shots) {
      const k = (this.now - s.at) / FLIGHT
      const from = this.cannonXY(s.team)
      const to = this.cellXY(s.cell)
      const x = draw.lerp(from.x, to.x + CELL / 2, k)
      const y = draw.lerp(from.y, to.y + CELL / 2, k) - Math.sin(k * Math.PI) * 160
      g.beginPath()
      g.arc(x, y, 18, 0, Math.PI * 2)
      g.fillStyle = '#222'
      g.fill()
      g.strokeStyle = s.color
      g.lineWidth = 6
      g.stroke()
    }

    if (this.ended) {
      const [a, b] = L.teams
      const sa = L.teamScore(a.id)
      const sb = L.teamScore(b.id)
      const msg = Math.abs(sa - sb) < 1e-9 ? '平手！' : `${sa > sb ? a.name : b.name} 獲勝！`
      draw.roundRect(g, 560, 470, 800, 160, 40, 'rgba(42,29,92,0.92)', '#fff', 6)
      draw.text(g, msg, 960, 550, 80, draw.palette.gold)
    }
  }

  pause() {}
  resume() {}
  onPlayerDisconnected() {
    // 只有離散點擊，沒有連續狀態要歸零
  }

  onPlayerReconnected(playerId: string) {
    if (!this.started || this.ended) return
    const team = this.logic.teams.find((t) => t.members.includes(playerId))
    this.ctx.sendToPlayers(
      { prompt: `你是${team?.name ?? ''}！${PROMPT}`, locked: false, rows: SIZE, cols: SIZE, score: `${this.logic.captured.get(playerId) ?? 0} 格` },
      [playerId],
    )
    this.syncPhoneVisual([playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), teams: this.logic.teamMap(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '108-bingo-cannon',
  thumbnail: '💣',
  instructions: [
    '自動分成兩隊，共用大螢幕上的 5×5 賓果盤',
    `在手機上點格子發射砲彈佔領（每人 ${COOLDOWN_MS / 1000} 秒冷卻）；對方佔的格子要打兩下才搶得過來`,
    `連成一條線（橫、直、斜）+${LINE_POINTS}（預設） 分，線上的格子鎖定不能再搶`,
    '時間到比「線數×3 + 佔格數」，人少的隊伍有補正',
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: SIZE, cols: SIZE },
  scoring: { unit: '分' },
  create: (ctx) => new BingoCannon(ctx),
})
