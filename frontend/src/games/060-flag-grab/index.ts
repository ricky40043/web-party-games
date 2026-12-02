import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  ARENA,
  ARENA_CX,
  ARENA_CY,
  DASH_COOLDOWN,
  FEVER_TIME,
  FlagGrabLogic,
  GOLDEN_LIFETIME,
  type Flag,
} from './logic'

interface FloatFx {
  x: number
  y: number
  text: string
  color: string
  at: number
  big: boolean
}

interface RingFx {
  x: number
  y: number
  color: string
  at: number
  maxR: number
}

interface TrailFx {
  x: number
  y: number
  r: number
  color: string
  at: number
}

interface SparkFx {
  x: number
  y: number
  at: number
}

class FlagGrab implements MiniGame {
  private logic!: FlagGrabLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private ended = false

  private floats: FloatFx[] = []
  private rings: RingFx[] = []
  private trails: TrailFx[] = []
  private sparks: SparkFx[] = []
  private feverBannerUntil = -1
  private lastHitSoundAt = -1
  private lastTrailAt = 0

  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FlagGrabLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  private prompt() {
    return this.logic.fever
      ? '🔥 狂熱搶旗！雙倍旗幟，快衝刺搶分！'
      : '搖桿移動搶旗！🚩+1 🏆+3，按衝刺加速'
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, score: '0 分' })
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(id, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (!this.started || this.ended) return
    if (input.inputType === 'press' && (d.id === 'a' || d.id === undefined)) {
      if (this.logic.dash(id, this.now)) {
        this.ctx.audio.whoosh()
        const r = this.logic.runners.get(id)
        const hex = this.ctx.player(id)?.hex ?? '#ffffff'
        if (r) {
          this.rings.push({ x: r.body.x, y: r.body.y, color: hex, at: this.now, maxR: 86 })
        }
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const ev = this.logic.step(dt, now)

      if (ev.feverStarted) {
        this.feverBannerUntil = now + 3.4
        this.ctx.audio.beep(660, 0.12, 'sawtooth', 0.18)
        this.ctx.after(0.14, () => this.ctx.audio.beep(880, 0.18, 'sawtooth', 0.2))
        this.ctx.sendToPlayers({ prompt: this.prompt() })
      }

      for (const f of ev.goldenSpawned) {
        this.ctx.audio.beep(980, 0.12, 'sine', 0.15)
        this.rings.push({ x: f.x, y: f.y, color: '#ffc12e', at: now, maxR: 130 })
      }

      for (const g of ev.grabs) {
        const hex = this.ctx.player(g.playerId)?.hex ?? '#ffffff'
        if (g.flag.kind === 'golden') {
          this.ctx.audio.success()
          this.floats.push({ x: g.flag.x, y: g.flag.y - 16, text: '+3 🏆', color: '#ffd93d', at: now, big: true })
          this.rings.push({ x: g.flag.x, y: g.flag.y, color: '#ffc12e', at: now, maxR: 145 })
        } else {
          this.ctx.audio.beep(720 + (g.flag.id % 5) * 45, 0.07, 'triangle', 0.16)
          this.floats.push({ x: g.flag.x, y: g.flag.y - 12, text: '+1', color: hex, at: now, big: false })
          this.rings.push({ x: g.flag.x, y: g.flag.y, color: hex, at: now, maxR: 92 })
        }
        this.dirty.add(g.playerId)
      }

      if (ev.hits.length > 0) {
        for (const h of ev.hits) {
          this.sparks.push({ x: h.x, y: h.y, at: now })
        }
        if (now - this.lastHitSoundAt > 0.14) {
          this.lastHitSoundAt = now
          this.ctx.audio.hit()
        }
      }

      // 衝刺殘影
      if (now - this.lastTrailAt >= 0.03) {
        this.lastTrailAt = now
        for (const p of this.ctx.players) {
          if (this.logic.isDashing(p.id, now)) {
            const r = this.logic.runners.get(p.id)!
            this.trails.push({ x: r.body.x, y: r.body.y, r: r.body.r * 0.9, color: p.hex, at: now })
          }
        }
      }

      // 節流更新手機分數（≥ 300ms）
      for (const id of this.dirty) {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        const sc = this.logic.runners.get(id)?.score ?? 0
        this.ctx.sendToPlayers({ score: `${sc} 分` }, [id])
      }

      // 清理過期特效
      this.floats = this.floats.filter((f) => now - f.at < 0.85)
      this.rings = this.rings.filter((r) => now - r.at < 0.55)
      this.trails = this.trails.filter((t) => now - t.at < 0.28)
      this.sparks = this.sparks.filter((s) => now - s.at < 0.28)

      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.end()
      }
    }
    this.render()
  }

  private render() {
    const { g } = this.c
    const remaining = Math.max(0, this.ctx.duration - this.now)

    // 1. 外圍背景
    draw.clear(g, '#9be7ff', '#6fd6a0')

    // 2. 草地競技場
    this.drawArena(g)

    // 3. 衝刺殘影
    for (const t of this.trails) {
      const age = (this.now - t.at) / 0.28
      g.save()
      g.globalAlpha = Math.max(0, (1 - age) * 0.45)
      g.beginPath()
      g.arc(t.x, t.y, t.r * (1 - age * 0.25), 0, Math.PI * 2)
      g.fillStyle = t.color
      g.fill()
      g.restore()
    }

    // 4. 爆開光環特效
    for (const ring of this.rings) {
      const age = (this.now - ring.at) / 0.55
      if (age >= 1) continue
      g.save()
      g.globalAlpha = 1 - age
      g.beginPath()
      g.arc(ring.x, ring.y, 24 + age * ring.maxR, 0, Math.PI * 2)
      g.strokeStyle = ring.color
      g.lineWidth = Math.max(2, 10 * (1 - age))
      g.stroke()
      g.restore()
    }

    // 5. 旗幟
    for (const flag of this.logic.flags) {
      this.drawFlag(g, flag)
    }

    // 6. 玩家（依 y 排序更有立體感）
    const sortedPlayers = [...this.ctx.players].sort((a, b) => {
      const ra = this.logic.runners.get(a.id)
      const rb = this.logic.runners.get(b.id)
      return (ra?.body.y ?? 0) - (rb?.body.y ?? 0)
    })
    for (const p of sortedPlayers) {
      this.drawRunner(g, p)
    }

    // 7. 互撞星花
    for (const sp of this.sparks) {
      const age = (this.now - sp.at) / 0.28
      g.save()
      g.globalAlpha = 1 - age
      g.translate(sp.x, sp.y)
      g.rotate(age * 2)
      const s = 14 + age * 26
      g.strokeStyle = '#fff59d'
      g.lineWidth = 5
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 4
        g.beginPath()
        g.moveTo(Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3)
        g.lineTo(Math.cos(a) * s, Math.sin(a) * s)
        g.stroke()
      }
      g.restore()
    }

    // 8. 飄浮加分字
    for (const f of this.floats) {
      const age = (this.now - f.at) / 0.85
      const y = f.y - age * 64
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      const size = f.big ? 46 : 36
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(20, 35, 15, 0.8)'
      g.strokeText(f.text, f.x, y)
      g.fillStyle = f.color
      g.fillText(f.text, f.x, y)
      g.restore()
    }

    // 9. 頂部計分板（避開中央 timerBar）+ 倒數條
    this.drawScoreboard(g)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 10. 狂熱搶旗橫幅
    if (this.logic.fever) {
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 10)
      draw.roundRect(g, 790, 78, 340, 34, 17, `rgba(255, 72, 40, ${0.85 + pulse * 0.15})`, '#ffe066', 3)
      draw.text(g, '🔥 狂熱搶旗 2× 旗幟！', 960, 96, 22, '#ffffff', 'center', 900)
    }

    if (this.now < this.feverBannerUntil) {
      const remain = this.feverBannerUntil - this.now
      const alpha = remain < 0.6 ? remain / 0.6 : 1
      g.save()
      g.globalAlpha = alpha
      draw.roundRect(g, 560, 470, 800, 130, 32, 'rgba(220, 45, 25, 0.92)', '#ffd93d', 6)
      draw.text(g, '🔥 最後 15 秒！狂熱搶旗！ 🔥', 960, 518, 48, '#ffffff', 'center', 900)
      draw.text(g, '場上旗幟數量加倍，全力衝刺！', 960, 568, 28, '#fff3b0', 'center', 700)
      g.restore()
    }
  }

  private drawArena(g: CanvasRenderingContext2D) {
    const w = ARENA.right - ARENA.left
    const h = ARENA.bottom - ARENA.top

    // 外圍陰影與白色護欄
    draw.roundRect(g, ARENA.left - 12, ARENA.top - 12, w + 24, h + 24, 34, 'rgba(18, 65, 25, 0.25)')
    draw.roundRect(g, ARENA.left - 8, ARENA.top - 8, w + 16, h + 16, 30, '#ffffff')

    // 裁切草地條紋
    g.save()
    g.beginPath()
    g.roundRect(ARENA.left, ARENA.top, w, h, 24)
    g.clip()

    const stripeCount = 12
    const sw = w / stripeCount
    for (let i = 0; i < stripeCount; i++) {
      g.fillStyle = i % 2 === 0 ? '#67cc5a' : '#58bd4c'
      g.fillRect(ARENA.left + i * sw, ARENA.top, sw + 1, h)
    }

    // 球場白線
    g.strokeStyle = 'rgba(255,255,255,0.45)'
    g.lineWidth = 6
    g.strokeRect(ARENA.left + 20, ARENA.top + 20, w - 40, h - 40)

    // 中線與中圈
    g.beginPath()
    g.moveTo(ARENA_CX, ARENA.top + 20)
    g.lineTo(ARENA_CX, ARENA.bottom - 20)
    g.stroke()

    g.beginPath()
    g.arc(ARENA_CX, ARENA_CY, 130, 0, Math.PI * 2)
    g.stroke()

    g.beginPath()
    g.arc(ARENA_CX, ARENA_CY, 12, 0, Math.PI * 2)
    g.fillStyle = 'rgba(255,255,255,0.6)'
    g.fill()

    // 四角小圓弧
    const corners: [number, number, number, number][] = [
      [ARENA.left + 20, ARENA.top + 20, 0, Math.PI / 2],
      [ARENA.right - 20, ARENA.top + 20, Math.PI / 2, Math.PI],
      [ARENA.right - 20, ARENA.bottom - 20, Math.PI, Math.PI * 1.5],
      [ARENA.left + 20, ARENA.bottom - 20, Math.PI * 1.5, Math.PI * 2],
    ]
    for (const [cx, cy, a0, a1] of corners) {
      g.beginPath()
      g.arc(cx, cy, 48, a0, a1)
      g.stroke()
    }

    // 狂熱模式邊緣金紅光暈
    if (this.logic.fever) {
      const pulse = 0.25 + 0.15 * Math.sin(this.now * 8)
      g.strokeStyle = `rgba(255, 95, 45, ${pulse + 0.35})`
      g.lineWidth = 18
      g.strokeRect(ARENA.left + 6, ARENA.top + 6, w - 12, h - 12)
    }

    g.restore()

    // 外框描邊
    draw.roundRect(
      g,
      ARENA.left,
      ARENA.top,
      w,
      h,
      24,
      undefined,
      this.logic.fever ? '#ff6b35' : '#2d7a2d',
      5,
    )
  }

  private drawFlag(g: CanvasRenderingContext2D, flag: Flag) {
    const age = this.now - flag.spawnedAt
    const popScale = age < 0.22 ? 0.4 + 0.6 * Math.sin((age / 0.22) * (Math.PI / 2)) : 1
    const bob = Math.sin(this.now * 5.5 + flag.id * 1.7) * 4

    // 金色大旗快過期時閃爍
    if (flag.expiresAt !== null) {
      const left = flag.expiresAt - this.now
      if (left < 2.2 && Math.floor(this.now * 10) % 2 === 0) {
        g.save()
        g.globalAlpha = 0.55
        this.drawFlagBody(g, flag, popScale, bob)
        g.restore()
        return
      }
    }
    this.drawFlagBody(g, flag, popScale, bob)
  }

  private drawFlagBody(g: CanvasRenderingContext2D, flag: Flag, scale: number, bob: number) {
    const isGolden = flag.kind === 'golden'
    g.save()
    g.translate(flag.x, flag.y)
    g.scale(scale, scale)

    // 地面陰影
    g.beginPath()
    g.ellipse(0, flag.r * 0.68, flag.r * 0.85, flag.r * 0.35, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(0, 45, 10, 0.25)'
    g.fill()

    // 光環底座
    if (isGolden) {
      const glow = 1 + Math.sin(this.now * 8) * 0.1
      g.beginPath()
      g.arc(0, 0, flag.r * 1.45 * glow, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255, 215, 64, 0.28)'
      g.fill()

      // 剩餘時間弧線
      if (flag.expiresAt !== null) {
        const ratio = Math.max(0, Math.min(1, (flag.expiresAt - this.now) / GOLDEN_LIFETIME))
        g.beginPath()
        g.arc(0, 0, flag.r * 1.25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
        g.strokeStyle = '#ff9f1c'
        g.lineWidth = 6
        g.stroke()
      }

      // 金色大旗圓牌
      g.beginPath()
      g.arc(0, bob * 0.6, flag.r, 0, Math.PI * 2)
      g.fillStyle = '#ffd43b'
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = '#fff8dc'
      g.stroke()

      g.font = '38px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('🏆', 0, bob * 0.6 + 2)

      // +3 徽章
      draw.roundRect(g, 12, -flag.r - 12 + bob * 0.6, 40, 24, 12, '#ff595e', '#ffffff', 2)
      draw.text(g, '+3', 32, -flag.r + bob * 0.6, 17, '#ffffff', 'center', 900)
    } else {
      // 普通旗幟底座圈
      g.beginPath()
      g.arc(0, 0, flag.r * 1.15, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255, 255, 255, 0.35)'
      g.fill()

      g.beginPath()
      g.arc(0, bob * 0.5, flag.r, 0, Math.PI * 2)
      g.fillStyle = '#fff8f0'
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#ff4d4d'
      g.stroke()

      g.font = '32px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('🚩', 0, bob * 0.5 + 2)
    }

    g.restore()
  }

  private drawRunner(g: CanvasRenderingContext2D, p: GameContext['players'][number]) {
    const r = this.logic.runners.get(p.id)
    if (!r) return
    const { x, y, r: rad } = r.body
    const dashing = this.logic.isDashing(p.id, this.now)
    const cd = this.logic.dashCooldownRemaining(p.id, this.now)
    const grabAge = this.now - r.lastGrabAt
    const bounce = grabAge < 0.22 ? 1 + Math.sin((grabAge / 0.22) * Math.PI) * 0.18 : 1

    // 地面陰影
    g.beginPath()
    g.ellipse(x, y + rad * 0.85, rad * 0.9, rad * 0.38, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(0, 40, 10, 0.28)'
    g.fill()

    // 腳下衝刺冷卻環
    if (cd > 0) {
      const ratio = 1 - cd / DASH_COOLDOWN
      g.beginPath()
      g.arc(x, y, rad + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.strokeStyle = 'rgba(255,255,255,0.65)'
      g.lineWidth = 4
      g.stroke()
    } else {
      g.beginPath()
      g.arc(x, y, rad + 8, 0, Math.PI * 2)
      g.strokeStyle = 'rgba(255, 255, 255, 0.45)'
      g.lineWidth = 3
      g.stroke()
    }

    // 衝刺光暈
    if (dashing) {
      g.beginPath()
      g.arc(x, y, rad + 14, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255, 245, 130, 0.42)'
      g.fill()
    }

    // 朝向小箭頭（幫助分辨目前方向）
    const ax = x + r.facingX * (rad + 12)
    const ay = y + r.facingY * (rad + 12)
    g.beginPath()
    g.arc(ax, ay, 5, 0, Math.PI * 2)
    g.fillStyle = dashing ? '#ffe066' : '#ffffff'
    g.fill()

    // 頭像
    draw.avatar(g, p, x, y, rad * bounce)

    // 底部名牌
    const labelW = Math.min(116, Math.max(64, p.name.length * 16 + 20))
    draw.roundRect(g, x - labelW / 2, y + rad + 8, labelW, 24, 12, 'rgba(18, 42, 20, 0.72)')
    draw.text(g, p.name.slice(0, 6), x, y + rad + 20, 16, '#ffffff', 'center', 700)
  }

  private drawScoreboard(g: CanvasRenderingContext2D) {
    const players = this.ctx.players
    const n = players.length
    let maxScore = 0
    for (const p of players) {
      const sc = this.logic.runners.get(p.id)?.score ?? 0
      if (sc > maxScore) maxScore = sc
    }

    const leftCount = Math.ceil(n / 2)
    const rightCount = n - leftCount

    const drawSide = (list: typeof players, startX: number, totalW: number) => {
      if (list.length === 0) return
      const gap = 10
      const cardW = Math.min(185, (totalW - gap * (list.length - 1)) / list.length)
      list.forEach((p, idx) => {
        const sc = this.logic.runners.get(p.id)?.score ?? 0
        const isLeader = maxScore > 0 && sc === maxScore
        const cx = startX + idx * (cardW + gap)
        const cy = 18
        const ch = 62
        draw.roundRect(
          g,
          cx,
          cy,
          cardW,
          ch,
          16,
          'rgba(255,255,255,0.92)',
          isLeader ? '#ffc12e' : p.hex,
          isLeader ? 5 : 4,
        )
        draw.avatar(g, p, cx + 26, cy + ch / 2, 20)
        const nameSize = cardW < 150 ? 15 : 18
        draw.text(g, p.name.slice(0, cardW < 150 ? 4 : 5), cx + 52, cy + 20, nameSize, '#223322', 'left', 700)
        draw.text(g, `${sc} 分`, cx + 52, cy + 44, 22, p.hex, 'left', 900)
        if (isLeader) {
          draw.text(g, '👑', cx + cardW - 18, cy + 18, 20)
        }
      })
    }

    drawSide(players.slice(0, leftCount), 24, 616)
    drawSide(players.slice(leftCount, leftCount + rightCount), 1280, 616)
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.onDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const sc = this.logic.runners.get(playerId)?.score ?? 0
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, score: `${sc} 分` }, [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {}
}

export default defineGame({
  gameId: '060-flag-grab',
  thumbnail: '🚩',
  instructions: [
    '用搖桿在草地競技場奔跑，碰到旗幟就能搶下得分！普通旗 🚩 +1 分、金色大旗 🏆 +3 分',
    '按「衝刺」按鈕可短暫加速衝過對手（冷卻 3 秒），小心別被對手撞開',
    `最後 ${FEVER_TIME} 秒進入「狂熱搶旗」，場上雙倍旗幟！時間到分數最高的人獲勝`,
  ],
  controller: { type: 'joystick', actionButton: '衝刺' },
  scoring: { unit: '分' },
  create: (ctx) => new FlagGrab(ctx),
})
