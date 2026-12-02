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
  BRIDGE_H,
  BRIDGE_W,
  BRIDGE_X,
  BRIDGE_Y,
  BurningBridgeLogic,
  CENTER_COLS,
  COLS,
  EDGE_WARN_DURATION,
  PLANK_H,
  PLANK_W,
  PLAYER_RADIUS,
  ROWS,
  SPARK_WARN_DURATION,
  SURVIVOR_BONUS,
  type Plank,
  type PlayerState,
} from './logic'

interface Ember {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  phase: number
}

interface HitFx {
  x: number
  y: number
  at: number
}

interface SplashFx {
  x: number
  y: number
  at: number
  color: string
}

const PLANK_FALL_ANIM = 0.5
const PLAYER_FALL_ANIM = 0.75
const SCORE_SYNC_INTERVAL = 0.5

class BurningBridgeGame implements MiniGame {
  private logic!: BurningBridgeLogic
  private c!: Canvas2D
  private started = false
  private now = 0
  private embers: Ember[] = []
  private hitFx: HitFx[] = []
  private splashFx: SplashFx[] = []
  private lastScoreSync = -1
  private lastHitSound = -1
  private lastWarnSound = -1
  private lastBurnSound = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BurningBridgeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.embers = Array.from({ length: 36 }, () => ({
      x: this.ctx.random() * draw.W,
      y: this.ctx.random() * draw.H,
      vx: -18 + this.ctx.random() * 36,
      vy: -(24 + this.ctx.random() * 52),
      size: 2.5 + this.ctx.random() * 4.5,
      alpha: 0.35 + this.ctx.random() * 0.55,
      phase: this.ctx.random() * Math.PI * 2,
    }))
    this.render()
  }

  private alivePrompt() {
    return '滑動搖桿搶佔安全木板，閃避蔓延火焰與破洞！'
  }

  start() {
    this.started = true
    this.lastScoreSync = 0
    this.ctx.sendToPlayers({
      prompt: this.alivePrompt(),
      locked: false,
      score: '存活中',
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now

    // 背景火星持續緩慢飄升
    for (const em of this.embers) {
      em.x += (em.vx + Math.sin(now * 2.2 + em.phase) * 14) * dt
      em.y += em.vy * dt
      if (em.y < -20) {
        em.y = draw.H + 20
        em.x = this.ctx.random() * draw.W
      }
      if (em.x < -20) em.x = draw.W + 20
      if (em.x > draw.W + 20) em.x = -20
    }

    if (this.started && !this.logic.finished) {
      const events = this.logic.step(dt, now)

      // 音效節流
      if ((events.edgeWaveTriggered.length > 0 || events.sparkIgnited.length > 0) && now - this.lastWarnSound >= 0.12) {
        this.lastWarnSound = now
        this.ctx.audio.beep(events.edgeWaveTriggered.length > 0 ? 340 : 560, 0.08, 'sawtooth', 0.12)
      }
      if (events.burned.length > 0 && now - this.lastBurnSound >= 0.08) {
        this.lastBurnSound = now
        this.ctx.audio.whoosh()
      }
      for (const col of events.collisions) {
        if (col.impact > 65) {
          this.hitFx.push({ x: col.x, y: col.y, at: now })
          if (now - this.lastHitSound >= 0.08) {
            this.lastHitSound = now
            this.ctx.audio.hit()
          }
        }
      }

      // 淘汰玩家立刻通知手機與建立岩漿飛濺特效
      for (const pid of events.eliminated) {
        this.ctx.audio.fail()
        const ps = this.logic.players.find((p) => p.id === pid)
        const roster = this.ctx.player(pid)
        if (ps) {
          this.splashFx.push({
            x: ps.body.x,
            y: ps.body.y,
            at: now,
            color: roster?.hex ?? '#ff9f43',
          })
        }
        const sec = ps ? this.logic.survivedSeconds(ps, now).toFixed(1) : '0.0'
        this.ctx.sendToPlayers(
          {
            prompt: '掉進岩漿了！等待本局結束…',
            locked: true,
            score: `淘汰 ${sec} 秒`,
          },
          [pid],
        )
      }

      // 存活玩家定期節流更新手機秒數（>= 300ms）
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

    this.hitFx = this.hitFx.filter((f) => now - f.at < 0.35)
    this.splashFx = this.splashFx.filter((f) => now - f.at < 0.7)
    this.render()
  }

  private render() {
    const { g } = this.c

    // 1. 熾熱岩漿峽谷背景
    this.drawLavaCanyon(g)

    // 2. 吊橋下層懸吊主繩與橋墩
    this.drawBridgeFrame(g)

    // 3. 繪製木板：先畫已燒斷的破洞與下墜碎片，再畫完整與預警木板
    for (const plank of this.logic.planks) {
      if (plank.state === 'burned') this.drawBurnedPlank(g, plank)
    }
    for (const plank of this.logic.planks) {
      if (plank.state !== 'burned') this.drawActivePlank(g, plank)
    }

    // 4. 繪製吊橋上下護欄繩索與木柱（在木板上緣更有立體層次）
    this.drawBridgeRopes(g)

    // 5. 繪製墜落中的玩家與岩漿飛濺
    for (const fx of this.splashFx) {
      this.drawLavaSplash(g, fx)
    }
    for (const ps of this.logic.players) {
      if (!ps.alive) this.drawFallingPlayer(g, ps)
    }

    // 6. 繪製存活玩家
    for (const ps of this.logic.players) {
      if (ps.alive) this.drawAlivePlayer(g, ps)
    }

    // 7. 碰撞火花與飄浮火星
    for (const fx of this.hitFx) {
      const age = (this.now - fx.at) / 0.35
      g.save()
      g.globalAlpha = Math.max(0, 1 - age)
      g.beginPath()
      g.arc(fx.x, fx.y, 16 + age * 40, 0, Math.PI * 2)
      g.strokeStyle = '#fff59d'
      g.lineWidth = 6 * (1 - age)
      g.stroke()
      g.restore()
    }
    this.drawEmbers(g)

    // 8. 頂部 HUD（避開中央 timerBar）
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
    draw.text(g, '🌉 燃燒的橋', 42, 47, 38, '#ffffff', 'left', 900)
    const alive = this.logic.aliveCount()
    const totalPlayers = this.logic.players.length
    const safePlanks = this.logic.safePlankCount()
    const sprintTag = this.logic.isFinalSprint(this.now) ? '🔥 最後衝刺！ · ' : ''
    draw.text(
      g,
      `${sprintTag}存活 ${alive}/${totalPlayers} 人 · 安全木板 ${safePlanks} 塊`,
      1878,
      47,
      28,
      this.logic.isFinalSprint(this.now) ? '#ffe066' : '#ffffff',
      'right',
      800,
    )

    // 9. 底部玩家存活狀態列
    this.drawBottomRoster(g)
  }

  private drawLavaCanyon(g: CanvasRenderingContext2D) {
    // 岩漿底色漸層
    draw.clear(g, '#5c140e', '#b82a0e')

    // 流動岩漿波帶
    g.save()
    for (let i = 0; i < 9; i++) {
      const baseY = 120 + i * 110
      const shift = Math.sin(this.now * 0.9 + i * 1.3) * 45
      g.beginPath()
      g.moveTo(0, baseY)
      for (let x = 0; x <= draw.W; x += 120) {
        const wy = baseY + Math.sin(x * 0.005 + this.now * 1.4 + i) * 24
        g.lineTo(x + shift * 0.3, wy)
      }
      g.strokeStyle = i % 2 === 0 ? 'rgba(255, 162, 36, 0.34)' : 'rgba(255, 224, 92, 0.24)'
      g.lineWidth = 26 + (i % 3) * 10
      g.lineCap = 'round'
      g.stroke()
    }

    // 岩漿發光熱池
    const glow = g.createRadialGradient(draw.W / 2, draw.H / 2, 120, draw.W / 2, draw.H / 2, 920)
    glow.addColorStop(0, 'rgba(255, 196, 54, 0.34)')
    glow.addColorStop(0.55, 'rgba(255, 92, 24, 0.14)')
    glow.addColorStop(1, 'rgba(42, 8, 8, 0.45)')
    g.fillStyle = glow
    g.fillRect(0, 0, draw.W, draw.H)

    // 左右兩側峽谷岩壁
    g.fillStyle = '#3a1a16'
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(148, 0)
    g.lineTo(132, 240)
    g.lineTo(156, 520)
    g.lineTo(126, 820)
    g.lineTo(152, draw.H)
    g.lineTo(0, draw.H)
    g.closePath()
    g.fill()

    g.beginPath()
    g.moveTo(draw.W, 0)
    g.lineTo(draw.W - 148, 0)
    g.lineTo(draw.W - 132, 240)
    g.lineTo(draw.W - 156, 520)
    g.lineTo(draw.W - 126, 820)
    g.lineTo(draw.W - 152, draw.H)
    g.lineTo(draw.W, draw.H)
    g.closePath()
    g.fill()

    // 岩壁暖橘邊緣高光
    g.strokeStyle = 'rgba(255, 130, 56, 0.45)'
    g.lineWidth = 6
    g.beginPath()
    g.moveTo(148, 0)
    g.lineTo(132, 240)
    g.lineTo(156, 520)
    g.lineTo(126, 820)
    g.lineTo(152, draw.H)
    g.moveTo(draw.W - 148, 0)
    g.lineTo(draw.W - 132, 240)
    g.lineTo(draw.W - 156, 520)
    g.lineTo(draw.W - 126, 820)
    g.lineTo(draw.W - 152, draw.H)
    g.stroke()
    g.restore()
  }

  private drawBridgeFrame(g: CanvasRenderingContext2D) {
    // 橋身下方投影
    draw.roundRect(g, BRIDGE_X - 10, BRIDGE_Y + 24, BRIDGE_W + 20, BRIDGE_H + 14, 18, 'rgba(30, 6, 4, 0.4)')

    // 橋身底層兩條縱向粗鋼/麻繩索
    g.save()
    g.strokeStyle = '#6b4226'
    g.lineWidth = 10
    const ropeY1 = BRIDGE_Y + BRIDGE_H * 0.22
    const ropeY2 = BRIDGE_Y + BRIDGE_H * 0.78
    g.beginPath()
    g.moveTo(120, ropeY1)
    g.lineTo(draw.W - 120, ropeY1)
    g.moveTo(120, ropeY2)
    g.lineTo(draw.W - 120, ropeY2)
    g.stroke()

    // 左右橋頭木石固定座
    draw.roundRect(g, 108, BRIDGE_Y - 16, 52, BRIDGE_H + 32, 12, '#5e3a24', '#382012', 4)
    draw.roundRect(g, draw.W - 160, BRIDGE_Y - 16, 52, BRIDGE_H + 32, 12, '#5e3a24', '#382012', 4)
    g.restore()
  }

  private drawBridgeRopes(g: CanvasRenderingContext2D) {
    g.save()
    // 找出目前最左與最右尚未完全燒斷的列，未燒斷段畫完整粗繩，已燒斷段畫斷裂焦黑繩
    const topY = BRIDGE_Y - 10
    const botY = BRIDGE_Y + BRIDGE_H + 10

    for (let col = 0; col < COLS; col++) {
      const x0 = BRIDGE_X + col * PLANK_W
      const x1 = x0 + PLANK_W
      const topPlank = this.logic.plankAt(col, 0)
      const botPlank = this.logic.plankAt(col, ROWS - 1)

      // 上護欄
      g.strokeStyle = topPlank?.state === 'burned' ? 'rgba(65, 28, 18, 0.55)' : '#d4a36a'
      g.lineWidth = topPlank?.state === 'burned' ? 4 : 9
      g.setLineDash(topPlank?.state === 'burned' ? [10, 14] : [])
      g.beginPath()
      g.moveTo(x0, topY)
      g.lineTo(x1, topY)
      g.stroke()

      // 下護欄
      g.strokeStyle = botPlank?.state === 'burned' ? 'rgba(65, 28, 18, 0.55)' : '#d4a36a'
      g.lineWidth = botPlank?.state === 'burned' ? 4 : 9
      g.setLineDash(botPlank?.state === 'burned' ? [10, 14] : [])
      g.beginPath()
      g.moveTo(x0, botY)
      g.lineTo(x1, botY)
      g.stroke()
    }

    g.setLineDash([])
    // 每隔兩列畫護欄木樁
    for (let col = 0; col <= COLS; col += 2) {
      const px = BRIDGE_X + col * PLANK_W
      draw.roundRect(g, px - 8, topY - 12, 16, 24, 5, '#7c4d2b', '#3d2210', 3)
      draw.roundRect(g, px - 8, botY - 12, 16, 24, 5, '#7c4d2b', '#3d2210', 3)
    }
    g.restore()
  }

  private drawBurnedPlank(g: CanvasRenderingContext2D, plank: Plank) {
    const x = BRIDGE_X + plank.col * PLANK_W
    const y = BRIDGE_Y + plank.row * PLANK_H
    const pad = 5

    // 燒斷破洞：焦黑邊框 + 底部發光岩漿
    g.save()
    draw.roundRect(
      g,
      x + pad,
      y + pad,
      PLANK_W - pad * 2,
      PLANK_H - pad * 2,
      10,
      'rgba(48, 8, 4, 0.52)',
      'rgba(255, 118, 36, 0.45)',
      2,
    )

    // 破洞中偶爾閃爍的小火苗光點
    const pulse = 0.45 + 0.55 * Math.sin(this.now * 6 + plank.col * 2.1 + plank.row * 3.7)
    g.fillStyle = `rgba(255, 160, 42, ${0.22 + pulse * 0.25})`
    g.beginPath()
    g.ellipse(x + PLANK_W / 2, y + PLANK_H / 2, PLANK_W * 0.28, PLANK_H * 0.22, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()

    // 剛燒斷 0.5 秒內的焦黑木板翻轉下墜動畫
    if (plank.burnedAt !== null) {
      const age = this.now - plank.burnedAt
      if (age >= 0 && age < PLANK_FALL_ANIM) {
        const t = age / PLANK_FALL_ANIM
        const scale = 1 - t * 0.55
        const fallY = t * t * 135
        const cx = x + PLANK_W / 2
        const cy = y + PLANK_H / 2 + fallY
        const w = (PLANK_W - pad * 2) * scale
        const h = (PLANK_H - pad * 2) * scale
        g.save()
        g.globalAlpha = Math.max(0, 1 - t)
        g.translate(cx, cy)
        g.rotate(t * ((plank.col + plank.row) % 2 === 0 ? 0.45 : -0.45))
        draw.roundRect(g, -w / 2, -h / 2, w, h, 8, '#4a1b12', '#ff6b35', 3)
        g.restore()
      }
    }
  }

  private drawActivePlank(g: CanvasRenderingContext2D, plank: Plank) {
    const pad = 4
    const baseX = BRIDGE_X + plank.col * PLANK_W + pad
    const baseY = BRIDGE_Y + plank.row * PLANK_H + pad
    const w = PLANK_W - pad * 2
    const h = PLANK_H - pad * 2
    const isCenter = plank.col === CENTER_COLS[0] || plank.col === CENTER_COLS[1]

    if (plank.state === 'intact') {
      const alt = (plank.col + plank.row) % 2 === 0
      const topColor = isCenter ? (alt ? '#e3b06b' : '#d8a25a') : alt ? '#c98a4b' : '#ba7c3e'
      const sideColor = isCenter ? '#9c6b2f' : '#855122'
      const borderColor = isCenter ? '#ffe3a8' : '#734219'

      // 立體木板厚度
      draw.roundRect(g, baseX, baseY + 8, w, h - 6, 10, sideColor)
      // 木板上表面
      draw.roundRect(g, baseX, baseY, w, h - 8, 10, topColor, borderColor, isCenter ? 3 : 2)

      // 木紋與固定鐵釘
      g.save()
      g.strokeStyle = 'rgba(92, 48, 16, 0.25)'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(baseX + w * 0.3, baseY + 12)
      g.lineTo(baseX + w * 0.3, baseY + h - 20)
      g.moveTo(baseX + w * 0.68, baseY + 16)
      g.lineTo(baseX + w * 0.68, baseY + h - 18)
      g.stroke()

      g.fillStyle = isCenter ? '#fff0c2' : '#573316'
      const nailOffsets = [
        [14, 14],
        [w - 14, 14],
        [14, h - 22],
        [w - 14, h - 22],
      ]
      for (const [nx, ny] of nailOffsets) {
        g.beginPath()
        g.arc(baseX + nx, baseY + ny, 3.2, 0, Math.PI * 2)
        g.fill()
      }
      g.restore()
      return
    }

    // warning 狀態：冒煙閃紅預警 + 抖動 + 火苗
    const totalDur = plank.warnDuration || (plank.warnSource === 'edge' ? EDGE_WARN_DURATION : SPARK_WARN_DURATION)
    const progress = draw.clamp(1 - plank.warnTimer / totalDur, 0, 1)
    const shakeAmp = 2 + progress * 6
    const phase = this.now * (36 + progress * 26) + plank.col * 2.9 + plank.row * 4.3
    const dx = Math.sin(phase) * shakeAmp
    const dy = Math.cos(phase * 1.25) * shakeAmp
    const tx = baseX + dx
    const ty = baseY + dy

    const blink = 0.5 + 0.5 * Math.sin(this.now * (14 + progress * 16))
    const topColor = progress < 0.45 ? '#ff9f43' : progress < 0.78 ? '#ff5722' : '#d62828'
    const sideColor = progress < 0.45 ? '#b35912' : '#7a1212'
    const borderColor = blink > 0.5 ? '#fff3bf' : '#ff3b30'

    draw.roundRect(g, tx, ty + 8, w, h - 6, 10, sideColor)
    draw.roundRect(g, tx, ty, w, h - 8, 10, topColor, borderColor, 3.5)

    // 冒煙氣團
    g.save()
    const smokeY = ty + h * 0.35 - ((this.now * 45 + plank.col * 17) % 28)
    g.fillStyle = `rgba(60, 42, 42, ${0.28 + progress * 0.28})`
    g.beginPath()
    g.arc(tx + w * 0.36, smokeY, 12 + progress * 8, 0, Math.PI * 2)
    g.arc(tx + w * 0.62, smokeY + 6, 10 + progress * 7, 0, Math.PI * 2)
    g.fill()

    // 跳動小火苗
    const fx = tx + w / 2
    const fy = ty + h * 0.54
    const fScale = 0.75 + progress * 0.55 + Math.sin(this.now * 24 + plank.col) * 0.1
    g.fillStyle = '#ffe066'
    g.beginPath()
    g.moveTo(fx, fy - 24 * fScale)
    g.quadraticCurveTo(fx + 18 * fScale, fy - 2 * fScale, fx, fy + 14 * fScale)
    g.quadraticCurveTo(fx - 18 * fScale, fy - 2 * fScale, fx, fy - 24 * fScale)
    g.fill()
    g.restore()

    // 底部倒數條
    const barW = w - 18
    const barLeft = tx + 9
    const barY = ty + h - 22
    draw.roundRect(g, barLeft, barY, barW, 8, 4, 'rgba(0,0,0,0.3)')
    draw.roundRect(g, barLeft, barY, Math.max(4, barW * (1 - progress)), 8, 4, '#fff3bf')
  }

  private drawAlivePlayer(g: CanvasRenderingContext2D, ps: PlayerState) {
    const p = this.ctx.player(ps.id)
    if (!p) return
    const { x, y } = ps.body
    const under = this.logic.plankAtPos(x, y)
    const inDanger = under?.state === 'warning'

    // 地面陰影
    g.save()
    g.fillStyle = 'rgba(28, 12, 6, 0.36)'
    g.beginPath()
    g.ellipse(x, y + PLAYER_RADIUS * 0.85, PLAYER_RADIUS * 0.9, PLAYER_RADIUS * 0.42, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()

    // 若站在預警木板上，外圍閃爍紅橘警示環
    if (inDanger) {
      g.save()
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 22)
      g.beginPath()
      g.arc(x, y, PLAYER_RADIUS + 8 + pulse * 4, 0, Math.PI * 2)
      g.strokeStyle = `rgba(255, 240, 120, ${0.55 + pulse * 0.45})`
      g.lineWidth = 4
      g.stroke()
      g.restore()
    }

    // 移動方向小箭頭
    const speed = Math.hypot(ps.body.vx, ps.body.vy)
    if (speed > 25) {
      const ang = Math.atan2(ps.body.vy, ps.body.vx)
      const tipDist = PLAYER_RADIUS + 14
      const baseDist = PLAYER_RADIUS + 4
      g.save()
      g.fillStyle = p.hex
      g.strokeStyle = '#ffffff'
      g.lineWidth = 2.5
      g.beginPath()
      g.moveTo(x + Math.cos(ang) * tipDist, y + Math.sin(ang) * tipDist)
      g.lineTo(x + Math.cos(ang + 0.35) * baseDist, y + Math.sin(ang + 0.35) * baseDist)
      g.lineTo(x + Math.cos(ang - 0.35) * baseDist, y + Math.sin(ang - 0.35) * baseDist)
      g.closePath()
      g.fill()
      g.stroke()
      g.restore()
    }

    // 玩家頭像
    draw.avatar(g, p, x, y, PLAYER_RADIUS)

    // 頭頂名稱膠囊
    const label = p.name.length > 5 ? `${p.name.slice(0, 5)}…` : p.name
    draw.roundRect(g, x - 44, y - PLAYER_RADIUS - 28, 88, 22, 11, 'rgba(32, 14, 10, 0.78)')
    draw.text(g, label, x, y - PLAYER_RADIUS - 17, 15, '#ffffff', 'center', 700)
  }

  private drawFallingPlayer(g: CanvasRenderingContext2D, ps: PlayerState) {
    if (ps.eliminatedAt === null) return
    const age = this.now - ps.eliminatedAt
    if (age < 0 || age > PLAYER_FALL_ANIM) return
    const p = this.ctx.player(ps.id)
    if (!p) return

    const t = age / PLAYER_FALL_ANIM
    const scale = Math.max(0.12, 1 - t * 0.85)
    const fallY = t * t * 150
    g.save()
    g.globalAlpha = Math.max(0, 1 - t)
    g.translate(ps.body.x, ps.body.y + fallY)
    g.rotate(t * Math.PI * 2.4)
    g.scale(scale, scale)
    draw.avatar(g, p, 0, 0, PLAYER_RADIUS)
    g.restore()
  }

  private drawLavaSplash(g: CanvasRenderingContext2D, fx: SplashFx) {
    const age = (this.now - fx.at) / 0.7
    if (age < 0 || age > 1) return
    g.save()
    g.globalAlpha = Math.max(0, 1 - age)
    g.strokeStyle = '#ffe066'
    g.lineWidth = 6 * (1 - age)
    g.beginPath()
    g.arc(fx.x, fx.y, 18 + age * 64, 0, Math.PI * 2)
    g.stroke()

    g.fillStyle = '#ff9f43'
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4
      const dist = 16 + age * 58
      g.beginPath()
      g.arc(fx.x + Math.cos(a) * dist, fx.y + Math.sin(a) * dist, 6 * (1 - age), 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }

  private drawEmbers(g: CanvasRenderingContext2D) {
    g.save()
    for (const em of this.embers) {
      g.globalAlpha = em.alpha * (0.65 + 0.35 * Math.sin(this.now * 5 + em.phase))
      g.fillStyle = '#ffd166'
      g.beginPath()
      g.arc(em.x, em.y, em.size, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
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
    const y = 954
    const h = 104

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
        alive ? 'rgba(255, 248, 238, 0.94)' : 'rgba(42, 16, 12, 0.72)',
        alive ? p.hex : 'rgba(255,255,255,0.2)',
        alive ? 5 : 2,
      )

      const avatarR = Math.min(26, cardW * 0.14)
      g.save()
      if (!alive) g.globalAlpha = 0.5
      draw.avatar(g, p, x + avatarR + 14, y + h / 2, avatarR)
      g.restore()

      const textX = x + avatarR * 2 + 24
      const nameMax = cardW < 190 ? 4 : 6
      const shortName = p.name.length > nameMax ? `${p.name.slice(0, nameMax)}…` : p.name
      draw.text(g, shortName, textX, y + 34, 22, alive ? '#2b1810' : 'rgba(255,255,255,0.72)', 'left', 800)

      const statusText = alive ? `${sec.toFixed(1)} 秒` : `🔥 ${sec.toFixed(1)} 秒`
      draw.text(g, statusText, textX, y + 70, 22, alive ? '#d9480f' : '#ffb4a2', 'left', 800)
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
          prompt: '掉進岩漿了！等待本局結束…',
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
  gameId: '070-burning-bridge',
  thumbnail: '🌉',
  instructions: [
    `2～8 人共用 ${COLS}×${ROWS} 塊木板吊橋，滑動搖桿移動並互推搶佔安全位！`,
    `火焰會從左右兩端逐列蔓延（預警 ${EDGE_WARN_DURATION} 秒後燒斷），同時會有隨機火星點燃木板（預警 ${SPARK_WARN_DURATION} 秒）`,
    `踩上已燒斷破洞或掉出橋外即淘汰！存活越久分數越高，最後存活或撐到結束額外 +${SURVIVOR_BONUS} 分`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new BurningBridgeGame(ctx),
})
