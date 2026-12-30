import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { START_COINS, BIG_VALUE, CoinCorralLogic, FIELD, PENS, type Coin } from './logic'
import { CoinScene } from './scene3d'

interface FloatFx {
  x: number
  y: number
  text: string
  color: string
  at: number
}

const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji"'

class CoinCorral implements MiniGame {
  private logic!: CoinCorralLogic
  private c!: Canvas2D
  private scene?: CoinScene
  private now = 0
  private started = false
  private ended = false
  private floats: FloatFx[] = []
  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()
  private lastBump = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CoinCorralLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.startCoins ?? START_COINS,
    )
    this.scene = new CoinScene(this.ctx, this.logic)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
    if(this.scene.engine.renderer)this.scene.update(0,0,this.logic)
    this.render()
  }

  private promptFor(id: string) {
    const ti = this.logic.teamOf(id)
    const t = this.logic.teams[ti]
    return `你是${t?.name ?? ''}！傾斜手機移動推板，把金幣推進${ti === 0 ? '左邊' : '右邊'}的圍欄`
  }

  private scoreFor(id: string) {
    const p = this.logic.pushers.get(id)
    return p ? `你趕進 ${p.credited} 分` : ''
  }

  start() {
    this.started = true
    for (const p of this.ctx.players) {
      this.ctx.sendToPlayers({ prompt: this.promptFor(p.id), score: this.scoreFor(p.id), locked: false }, [p.id])
      this.lastSent.set(p.id, 0)
    }
  }

  onPlayerInput(input: PlayerInput) {
    // 體感與替代搖桿（fallback）送的都是 tilt {x, y}
    if (input.inputType !== 'tilt') return
    const d = input.inputData ?? {}
    this.logic.setTilt(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const ev = this.logic.step(dt, now)
      for (const l of ev.locks) {
        this.ctx.audio.success()
        const t = this.logic.teams[l.team]
        const who = l.creditTo ? this.ctx.player(l.creditTo)?.name ?? '' : ''
        this.floats.push({
          x: l.coin.body.x,
          y: l.coin.body.y - 40,
          text: `+${l.coin.value}${who ? ` ${who.slice(0, 4)}` : ''}`,
          color: t.color,
          at: now,
        })
        if (l.creditTo) this.dirty.add(l.creditTo)
      }
      if (ev.spawned.length) this.ctx.audio.beep(990, 0.06, 'sine', 0.1)
      if (ev.bumps && now - this.lastBump > 0.2) {
        this.lastBump = now
        this.ctx.audio.hit()
      }
      for (const id of this.dirty) {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        this.ctx.sendToPlayers({ score: this.scoreFor(id) }, [id])
      }
      this.floats = this.floats.filter((f) => now - f.at < 1)
      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.sendToPlayers({ locked: true })
        this.ctx.end()
      }
    }
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic)
    this.render()
  }

  private render() {
    const { g } = this.c
    if(this.scene?.engine.renderer){
      g.clearRect(0,0,this.c.width,this.c.height)
      PENS.forEach(p=>{
        const t=this.logic.teams[p.team]
        if(t){
          const pt=this.scene!.projectLogic(p.inner.x+p.inner.w/2,p.inner.y+p.inner.h+40,0.4)
          draw.text(g,`${t.name}圍欄`,pt.x,pt.y,28,t.color,'center',900)
        }
      })
      this.logic.coins.forEach(c=>{
        if(c.value>1){
          const pt=this.scene!.projectLogic(c.body.x,c.body.y,0.45)
          draw.text(g,String(c.value),pt.x,pt.y,26,'#7a4a00','center',900)
        }
      })
    }else{
      draw.clear(g, '#bde8a4', '#86c96b')
      this.drawField(g)
      for (const c of this.logic.coins) this.drawCoin(g, c)
      for (const p of this.ctx.players) this.drawPusher(g, p)
    }
    for (const f of this.floats) {
      const age = this.now - f.at
      const pt = this.scene?.engine.renderer ? this.scene.projectLogic(f.x, f.y, 1.5 + age * 1.4) : { x: f.x, y: f.y - age * 60 }
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      g.font = '900 38px "PingFang TC","Noto Sans TC",system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(0,0,0,0.55)'
      g.strokeText(f.text, pt.x, pt.y)
      g.fillStyle = f.color
      g.fillText(f.text, pt.x, pt.y)
      g.restore()
    }
    this.drawScoreboard(g)
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
  }

  private drawField(g: CanvasRenderingContext2D) {
    const w = FIELD.right - FIELD.left
    const h = FIELD.bottom - FIELD.top
    // 草地條紋
    g.save()
    g.beginPath()
    g.roundRect(FIELD.left, FIELD.top, w, h, 20)
    g.clip()
    for (let k = 0; k < 12; k++) {
      g.fillStyle = k % 2 ? '#7cc95e' : '#8ed46e'
      g.fillRect(FIELD.left + (k * w) / 12, FIELD.top, w / 12 + 1, h)
    }
    // 中央噴泉
    const cx = (FIELD.left + FIELD.right) / 2
    const cy = (FIELD.top + FIELD.bottom) / 2
    g.beginPath()
    g.arc(cx, cy, 70, 0, Math.PI * 2)
    g.fillStyle = '#a8dadc'
    g.fill()
    g.lineWidth = 10
    g.strokeStyle = '#e9d8a6'
    g.stroke()
    g.font = `56px ${EMOJI_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('⛲', cx, cy)
    // 圍欄內部
    PENS.forEach((pen) => {
      const t = this.logic.teams[pen.team]
      if (!t) return
      g.fillStyle = t.color + '44'
      g.fillRect(pen.inner.x, pen.inner.y, pen.inner.w, pen.inner.h)
      // 圈到的金幣堆
      const locked = this.logic.locked.filter((l) => l.team === pen.team)
      locked.forEach((l, k) => {
        const cols = 6
        const col = k % cols
        const row = Math.floor(k / cols) % 9
        const layer = Math.floor(k / (cols * 9))
        const x = pen.team === 0 ? pen.inner.x + 30 + col * 38 : pen.inner.x + pen.inner.w - 30 - col * 38
        const y = pen.inner.y + 30 + row * 42 - layer * 8
        const pop = Math.min(1, (this.now - l.at) / 0.25)
        g.font = `${Math.round((l.value >= BIG_VALUE ? 40 : 30) * (0.5 + pop * 0.5))}px ${EMOJI_FONT}`
        g.fillText(l.value >= BIG_VALUE ? '💰' : '🪙', x, y)
      })
      draw.text(g, `${t.name}圍欄`, pen.inner.x + pen.inner.w / 2, pen.inner.y + pen.inner.h + 50, 28, t.color, 'center', 900)
    })
    g.restore()
    // 木頭圍欄
    for (const pen of PENS) {
      if (!this.logic.teams[pen.team]) continue
      for (const f of pen.fences) {
        draw.roundRect(g, f.x, f.y, f.w, f.h, 8, '#a0522d', '#5c2e0e', 3)
        for (let x = f.x + 12; x < f.x + f.w; x += 40) {
          draw.roundRect(g, x, f.y - 10, 12, f.h + 20, 4, '#c97b46', '#5c2e0e', 2)
        }
      }
      // 開口標示
      const t = this.logic.teams[pen.team]
      g.save()
      g.setLineDash([16, 12])
      g.strokeStyle = t.color
      g.lineWidth = 6
      g.beginPath()
      g.moveTo(pen.mouthX, pen.inner.y)
      g.lineTo(pen.mouthX, pen.inner.y + pen.inner.h)
      g.stroke()
      g.restore()
    }
    draw.roundRect(g, FIELD.left, FIELD.top, w, h, 20, undefined, '#5c2e0e', 8)
  }

  private drawCoin(g: CanvasRenderingContext2D, c: Coin) {
    const { x, y, r } = c.body
    const age = this.now - c.spawnedAt
    const pop = age < 0.25 ? 0.4 + (age / 0.25) * 0.6 : 1
    const spin = Math.cos(this.now * 6 + c.id) * 0.25 + 0.75
    g.save()
    g.translate(x, y)
    g.beginPath()
    g.ellipse(0, r * 0.7, r * 0.9, r * 0.35, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(40,60,20,0.25)'
    g.fill()
    g.scale(pop * spin, pop)
    g.beginPath()
    g.arc(0, 0, r, 0, Math.PI * 2)
    g.fillStyle = c.value > 1 ? '#ffb703' : '#ffd23f'
    g.fill()
    g.lineWidth = 4
    g.strokeStyle = '#b8860b'
    g.stroke()
    g.beginPath()
    g.arc(0, 0, r * 0.65, 0, Math.PI * 2)
    g.strokeStyle = 'rgba(184,134,11,0.6)'
    g.lineWidth = 3
    g.stroke()
    g.restore()
    if (c.value > 1) draw.text(g, `${c.value}`, x, y + 1, 26, '#7a4a00', 'center', 900)
    // 最後碰到的人的顏色小點
    if (c.lastToucher) {
      const p = this.ctx.player(c.lastToucher)
      if (p) {
        g.beginPath()
        g.arc(x + r * 0.7, y - r * 0.7, 7, 0, Math.PI * 2)
        g.fillStyle = p.hex
        g.fill()
      }
    }
  }

  private drawPusher(g: CanvasRenderingContext2D, p: GameContext['players'][number]) {
    const pu = this.logic.pushers.get(p.id)
    if (!pu) return
    const { x, y, r } = pu.body
    const t = this.logic.teams[pu.team]
    g.beginPath()
    g.ellipse(x, y + r * 0.85, r, r * 0.35, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(30,50,10,0.25)'
    g.fill()
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = 'rgba(255,255,255,0.85)'
    g.fill()
    g.lineWidth = 10
    g.strokeStyle = t.color
    g.stroke()
    draw.avatar(g, p, x, y, r * 0.55)
    const w = Math.max(70, Math.min(130, p.name.length * 18 + 24))
    draw.roundRect(g, x - w / 2, y + r + 4, w, 26, 13, t.color)
    draw.text(g, p.name, x, y + r + 17, 17, '#fff', 'center', 800, w - 12)
  }

  private drawScoreboard(g: CanvasRenderingContext2D) {
    const adj = this.logic.adjustedTeamScores()
    this.logic.teams.forEach((t, i) => {
      // 右上角留給共用設定齒輪，右側計分板不可伸進去（否則分數被遮住）。
      const x = i === 0 ? 40 : 1800 - 520
      draw.roundRect(g, x, 18, 520, 80, 22, 'rgba(255,255,255,0.95)', t.color, 6)
      draw.text(g, `🐑 ${t.name}`, x + 24, 58, 34, t.color, 'left', 900)
      // 每行最多兩人；隊分可能帶小數，名單只用分數左邊剩下的寬度，每人平分，兩個名字都看得到
      const measure = draw.canvasMeasure(g, 700)
      const room = 284 - draw.canvasMeasure(g, 900)(`${adj[i]}`, 46)
      const names = t.members.map((id) => this.ctx.player(id)?.name ?? '')
      const lines = [names.slice(0, 2), names.slice(2)].filter((l) => l.length)
      lines.forEach((l, k) => {
        const each = (room - 16 * (l.length - 1)) / l.length
        const size = Math.min(...l.map((n) => draw.fitLabel(measure, n, each, 20, 14).size))
        const line = l.map((n) => draw.fitLabel(measure, n, each, size, size).text).join('・')
        draw.text(g, line, x + 200, 58 + (k - (lines.length - 1) / 2) * 26, size, '#555', 'left', 700)
      })
      draw.text(g, `${adj[i]}`, x + 496, 58, 46, '#3a2a10', 'right', 900)
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.onDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    if (!this.started || this.ended) return
    this.ctx.sendToPlayers({ prompt: this.promptFor(playerId), score: this.scoreFor(playerId), locked: false }, [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return {
      scores: this.logic.scores(),
      teams: this.logic.teamMap(),
      details: this.logic.details(),
    }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '091-coin-corral',
  thumbnail: '🐑',
  instructions: [
    '傾斜手機移動你的大圓推板（也可以改用按鍵搖桿），紅隊圍欄在左、藍隊在右',
    `把滾來滾去的金幣推進自己隊的圍欄，進欄就鎖定！大金幣 ${BIG_VALUE} 分，中央噴泉會一直補金幣`,
    '圈到最多的隊伍獲勝；金幣算在最後碰到它的己隊隊員頭上，人少的隊伍有分數補正',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new CoinCorral(ctx),
})
