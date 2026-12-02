import {
  defineGame,
  draw,
  type Canvas2D,
  type GameContext,
  type MiniGame,
  type PlayerInput,
  type RosterPlayer,
} from '@/sdk'
import {
  BASE_SCROLL_SPEED,
  BOULDER_CY,
  BOULDER_RADIUS,
  BoulderEscapeLogic,
  LANE_COUNT,
  LANE_H,
  PLAYER_RADIUS,
  SURVIVOR_BONUS,
  TRACK_BOTTOM,
  TRACK_H,
  TRACK_TOP,
  type PlayerState,
  type TrackItem,
} from './logic'

interface DustParticle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  alpha: number
  life: number
  maxLife: number
  color: string
}

interface RingFx {
  x: number
  y: number
  at: number
  color: string
  maxR: number
}

const SCORE_SYNC_INTERVAL = 0.5
const CRUSH_ANIM_DURATION = 0.75

class BoulderEscapeGame implements MiniGame {
  private logic!: BoulderEscapeLogic
  private c!: Canvas2D
  private started = false
  private now = 0

  private dust: DustParticle[] = []
  private rings: RingFx[] = []
  private dustSpawnAcc = 0
  private shakeBoost = 0

  private lastScoreSync = -1
  private lastHitSound = -1
  private lastMudSound = -1
  private lastBoostSound = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BoulderEscapeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.dust = []
    this.rings = []
    this.dustSpawnAcc = 0
    this.shakeBoost = 0
    this.render()
  }

  private alivePrompt() {
    return '往右推搖桿狂奔並上下閃避木箱與泥潭，踩金色箭頭加速！'
  }

  start() {
    this.started = true
    this.lastScoreSync = 0
    this.ctx.sendToPlayers({
      prompt: this.alivePrompt(),
      locked: false,
      score: '存活 0.0 秒',
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    const clampedDt = Math.min(Math.max(dt, 0), 0.05)

    this.shakeBoost = Math.max(0, this.shakeBoost - clampedDt * 2.8)

    if (this.started && !this.logic.finished) {
      const events = this.logic.step(clampedDt, now)

      // 持續從巨石前沿噴出滾動煙塵
      this.dustSpawnAcc += clampedDt * (18 + (this.logic.scrollSpeed(now) - BASE_SCROLL_SPEED) * 0.06)
      while (this.dustSpawnAcc >= 1) {
        this.dustSpawnAcc -= 1
        this.spawnBoulderDust()
      }

      // 加速事件特效與音效
      for (const b of events.boosted) {
        this.rings.push({ x: b.x, y: b.y, at: now, color: '#ffe066', maxR: 72 })
        this.spawnBurst(b.x, b.y, '#ffd43b', 10, 260)
        if (now - this.lastBoostSound >= 0.08) {
          this.lastBoostSound = now
          this.ctx.audio.beep(780, 0.1, 'triangle', 0.18)
          this.ctx.audio.whoosh()
        }
      }

      // 踩入泥潭事件特效與音效
      for (const m of events.mudEntered) {
        this.spawnBurst(m.x, m.y, '#6e4726', 8, 170)
        if (now - this.lastMudSound >= 0.14) {
          this.lastMudSound = now
          this.ctx.audio.beep(180, 0.09, 'sine', 0.14)
        }
      }

      // 撞木箱與玩家互擠音效節流
      let playHit = false
      for (const col of events.collisions) {
        if (col.impact > 75) {
          this.rings.push({ x: col.x, y: col.y, at: now, color: '#fff3bf', maxR: 48 })
          playHit = true
        }
      }
      if (events.crateHits.length > 0) {
        playHit = true
      }
      if (playHit && now - this.lastHitSound >= 0.12) {
        this.lastHitSound = now
        this.ctx.audio.hit()
      }

      // 淘汰玩家：強化震動、爆煙塵、音效與立刻通知手機
      for (const pid of events.eliminated) {
        this.shakeBoost = 1
        this.ctx.audio.fail()
        const ps = this.logic.players.find((p) => p.id === pid)
        const roster = this.ctx.player(pid)
        if (ps) {
          this.rings.push({ x: ps.body.x, y: ps.body.y, at: now, color: '#ff6b6b', maxR: 88 })
          this.spawnBurst(ps.body.x, ps.body.y, roster?.hex ?? '#ff8787', 14, 340)
          this.spawnBurst(ps.body.x, ps.body.y, '#c99768', 12, 260)
        }
        const sec = ps ? this.logic.survivedSeconds(ps, now).toFixed(1) : '0.0'
        this.ctx.sendToPlayers(
          {
            prompt: '被巨石碾過了！等待本局結束…',
            locked: true,
            score: `淘汰 ${sec} 秒`,
          },
          [pid],
        )
      }

      // 加速中的玩家產生金色尾跡粒子
      for (const p of this.logic.players) {
        if (p.alive && p.boostTimer > 0 && this.ctx.random() < 0.65) {
          this.dust.push({
            x: p.body.x - PLAYER_RADIUS * 0.8,
            y: p.body.y + (this.ctx.random() - 0.5) * 26,
            vx: -(180 + this.ctx.random() * 140),
            vy: (this.ctx.random() - 0.5) * 60,
            r: 5 + this.ctx.random() * 6,
            alpha: 0.85,
            life: 0,
            maxLife: 0.28 + this.ctx.random() * 0.16,
            color: '#ffe066',
          })
        }
      }

      // 存活玩家定期節流同步手機狀態（>= 300ms）
      if (!events.justFinished && now - this.lastScoreSync >= SCORE_SYNC_INTERVAL) {
        this.lastScoreSync = now
        const aliveIds = this.logic.players.filter((p) => p.alive).map((p) => p.id)
        if (aliveIds.length > 0) {
          this.ctx.sendToPlayers({ score: `存活 ${now.toFixed(1)} 秒` }, aliveIds)
        }
      }

      if (events.justFinished) {
        this.ctx.audio.success()
        this.ctx.end()
      }
    }

    // 更新粒子與光環
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i]
      d.life += clampedDt
      if (d.life >= d.maxLife) {
        this.dust.splice(i, 1)
        continue
      }
      d.x += d.vx * clampedDt
      d.y += d.vy * clampedDt
      d.r += clampedDt * 18
    }
    this.rings = this.rings.filter((r) => now - r.at < 0.45)

    this.render()
  }

  private spawnBoulderDust() {
    const frontX = this.logic.boulderFrontX
    const angle = (this.ctx.random() - 0.5) * Math.PI * 0.85
    const cx = this.logic.boulderCenterX()
    const x = cx + Math.cos(angle) * (BOULDER_RADIUS - 12)
    const y = BOULDER_CY + Math.sin(angle) * (BOULDER_RADIUS - 16)
    const colors = ['#d9b08c', '#c79263', '#b07a4f', '#e8caa4']
    this.dust.push({
      x: Math.max(frontX - 180, x),
      y: draw.clamp(y, TRACK_TOP + 12, TRACK_BOTTOM - 12),
      vx: 30 + this.ctx.random() * 110,
      vy: (this.ctx.random() - 0.5) * 90,
      r: 10 + this.ctx.random() * 18,
      alpha: 0.48 + this.ctx.random() * 0.25,
      life: 0,
      maxLife: 0.45 + this.ctx.random() * 0.35,
      color: colors[Math.floor(this.ctx.random() * colors.length)],
    })
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const sp = speed * (0.35 + this.ctx.random() * 0.65)
      this.dust.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 6 + this.ctx.random() * 8,
        alpha: 0.9,
        life: 0,
        maxLife: 0.3 + this.ctx.random() * 0.25,
        color,
      })
    }
  }

  private render() {
    const { g } = this.c

    // 1. 峽谷天空與紅岩背景
    draw.clear(g, '#b84a27', '#7a2b18')

    // 計算鏡頭微震（只晃動遊戲場地，不晃動頂部與底部 HUD）
    let shakeX = 0
    let shakeY = 0
    if (this.started && !this.logic.finished) {
      const speedRatio =
        (this.logic.scrollSpeed(this.now) - BASE_SCROLL_SPEED) / Math.max(1, 200)
      const amp = 2.2 + speedRatio * 2.4 + this.shakeBoost * 7.5
      shakeX = Math.sin(this.now * 47.3) * amp * 0.65
      shakeY = Math.cos(this.now * 59.1) * amp
    }

    g.save()
    g.translate(shakeX, shakeY)

    // 2. 峽谷跑道與上下紅岩峭壁
    this.drawCanyonTrack(g)

    // 3. 地面型物件（泥潭與金色加速箭頭）
    for (const item of this.logic.items) {
      if (item.kind === 'mud') this.drawMud(g, item)
      else if (item.kind === 'boost') this.drawBoost(g, item)
    }

    // 4. 煙塵粒子（部分在木箱下層）
    this.drawDust(g)

    // 5. 木箱障礙
    for (const item of this.logic.items) {
      if (item.kind === 'crate') this.drawCrate(g, item)
    }

    // 6. 被碾壓淘汰動畫中的玩家
    for (const ps of this.logic.players) {
      if (!ps.alive) this.drawCrushedPlayer(g, ps)
    }

    // 7. 存活玩家
    for (const ps of this.logic.players) {
      if (ps.alive) this.drawAlivePlayer(g, ps)
    }

    // 8. 衝擊與加速光環
    this.drawRings(g)

    // 9. 左側巨型滾石（繪在最上層，帶來壓迫感）
    this.drawBoulder(g)

    g.restore()

    // 10. 頂部 HUD（避開中央 timerBar）
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
    draw.text(g, '⛰️ 滾石逃亡', 42, 47, 38, '#ffffff', 'left', 900)

    const alive = this.logic.aliveCount()
    const total = this.logic.players.length
    const speedRatio = this.logic.scrollSpeed(this.now) / BASE_SCROLL_SPEED
    draw.text(
      g,
      `存活 ${alive}/${total} 人 · 滾速 ${speedRatio.toFixed(1)}x`,
      1878,
      47,
      28,
      speedRatio >= 1.45 ? '#ffe066' : '#ffffff',
      'right',
      800,
    )

    // 11. 底部玩家存活狀態列
    this.drawBottomRoster(g)
  }

  private drawCanyonTrack(g: CanvasRenderingContext2D) {
    const offset = this.logic.scrollOffset

    // 上下紅岩峭壁基底
    g.fillStyle = '#8c331c'
    g.fillRect(-20, 96, draw.W + 40, TRACK_TOP - 96)
    g.fillRect(-20, TRACK_BOTTOM, draw.W + 40, 956 - TRACK_BOTTOM)

    // 捲動的紅岩層次與峭壁塊
    const rockStep = 240
    const rockStart = -(offset % rockStep) - rockStep
    for (let x = rockStart; x < draw.W + rockStep; x += rockStep) {
      // 上岩壁
      draw.roundRect(g, x + 12, 108, rockStep - 24, 62, 16, '#a64123', '#6e2310', 3)
      draw.roundRect(g, x + 46, 122, rockStep - 92, 24, 10, 'rgba(255, 184, 120, 0.2)')
      // 下岩壁
      draw.roundRect(g, x + 28, TRACK_BOTTOM + 8, rockStep - 44, 42, 12, '#a64123', '#6e2310', 3)
    }

    // 逃亡跑道沙土主體
    const trackGrad = g.createLinearGradient(0, TRACK_TOP, 0, TRACK_BOTTOM)
    trackGrad.addColorStop(0, '#e3b074')
    trackGrad.addColorStop(0.5, '#f0c68c')
    trackGrad.addColorStop(1, '#dead6f')
    g.fillStyle = trackGrad
    g.fillRect(-20, TRACK_TOP, draw.W + 40, TRACK_H)

    // 跑道上下陰影邊緣
    g.fillStyle = 'rgba(104, 42, 16, 0.25)'
    g.fillRect(-20, TRACK_TOP, draw.W + 40, 14)
    g.fillRect(-20, TRACK_BOTTOM - 12, draw.W + 40, 12)

    // 車道淡虛線（協助辨識上下走位空間）
    g.save()
    g.strokeStyle = 'rgba(148, 86, 36, 0.22)'
    g.lineWidth = 3
    g.setLineDash([28, 32])
    g.lineDashOffset = offset % 60
    for (let i = 1; i < LANE_COUNT; i++) {
      const ly = TRACK_TOP + i * LANE_H
      g.beginPath()
      g.moveTo(0, ly)
      g.lineTo(draw.W, ly)
      g.stroke()
    }
    g.restore()

    // 地面捲動碎石與車轍紋理
    const pebbleStep = 180
    const pStart = -(offset % pebbleStep) - pebbleStep
    g.save()
    g.fillStyle = 'rgba(161, 96, 44, 0.24)'
    for (let x = pStart; x < draw.W + pebbleStep; x += pebbleStep) {
      const idx = Math.round((x + offset) / pebbleStep)
      const y1 = TRACK_TOP + 45 + ((idx * 137) % (TRACK_H - 90))
      const y2 = TRACK_TOP + 65 + ((idx * 293) % (TRACK_H - 130))
      g.beginPath()
      g.ellipse(x + 40, y1, 16, 7, 0.15, 0, Math.PI * 2)
      g.ellipse(x + 125, y2, 11, 5, -0.2, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()

    // 跑道上下警戒邊線
    g.fillStyle = '#5c2411'
    g.fillRect(-20, TRACK_TOP - 6, draw.W + 40, 6)
    g.fillRect(-20, TRACK_BOTTOM, draw.W + 40, 6)
  }

  private drawMud(g: CanvasRenderingContext2D, item: TrackItem) {
    const cx = item.x + item.w / 2
    const cy = item.y + item.h / 2
    const rx = item.w / 2
    const ry = item.h / 2

    g.save()
    // 外圍濕潤泥邊
    g.fillStyle = 'rgba(92, 54, 24, 0.55)'
    g.beginPath()
    g.ellipse(cx, cy, rx + 8, ry + 6, 0, 0, Math.PI * 2)
    g.fill()

    // 深褐泥潭主體
    const mudGrad = g.createRadialGradient(cx - 12, cy - 8, 12, cx, cy, rx)
    mudGrad.addColorStop(0, '#6e4726')
    mudGrad.addColorStop(0.7, '#4f3017')
    mudGrad.addColorStop(1, '#3b210e')
    g.fillStyle = mudGrad
    g.beginPath()
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    g.fill()

    // 泥潭凹凸邊角小灘
    g.beginPath()
    g.ellipse(cx - rx * 0.55, cy - ry * 0.45, rx * 0.32, ry * 0.42, -0.2, 0, Math.PI * 2)
    g.ellipse(cx + rx * 0.5, cy + ry * 0.35, rx * 0.35, ry * 0.45, 0.25, 0, Math.PI * 2)
    g.fill()

    // 泥漿氣泡動畫
    const bubblePhase = this.now * 3.5 + item.id * 1.7
    const b1 = 0.5 + 0.5 * Math.sin(bubblePhase)
    const b2 = 0.5 + 0.5 * Math.cos(bubblePhase * 1.3)
    g.strokeStyle = 'rgba(186, 134, 84, 0.65)'
    g.lineWidth = 2.5
    g.beginPath()
    g.arc(cx - rx * 0.28, cy - ry * 0.12, 5 + b1 * 7, 0, Math.PI * 2)
    g.stroke()
    g.beginPath()
    g.arc(cx + rx * 0.24, cy + ry * 0.16, 4 + b2 * 6, 0, Math.PI * 2)
    g.stroke()

    // 中央辨識標記
    draw.text(g, '泥潭', cx, cy, 20, 'rgba(245, 218, 184, 0.78)', 'center', 800)
    g.restore()
  }

  private drawBoost(g: CanvasRenderingContext2D, item: TrackItem) {
    const { x, y, w, h } = item
    const pulse = 0.5 + 0.5 * Math.sin(this.now * 10 + item.id)

    g.save()
    // 外發光
    draw.roundRect(
      g,
      x - 5,
      y - 5,
      w + 10,
      h + 10,
      18,
      `rgba(255, 212, 59, ${0.22 + pulse * 0.18})`,
    )
    // 金色底座
    draw.roundRect(g, x, y, w, h, 14, 'rgba(42, 28, 6, 0.78)', '#ffd43b', 4)

    // 動態流動三重金色加速箭頭 >>>
    const cy = y + h / 2
    const phase = (this.now * 4.2) % 1
    for (let i = 0; i < 3; i++) {
      const t = (i + phase) / 3
      const ax = x + 22 + t * (w - 44)
      const alpha = Math.sin(t * Math.PI)
      g.strokeStyle = `rgba(255, 232, 102, ${0.35 + alpha * 0.65})`
      g.lineWidth = 8
      g.lineCap = 'round'
      g.lineJoin = 'round'
      g.beginPath()
      g.moveTo(ax - 12, cy - 20)
      g.lineTo(ax + 12, cy)
      g.lineTo(ax - 12, cy + 20)
      g.stroke()
    }
    g.restore()
  }

  private drawCrate(g: CanvasRenderingContext2D, item: TrackItem) {
    const { x, y, w, h } = item

    g.save()
    // 地面陰影
    draw.roundRect(g, x + 8, y + 10, w, h, 12, 'rgba(64, 28, 8, 0.35)')

    // 木箱主體
    draw.roundRect(g, x, y, w, h, 10, '#b56e35', '#5e3112', 4)
    // 內框
    draw.roundRect(g, x + 10, y + 10, w - 20, h - 20, 6, '#cc8445', '#733e18', 3)

    // 對角加固木條
    g.strokeStyle = '#8c4e1f'
    g.lineWidth = 10
    g.beginPath()
    g.moveTo(x + 14, y + 14)
    g.lineTo(x + w - 14, y + h - 14)
    g.moveTo(x + w - 14, y + 14)
    g.lineTo(x + 14, y + h - 14)
    g.stroke()

    // 四角鐵釘
    g.fillStyle = '#3d2210'
    const pad = 16
    const nails = [
      [x + pad, y + pad],
      [x + w - pad, y + pad],
      [x + pad, y + h - pad],
      [x + w - pad, y + h - pad],
    ]
    for (const [nx, ny] of nails) {
      g.beginPath()
      g.arc(nx, ny, 4, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }

  private drawBoulder(g: CanvasRenderingContext2D) {
    const cx = this.logic.boulderCenterX()
    const cy = BOULDER_CY
    const r = BOULDER_RADIUS
    const frontX = this.logic.boulderFrontX

    g.save()

    // 巨石前方紅色危險警戒線
    const warnPulse = 0.4 + 0.45 * Math.sin(this.now * 14)
    g.strokeStyle = `rgba(255, 64, 64, ${warnPulse})`
    g.lineWidth = 5
    g.setLineDash([18, 16])
    g.beginPath()
    g.moveTo(frontX + 26, TRACK_TOP + 6)
    g.lineTo(frontX + 26, TRACK_BOTTOM - 6)
    g.stroke()
    g.setLineDash([])

    // 巨石投射在跑道上的巨大陰影
    g.fillStyle = 'rgba(34, 14, 6, 0.42)'
    g.beginPath()
    g.ellipse(cx + 34, cy + 16, r * 1.02, r * 0.96, 0, 0, Math.PI * 2)
    g.fill()

    // 旋轉的巨石本體（多邊形圓角岩石感）
    g.translate(cx, cy)
    g.rotate(this.logic.boulderAngle)

    // 巨石外輪廓（略帶不規則岩石凸起）
    const bumps = 20
    g.beginPath()
    for (let i = 0; i <= bumps; i++) {
      const a = (i / bumps) * Math.PI * 2
      const jitter = 1 + Math.sin(i * 3.7) * 0.025 + Math.cos(i * 5.3) * 0.018
      const px = Math.cos(a) * r * jitter
      const py = Math.sin(a) * r * jitter
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.closePath()

    const rockGrad = g.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.15, 0, 0, r * 1.05)
    rockGrad.addColorStop(0, '#9c8b7a')
    rockGrad.addColorStop(0.55, '#6e5e51')
    rockGrad.addColorStop(1, '#3d332c')
    g.fillStyle = rockGrad
    g.fill()
    g.lineWidth = 8
    g.strokeStyle = '#2b231d'
    g.stroke()

    // 岩石凹坑與色塊（隨巨石旋轉，滾動感強烈）
    const craters = [
      { x: 110, y: -120, rx: 56, ry: 38, rot: 0.4 },
      { x: -130, y: -60, rx: 64, ry: 42, rot: -0.3 },
      { x: 145, y: 85, rx: 50, ry: 34, rot: 0.7 },
      { x: -75, y: 155, rx: 60, ry: 38, rot: -0.5 },
      { x: 15, y: -225, rx: 46, ry: 30, rot: 0.1 },
      { x: -190, y: 95, rx: 44, ry: 32, rot: 0.9 },
      { x: 225, y: -15, rx: 40, ry: 28, rot: -0.2 },
    ]
    for (const c of craters) {
      g.fillStyle = 'rgba(42, 33, 27, 0.45)'
      g.beginPath()
      g.ellipse(c.x, c.y, c.rx, c.ry, c.rot, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = 'rgba(204, 186, 166, 0.22)'
      g.lineWidth = 3
      g.stroke()
    }

    // 岩石裂紋
    g.strokeStyle = 'rgba(30, 22, 18, 0.65)'
    g.lineWidth = 6
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(-40, -180)
    g.lineTo(15, -80)
    g.lineTo(120, -25)
    g.moveTo(15, -80)
    g.lineTo(-95, 25)
    g.lineTo(-40, 145)
    g.moveTo(110, 140)
    g.lineTo(205, 70)
    g.stroke()

    g.restore()
  }

  private drawAlivePlayer(g: CanvasRenderingContext2D, ps: PlayerState) {
    const p = this.ctx.player(ps.id)
    if (!p) return
    const { x, y } = ps.body
    const distToBoulder = x - this.logic.boulderFrontX
    const inDanger = distToBoulder < 140

    // 地面陰影
    g.save()
    g.fillStyle = 'rgba(48, 22, 8, 0.35)'
    g.beginPath()
    g.ellipse(x, y + PLAYER_RADIUS * 0.88, PLAYER_RADIUS * 0.92, PLAYER_RADIUS * 0.42, 0, 0, Math.PI * 2)
    g.fill()

    // 加速光環
    if (ps.boostTimer > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 28)
      g.strokeStyle = `rgba(255, 224, 102, ${0.65 + pulse * 0.35})`
      g.lineWidth = 6
      g.beginPath()
      g.arc(x, y, PLAYER_RADIUS + 9 + pulse * 4, 0, Math.PI * 2)
      g.stroke()
    } else if (ps.inMud) {
      // 踩泥減速泥漿環
      g.strokeStyle = 'rgba(79, 48, 23, 0.9)'
      g.lineWidth = 7
      g.beginPath()
      g.arc(x, y, PLAYER_RADIUS + 6, 0, Math.PI * 2)
      g.stroke()
    } else if (inDanger) {
      // 逼近巨石紅光警示環
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 24)
      g.strokeStyle = `rgba(255, 77, 77, ${0.55 + pulse * 0.45})`
      g.lineWidth = 5
      g.beginPath()
      g.arc(x, y, PLAYER_RADIUS + 8 + pulse * 4, 0, Math.PI * 2)
      g.stroke()
    }
    g.restore()

    // 移動方向指示小箭頭
    const speed = Math.hypot(ps.body.vx, ps.body.vy)
    if (speed > 35) {
      const ang = Math.atan2(ps.body.vy, ps.body.vx)
      const tipDist = PLAYER_RADIUS + 14
      const baseDist = PLAYER_RADIUS + 4
      g.save()
      g.fillStyle = ps.boostTimer > 0 ? '#ffe066' : p.hex
      g.strokeStyle = '#ffffff'
      g.lineWidth = 2.5
      g.beginPath()
      g.moveTo(x + Math.cos(ang) * tipDist, y + Math.sin(ang) * tipDist)
      g.lineTo(x + Math.cos(ang + 0.36) * baseDist, y + Math.sin(ang + 0.36) * baseDist)
      g.lineTo(x + Math.cos(ang - 0.36) * baseDist, y + Math.sin(ang - 0.36) * baseDist)
      g.closePath()
      g.fill()
      g.stroke()
      g.restore()
    }

    // 角色頭像
    draw.avatar(g, p, x, y, PLAYER_RADIUS)

    // 頭頂名稱膠囊（若有狀態則顯示狀態小標籤）
    const label = p.name.length > 5 ? `${p.name.slice(0, 5)}…` : p.name
    draw.roundRect(g, x - 44, y - PLAYER_RADIUS - 28, 88, 22, 11, 'rgba(42, 18, 10, 0.8)')
    draw.text(g, label, x, y - PLAYER_RADIUS - 17, 15, '#ffffff', 'center', 700)

    if (ps.boostTimer > 0) {
      draw.text(g, '⚡加速!', x, y + PLAYER_RADIUS + 18, 17, '#fff3bf', 'center', 900)
    } else if (ps.inMud) {
      draw.text(g, '💧減速', x, y + PLAYER_RADIUS + 18, 16, '#ffd8a8', 'center', 900)
    }
  }

  private drawCrushedPlayer(g: CanvasRenderingContext2D, ps: PlayerState) {
    if (ps.eliminatedAt === null) return
    const age = this.now - ps.eliminatedAt
    if (age < 0 || age > CRUSH_ANIM_DURATION) return
    const p = this.ctx.player(ps.id)
    if (!p) return

    const t = age / CRUSH_ANIM_DURATION
    g.save()
    g.globalAlpha = Math.max(0, 1 - t)
    g.translate(ps.body.x - t * 90, ps.body.y)
    g.scale(Math.max(0.2, 1 - t * 0.7), 1 + t * 0.45)
    draw.avatar(g, p, 0, 0, PLAYER_RADIUS)
    g.restore()
  }

  private drawDust(g: CanvasRenderingContext2D) {
    g.save()
    for (const d of this.dust) {
      const t = d.life / d.maxLife
      g.globalAlpha = d.alpha * (1 - t)
      g.fillStyle = d.color
      g.beginPath()
      g.arc(d.x, d.y, d.r, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }

  private drawRings(g: CanvasRenderingContext2D) {
    for (const r of this.rings) {
      const t = (this.now - r.at) / 0.45
      if (t < 0 || t > 1) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - t)
      g.strokeStyle = r.color
      g.lineWidth = 6 * (1 - t)
      g.beginPath()
      g.arc(r.x, r.y, 14 + t * r.maxR, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }
  }

  private drawBottomRoster(g: CanvasRenderingContext2D) {
    const players = this.ctx.players
    const n = players.length
    if (n === 0) return

    const gap = 16
    const maxTotalW = draw.W - 80
    const cardW = Math.min(240, (maxTotalW - gap * (n - 1)) / n)
    const totalW = cardW * n + gap * (n - 1)
    const startX = (draw.W - totalW) / 2
    const y = 958
    const h = 100

    players.forEach((p: RosterPlayer, idx: number) => {
      const ps = this.logic.players[idx]
      const x = startX + idx * (cardW + gap)
      const alive = ps?.alive ?? false
      const sec = ps ? this.logic.survivedSeconds(ps, this.now) : 0

      draw.roundRect(
        g,
        x,
        y,
        cardW,
        h,
        18,
        alive ? 'rgba(255, 248, 236, 0.95)' : 'rgba(42, 16, 12, 0.72)',
        alive ? p.hex : 'rgba(255,255,255,0.2)',
        alive ? 5 : 2,
      )

      const avatarR = Math.min(25, cardW * 0.14)
      g.save()
      if (!alive) g.globalAlpha = 0.45
      draw.avatar(g, p, x + avatarR + 14, y + h / 2, avatarR)
      g.restore()

      const textX = x + avatarR * 2 + 24
      const nameMax = cardW < 190 ? 4 : 6
      const shortName = p.name.length > nameMax ? `${p.name.slice(0, nameMax)}…` : p.name
      draw.text(g, shortName, textX, y + 32, 22, alive ? '#2b1810' : 'rgba(255,255,255,0.72)', 'left', 800)

      const statusText = alive ? `${sec.toFixed(1)} 秒` : `⛰️ ${sec.toFixed(1)} 秒`
      draw.text(g, statusText, textX, y + 68, 22, alive ? '#c94a14' : '#ffb4a2', 'left', 800)
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const ps = this.logic.players.find((p) => p.id === playerId)
    if (!ps) return
    if (ps.alive) {
      this.ctx.sendToPlayers(
        {
          prompt: this.alivePrompt(),
          locked: false,
          score: `存活 ${this.now.toFixed(1)} 秒`,
        },
        [playerId],
      )
    } else {
      const sec = this.logic.survivedSeconds(ps, this.now).toFixed(1)
      this.ctx.sendToPlayers(
        {
          prompt: '被巨石碾過了！等待本局結束…',
          locked: true,
          score: `淘汰 ${sec} 秒`,
        },
        [playerId],
      )
    }
  }

  getResult() {
    if (!this.logic.finished) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {}
}

export default defineGame({
  gameId: '075-boulder-escape',
  thumbnail: '⛰️',
  instructions: [
    '2～8 人共用峽谷逃亡跑道，滑動搖桿向右狂奔並上下閃避障礙！',
    '避開擋路木箱與減速泥潭（-45%），搶踩金色加速箭頭甩開左側逼近的巨型滾石',
    `落後被巨石碾過即淘汰！存活越久分數越高，最後倖存者或撐滿 50 秒額外 +${SURVIVOR_BONUS} 分`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new BoulderEscapeGame(ctx),
})
