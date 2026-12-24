import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import {
  BOSS_R,
  DIVE_RADIUS,
  FIELD,
  JUMP_TIME,
  NEEDLE_R,
  PLAYER_R,
  REST_TIME,
  StingerStompLogic,
  type Hero,
} from './logic'
import { QueenLabels } from './nameplates'
import { BeeScene } from './scene3d'
import { PlayerSender } from './send'

interface Fx {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  color: string
  r: number
}
interface Popup {
  id: string
  x: number
  y: number
  text: string
  color: string
  at: number
}

class StingerStompGame implements MiniGame {
  private logic!: StingerStompLogic
  private c!: Canvas2D
  private scene?: BeeScene
  private sender!: PlayerSender
  private now = 0
  private started = false
  private fx: Fx[] = []
  private labels = new QueenLabels()
  private popups: Popup[] = []
  private shake = 0
  private flowers: { x: number; y: number; c: string; s: number }[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new StingerStompLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.victoryBonus,
    )
    this.sender = new PlayerSender(this.ctx)
    const colors = ['#ff8fc7', '#ffffff', '#ffd23f', '#b48bff']
    for (let i = 0; i < 70; i++) {
      this.flowers.push({
        x: FIELD.left + this.ctx.random() * (FIELD.right - FIELD.left),
        y: FIELD.top + this.ctx.random() * (FIELD.bottom - FIELD.top),
        c: colors[i % colors.length],
        s: 5 + this.ctx.random() * 5,
      })
    }
    this.scene=new BeeScene(this.ctx,this.flowers)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
  }

  private get isDragon() {
    return this.scene?.engine.canvas.dataset.artStyle === 'detailed'
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: this.isDragon ? '躲開紅圈與龍炎彈！赤龍降落喘氣時按「跳」踩牠背！' : '躲開毒針和紅圈，蜂后落地亮起金環時按「跳」踩牠！',
      score: '踩踏 0',
      locked: false,
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (input.inputType === 'press' && input.inputData?.id === 'a' && this.started) {
      if (this.logic.jump(input.playerId, this.now)) this.ctx.audio.beep(520, 0.08, 'square', 0.08)
    }
  }

  private statusOf(h: Hero) {
    return `踩踏 ${h.stomps} · 被擊中 ${h.hits}`
  }

  update(dt: number, now: number) {
    this.now = now
    const sdt = Math.min(Math.max(dt, 0), 0.1)
    if (this.started && !this.logic.ended) {
      const ev = this.logic.step(sdt, now)
      if (ev.volley) this.ctx.audio.whoosh()
      if (ev.warnStart) this.ctx.audio.beep(300, 0.25, 'sawtooth', 0.1)
      if (ev.diveImpact) {
        this.ctx.audio.hit()
        this.shake = 14
        this.burst(ev.diveImpact.x, ev.diveImpact.y, 26, '#c8a46a', 420)
      }
      if (ev.restStart) {
        this.ctx.sendToPlayers({ prompt: this.isDragon ? '🐉 赤龍降落喘氣！快跳到牠背上！' : '🐝 蜂后降落喘氣！快跳到牠背上！' })
      }
      for (const s of ev.stomps) {
        const p = this.ctx.player(s.id)
        this.ctx.audio.beep(880, 0.1, 'triangle', 0.2)
        this.burst(s.x, s.y, 14, '#ffd23f', 320)
        this.shake = Math.max(this.shake, 6)
        this.popups.push({ id: s.id, x: s.x, y: s.y - 60, text: `🦶 ${p?.name ?? ''} -1`, color: '#ffd23f', at: now })
        const h = this.logic.heroes.get(s.id)!
        this.sender.send(s.id, { prompt: '漂亮的踩踏！再跳一次！', score: this.statusOf(h) })
      }
      for (const hit of ev.hits) {
        this.ctx.audio.fail()
        this.burst(hit.x, hit.y, 10, '#ffffff', 220)
        const h = this.logic.heroes.get(hit.id)!
        this.sender.send(hit.id, {
          prompt: hit.cause === 'dive' ? '💫 被俯衝壓到，暈 1.5 秒…' : '💫 被毒針刺中，暈 1.5 秒…',
          score: this.statusOf(h),
        })
      }
      if (ev.defeated) {
        this.ctx.audio.success()
        this.burst(this.logic.boss.x, this.logic.boss.y, 60, '#ffd23f', 600)
        this.ctx.sendToPlayers({ prompt: `🏆 打倒${this.isDragon ? '赤紅巨龍' : '嗡嗡女王'}了！全員 +${this.logic.victoryBonus}` })
      }
      if (this.logic.isOver(now)) this.ctx.end()
    }
    this.shake = Math.max(0, this.shake - sdt * 40)
    for (const f of this.fx) {
      f.life += sdt
      f.x += f.vx * sdt
      f.y += f.vy * sdt
      f.vx *= Math.exp(-3 * sdt)
      f.vy *= Math.exp(-3 * sdt)
    }
    this.fx = this.fx.filter((f) => f.life < f.max)
    this.popups = this.popups.filter((p) => now - p.at < 1.2)
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic)
    this.render()
  }

  private burst(x: number, y: number, n: number, color: string, speed: number) {
    for (let i = 0; i < n; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const sp = speed * (0.3 + this.ctx.random() * 0.7)
      this.fx.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.4 + this.ctx.random() * 0.3, color, r: 4 + this.ctx.random() * 6 })
    }
  }

  private render() {
    const g = this.c.g
    const L = this.logic
    const b = L.boss
    const active3d=!!this.scene?.engine.renderer
    const queenBounds = active3d ? this.scene?.queenBounds : undefined
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#8fd16a', '#5aa944')
    g.save()
    if (this.shake > 0) g.translate((this.ctx.random() - 0.5) * this.shake, (this.ctx.random() - 0.5) * this.shake)

    if(!active3d){
    // 草地與花
    draw.roundRect(g, FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top, 30, '#7cc95a', '#4f8f36', 8)
    for (const f of this.flowers) {
      g.fillStyle = f.c
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        g.beginPath()
        g.arc(f.x + Math.cos(a) * f.s, f.y + Math.sin(a) * f.s, f.s * 0.7, 0, Math.PI * 2)
        g.fill()
      }
      g.fillStyle = '#ffb02e'
      g.beginPath()
      g.arc(f.x, f.y, f.s * 0.6, 0, Math.PI * 2)
      g.fill()
    }

    }
    if (!active3d) {
    // 俯衝預告紅圈（3D 模式已改由 3D 地面光環精準繪製）
    if (b.state === 'warn' || b.state === 'dive') {
      const p = b.state === 'warn' ? Math.min(1, b.t / b.dur) : 1
      g.fillStyle = 'rgba(255,40,40,0.22)'
      g.beginPath()
      g.arc(b.tx, b.ty, DIVE_RADIUS, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = 'rgba(255,40,40,0.35)'
      g.beginPath()
      g.arc(b.tx, b.ty, DIVE_RADIUS * p, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = '#ff2b2b'
      g.lineWidth = 8
      g.setLineDash([24, 14])
      g.beginPath()
      g.arc(b.tx, b.ty, DIVE_RADIUS, 0, Math.PI * 2)
      g.stroke()
      g.setLineDash([])
      draw.text(g, '⚠', b.tx, b.ty, 70, '#ff2b2b')
    }

    // 喘氣時的踩踏提示圈
    if (b.state === 'rest') {
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 12)
      g.strokeStyle = `rgba(255,255,120,${0.5 + pulse * 0.5})`
      g.lineWidth = 10
      g.beginPath()
      g.arc(b.x, b.y, BOSS_R + 18 + pulse * 8, 0, Math.PI * 2)
      g.stroke()
    }
    }

    if(!active3d){
    // 魔王影子
    const alt = L.altitude()
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.beginPath()
    g.ellipse(b.x, b.y + 20, BOSS_R * (1 - alt * 0.35), BOSS_R * 0.5 * (1 - alt * 0.35), 0, 0, Math.PI * 2)
    g.fill()

    // 玩家（地面上的先畫，空中的後畫）
    const players = [...this.ctx.players].sort((a, c) => (L.heroes.get(a.id)!.air > 0 ? 1 : 0) - (L.heroes.get(c.id)!.air > 0 ? 1 : 0))
    const airborne = players.filter((p) => L.heroes.get(p.id)!.air > 0)
    for (const p of players) if (L.heroes.get(p.id)!.air <= 0) this.drawHero(g, p, L.heroes.get(p.id)!)

    // 魔王本體
    this.drawBee(g, b.x, b.y - alt * 140, 1 + alt * 0.12, b.state === 'rest' || b.state === 'defeated')

    for (const p of airborne) this.drawHero(g, p, L.heroes.get(p.id)!)

    // 毒針
    for (const n of L.needles) {
      const a = Math.atan2(n.vy, n.vx)
      g.save()
      g.translate(n.x, n.y)
      g.rotate(a)
      g.fillStyle = '#3a2a10'
      g.beginPath()
      g.moveTo(NEEDLE_R * 2.4, 0)
      g.lineTo(-NEEDLE_R * 1.6, -NEEDLE_R * 0.7)
      g.lineTo(-NEEDLE_R * 1.6, NEEDLE_R * 0.7)
      g.closePath()
      g.fill()
      g.strokeStyle = '#ffe066'
      g.lineWidth = 3
      g.stroke()
      g.restore()
    }

    }else{
      for(const p of this.ctx.players){
        const h=L.heroes.get(p.id)!
        if(h.stun>0 && !queenBounds){
          const pt=this.scene!.projectLogic(h.x,h.y,2.8)
          draw.text(g,'💫',pt.x,pt.y,32)
        }
      }
      if(b.state==='warn'||b.state==='dive'){
        const pt=this.scene!.projectLogic(b.tx,b.ty,0.4)
        draw.text(g,'⚠',pt.x,pt.y,64,'#ff2b2b')
      }
      // The dragon already has a gold target ring and the countdown in the HUD.
      if (b.state === 'rest' && !this.scene!.engine.canvas.dataset.bossRig) {
        const pt=this.scene!.projectLogic(b.x,b.y,3.4)
        draw.text(g,'🦶 喘氣中！快踩！',pt.x,pt.y,34,'#fef08a')
      }
    }
    for (const f of this.fx) {
      const pt = active3d ? this.scene!.projectLogic(f.x, f.y, 1.0) : f
      g.globalAlpha = 1 - f.life / f.max
      g.fillStyle = f.color
      g.beginPath()
      g.arc(pt.x, pt.y, f.r, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1
    if (!queenBounds) for (const p of this.popups) {
      const t = this.now - p.at
      const pt = active3d ? this.scene!.projectLogic(p.x, p.y, 1.8 + t * 1.5) : { x: p.x, y: p.y - t * 60 }
      g.globalAlpha = Math.max(0, 1 - t / 1.2)
      draw.text(g, p.text, pt.x, pt.y, 34, p.color)
    }
    g.globalAlpha = 1
    g.restore()

    // Draw after shake so the badges stay registered to the actual WebGL view.
    if (queenBounds) {
      const tags = this.ctx.players.map(p => ({
        ...this.scene!.labelAnchor(p.id),
        name: p.name,
        hex: p.hex,
        hit: this.popups.some(event => event.id === p.id && this.now - event.at < 0.48),
        stunned: L.heroes.get(p.id)!.stun > 0,
      }))
      this.labels.draw(g, tags, queenBounds)
    }

    // HUD
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.roundRect(g, 80, 84, 760, 50, 25, this.isDragon ? 'rgba(0,0,0,0.4)' : '#331b36')
    const ratio = b.hp / b.maxHp
    draw.roundRect(g, 86, 90, Math.max(40, 748 * ratio), 38, 19, ratio < 0.5 ? '#ff5c5c' : '#ffb02e')
    const isDragon = this.isDragon
    if (!isDragon) draw.roundRect(g, 272, 86, 376, 44, 22, '#361b36')
    draw.text(g, `${isDragon ? '🐉 赤紅巨龍' : '🐝 嗡嗡女王'} ${b.hp} / ${b.maxHp}`, 460, 110, 28, '#fff')
    const label =
      b.state === 'rest'
        ? `🦶 喘氣中！快踩！ ${Math.max(0, REST_TIME - b.t).toFixed(1)}s`
        : b.state === 'warn'
          ? '⚠ 俯衝來了！離開紅圈或跳起來'
          : b.state === 'defeated'
            ? (isDragon ? '🏆 巨龍倒下了！' : '🏆 蜂后倒下了！')
            : L.enraged
              ? isDragon
                ? '😡 赤龍發怒：龍炎彈加倍！'
                : '😡 蜂后狂暴！小心密集毒針'
              : isDragon
                ? '🐉 躲開龍炎彈，等赤龍俯衝'
                : '🐝 躲開毒針，等魔王俯衝'
    if (!isDragon) draw.roundRect(g, 1155, 78, 690, 64, 32, 'rgba(40,15,41,.87)')
    draw.text(g, label, 1500, 110, 34, '#fff')
    if (b.state === 'defeated') {
      draw.roundRect(g, 560, 440, 800, 200, 40, 'rgba(0,0,0,0.55)')
      draw.text(g, '🏆 合作成功！', 960, 510, 80, '#ffd23f')
      draw.text(g, `全員 +${L.victoryBonus} 分`, 960, 590, 40, '#fff')
    }
  }

  private drawHero(g: CanvasRenderingContext2D, p: RosterPlayer, h: Hero) {
    const lift = h.air > 0 ? Math.sin((1 - h.air / JUMP_TIME) * Math.PI) * 70 : 0
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.beginPath()
    g.ellipse(h.x, h.y + PLAYER_R * 0.7, PLAYER_R * (1 - lift / 200), PLAYER_R * 0.4, 0, 0, Math.PI * 2)
    g.fill()
    const blink = h.invuln > 0 && h.stun <= 0 && Math.floor(this.now * 12) % 2 === 0
    g.globalAlpha = blink ? 0.45 : 1
    draw.avatar(g, p, h.x, h.y - lift, PLAYER_R * (1 + lift / 300))
    g.globalAlpha = 1
    if (h.stun > 0) {
      for (let k = 0; k < 3; k++) {
        const a = this.now * 5 + (k / 3) * Math.PI * 2
        draw.text(g, '⭐', h.x + Math.cos(a) * 40, h.y - PLAYER_R - 20 + Math.sin(a) * 12, 22)
      }
    }
    draw.text(g, p.name.slice(0, 5), h.x, h.y - lift + PLAYER_R + 20, 22, '#fff')
  }

  /** 原創造型：戴王冠、圓滾滾的條紋巨蜂 */
  private drawBee(g: CanvasRenderingContext2D, x: number, y: number, scale: number, tired: boolean) {
    const R = BOSS_R * scale
    const flap = tired ? Math.sin(this.now * 4) * 0.15 : Math.sin(this.now * 40) * 0.5
    g.save()
    g.translate(x, y)
    // 翅膀
    g.fillStyle = 'rgba(220,245,255,0.75)'
    g.strokeStyle = '#8ecae6'
    g.lineWidth = 4
    for (const s of [-1, 1]) {
      g.save()
      g.rotate(s * (0.5 + flap))
      g.beginPath()
      g.ellipse(s * R * 0.75, -R * 0.55, R * 0.7, R * 0.38, s * 0.4, 0, Math.PI * 2)
      g.fill()
      g.stroke()
      g.restore()
    }
    // 毒針
    g.fillStyle = '#3a2a10'
    g.beginPath()
    g.moveTo(-R * 0.18, R * 0.82)
    g.lineTo(R * 0.18, R * 0.82)
    g.lineTo(0, R * 1.2)
    g.closePath()
    g.fill()
    // 身體
    g.save()
    g.beginPath()
    g.ellipse(0, 0, R * 0.95, R * 0.88, 0, 0, Math.PI * 2)
    g.clip()
    g.fillStyle = '#ffc21a'
    g.fillRect(-R, -R, R * 2, R * 2)
    g.fillStyle = '#3a2a10'
    for (let k = -1; k <= 2; k++) g.fillRect(-R, k * R * 0.42 - R * 0.06, R * 2, R * 0.2)
    g.restore()
    g.strokeStyle = '#3a2a10'
    g.lineWidth = 6
    g.beginPath()
    g.ellipse(0, 0, R * 0.95, R * 0.88, 0, 0, Math.PI * 2)
    g.stroke()
    // 臉
    g.fillStyle = '#fff'
    for (const s of [-1, 1]) {
      g.beginPath()
      g.arc(s * R * 0.32, -R * 0.38, R * 0.2, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = '#1b1340'
    for (const s of [-1, 1]) {
      g.beginPath()
      if (tired) g.fillRect(s * R * 0.32 - R * 0.13, -R * 0.4, R * 0.26, R * 0.06)
      else {
        g.arc(s * R * 0.3, -R * 0.36, R * 0.1, 0, Math.PI * 2)
        g.fill()
      }
    }
    // 生氣眉毛
    g.strokeStyle = '#3a2a10'
    g.lineWidth = 7
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(s * R * 0.5, -R * 0.66)
      g.lineTo(s * R * 0.14, -R * 0.55)
      g.stroke()
    }
    // 觸角
    g.lineWidth = 5
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(s * R * 0.2, -R * 0.82)
      g.quadraticCurveTo(s * R * 0.35, -R * 1.25, s * R * 0.55, -R * 1.2)
      g.stroke()
      g.fillStyle = '#ff5ca8'
      g.beginPath()
      g.arc(s * R * 0.55, -R * 1.2, R * 0.08, 0, Math.PI * 2)
      g.fill()
    }
    // 王冠
    g.fillStyle = '#ff5ca8'
    g.beginPath()
    g.moveTo(-R * 0.3, -R * 0.78)
    g.lineTo(-R * 0.3, -R * 1.02)
    g.lineTo(-R * 0.15, -R * 0.9)
    g.lineTo(0, -R * 1.08)
    g.lineTo(R * 0.15, -R * 0.9)
    g.lineTo(R * 0.3, -R * 1.02)
    g.lineTo(R * 0.3, -R * 0.78)
    g.closePath()
    g.fill()
    if (tired) {
      for (let k = 0; k < 3; k++) {
        const t = (this.now * 1.5 + k / 3) % 1
        g.globalAlpha = 1 - t
        draw.text(g, '💦', R * 0.9 + t * 30, -R * 0.6 - t * 50, 30)
      }
      g.globalAlpha = 1
      draw.text(g, '呼…呼…', 0, R * 0.25, 30, '#3a2a10')
    }
    g.restore()
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '102-stinger-stomp',
  thumbnail: '🐉',
  instructions: [
    '全員合作討伐嗡嗡女王或赤紅巨龍！用搖桿移動，按「跳」跳起來（0.6 秒滯空、空中無敵）',
    '地上出現紅圈代表 1 秒後魔王俯衝砸地，毒針與龍炎彈會直線放射，被打中會暈 1.5 秒',
    '魔王俯衝後會降落喘氣 2 秒：跳起來踩在牠背上就能造成傷害！踩越多、被打越少，分數越高',
  ],
  controller: { type: 'joystick', actionButton: '跳' },
  scoring: { unit: '分' },
  create: (ctx) => new StingerStompGame(ctx),
})
