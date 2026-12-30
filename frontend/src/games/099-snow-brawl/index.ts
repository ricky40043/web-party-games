import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { CH_HP, ARENA, BALL_LIFE, SnowBrawlLogic, type BrawlEvent } from './logic'
import { SnowScene } from './scene3d'

interface Puff {
  x: number
  y: number
  at: number
  big: boolean
}

class SnowBrawl implements MiniGame {
  private logic!: SnowBrawlLogic
  private c!: Canvas2D
  private scene?: SnowScene
  private now = 0
  private started = false
  private puffs: Puff[] = []
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()
  private banner = { text: '', at: -9 }
  private flakes: { x: number; y: number; s: number }[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SnowBrawlLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.challengerHealth ?? CH_HP,
    )
    this.scene=new SnowScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    for (let i = 0; i < 70; i++) this.flakes.push({ x: this.ctx.random() * 1920, y: this.ctx.random() * 1080, s: 2 + this.ctx.random() * 4 })
    if(this.scene?.engine.renderer)this.scene.update(0,0,this.logic)
    this.render()
  }

  start() {
    this.started = true
    this.announce()
  }

  private name(id: string) {
    return this.ctx.player(id)?.name ?? '?'
  }

  private announce() {
    const king = this.logic.king
    const others = this.ctx.players.map((p) => p.id).filter((id) => id !== king)
    const k = this.logic.fighter(king)!
    this.ctx.sendToPlayers(
      { prompt: `⛄ 你是雪人王（${k.maxHp} 血）！搖桿移動、按丟雪球打倒所有挑戰者`, locked: false, score: `第 ${this.logic.segIndex + 1} / ${this.logic.turns} 段` },
      [king],
    )
    if (others.length)
      this.ctx.sendToPlayers({ prompt: `雪人王是 ${this.name(king)}！一起用雪球把他打倒，被打中 3 次出局`, locked: false, score: '❤️❤️❤️' }, others)
    this.banner = { text: `第 ${this.logic.segIndex + 1} 段　⛄ 雪人王：${this.name(king)}`, at: this.now }
  }

  onPlayerInput(input: PlayerInput) {
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
    } else if (input.inputType === 'press' && d.id === 'a') {
      const ev = this.logic.throwBall(input.playerId, this.ctx.inputTime(input), this.now)
      if (ev) this.ctx.audio.whoosh()
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.logic.over) {
      this.handle(this.logic.step(Math.min(0.05, Math.max(0, dt)), now))
      this.syncStatus()
    }
    if (this.started && this.logic.isOver(now)) this.ctx.end()
    if (this.scene?.engine.renderer) {
      this.scene.update(dt, now, this.logic)
      this.scene.engine.canvas.dataset.previewStage =
        this.logic.inPrep(now) || this.logic.over ? 'transition' : String(this.logic.segIndex + 1)
    }
    this.render()
  }

  private handle(events: BrawlEvent[]) {
    for (const e of events) {
      if (e.type === 'hit') {
        this.puffs.push({ x: e.x, y: e.y, at: this.now, big: !e.king })
        this.ctx.audio.hit()
        const f = this.logic.fighter(e.target)
        if (e.out && !e.king) {
          this.ctx.audio.fail()
          this.ctx.sendToPlayers({ prompt: '🥶 被打中 3 次，本段出局！等下一段', locked: true, score: '出局' }, [e.target])
        } else if (f) {
          this.dirty.add(e.target)
        }
        this.dirty.add(e.by)
      } else if (e.type === 'segmentEnd') {
        this.ctx.audio.success()
        this.puffs = []
      } else if (e.type === 'segmentStart') {
        this.dirty.clear()
        this.announce()
      } else if (e.type === 'go') {
        this.ctx.audio.beep(880, 0.15, 'square', 0.2)
      }
    }
  }

  /** 手機上的個人狀態（血量＋命中數），同一人 300ms 內最多送一次 */
  private syncStatus() {
    for (const id of [...this.dirty]) {
      const last = this.lastSent.get(id) ?? -9
      if (this.now - last < 0.3) continue
      this.dirty.delete(id)
      const f = this.logic.fighter(id)
      if (!f || !f.alive) continue
      this.lastSent.set(id, this.now)
      const hp = f.king ? `❤️ ${f.hp}/${f.maxHp}` : '❤️'.repeat(f.hp)
      this.ctx.sendToPlayers({ score: `${hp}　🎯 命中 ${f.hits}` }, [id])
    }
  }

  private render() {
    const { g } = this.c
    const active3d=!!this.scene?.engine.renderer
    if(active3d)g.clearRect(0,0,this.c.width,this.c.height)
    else {
    draw.clear(g, '#bfe6ff', '#eef8ff')
    // 雪地
    draw.roundRect(g, ARENA.left, ARENA.top, ARENA.right - ARENA.left, ARENA.bottom - ARENA.top, 40, '#ffffff', '#9cc9ec', 8)
    g.fillStyle = 'rgba(156,201,236,0.25)'
    for (let i = 0; i < 14; i++) {
      g.beginPath()
      g.ellipse(160 + ((i * 263) % 1600), 220 + ((i * 377) % 760), 90, 30, 0, 0, Math.PI * 2)
      g.fill()
    }
    // 松樹裝飾
    for (const [x, y] of [
      [110, 170],
      [1810, 170],
      [110, 1000],
      [1810, 1000],
    ])
      draw.text(g, '🌲', x, y, 80)

    }
    const kingId = this.logic.king
    // 角色
    for (const f of this.logic.fighters) {
      const p = this.ctx.player(f.id)
      if (!p) continue
      if (!f.alive) {
        if(!active3d)draw.text(g, '🧊', f.x, f.y, f.king ? 120 : 64)
        continue
      }
      const blink = this.now - f.hitAt < 0.5 && Math.floor(this.now * 20) % 2 === 0
      g.globalAlpha = blink ? 0.4 : 1
      if(!active3d){
      // 影子
      g.fillStyle = 'rgba(60,100,150,0.2)'
      g.beginPath()
      g.ellipse(f.x, f.y + f.r * 0.85, f.r, f.r * 0.3, 0, 0, Math.PI * 2)
      g.fill()
      if (f.king) {
        g.beginPath()
        g.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        g.fillStyle = p.hex
        g.fill()
        g.lineWidth = 8
        g.strokeStyle = '#fff'
        g.stroke()
        draw.text(g, '⛄', f.x, f.y + 6, f.r * 1.5)
        draw.text(g, '👑', f.x, f.y - f.r - 26, 54)
      } else {
        draw.avatar(g, p, f.x, f.y, f.r)
      }
      }
      // 血量（3D 模式以世界座標即時投影至角色頭頂）
      const bw = f.king ? 180 : 86
      const hpPt = active3d
        ? this.scene!.projectLogic(f.x, f.y, f.king ? 4.35 : 3.25)
        : { x: f.x, y: f.y - f.r - (f.king ? 66 : 18) }
      // 走到最上緣時名牌與血條停在頂部面板下方，不會被蓋住
      if (active3d) hpPt.y = Math.max(hpPt.y, f.king ? 164 : 122)
      if (active3d) {
        if (f.king) {
          // 雪人王 3D 名牌已在 scene3d 隱藏，2D 膠囊固定置於血條正上方保留 >= 5px 淨空
          const line = (name: string) => `👑 ${name}`
          const measure = draw.canvasMeasure(g, 800)
          const fitted = draw.fitLabel((name, size) => measure(line(name), size), p.name, 236, 24, 14)
          const label = line(fitted.text)
          const pillW = Math.min(256, Math.max(120, Math.ceil(measure(label, fitted.size)) + 24))
          const pillH = 34
          const nameY = hpPt.y - 30
          draw.roundRect(g, hpPt.x - pillW / 2, nameY - pillH / 2, pillW, pillH, 17, 'rgba(15, 23, 42, 0.88)', '#facc15', 3)
          draw.text(g, label, hpPt.x, nameY, fitted.size, '#ffffff', 'center', 800)
        }
        g.globalAlpha = 1
      } else {
        // 面向箭頭（3D 模式已由 3D 箭頭指示）
        g.strokeStyle = p.hex
        g.lineWidth = 6
        g.beginPath()
        g.moveTo(f.x + f.faceX * (f.r + 6), f.y + f.faceY * (f.r + 6))
        g.lineTo(f.x + f.faceX * (f.r + 26), f.y + f.faceY * (f.r + 26))
        g.stroke()
        g.globalAlpha = 1
        draw.text(g, p.name, f.x, f.y + f.r + 26, f.king ? 30 : 22, '#1b2a4a', 'center', 800, f.king ? 240 : 160)
      }
      draw.roundRect(g, hpPt.x - bw / 2, hpPt.y - 8, bw, 14, 7, 'rgba(0,0,0,0.35)')
      draw.roundRect(g, hpPt.x - bw / 2, hpPt.y - 8, Math.max(8, (bw * f.hp) / f.maxHp), 14, 7, f.king ? '#ff4d6d' : '#3ddc84')
    }
    // 雪球
    for (const b of active3d?[]:this.logic.balls) {
      const age = this.now - b.born
      g.globalAlpha = age > BALL_LIFE - 0.25 ? 0.5 : 1
      g.beginPath()
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      g.fillStyle = '#ffffff'
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = b.fromKing ? '#4a7ab8' : '#8fb5dd'
      g.stroke()
      g.globalAlpha = 1
    }
    // 命中雪花
    this.puffs = this.puffs.filter((p) => this.now - p.at < 0.5)
    for (const p of this.puffs) {
      const t = (this.now - p.at) / 0.5
      g.globalAlpha = 1 - t
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2
        g.beginPath()
        g.arc(p.x + Math.cos(a) * 60 * t, p.y + Math.sin(a) * 60 * t, p.big ? 10 : 7, 0, Math.PI * 2)
        g.fillStyle = '#dff1ff'
        g.fill()
      }
      g.globalAlpha = 1
    }
    // 飄雪
    g.fillStyle = 'rgba(255,255,255,0.85)'
    for (const f of this.flakes) {
      const y = (f.y + this.now * 40 * f.s) % 1080
      g.beginPath()
      g.arc((f.x + Math.sin(this.now + f.y) * 20) % 1920, y, f.s, 0, Math.PI * 2)
      g.fill()
    }

    // 上方資訊
    const king = this.logic.fighter(kingId)
    draw.roundRect(g, 30, 20, 560, 90, 24, 'rgba(27,42,74,0.85)')
    if (king) {
      // 只縮／截名字，血量數字一定完整留在 560px 底板內
      const line = (name: string) => `⛄ 雪人王 ${name}　❤️ ${king.hp}/${king.maxHp}`
      const measure = draw.canvasMeasure(g, 800)
      const fitted = draw.fitLabel((name, size) => measure(line(name), size), this.name(kingId), 520, 32, 16)
      draw.text(g, line(fitted.text), 310, 65, fitted.size, '#fff')
    }
    // 右上角留給共用設定齒輪，排行面板不可伸進去。
    draw.roundRect(g, 1280, 20, 520, 90, 24, 'rgba(27,42,74,0.85)')
    const s = this.logic.scores()
    const top = [...this.ctx.players].sort((a, b) => (s[b.id] ?? 0) - (s[a.id] ?? 0)).slice(0, 3)
    draw.text(g, `第 ${Math.min(this.logic.segIndex + 1, this.logic.turns)}/${this.logic.turns} 段`, 1540, 47, 26, '#fff')
    // 前三名平分寬度，只截名字，分數一定完整
    const measureTop = draw.canvasMeasure(g, 800)
    const share = (480 - measureTop('🏅 ', 20) - measureTop('、', 20) * (top.length - 1)) / top.length
    const entries = top.map((p) => {
      const line = (name: string) => `${name} ${Math.round(s[p.id] ?? 0)}`
      return line(draw.fitLabel((name, size) => measureTop(line(name), size), p.name, share, 20, 20).text)
    })
    draw.text(g, `🏅 ${entries.join('、')}`, 1540, 83, 20, '#fff')

    if (this.started && !this.logic.over && this.logic.inPrep(this.now)) {
      draw.roundRect(g, 510, 420, 900, 170, 30, 'rgba(27,42,74,0.85)')
      draw.text(g, this.banner.text, 960, 470, 44, '#ffc12e')
      draw.text(g, `準備…${Math.ceil(-this.logic.activeTime(this.now))}`, 960, 540, 38, '#fff')
    }
    if (this.logic.over) {
      draw.roundRect(g, 610, 440, 700, 130, 30, 'rgba(27,42,74,0.85)')
      draw.text(g, '比賽結束！', 960, 505, 56, '#ffc12e')
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.release(playerId)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '099-snow-brawl',
  thumbnail: '⛄',
  instructions: [
    '每段輪一人當 ⛄ 雪人王：體型大、血多、雪球也大；其他人聯手挑戰',
    '搖桿移動，按「丟雪球」朝移動方向丟出（1 秒冷卻）',
    '打倒雪人王挑戰方贏；挑戰者被打中 3 次就本段出局。依命中與存活累計個人分數',
  ],
  controller: { type: 'joystick', actionButton: '❄️丟' },
  scoring: { unit: '分' },
  create: (ctx) => new SnowBrawl(ctx),
})
