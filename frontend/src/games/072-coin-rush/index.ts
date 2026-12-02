import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  ARENA,
  ARENA_CX,
  ARENA_CY,
  COIN_VALUE,
  CoinRushLogic,
  DASH_COOLDOWN,
  DROP_COUNT,
  DROP_LOCK_DURATION,
  GEM_LIFETIME,
  GEM_VALUE,
  RUSH_TIME,
  type Loot,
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

class CoinRush implements MiniGame {
  private logic!: CoinRushLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private ended = false

  private floats: FloatFx[] = []
  private rings: RingFx[] = []
  private trails: TrailFx[] = []
  private sparks: SparkFx[] = []
  private rushBannerUntil = -1
  private lastHitSoundAt = -1
  private lastTrailAt = 0

  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CoinRushLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  private prompt() {
    return this.logic.rush
      ? '✨ 尋寶狂潮！金幣大增，衝刺撞飛對手搶金幣！'
      : `搖桿搜刮金幣！🪙+${COIN_VALUE} 💎+${GEM_VALUE}，按衝刺撞飛對手`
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
        const p = this.logic.players.get(id)
        const hex = this.ctx.player(id)?.hex ?? '#ffffff'
        if (p) {
          this.rings.push({ x: p.body.x, y: p.body.y, color: hex, at: this.now, maxR: 88 })
        }
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const ev = this.logic.step(dt, now)

      if (ev.rushStarted) {
        this.rushBannerUntil = now + 3.2
        this.ctx.audio.beep(660, 0.12, 'triangle', 0.18)
        this.ctx.after(0.14, () => this.ctx.audio.beep(880, 0.18, 'triangle', 0.2))
        this.ctx.sendToPlayers({ prompt: this.prompt() })
      }

      for (const g of ev.gemsSpawned) {
        this.ctx.audio.beep(1040, 0.14, 'sine', 0.16)
        this.rings.push({ x: g.body.x, y: g.body.y, color: '#4cc9f0', at: now, maxR: 135 })
      }

      for (const col of ev.collects) {
        const hex = this.ctx.player(col.playerId)?.hex ?? '#ffd43b'
        if (col.loot.kind === 'gem') {
          this.ctx.audio.success()
          this.floats.push({
            x: col.loot.body.x,
            y: col.loot.body.y - 18,
            text: `+${col.value} 💎`,
            color: '#64dfdf',
            at: now,
            big: true,
          })
          this.rings.push({ x: col.loot.body.x, y: col.loot.body.y, color: '#4cc9f0', at: now, maxR: 145 })
        } else {
          this.ctx.audio.beep(780 + (col.loot.id % 6) * 45, 0.06, 'sine', 0.15)
          this.floats.push({
            x: col.loot.body.x,
            y: col.loot.body.y - 12,
            text: `+${col.value}`,
            color: col.loot.kind === 'dropped' ? '#ffe066' : hex,
            at: now,
            big: false,
          })
          this.rings.push({ x: col.loot.body.x, y: col.loot.body.y, color: '#ffc12e', at: now, maxR: 84 })
        }
        this.dirty.add(col.playerId)
      }

      for (const drop of ev.drops) {
        this.floats.push({
          x: drop.x,
          y: drop.y - 26,
          text: `-${drop.lostValue} 💥`,
          color: '#ff4d4d',
          at: now,
          big: true,
        })
        this.rings.push({ x: drop.x, y: drop.y, color: '#ff595e', at: now, maxR: 120 })
        this.dirty.add(drop.victimId)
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
            const c = this.logic.players.get(p.id)!
            this.trails.push({ x: c.body.x, y: c.body.y, r: c.body.r * 0.9, color: p.hex, at: now })
          }
        }
      }

      // 節流更新手機分數（≥ 300ms）
      for (const id of this.dirty) {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        const sc = this.logic.players.get(id)?.score ?? 0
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

    // 1. 外圍海島藍綠漸層背景
    draw.clear(g, '#74d8ff', '#45b8ac')

    // 2. 寶藏廣場石板地板
    this.drawPlaza(g)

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

    // 4. 光環擴散特效
    for (const ring of this.rings) {
      const age = (this.now - ring.at) / 0.55
      if (age >= 1) continue
      g.save()
      g.globalAlpha = 1 - age
      g.beginPath()
      g.arc(ring.x, ring.y, 22 + age * ring.maxR, 0, Math.PI * 2)
      g.strokeStyle = ring.color
      g.lineWidth = Math.max(2, 10 * (1 - age))
      g.stroke()
      g.restore()
    }

    // 5. 金幣與寶石袋
    for (const loot of this.logic.loots) {
      this.drawLoot(g, loot)
    }

    // 6. 玩家（依 y 排序更有前後立體感）
    const sortedPlayers = [...this.ctx.players].sort((a, b) => {
      const pa = this.logic.players.get(a.id)
      const pb = this.logic.players.get(b.id)
      return (pa?.body.y ?? 0) - (pb?.body.y ?? 0)
    })
    for (const p of sortedPlayers) {
      this.drawCollector(g, p)
    }

    // 7. 互撞星花
    for (const sp of this.sparks) {
      const age = (this.now - sp.at) / 0.28
      g.save()
      g.globalAlpha = 1 - age
      g.translate(sp.x, sp.y)
      g.rotate(age * 2.2)
      const s = 14 + age * 28
      g.strokeStyle = '#fff3b0'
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

    // 8. 飄浮加扣分字
    for (const f of this.floats) {
      const age = (this.now - f.at) / 0.85
      const y = f.y - age * 66
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      const size = f.big ? 44 : 34
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(42, 26, 0, 0.85)'
      g.strokeText(f.text, f.x, y)
      g.fillStyle = f.color
      g.fillText(f.text, f.x, y)
      g.restore()
    }

    // 9. 頂部計分板（避開中央 timerBar）+ 倒數條
    this.drawScoreboard(g)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 10. 尋寶狂潮提示
    if (this.logic.rush) {
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 10)
      draw.roundRect(g, 780, 78, 360, 34, 17, `rgba(255, 145, 0, ${0.86 + pulse * 0.14})`, '#fff3b0', 3)
      draw.text(g, '✨ 尋寶狂潮！金幣寶石加量！', 960, 96, 22, '#ffffff', 'center', 900)
    }

    if (this.now < this.rushBannerUntil) {
      const remain = this.rushBannerUntil - this.now
      const alpha = remain < 0.6 ? remain / 0.6 : 1
      g.save()
      g.globalAlpha = alpha
      draw.roundRect(g, 560, 470, 800, 130, 32, 'rgba(217, 119, 6, 0.94)', '#fef08a', 6)
      draw.text(g, `✨ 最後 ${RUSH_TIME} 秒！尋寶狂潮！ ✨`, 960, 518, 48, '#ffffff', 'center', 900)
      draw.text(g, '金幣與寶石袋大增，衝刺撞飛對手搶分數！', 960, 568, 28, '#fef9c3', 'center', 700)
      g.restore()
    }
  }

  private drawPlaza(g: CanvasRenderingContext2D) {
    const w = ARENA.right - ARENA.left
    const h = ARENA.bottom - ARENA.top

    // 外圍陰影與古金石牆框
    draw.roundRect(g, ARENA.left - 14, ARENA.top - 14, w + 28, h + 28, 36, 'rgba(30, 40, 50, 0.25)')
    draw.roundRect(g, ARENA.left - 9, ARENA.top - 9, w + 18, h + 18, 30, '#e6b85c')

    g.save()
    g.beginPath()
    g.roundRect(ARENA.left, ARENA.top, w, h, 24)
    g.clip()

    // 暖色石板格紋
    const tile = 90
    const cols = Math.ceil(w / tile)
    const rows = Math.ceil(h / tile)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        g.fillStyle = (r + c) % 2 === 0 ? '#f7e6b7' : '#eed89c'
        g.fillRect(ARENA.left + c * tile, ARENA.top + r * tile, tile + 1, tile + 1)
      }
    }

    // 內圈裝飾框
    g.strokeStyle = 'rgba(180, 128, 40, 0.35)'
    g.lineWidth = 6
    g.strokeRect(ARENA.left + 22, ARENA.top + 22, w - 44, h - 44)

    // 中央寶藏羅盤地磚紋
    g.save()
    g.translate(ARENA_CX, ARENA_CY)
    g.strokeStyle = 'rgba(186, 134, 42, 0.32)'
    g.lineWidth = 6
    g.beginPath()
    g.arc(0, 0, 160, 0, Math.PI * 2)
    g.stroke()
    g.beginPath()
    g.arc(0, 0, 118, 0, Math.PI * 2)
    g.stroke()

    // 羅盤八芒星
    g.fillStyle = 'rgba(218, 165, 58, 0.22)'
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      const len = k % 2 === 0 ? 112 : 76
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(Math.cos(a - 0.16) * 28, Math.sin(a - 0.16) * 28)
      g.lineTo(Math.cos(a) * len, Math.sin(a) * len)
      g.lineTo(Math.cos(a + 0.16) * 28, Math.sin(a + 0.16) * 28)
      g.closePath()
      g.fill()
    }
    g.beginPath()
    g.arc(0, 0, 22, 0, Math.PI * 2)
    g.fillStyle = 'rgba(218, 165, 58, 0.35)'
    g.fill()
    g.restore()

    // 四角裝飾圓環
    const corners: [number, number][] = [
      [ARENA.left + 64, ARENA.top + 64],
      [ARENA.right - 64, ARENA.top + 64],
      [ARENA.right - 64, ARENA.bottom - 64],
      [ARENA.left + 64, ARENA.bottom - 64],
    ]
    for (const [cx, cy] of corners) {
      g.beginPath()
      g.arc(cx, cy, 26, 0, Math.PI * 2)
      g.fillStyle = 'rgba(218, 165, 58, 0.25)'
      g.fill()
      g.strokeStyle = 'rgba(180, 128, 40, 0.4)'
      g.lineWidth = 4
      g.stroke()
    }

    // 尋寶狂潮邊緣金光
    if (this.logic.rush) {
      const pulse = 0.28 + 0.18 * Math.sin(this.now * 8)
      g.strokeStyle = `rgba(255, 174, 0, ${pulse + 0.35})`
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
      this.logic.rush ? '#ff9f1c' : '#9c6b21',
      5,
    )
  }

  private drawLoot(g: CanvasRenderingContext2D, loot: Loot) {
    const age = this.now - loot.spawnedAt
    const popScale = age < 0.2 ? 0.45 + 0.55 * Math.sin((age / 0.2) * (Math.PI / 2)) : 1
    const bob = loot.kind === 'dropped' ? Math.abs(Math.sin(this.now * 12 + loot.id)) * -5 : Math.sin(this.now * 5.2 + loot.id * 1.5) * 4

    // 寶石袋快過期閃爍
    let alpha = 1
    if (loot.expiresAt !== null) {
      const left = loot.expiresAt - this.now
      if (left < 2.2 && Math.floor(this.now * 10) % 2 === 0) {
        alpha = 0.52
      }
    }

    const { x, y, r } = loot.body
    g.save()
    g.globalAlpha = alpha
    g.translate(x, y)
    g.scale(popScale, popScale)

    // 地面陰影
    g.beginPath()
    g.ellipse(0, r * 0.72, r * 0.85, r * 0.34, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(75, 48, 8, 0.25)'
    g.fill()

    if (loot.kind === 'gem') {
      // 寶石袋光暈與倒數環
      const glow = 1 + Math.sin(this.now * 8) * 0.1
      g.beginPath()
      g.arc(0, 0, r * 1.5 * glow, 0, Math.PI * 2)
      g.fillStyle = 'rgba(76, 201, 240, 0.28)'
      g.fill()

      if (loot.expiresAt !== null) {
        const ratio = Math.max(0, Math.min(1, (loot.expiresAt - this.now) / GEM_LIFETIME))
        g.beginPath()
        g.arc(0, 0, r * 1.28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
        g.strokeStyle = '#00b4d8'
        g.lineWidth = 6
        g.stroke()
      }

      // 寶石袋底座圓
      g.beginPath()
      g.arc(0, bob * 0.6, r, 0, Math.PI * 2)
      g.fillStyle = '#3a0ca3'
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = '#90e0ef'
      g.stroke()

      g.font = '38px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('💎', 0, bob * 0.6 + 2)

      // +30 徽章
      draw.roundRect(g, 10, -r - 12 + bob * 0.6, 48, 24, 12, '#ff595e', '#ffffff', 2)
      draw.text(g, `+${GEM_VALUE}`, 34, -r + bob * 0.6, 16, '#ffffff', 'center', 900)
    } else {
      // 普通金幣或掉落金幣
      const isLockedDrop = loot.kind === 'dropped' && this.now < loot.ownerLockedUntil
      if (isLockedDrop) {
        // 掉落鎖定期間的外圈提示（方便對手一眼看見可以搶！）
        const ownerHex = (loot.ownerId && this.ctx.player(loot.ownerId)?.hex) || '#ff595e'
        const ratio = Math.max(0, (loot.ownerLockedUntil - this.now) / DROP_LOCK_DURATION)
        g.beginPath()
        g.arc(0, 0, r + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
        g.strokeStyle = ownerHex
        g.lineWidth = 4
        g.stroke()
      }

      // 金幣本體（掉落金幣有微閃高光）
      const pulse = loot.kind === 'dropped' ? 0.92 + 0.1 * Math.sin(this.now * 18 + loot.id) : 1
      g.scale(pulse, 1)

      g.beginPath()
      g.arc(0, bob * 0.5, r, 0, Math.PI * 2)
      g.fillStyle = loot.kind === 'dropped' ? '#ffe066' : '#ffc12e'
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#fff5cc'
      g.stroke()

      // 內圈壓紋
      g.beginPath()
      g.arc(0, bob * 0.5, r * 0.72, 0, Math.PI * 2)
      g.strokeStyle = 'rgba(180, 108, 0, 0.5)'
      g.lineWidth = 2.5
      g.stroke()

      g.font = '26px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('🪙', 0, bob * 0.5 + 1)
    }

    g.restore()
  }

  private drawCollector(g: CanvasRenderingContext2D, p: GameContext['players'][number]) {
    const c = this.logic.players.get(p.id)
    if (!c) return
    const { x, y, r } = c.body
    const dashing = this.logic.isDashing(p.id, this.now)
    const cd = this.logic.dashCooldownRemaining(p.id, this.now)
    const collectAge = this.now - c.lastCollectAt
    const dropAge = this.now - c.lastDropAt
    const bounce = collectAge < 0.2 ? 1 + Math.sin((collectAge / 0.2) * Math.PI) * 0.18 : 1
    const shakeX = dropAge < 0.28 ? Math.sin(this.now * 60) * 6 * (1 - dropAge / 0.28) : 0

    // 地面陰影
    g.beginPath()
    g.ellipse(x + shakeX, y + r * 0.85, r * 0.9, r * 0.38, 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(65, 42, 8, 0.28)'
    g.fill()

    // 衝刺冷卻環
    if (cd > 0) {
      const ratio = 1 - cd / DASH_COOLDOWN
      g.beginPath()
      g.arc(x + shakeX, y, r + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      g.lineWidth = 4
      g.stroke()
    } else {
      g.beginPath()
      g.arc(x + shakeX, y, r + 8, 0, Math.PI * 2)
      g.strokeStyle = 'rgba(255, 255, 255, 0.55)'
      g.lineWidth = 3
      g.stroke()
    }

    // 衝刺光暈
    if (dashing) {
      g.beginPath()
      g.arc(x + shakeX, y, r + 15, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255, 230, 80, 0.48)'
      g.fill()
    }

    // 被撞噴幣紅閃光暈
    if (dropAge < 0.35) {
      g.beginPath()
      g.arc(x + shakeX, y, r + 14, 0, Math.PI * 2)
      g.fillStyle = `rgba(255, 77, 77, ${0.55 * (1 - dropAge / 0.35)})`
      g.fill()
    }

    // 朝向指示小點
    const ax = x + shakeX + c.facingX * (r + 12)
    const ay = y + c.facingY * (r + 12)
    g.beginPath()
    g.arc(ax, ay, 5, 0, Math.PI * 2)
    g.fillStyle = dashing ? '#ffe066' : '#ffffff'
    g.fill()

    // 頭像
    draw.avatar(g, p, x + shakeX, y, r * bounce)

    // 底部名牌
    const labelW = Math.min(116, Math.max(64, p.name.length * 16 + 20))
    draw.roundRect(g, x + shakeX - labelW / 2, y + r + 8, labelW, 24, 12, 'rgba(54, 34, 8, 0.78)')
    draw.text(g, p.name.slice(0, 6), x + shakeX, y + r + 20, 16, '#ffffff', 'center', 700)
  }

  private drawScoreboard(g: CanvasRenderingContext2D) {
    const players = this.ctx.players
    const n = players.length
    let maxScore = 0
    for (const p of players) {
      const sc = this.logic.players.get(p.id)?.score ?? 0
      if (sc > maxScore) maxScore = sc
    }

    const leftCount = Math.ceil(n / 2)
    const rightCount = n - leftCount

    const drawSide = (list: typeof players, startX: number, totalW: number) => {
      if (list.length === 0) return
      const gap = 10
      const cardW = Math.min(185, (totalW - gap * (list.length - 1)) / list.length)
      list.forEach((p, idx) => {
        const sc = this.logic.players.get(p.id)?.score ?? 0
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
        draw.text(g, p.name.slice(0, cardW < 150 ? 4 : 5), cx + 52, cy + 20, nameSize, '#3a2a10', 'left', 700)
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
    const sc = this.logic.players.get(playerId)?.score ?? 0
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
  gameId: '072-coin-rush',
  thumbnail: '🪙',
  instructions: [
    `用搖桿在寶藏廣場搜刮金幣！普通金幣 🪙 +${COIN_VALUE} 分、寶石袋 💎 +${GEM_VALUE} 分`,
    `按「衝刺」短暫加速（冷卻 ${DASH_COOLDOWN} 秒），高速撞擊對手可撞出 ${DROP_COUNT} 枚金幣！`,
    `掉落的金幣在 ${DROP_LOCK_DURATION} 秒內原主人無法立刻撿回，趁機搶走吧！時間到最高分勝`,
  ],
  controller: { type: 'joystick', actionButton: '衝刺' },
  scoring: { unit: '分' },
  create: (ctx) => new CoinRush(ctx),
})
