import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  BASE_ANGLES,
  BASE_HALF,
  CARRY_MAX,
  CX,
  CY,
  DISC_R,
  GEM_VALUE,
  ITEM_R,
  STAR_VALUE,
  TurntableLogic,
  type Item,
} from './logic'
import { TurntableScene } from './scene3d'

interface FloatFx {
  x: number
  y: number
  text: string
  color: string
  at: number
}

const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji"'

class Turntable implements MiniGame {
  private logic!: TurntableLogic
  private c!: Canvas2D
  private scene?: TurntableScene
  private now = 0
  private started = false
  private ended = false
  private floats: FloatFx[] = []
  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()
  private lastHitSound = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TurntableLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.starPoints,
    )
    this.scene = new TurntableScene(this.ctx, this.logic)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
    this.scene.update(0,0,this.logic)
    this.render()
  }

  private promptFor(id: string) {
    const ti = this.logic.teamOf(id)
    const t = this.logic.teams[ti]
    const side = BASE_ANGLES[ti] === 0 ? '右邊' : '左邊'
    return `你是${t?.name ?? ''}！撿寶物送回${side}的基地，小心盤子在轉、別被撞`
  }

  private scoreFor(id: string) {
    const r = this.logic.runners.get(id)
    return r ? `手上 ${r.carry.length}/${CARRY_MAX}・已送回 ${r.delivered} 分` : ''
  }

  start() {
    this.started = true
    for (const p of this.ctx.players) {
      this.ctx.sendToPlayers({ prompt: this.promptFor(p.id), score: this.scoreFor(p.id), locked: false }, [p.id])
      this.lastSent.set(p.id, 0)
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const ev = this.logic.step(dt, now)
      for (const p of ev.picks) {
        this.ctx.audio.beep(p.item.kind === 'gem' ? 1100 : 820, 0.07, 'sine', 0.14)
        this.dirty.add(p.playerId)
      }
      for (const dl of ev.delivers) {
        this.ctx.audio.success()
        const r = this.logic.runners.get(dl.playerId)!
        this.floats.push({ x: r.body.x, y: r.body.y - 40, text: `+${dl.value}`, color: this.logic.teams[dl.team].color, at: now })
        this.dirty.add(dl.playerId)
      }
      for (const d of ev.drops) {
        this.ctx.audio.fail()
        this.floats.push({ x: d.x, y: d.y - 40, text: `掉了 ${d.count} 個！`, color: '#ff4d4d', at: now })
        this.dirty.add(d.playerId)
      }
      if (ev.hits.length && now - this.lastHitSound > 0.15) {
        this.lastHitSound = now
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
    this.scene?.update(dt,now,this.logic)
    this.render()
  }

  private render() {
    const { g } = this.c
    if(this.scene?.engine.renderer){
      g.clearRect(0,0,this.c.width,this.c.height)
      this.logic.teams.forEach((t,i)=>{
        const a=BASE_ANGLES[i]
        const pt=this.scene!.projectLogic(CX+Math.cos(a)*(DISC_R+135),CY+Math.sin(a)*(DISC_R+135),2.7)
        draw.roundRect(g,pt.x-82,pt.y-22,164,44,14,'rgba(255,255,255,0.9)',t.color,4)
        draw.text(g,`${t.name}基地`,pt.x,pt.y,26,t.color,'center',900)
      })
      const omega=this.logic.omega
      draw.roundRect(g,CX-150,1028,300,40,20,'rgba(0,0,0,0.65)')
      draw.text(g,Math.abs(omega)<0.06?'幾乎停住':`${omega>0?'順時針':'逆時針'} ${Math.abs(omega*10).toFixed(1)}`,CX,1048,24,'#fff')
    }else{
      draw.clear(g, '#ffe5b4', '#ffb4a2')
      this.drawBases(g)
      this.drawDisc(g)
      for (const it of this.logic.items) this.drawItem(g, it)
      const players = [...this.ctx.players].sort(
        (a, b) => (this.logic.runners.get(a.id)?.body.y ?? 0) - (this.logic.runners.get(b.id)?.body.y ?? 0),
      )
      for (const p of players) this.drawRunner(g, p)
    }
    for (const f of this.floats) {
      const age = this.now - f.at
      const pt = this.scene?.engine.renderer ? this.scene.projectLogic(f.x, f.y, 1.8) : { x: f.x, y: f.y }
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      g.font = '900 42px "PingFang TC","Noto Sans TC",system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(0,0,0,0.6)'
      g.strokeText(f.text, pt.x, pt.y - age * 60)
      g.fillStyle = f.color
      g.fillText(f.text, pt.x, pt.y - age * 60)
      g.restore()
    }
    this.drawScoreboard(g)
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
  }

  private drawBases(g: CanvasRenderingContext2D) {
    this.logic.teams.forEach((t, i) => {
      const a = BASE_ANGLES[i]
      // 盤外的基地月台
      g.beginPath()
      g.arc(CX, CY, DISC_R + 70, a - BASE_HALF, a + BASE_HALF)
      g.arc(CX, CY, DISC_R - 6, a + BASE_HALF, a - BASE_HALF, true)
      g.closePath()
      g.fillStyle = t.color
      g.fill()
      g.lineWidth = 6
      g.strokeStyle = '#fff'
      g.stroke()
      const bx = CX + Math.cos(a) * (DISC_R + 120)
      const by = CY + Math.sin(a) * (DISC_R + 120)
      g.font = `64px ${EMOJI_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('🏠', bx, by - 20)
      draw.text(g, `${t.name}基地`, bx, by + 40, 30, t.color, 'center', 900)
    })
  }

  private drawDisc(g: CanvasRenderingContext2D) {
    g.save()
    g.translate(CX, CY)
    // 陰影
    g.beginPath()
    g.arc(10, 16, DISC_R, 0, Math.PI * 2)
    g.fillStyle = 'rgba(80,40,20,0.25)'
    g.fill()
    g.rotate(this.logic.angle)
    const slices = 12
    for (let k = 0; k < slices; k++) {
      g.beginPath()
      g.moveTo(0, 0)
      g.arc(0, 0, DISC_R, (k / slices) * Math.PI * 2, ((k + 1) / slices) * Math.PI * 2)
      g.closePath()
      g.fillStyle = k % 2 ? '#fff3c4' : '#ffd97a'
      g.fill()
    }
    for (const rr of [DISC_R * 0.35, DISC_R * 0.7]) {
      g.beginPath()
      g.arc(0, 0, rr, 0, Math.PI * 2)
      g.strokeStyle = 'rgba(200,120,30,0.35)'
      g.lineWidth = 5
      g.stroke()
    }
    // 盤邊箭頭標示旋轉
    for (let k = 0; k < 8; k++) {
      g.save()
      g.rotate((k / 8) * Math.PI * 2)
      g.translate(DISC_R - 22, 0)
      g.rotate(this.logic.omega >= 0 ? Math.PI / 2 : -Math.PI / 2)
      g.beginPath()
      g.moveTo(10, 0)
      g.lineTo(-8, -9)
      g.lineTo(-8, 9)
      g.closePath()
      g.fillStyle = 'rgba(200,100,20,0.6)'
      g.fill()
      g.restore()
    }
    g.beginPath()
    g.arc(0, 0, DISC_R, 0, Math.PI * 2)
    g.lineWidth = 10
    g.strokeStyle = '#c8721e'
    g.stroke()
    g.beginPath()
    g.arc(0, 0, 34, 0, Math.PI * 2)
    g.fillStyle = '#c8721e'
    g.fill()
    g.restore()
    // 轉速表
    const rpm = this.logic.omega
    const label = Math.abs(rpm) < 0.06 ? '幾乎停住' : `${rpm > 0 ? '順時針' : '逆時針'} ${Math.abs(rpm * 10).toFixed(1)}`
    draw.roundRect(g, CX - 130, 1028, 260, 40, 20, 'rgba(0,0,0,0.35)')
    draw.text(g, `🌀 ${label}`, CX, 1048, 24, '#fff', 'center', 800)
  }

  private drawItem(g: CanvasRenderingContext2D, it: Item) {
    const age = this.now - it.spawnedAt
    const pop = age < 0.25 ? 0.4 + (age / 0.25) * 0.6 : 1
    const locked = it.lockOwner && this.now < it.lockUntil
    g.save()
    g.translate(it.x, it.y)
    g.scale(pop, pop)
    g.beginPath()
    g.arc(0, 0, ITEM_R + 6, 0, Math.PI * 2)
    g.fillStyle = it.kind === 'gem' ? 'rgba(76,201,240,0.45)' : 'rgba(255,214,10,0.45)'
    g.fill()
    if (locked) {
      g.globalAlpha = 0.7 + 0.3 * Math.sin(this.now * 20)
    }
    g.font = `${ITEM_R * 2}px ${EMOJI_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(it.kind === 'gem' ? '💎' : '⭐', 0, 2)
    g.restore()
  }

  private drawRunner(g: CanvasRenderingContext2D, p: GameContext['players'][number]) {
    const r = this.logic.runners.get(p.id)
    if (!r) return
    const { x, y } = r.body
    const team = this.logic.teams[r.team]
    const shield = this.now < r.shieldUntil
    g.beginPath()
    g.ellipse(x, y + r.body.r * 0.8, r.body.r, r.body.r * 0.4, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(80,40,10,0.25)'
    g.fill()
    g.beginPath()
    g.arc(x, y, r.body.r + 7, 0, Math.PI * 2)
    g.fillStyle = team.color
    g.fill()
    g.save()
    if (shield && Math.floor(this.now * 12) % 2 === 0) g.globalAlpha = 0.5
    draw.avatar(g, p, x, y, r.body.r)
    g.restore()
    // 手上的寶物疊在頭上
    r.carry.forEach((it, k) => {
      g.font = `30px ${EMOJI_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(it.kind === 'gem' ? '💎' : '⭐', x - 22 + k * 22, y - r.body.r - 22)
    })
    const w = Math.max(64, Math.min(120, p.name.length * 18 + 20))
    draw.roundRect(g, x - w / 2, y + r.body.r + 8, w, 24, 12, 'rgba(0,0,0,0.55)')
    draw.text(g, p.name, x, y + r.body.r + 20, 16, '#fff', 'center', 700, w - 12)
  }

  private drawScoreboard(g: CanvasRenderingContext2D) {
    const adj = this.logic.adjustedTeamScores()
    this.logic.teams.forEach((t, i) => {
      const left = BASE_ANGLES[i] !== 0
      // 右上角留給共用設定齒輪，右側計分板不可伸進去（否則分數被遮住）。
      const x = left ? 30 : 1800 - 520
      draw.roundRect(g, x, 20, 520, 76, 22, 'rgba(255,255,255,0.94)', t.color, 6)
      draw.text(g, t.name, x + 24, 58, 34, t.color, 'left', 900)
      draw.text(g, `${adj[i]} 分`, x + 496, 58, 44, '#3a2a10', 'right', 900)
      // 成員名單
      t.members.forEach((id, k) => {
        const p = this.ctx.player(id)
        const r = this.logic.runners.get(id)
        if (!p || !r) return
        const yy = 130 + k * 46
        const xx = left ? 40 : 1790
        const line = draw.fitNameLine(draw.canvasMeasure(g, 800), p.name, (n) => `${n} ${r.delivered}`, 320, 22)
        draw.roundRect(g, left ? xx - 6 : xx - 386, yy - 21, 392, 42, 21, 'rgba(255,255,255,0.86)')
        draw.avatar(g, p, left ? xx + 18 : xx - 18, yy, 18)
        draw.text(g, line.text, left ? xx + 44 : xx - 44, yy, line.size, '#3a2a10', left ? 'left' : 'right')
      })
    })
    draw.roundRect(g, CX - 150, 76, 300, 40, 20, 'rgba(255,255,255,0.86)')
    draw.text(g, `⭐ ${this.logic.starPoints} 分　💎 ${GEM_VALUE} 分`, CX, 96, 24, '#7a3e00', 'center', 800)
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
  gameId: '090-turntable',
  thumbnail: '🌀',
  instructions: [
    '兩隊共用一個會轉的大圓盤，轉速會一直變，有時還會反轉！站著不動也會被盤子帶走',
    `用搖桿撿盤上的寶物（⭐ ${STAR_VALUE}（預設） 分、💎 ${GEM_VALUE} 分，最多拿 ${CARRY_MAX} 個），送回盤邊自己隊的基地才算分`,
    '高速撞到人會讓手上的寶物掉出來！隊伍總分高的隊獲勝，個人貢獻看自己送回的分數',
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new Turntable(ctx),
})
