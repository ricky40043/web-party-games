import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  ARENA,
  ARENA_CORNER_R,
  ARENA_CX,
  ARENA_CY,
  ARENA_H,
  ARENA_W,
  DIAMOND_LIFETIME,
  IceSkateCoinsLogic,
  SNOWBALL_PENALTY,
  type Pickup,
  type Snowball,
} from './logic'

interface SkateMark {
  x1: number
  y1: number
  x2: number
  y2: number
  at: number
  color: string
}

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

interface SparkFx {
  x: number
  y: number
  at: number
  color: string
}

interface SnowPuff {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  at: number
}

const MARK_LIFE = 2.1

class IceSkateCoins implements MiniGame {
  private logic!: IceSkateCoinsLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private ended = false

  private marks: SkateMark[] = []
  private lastPos = new Map<string, { x: number; y: number }>()
  private lastMarkAt = 0
  private lastPuffAt = 0
  private lastHitSoundAt = -1

  private floats: FloatFx[] = []
  private rings: RingFx[] = []
  private sparks: SparkFx[] = []
  private puffs: SnowPuff[] = []

  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new IceSkateCoinsLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    for (const [id, s] of this.logic.skaters) {
      this.lastPos.set(id, { x: s.body.x, y: s.body.y })
    }
    this.c = this.ctx.createCanvas()
    this.render()
  }

  private prompt() {
    return '滑動搖桿在冰面滑行！撿 🪙+10、💎+25，小心躲開滾動雪球 ❄️'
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
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const ev = this.logic.step(dt, now)

      // 閃耀冰鑽出現提示
      for (const d of ev.diamondSpawned) {
        this.ctx.audio.beep(1040, 0.11, 'sine', 0.14)
        this.rings.push({ x: d.x, y: d.y, color: '#38bdf8', at: now, maxR: 135 })
      }

      // 撿取金幣與冰鑽特效
      for (const col of ev.collected) {
        const hex = this.ctx.player(col.playerId)?.hex ?? '#ffffff'
        if (col.pickup.kind === 'diamond') {
          this.ctx.audio.success()
          this.floats.push({
            x: col.pickup.x,
            y: col.pickup.y - 16,
            text: `+${col.pickup.value} 💎`,
            color: '#38d9ff',
            at: now,
            big: true,
          })
          this.rings.push({ x: col.pickup.x, y: col.pickup.y, color: '#38d9ff', at: now, maxR: 150 })
        } else {
          this.ctx.audio.beep(760 + (col.pickup.id % 5) * 45, 0.07, 'triangle', 0.15)
          this.floats.push({
            x: col.pickup.x,
            y: col.pickup.y - 12,
            text: `+${col.pickup.value} 🪙`,
            color: '#ffbe0b',
            at: now,
            big: false,
          })
          this.rings.push({ x: col.pickup.x, y: col.pickup.y, color: hex, at: now, maxR: 88 })
        }
        this.dirty.add(col.playerId)
      }

      // 撞到雪球特效與音效
      for (const hit of ev.snowballHits) {
        this.ctx.audio.fail()
        this.ctx.audio.hit()
        this.floats.push({
          x: hit.x,
          y: hit.y - 20,
          text: hit.lost > 0 ? `-${hit.lost} ❄️` : '打滑！❄️',
          color: '#ff4d6d',
          at: now,
          big: true,
        })
        this.rings.push({ x: hit.x, y: hit.y, color: '#90e0ef', at: now, maxR: 115 })
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + this.ctx.random() * 0.4
          const sp = 90 + this.ctx.random() * 130
          this.puffs.push({
            x: hit.x,
            y: hit.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 7 + this.ctx.random() * 6,
            at: now,
          })
        }
        this.dirty.add(hit.playerId)
      }

      // 玩家互撞星花
      if (ev.playerHits.length > 0) {
        for (const h of ev.playerHits) {
          this.sparks.push({ x: h.x, y: h.y, at: now, color: '#ffffff' })
        }
        if (now - this.lastHitSoundAt > 0.14) {
          this.lastHitSoundAt = now
          this.ctx.audio.hit()
        }
      }

      // 腳下雙軌冰刀刮痕
      if (now - this.lastMarkAt >= 0.032) {
        this.lastMarkAt = now
        for (const p of this.ctx.players) {
          const s = this.logic.skaters.get(p.id)
          if (!s) continue
          const prev = this.lastPos.get(p.id) ?? { x: s.body.x, y: s.body.y }
          const dx = s.body.x - prev.x
          const dy = s.body.y - prev.y
          const dist = Math.hypot(dx, dy)
          const speed = Math.hypot(s.body.vx, s.body.vy)
          if (speed > 75 && dist > 3 && dist < 110) {
            // 垂直於移動方向偏移左右雙冰刀
            const px = -dy / dist
            const py = dx / dist
            const off = 9
            this.marks.push(
              {
                x1: prev.x + px * off,
                y1: prev.y + py * off + s.body.r * 0.55,
                x2: s.body.x + px * off,
                y2: s.body.y + py * off + s.body.r * 0.55,
                at: now,
                color: p.hex,
              },
              {
                x1: prev.x - px * off,
                y1: prev.y - py * off + s.body.r * 0.55,
                x2: s.body.x - px * off,
                y2: s.body.y - py * off + s.body.r * 0.55,
                at: now,
                color: p.hex,
              },
            )
          }
          this.lastPos.set(p.id, { x: s.body.x, y: s.body.y })
        }
      }

      // 雪球滾動雪粉
      if (now - this.lastPuffAt >= 0.09) {
        this.lastPuffAt = now
        for (const sb of this.logic.snowballs) {
          this.puffs.push({
            x: sb.body.x + (this.ctx.random() - 0.5) * 26,
            y: sb.body.y + sb.body.r * 0.65,
            vx: -sb.body.vx * 0.12 + (this.ctx.random() - 0.5) * 25,
            vy: -sb.body.vy * 0.12 + (this.ctx.random() - 0.5) * 25,
            r: 5 + this.ctx.random() * 4,
            at: now,
          })
        }
      }

      // 推進雪粉粒子
      for (const pf of this.puffs) {
        pf.x += pf.vx * dt
        pf.y += pf.vy * dt
      }

      // 節流更新手機分數（≥ 300ms）
      for (const id of this.dirty) {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        const sc = this.logic.skaters.get(id)?.score ?? 0
        this.ctx.sendToPlayers({ score: `${sc} 分` }, [id])
      }

      // 清理過期特效
      this.marks = this.marks.filter((m) => now - m.at < MARK_LIFE)
      this.floats = this.floats.filter((f) => now - f.at < 0.9)
      this.rings = this.rings.filter((r) => now - r.at < 0.55)
      this.sparks = this.sparks.filter((s) => now - s.at < 0.28)
      this.puffs = this.puffs.filter((p) => now - p.at < 0.55)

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

    // 1. 明亮冬日背景
    draw.clear(g, '#8ed6fb', '#cdefff')
    this.drawAmbientSnow(g)

    // 2. 超大圓角溜冰場
    this.drawRink(g)

    // 3. 腳下冰刀刮痕軌跡（裁切在冰場內）
    g.save()
    g.beginPath()
    g.roundRect(ARENA.left, ARENA.top, ARENA_W, ARENA_H, ARENA_CORNER_R)
    g.clip()
    this.drawSkateMarks(g)

    // 4. 雪粉粒子
    for (const pf of this.puffs) {
      const age = (this.now - pf.at) / 0.55
      if (age >= 1) continue
      g.save()
      g.globalAlpha = (1 - age) * 0.75
      g.beginPath()
      g.arc(pf.x, pf.y, pf.r * (1 - age * 0.4), 0, Math.PI * 2)
      g.fillStyle = '#ffffff'
      g.fill()
      g.restore()
    }
    g.restore()

    // 5. 爆開光環特效
    for (const ring of this.rings) {
      const age = (this.now - ring.at) / 0.55
      if (age >= 1) continue
      g.save()
      g.globalAlpha = 1 - age
      g.beginPath()
      g.arc(ring.x, ring.y, 22 + age * ring.maxR, 0, Math.PI * 2)
      g.strokeStyle = ring.color
      g.lineWidth = Math.max(2, 9 * (1 - age))
      g.stroke()
      g.restore()
    }

    // 6. 金幣與閃耀冰鑽
    for (const pickup of this.logic.pickups) {
      this.drawPickup(g, pickup)
    }

    // 7. 依 y 軸排序繪製玩家與雪球，營造立體前後層次
    type DrawItem = { y: number; draw: () => void }
    const items: DrawItem[] = []
    for (const p of this.ctx.players) {
      const s = this.logic.skaters.get(p.id)
      if (s) items.push({ y: s.body.y, draw: () => this.drawSkater(g, p) })
    }
    for (const sb of this.logic.snowballs) {
      items.push({ y: sb.body.y, draw: () => this.drawSnowball(g, sb) })
    }
    items.sort((a, b) => a.y - b.y)
    for (const it of items) it.draw()

    // 8. 互撞星花
    for (const sp of this.sparks) {
      const age = (this.now - sp.at) / 0.28
      g.save()
      g.globalAlpha = 1 - age
      g.translate(sp.x, sp.y)
      g.rotate(age * 2.2)
      const sz = 14 + age * 24
      g.strokeStyle = sp.color
      g.lineWidth = 5
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 4
        g.beginPath()
        g.moveTo(Math.cos(a) * sz * 0.3, Math.sin(a) * sz * 0.3)
        g.lineTo(Math.cos(a) * sz, Math.sin(a) * sz)
        g.stroke()
      }
      g.restore()
    }

    // 9. 飄浮加減分文字
    for (const f of this.floats) {
      const age = (this.now - f.at) / 0.9
      const y = f.y - age * 66
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      const size = f.big ? 44 : 34
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(12, 42, 72, 0.82)'
      g.strokeText(f.text, f.x, y)
      g.fillStyle = f.color
      g.fillText(f.text, f.x, y)
      g.restore()
    }

    // 10. 頂部計分板（避開中央 timerBar）+ 倒數條
    this.drawScoreboard(g)
    draw.timerBar(g, remaining, this.ctx.duration)
  }

  private drawAmbientSnow(g: CanvasRenderingContext2D) {
    g.save()
    g.fillStyle = 'rgba(255, 255, 255, 0.55)'
    for (let i = 0; i < 24; i++) {
      const x = ((i * 197 + this.now * (14 + (i % 4) * 5)) % 1920)
      const y = ((i * 131 + this.now * (18 + (i % 3) * 6)) % 1080)
      const r = 3 + (i % 4) * 1.5
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }

  private drawRink(g: CanvasRenderingContext2D) {
    // 外圍陰影與溜冰場紅白護欄
    draw.roundRect(
      g,
      ARENA.left - 18,
      ARENA.top - 14,
      ARENA_W + 36,
      ARENA_H + 34,
      ARENA_CORNER_R + 18,
      'rgba(18, 72, 115, 0.22)',
    )
    draw.roundRect(
      g,
      ARENA.left - 12,
      ARENA.top - 12,
      ARENA_W + 24,
      ARENA_H + 24,
      ARENA_CORNER_R + 12,
      '#ffffff',
      '#3b82f6',
      6,
    )

    // 冰面裁切
    g.save()
    g.beginPath()
    g.roundRect(ARENA.left, ARENA.top, ARENA_W, ARENA_H, ARENA_CORNER_R)
    g.clip()

    // 冰面清透漸層
    const iceGrad = g.createLinearGradient(ARENA.left, ARENA.top, ARENA.right, ARENA.bottom)
    iceGrad.addColorStop(0, '#eefaff')
    iceGrad.addColorStop(0.5, '#d8f3ff')
    iceGrad.addColorStop(1, '#c5ebff')
    g.fillStyle = iceGrad
    g.fillRect(ARENA.left, ARENA.top, ARENA_W, ARENA_H)

    // 斜向晶瑩反光條紋
    g.fillStyle = 'rgba(255, 255, 255, 0.36)'
    for (let i = -2; i < 8; i++) {
      const sx = ARENA.left + i * 320
      g.beginPath()
      g.moveTo(sx, ARENA.top)
      g.lineTo(sx + 130, ARENA.top)
      g.lineTo(sx - 240, ARENA.bottom)
      g.lineTo(sx - 370, ARENA.bottom)
      g.closePath()
      g.fill()
    }

    // 溜冰場標線（中線、中圈、兩側藍線與小圈）
    g.strokeStyle = 'rgba(239, 68, 68, 0.26)'
    g.lineWidth = 8
    g.beginPath()
    g.moveTo(ARENA_CX, ARENA.top)
    g.lineTo(ARENA_CX, ARENA.bottom)
    g.stroke()

    g.strokeStyle = 'rgba(59, 130, 246, 0.28)'
    g.lineWidth = 7
    const blueOffset = ARENA_W * 0.26
    for (const bx of [ARENA_CX - blueOffset, ARENA_CX + blueOffset]) {
      g.beginPath()
      g.moveTo(bx, ARENA.top)
      g.lineTo(bx, ARENA.bottom)
      g.stroke()
    }

    // 中圈與中心雪花點
    g.beginPath()
    g.arc(ARENA_CX, ARENA_CY, 145, 0, Math.PI * 2)
    g.strokeStyle = 'rgba(59, 130, 246, 0.34)'
    g.lineWidth = 7
    g.stroke()

    g.beginPath()
    g.arc(ARENA_CX, ARENA_CY, 14, 0, Math.PI * 2)
    g.fillStyle = 'rgba(59, 130, 246, 0.42)'
    g.fill()

    // 四個角落爭球圈裝飾
    const spotOffsets: [number, number][] = [
      [ARENA.left + 320, ARENA.top + 230],
      [ARENA.right - 320, ARENA.top + 230],
      [ARENA.left + 320, ARENA.bottom - 230],
      [ARENA.right - 320, ARENA.bottom - 230],
    ]
    g.strokeStyle = 'rgba(239, 68, 68, 0.2)'
    g.lineWidth = 5
    for (const [sx, sy] of spotOffsets) {
      g.beginPath()
      g.arc(sx, sy, 78, 0, Math.PI * 2)
      g.stroke()
      g.beginPath()
      g.arc(sx, sy, 8, 0, Math.PI * 2)
      g.fillStyle = 'rgba(239, 68, 68, 0.28)'
      g.fill()
    }

    g.restore()

    // 內圈冰壁描邊
    draw.roundRect(
      g,
      ARENA.left,
      ARENA.top,
      ARENA_W,
      ARENA_H,
      ARENA_CORNER_R,
      undefined,
      '#60a5fa',
      5,
    )
  }

  private drawSkateMarks(g: CanvasRenderingContext2D) {
    g.save()
    g.lineCap = 'round'
    for (const m of this.marks) {
      const age = (this.now - m.at) / MARK_LIFE
      if (age >= 1) continue
      const alpha = (1 - age) * 0.55
      // 白色冰刀主痕
      g.globalAlpha = alpha
      g.strokeStyle = '#ffffff'
      g.lineWidth = 3.2
      g.beginPath()
      g.moveTo(m.x1, m.y1)
      g.lineTo(m.x2, m.y2)
      g.stroke()

      // 淡淡玩家色邊痕，增添辨識度
      g.globalAlpha = alpha * 0.32
      g.strokeStyle = m.color
      g.lineWidth = 1.6
      g.beginPath()
      g.moveTo(m.x1, m.y1)
      g.lineTo(m.x2, m.y2)
      g.stroke()
    }
    g.restore()
  }

  private drawPickup(g: CanvasRenderingContext2D, p: Pickup) {
    const age = this.now - p.spawnedAt
    const pop = age < 0.22 ? 0.35 + 0.65 * Math.sin((age / 0.22) * (Math.PI / 2)) : 1
    const bob = Math.sin(this.now * 5.2 + p.id * 1.9) * 4

    let alpha = 1
    if (p.expiresAt !== null) {
      const left = p.expiresAt - this.now
      if (left < 2.2 && Math.floor(this.now * 10) % 2 === 0) {
        alpha = 0.48
      }
    }

    g.save()
    g.globalAlpha = alpha
    g.translate(p.x, p.y)
    g.scale(pop, pop)

    // 冰面倒影陰影
    g.beginPath()
    g.ellipse(0, p.r * 0.72, p.r * 0.82, p.r * 0.32, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(30, 95, 145, 0.2)'
    g.fill()

    if (p.kind === 'diamond') {
      // 閃耀冰鑽光環與星芒
      const pulse = 1 + Math.sin(this.now * 8 + p.id) * 0.1
      g.beginPath()
      g.arc(0, 0, p.r * 1.48 * pulse, 0, Math.PI * 2)
      g.fillStyle = 'rgba(56, 189, 248, 0.25)'
      g.fill()

      // 剩餘時間倒數圈
      if (p.expiresAt !== null) {
        const ratio = Math.max(0, Math.min(1, (p.expiresAt - this.now) / DIAMOND_LIFETIME))
        g.beginPath()
        g.arc(0, 0, p.r * 1.28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
        g.strokeStyle = '#0284c7'
        g.lineWidth = 5
        g.stroke()
      }

      // 冰鑽圓牌
      g.beginPath()
      g.arc(0, bob * 0.6, p.r, 0, Math.PI * 2)
      const grad = g.createRadialGradient(-6, -8 + bob * 0.6, 4, 0, bob * 0.6, p.r)
      grad.addColorStop(0, '#e0f7ff')
      grad.addColorStop(1, '#38bdf8')
      g.fillStyle = grad
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#ffffff'
      g.stroke()

      g.font = '34px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('💎', 0, bob * 0.6 + 2)

      // +25 徽章
      draw.roundRect(g, 10, -p.r - 12 + bob * 0.6, 46, 24, 12, '#0284c7', '#ffffff', 2)
      draw.text(g, '+25', 33, -p.r + bob * 0.6, 15, '#ffffff', 'center', 900)
    } else {
      // 金幣光暈與圓牌
      g.beginPath()
      g.arc(0, 0, p.r * 1.18, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255, 200, 45, 0.25)'
      g.fill()

      g.beginPath()
      g.arc(0, bob * 0.5, p.r, 0, Math.PI * 2)
      const grad = g.createRadialGradient(-5, -6 + bob * 0.5, 3, 0, bob * 0.5, p.r)
      grad.addColorStop(0, '#fff4b8')
      grad.addColorStop(1, '#ffbe0b')
      g.fillStyle = grad
      g.fill()
      g.lineWidth = 3.5
      g.strokeStyle = '#fff9db'
      g.stroke()

      g.font = '28px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('🪙', 0, bob * 0.5 + 2)
    }

    g.restore()
  }

  private drawSnowball(g: CanvasRenderingContext2D, sb: Snowball) {
    const { x, y, r } = sb.body
    g.save()
    g.translate(x, y)

    // 危險紅白虛線提示圈
    g.save()
    g.rotate(this.now * 1.5)
    g.setLineDash([10, 8])
    g.beginPath()
    g.arc(0, 0, r + 9, 0, Math.PI * 2)
    g.strokeStyle = 'rgba(239, 68, 68, 0.45)'
    g.lineWidth = 3.5
    g.stroke()
    g.restore()

    // 冰面陰影
    g.beginPath()
    g.ellipse(0, r * 0.78, r * 0.9, r * 0.36, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(25, 80, 125, 0.26)'
    g.fill()

    // 雪球主體（立體白藍漸層）
    const grad = g.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.12, 0, 0, r)
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(0.68, '#e2f1ff')
    grad.addColorStop(1, '#93c5fd')
    g.beginPath()
    g.arc(0, 0, r, 0, Math.PI * 2)
    g.fillStyle = grad
    g.fill()
    g.lineWidth = 4
    g.strokeStyle = '#60a5fa'
    g.stroke()

    // 滾動雪花紋理
    g.save()
    g.rotate(sb.spin)
    g.fillStyle = 'rgba(147, 197, 253, 0.55)'
    const dots: [number, number, number][] = [
      [-14, -12, 6],
      [16, -6, 5],
      [-8, 16, 7],
      [12, 15, 4.5],
    ]
    for (const [dx, dy, dr] of dots) {
      g.beginPath()
      g.arc(dx, dy, dr, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()

    // 中央雪花標誌
    g.font = '32px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('❄️', 0, 2)

    g.restore()
  }

  private drawSkater(g: CanvasRenderingContext2D, p: GameContext['players'][number]) {
    const s = this.logic.skaters.get(p.id)
    if (!s) return
    const { x, y, r } = s.body
    const stunned = this.logic.isStunned(p.id, this.now)
    const invuln = this.logic.isInvuln(p.id, this.now)
    const pickAge = this.now - s.lastPickupAt
    const bounce = pickAge < 0.22 ? 1 + Math.sin((pickAge / 0.22) * Math.PI) * 0.18 : 1
    const wobbleX = stunned ? Math.sin(this.now * 38) * 4 : 0

    g.save()
    if (invuln && !stunned && Math.floor(this.now * 14) % 2 === 0) {
      g.globalAlpha = 0.55
    }

    // 冰面倒影陰影
    g.beginPath()
    g.ellipse(x + wobbleX, y + r * 0.86, r * 0.88, r * 0.36, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(20, 75, 120, 0.25)'
    g.fill()

    // 滑行朝向指示點
    const ax = x + wobbleX + s.facingX * (r + 11)
    const ay = y + s.facingY * (r + 11)
    g.beginPath()
    g.arc(ax, ay, 5.5, 0, Math.PI * 2)
    g.fillStyle = stunned ? '#ff4d6d' : '#ffffff'
    g.fill()
    g.lineWidth = 2
    g.strokeStyle = p.hex
    g.stroke()

    // 玩家頭像
    draw.avatar(g, p, x + wobbleX, y, r * bounce)

    // 暈眩旋轉星星
    if (stunned) {
      for (let k = 0; k < 3; k++) {
        const a = this.now * 7 + (k * Math.PI * 2) / 3
        const sx = x + wobbleX + Math.cos(a) * (r * 0.85)
        const sy = y - r - 6 + Math.sin(a) * 8
        g.font = '20px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText('⭐', sx, sy)
      }
    }

    // 底部名牌
    const labelW = Math.min(116, Math.max(64, p.name.length * 16 + 20))
    draw.roundRect(g, x - labelW / 2, y + r + 8, labelW, 24, 12, 'rgba(15, 45, 78, 0.78)')
    draw.text(g, p.name.slice(0, 6), x, y + r + 20, 16, '#ffffff', 'center', 700)

    g.restore()
  }

  private drawScoreboard(g: CanvasRenderingContext2D) {
    const players = this.ctx.players
    const n = players.length
    let maxScore = 0
    for (const p of players) {
      const sc = this.logic.skaters.get(p.id)?.score ?? 0
      if (sc > maxScore) maxScore = sc
    }

    const leftCount = Math.ceil(n / 2)
    const rightCount = n - leftCount

    const drawSide = (list: typeof players, startX: number, totalW: number) => {
      if (list.length === 0) return
      const gap = 10
      const cardW = Math.min(185, (totalW - gap * (list.length - 1)) / list.length)
      list.forEach((p, idx) => {
        const sc = this.logic.skaters.get(p.id)?.score ?? 0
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
          'rgba(255,255,255,0.94)',
          isLeader ? '#ffc12e' : p.hex,
          isLeader ? 5 : 4,
        )
        draw.avatar(g, p, cx + 26, cy + ch / 2, 20)
        const nameSize = cardW < 150 ? 15 : 18
        draw.text(g, p.name.slice(0, cardW < 150 ? 4 : 5), cx + 52, cy + 20, nameSize, '#1e3a5f', 'left', 700)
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
    const sc = this.logic.skaters.get(playerId)?.score ?? 0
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
  gameId: '076-ice-skate-coins',
  thumbnail: '⛸️',
  instructions: [
    '用搖桿在超滑的溜冰場上滑行，享受冰面慣性與甩尾轉彎！',
    '收集金幣 🪙 (+10 分) 與限時閃耀冰鑽 💎 (+25 分)，小心對手輕微互撞搶位',
    `閃開場上彈跳的雪球 ❄️！撞到會打滑暈眩並扣 ${SNOWBALL_PENALTY} 分，45 秒內最高分獲勝`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new IceSkateCoins(ctx),
})
