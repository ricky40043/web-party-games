import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import { BOSS_R, CX, CY, PLAYER_R, RESPAWN_DELAY, RING_R, SumoBossLogic, type Wrestler } from './logic'
import { SumoScene } from './scene3d'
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
  x: number
  y: number
  text: string
  color: string
  at: number
}

class SumoBossGame implements MiniGame {
  private logic!: SumoBossLogic
  private c!: Canvas2D
  private scene?: SumoScene
  private sender!: PlayerSender
  private now = 0
  private started = false
  private fx: Fx[] = []
  private popups: Popup[] = []
  private shake = 0
  private lastBumpSound = 0
  private lastStatus = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SumoBossLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.outPenalty,
    )
    this.sender = new PlayerSender(this.ctx)
    this.scene=new SumoScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '大家從同一邊一起推，把山嵐大關推出圈外！', score: '推力 0', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
    }
  }

  private status(w: Wrestler) {
    return `推力 ${this.logic.pushPoints(w.id)} · 出圈 ${w.outs}`
  }

  update(dt: number, now: number) {
    this.now = now
    const sdt = Math.min(Math.max(dt, 0), 0.1)
    if (this.started && !this.logic.ended) {
      // 物理用小步長更穩定
      const sub = Math.max(1, Math.ceil(sdt / 0.02))
      for (let k = 0; k < sub; k++) {
        const t = now - sdt + (sdt * (k + 1)) / sub
        const ev = this.logic.step(sdt / sub, t)
        this.handle(ev, now)
        if (this.logic.ended) break
      }
      // 定期更新個人推力
      for (const p of this.ctx.players) {
        const last = this.lastStatus.get(p.id) ?? -Infinity
        if (now - last > 1.5) {
          this.lastStatus.set(p.id, now)
          const w = this.logic.wrestlers.get(p.id)!
          if (!w.out) this.sender.send(p.id, { score: this.status(w) })
        }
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
    this.popups = this.popups.filter((p) => now - p.at < 1.3)
    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic)
    this.render()
  }

  private handle(ev: ReturnType<SumoBossLogic['step']>, now: number) {
    if (ev.windup) this.ctx.audio.beep(180, 0.5, 'sawtooth', 0.1)
    if (ev.charge) {
      this.ctx.audio.whoosh()
      this.shake = 8
    }
    for (const b of ev.bumps) {
      if (b.impulse > 120 && now - this.lastBumpSound > 0.12) {
        this.lastBumpSound = now
        this.ctx.audio.beep(140 + Math.min(200, b.impulse / 4), 0.06, 'square', 0.08)
        this.burst(b.x, b.y, 4, '#fff3b0', 180)
      }
    }
    for (const s of ev.slams) {
      this.ctx.audio.hit()
      this.shake = 12
      this.burst(s.x, s.y, 12, '#ffffff', 360)
      this.sender.send(s.id, { prompt: '💥 被撞飛了！穩住！' })
    }
    for (const o of ev.outs) {
      const p = this.ctx.player(o.id)
      this.ctx.audio.fail()
      this.burst(o.x, o.y, 18, '#c8a46a', 300)
      this.popups.push({ x: o.x, y: o.y - 50, text: `💫 ${p?.name ?? ''} 出圈 -${this.logic.outPenalty}`, color: '#ff8b8b', at: now })
      const w = this.logic.wrestlers.get(o.id)!
      this.sender.send(o.id, { prompt: `💫 出圈了！${RESPAWN_DELAY} 秒後從邊緣回場`, score: this.status(w) })
    }
    for (const r of ev.respawns) {
      this.ctx.audio.beep(660, 0.1, 'sine', 0.12)
      this.sender.send(r.id, { prompt: '✨ 回到土俵！繞到魔王背後一起推！' })
    }
    if (ev.win) {
      this.ctx.audio.success()
      this.shake = 18
      this.burst(this.logic.boss.x, this.logic.boss.y, 60, '#ffd23f', 600)
      this.ctx.sendToPlayers({ prompt: '🏆 把山嵐大關推出去了！全員 +150' })
    }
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
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#ffb36b', '#c96a3a')
    g.save()
    if (this.shake > 0) g.translate((this.ctx.random() - 0.5) * this.shake, (this.ctx.random() - 0.5) * this.shake)

    if(!active3d){
    // 土台
    draw.roundRect(g, CX - RING_R - 70, CY - RING_R - 50, (RING_R + 70) * 2, (RING_R + 50) * 2, 30, '#d9a86c', '#8a5a2b', 8)
    g.fillStyle = '#e8c48f'
    g.beginPath()
    g.arc(CX, CY, RING_R, 0, Math.PI * 2)
    g.fill()
    // 危險圈（越接近邊緣越紅）
    g.strokeStyle = '#f2e1b0'
    g.lineWidth = 22
    g.beginPath()
    g.arc(CX, CY, RING_R, 0, Math.PI * 2)
    g.stroke()
    g.strokeStyle = '#8a5a2b'
    g.lineWidth = 3
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2
      g.beginPath()
      g.moveTo(CX + Math.cos(a) * (RING_R - 11), CY + Math.sin(a) * (RING_R - 11))
      g.lineTo(CX + Math.cos(a + 0.05) * (RING_R + 11), CY + Math.sin(a + 0.05) * (RING_R + 11))
      g.stroke()
    }
    // 開始線
    g.fillStyle = '#ffffff'
    g.fillRect(CX - 70, CY - 60, 16, 120)
    g.fillRect(CX + 54, CY - 60, 16, 120)

    }
    // 蓄力預告箭頭（3D 模式已改用貼地 3D 箭頭，避免透視錯位）
    if (!active3d && b.state === 'windup') {
      const p = Math.min(1, b.t / b.dur)
      const len = 180 + 260 * p
      g.save()
      g.translate(b.x, b.y)
      g.rotate(Math.atan2(b.dirY, b.dirX))
      g.fillStyle = `rgba(255,40,40,${0.35 + p * 0.45})`
      g.beginPath()
      g.moveTo(BOSS_R * 0.6, -40)
      g.lineTo(len, -40)
      g.lineTo(len, -80)
      g.lineTo(len + 90, 0)
      g.lineTo(len, 80)
      g.lineTo(len, 40)
      g.lineTo(BOSS_R * 0.6, 40)
      g.closePath()
      g.fill()
      g.restore()
    }

    // 玩家
    for (const p of this.ctx.players) {
      const w = L.wrestlers.get(p.id)!
      if (!w.out) {
        if (!active3d) this.drawWrestler(g, p, w)
        else if (w.daze > 0) {
          const pt = this.scene!.projectLogic(w.x, w.y, 3.1)
          draw.text(g, '💫', pt.x, pt.y, 32)
        }
      }
    }

    // 魔王
    if (!active3d) this.drawBoss(g)
    else {
      if (b.state === 'windup') {
        this.ctx.random()
        this.ctx.random()
      }
      const bpt = this.scene!.projectLogic(b.x, b.y, 5.8)
      draw.roundRect(g, bpt.x - 84, bpt.y - 22, 168, 44, 16, 'rgba(30,20,60,0.82)', '#facc15', 3)
      draw.text(g, '山嵐大關', bpt.x, bpt.y, 26, '#fde68a')
    }

    for (const f of this.fx) {
      const fp = active3d ? this.scene!.projectLogic(f.x, f.y, 1.0) : { x: f.x, y: f.y }
      g.globalAlpha = 1 - f.life / f.max
      g.fillStyle = f.color
      g.beginPath()
      g.arc(fp.x, fp.y, f.r, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1
    for (const p of this.popups) {
      const t = this.now - p.at
      const pp = active3d ? this.scene!.projectLogic(p.x, p.y, 2.2) : { x: p.x, y: p.y }
      g.globalAlpha = Math.max(0, 1 - t / 1.3)
      draw.text(g, p.text, draw.clamp(pp.x, 200, 1720), pp.y - t * 50, 32, p.color)
    }
    g.globalAlpha = 1
    g.restore()

    // HUD：魔王離圈邊多近
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    const danger = L.danger()
    draw.roundRect(g, 60, 90, 520, 50, 25, 'rgba(0,0,0,0.4)')
    draw.roundRect(g, 66, 96, Math.max(38, 508 * danger), 38, 19, danger > 0.75 ? '#ff4d4d' : '#ffc12e')
    draw.text(g, `🏯 推出進度 ${Math.round(danger * 100)}%`, 320, 115, 26, '#fff')
    draw.text(g, `體力 ${Math.round(L.stamina(this.now) * 100)}%`, 320, 165, 24, '#fff')
    // 出圈的玩家清單
    let row = 0
    for (const p of this.ctx.players) {
      const w = L.wrestlers.get(p.id)!
      if (!w.out) continue
      const nameLine = draw.fitNameLine(draw.canvasMeasure(g, 800), p.name, (n) => `${n} 回場倒數 ${w.respawn.toFixed(1)}s`, 400, 26)
      draw.text(g, nameLine.text, 1700, 110 + row * 40, nameLine.size, '#fff', 'center')
      row++
    }
    const tip =
      b.state === 'windup'
        ? '⚠ 魔王要衝撞了！閃開箭頭方向'
        : b.state === 'recover'
          ? '😮‍💨 魔王喘氣中，現在推！'
          : b.state === 'out'
            ? ''
            : '從同一邊一起推！'
    draw.text(g, tip, 960, 1050, 34, '#fff')
    if (b.state === 'out') {
      draw.roundRect(g, 560, 440, 800, 200, 40, 'rgba(0,0,0,0.55)')
      draw.text(g, '🏆 推出土俵！', 960, 510, 80, '#ffd23f')
      draw.text(g, '全員 +150 分', 960, 590, 40, '#fff')
    }
  }

  private drawWrestler(g: CanvasRenderingContext2D, p: RosterPlayer, w: Wrestler) {
    g.fillStyle = 'rgba(0,0,0,0.2)'
    g.beginPath()
    g.ellipse(w.x, w.y + PLAYER_R * 0.75, PLAYER_R, PLAYER_R * 0.35, 0, 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = w.invuln > 0 && Math.floor(this.now * 12) % 2 === 0 ? 0.45 : 1
    draw.avatar(g, p, w.x, w.y, PLAYER_R)
    g.globalAlpha = 1
    if (w.daze > 0) draw.text(g, '💫', w.x, w.y - PLAYER_R - 16, 28)
    draw.text(g, p.name, w.x, w.y + PLAYER_R + 18, 22, '#3a1d00', 'center', 800, 170)
  }

  /** 原創造型：圓滾滾的巨大力士「山嵐大關」 */
  private drawBoss(g: CanvasRenderingContext2D) {
    const b = this.logic.boss
    const R = BOSS_R
    const tired = b.state === 'recover'
    const angry = b.state === 'windup' || b.state === 'charge'
    g.save()
    g.translate(b.x, b.y)
    if (b.state === 'windup') g.translate((this.ctx.random() - 0.5) * 6, (this.ctx.random() - 0.5) * 6)
    g.fillStyle = 'rgba(0,0,0,0.25)'
    g.beginPath()
    g.ellipse(0, R * 0.8, R * 1.05, R * 0.35, 0, 0, Math.PI * 2)
    g.fill()
    // 手臂
    g.fillStyle = '#f4b98f'
    g.strokeStyle = '#8a4a2b'
    g.lineWidth = 5
    for (const s of [-1, 1]) {
      g.beginPath()
      g.ellipse(s * R * 0.95, R * 0.05, R * 0.3, R * 0.42, s * 0.3, 0, Math.PI * 2)
      g.fill()
      g.stroke()
    }
    // 身體
    g.beginPath()
    g.arc(0, 0, R, 0, Math.PI * 2)
    g.fillStyle = angry ? '#ff9b8a' : '#f8c19a'
    g.fill()
    g.stroke()
    // 腰帶（兜襠布）
    g.save()
    g.beginPath()
    g.arc(0, 0, R, 0, Math.PI * 2)
    g.clip()
    g.fillStyle = '#5b2a86'
    g.fillRect(-R, R * 0.35, R * 2, R * 0.32)
    g.fillStyle = '#ffd23f'
    for (let k = -2; k <= 2; k++) g.fillRect(k * R * 0.32 - 5, R * 0.65, 10, R * 0.3)
    g.restore()
    // 肚臍與臉
    g.fillStyle = '#8a4a2b'
    g.beginPath()
    g.arc(0, R * 0.2, 5, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#1b1340'
    for (const s of [-1, 1]) {
      g.beginPath()
      if (tired) g.fillRect(s * R * 0.3 - 12, -R * 0.4, 24, 5)
      else {
        g.arc(s * R * 0.3, -R * 0.38, 9, 0, Math.PI * 2)
        g.fill()
      }
    }
    g.strokeStyle = '#1b1340'
    g.lineWidth = 8
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(s * R * 0.48, angry ? -R * 0.62 : -R * 0.56)
      g.lineTo(s * R * 0.14, angry ? -R * 0.5 : -R * 0.56)
      g.stroke()
    }
    g.lineWidth = 5
    g.beginPath()
    if (tired) g.arc(0, -R * 0.08, 14, 0, Math.PI * 2)
    else g.arc(0, -R * 0.02, 22, Math.PI * 1.15, Math.PI * 1.85, false)
    g.stroke()
    // 髮髻
    g.fillStyle = '#1b1340'
    g.beginPath()
    g.ellipse(0, -R * 1.0, R * 0.22, R * 0.14, 0, 0, Math.PI * 2)
    g.fill()
    g.fillRect(-R * 0.08, -R * 0.98, R * 0.16, R * 0.16)
    if (tired) draw.text(g, '💦', R * 0.8, -R * 0.8, 34)
    g.restore()
    draw.text(g, '山嵐大關', b.x, b.y - R - 50, 30, '#5b2a86')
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
  gameId: '104-sumo-boss',
  thumbnail: '💪',
  instructions: ({ outPenalty }) => [
    '全員合作，用搖桿操作角色互撞，把巨大的山嵐大關推出圓形土俵！',
    '魔王會先用紅色箭頭預告方向 0.8 秒再衝撞，被撞出圈外 2 秒後從邊緣回場',
    `大家從同一邊一起推才推得動；魔王越到後面越累。個人分數看推力貢獻，${outPenalty === undefined ? '出圈可能扣分' : outPenalty ? `每次出圈扣 ${outPenalty} 分` : '出圈不扣分'}`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new SumoBossGame(ctx),
})
