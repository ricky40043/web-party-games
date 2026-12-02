import {
  defineGame,
  draw,
  physics,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
  type RosterPlayer,
} from '@/sdk'
import {
  ARENA_BOTTOM,
  ARENA_CX,
  ARENA_CY,
  ARENA_H,
  ARENA_LEFT,
  ARENA_RIGHT,
  ARENA_TOP,
  ARENA_W,
  BlockSqueezeLogic,
  findContainingGap,
  gapRect,
  NOTCH_HALF_DEPTH,
  PLAYER_RADIUS,
  solidSegments,
  SURVIVOR_BONUS,
  wallFronts,
  type SqueezeAxis,
  type StepEvent,
  type WavePhase,
} from './logic'

interface CrushFx {
  player: RosterPlayer
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  vrot: number
  axis: SqueezeAxis
  age: number
  life: number
}

interface Debris {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  vrot: number
  color: string
  age: number
  life: number
}

interface BumpRing {
  x: number
  y: number
  age: number
  life: number
}

const SEND_THROTTLE_SEC = 0.4

class BlockSqueezeGame implements MiniGame {
  private logic!: BlockSqueezeLogic
  private c!: Canvas2D
  private stick = new physics.StickState()
  private started = false
  private ended = false
  private animTime = 0
  private shake = 0

  private crushFxs: CrushFx[] = []
  private debris: Debris[] = []
  private bumps: BumpRing[] = []

  private lastSent = new Map<string, number>()
  private lastScoreText = new Map<string, string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BlockSqueezeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  private phasePrompt(phase: WavePhase, wave: number, axis: SqueezeAxis): string {
    const dir = axis === 'horizontal' ? '左右' : '上下'
    if (phase === 'warn') return `⚠️ 第 ${wave} 波${dir}夾擊！快躲進綠色安全缺口！`
    if (phase === 'closing') return `🧱 石牆合攏中！快擠進安全缺口！`
    if (phase === 'clamped') return `💥 夾擊合攏！撐住別被擠出去！`
    if (phase === 'retracting') return `😌 第 ${wave} 波過關！石牆退開中…`
    return wave === 0 ? '🧱 用搖桿移動，躲進綠色缺口避開石牆夾擊！' : `😌 準備迎接第 ${wave + 1} 波夾擊…`
  }

  private sendPlayerState(id: string, state: ControllerState, force = false) {
    const now = this.logic.now
    if (!force && now - (this.lastSent.get(id) ?? -1) < SEND_THROTTLE_SEC) return
    this.lastSent.set(id, now)
    this.ctx.sendToPlayers(state, [id])
  }

  private broadcastPhase(phase: WavePhase, wave: number, axis: SqueezeAxis) {
    const prompt = this.phasePrompt(phase, wave, axis)
    const aliveIds = this.logic.alivePlayers.map((p) => p.id)
    if (aliveIds.length === 0) return
    const now = this.logic.now
    for (const id of aliveIds) this.lastSent.set(id, now)
    this.ctx.sendToPlayers({ prompt, locked: false }, aliveIds)
  }

  start() {
    this.started = true
    const prompt = this.phasePrompt('rest', 0, 'horizontal')
    this.ctx.sendToPlayers({ prompt, locked: false, score: '0.0 秒' })
    for (const p of this.ctx.players) {
      this.lastSent.set(p.id, 0)
      this.lastScoreText.set(p.id, '0.0 秒')
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.stick.set(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  private spawnImpactDebris(axis: SqueezeAxis) {
    const colors = ['#d96b43', '#f4a261', '#ffd166', '#e9c46a', '#fff3d6']
    const segs = solidSegments(axis, this.logic.gaps)
    for (const seg of segs) {
      const count = Math.max(4, Math.floor((seg.end - seg.start) / 65))
      for (let i = 0; i < count; i++) {
        const pos = seg.start + this.ctx.random() * (seg.end - seg.start)
        const x = axis === 'horizontal' ? ARENA_CX : pos
        const y = axis === 'horizontal' ? pos : ARENA_CY
        const a = this.ctx.random() * Math.PI * 2
        const sp = 120 + this.ctx.random() * 320
        this.debris.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 90,
          size: 7 + this.ctx.random() * 11,
          rot: this.ctx.random() * Math.PI,
          vrot: (this.ctx.random() - 0.5) * 14,
          color: colors[Math.floor(this.ctx.random() * colors.length)],
          age: 0,
          life: 0.45 + this.ctx.random() * 0.4,
        })
      }
    }
    this.shake = Math.min(20, Math.max(this.shake, 14))
  }

  private spawnEliminationFx(playerId: string, x: number, y: number) {
    const rp = this.ctx.player(playerId)
    if (rp) {
      const dir = x < ARENA_CX ? -1 : 1
      this.crushFxs.push({
        player: rp,
        x,
        y,
        vx: dir * (220 + this.ctx.random() * 200),
        vy: -(560 + this.ctx.random() * 200),
        rot: 0,
        vrot: dir * (6 + this.ctx.random() * 5),
        axis: this.logic.axis,
        age: 0,
        life: 1.35,
      })
    }
    const colors = ['#ff4d4d', '#ffc12e', '#d96b43', '#ffffff']
    for (let i = 0; i < 18; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const sp = 150 + this.ctx.random() * 360
      this.debris.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 120,
        size: 8 + this.ctx.random() * 10,
        rot: this.ctx.random() * Math.PI,
        vrot: (this.ctx.random() - 0.5) * 16,
        color: colors[Math.floor(this.ctx.random() * colors.length)],
        age: 0,
        life: 0.5 + this.ctx.random() * 0.45,
      })
    }
    this.shake = Math.min(22, this.shake + 10)
  }

  private handleEvents(events: StepEvent[]) {
    for (const ev of events) {
      if (ev.type === 'phase' && ev.phase) {
        const wave = ev.wave ?? this.logic.wave
        const axis = ev.axis ?? this.logic.axis
        if (ev.phase === 'warn') {
          this.ctx.audio.beep(680, 0.08, 'triangle', 0.16)
        } else if (ev.phase === 'closing') {
          this.ctx.audio.whoosh()
        } else if (ev.phase === 'retracting') {
          this.ctx.audio.success()
        }
        this.broadcastPhase(ev.phase, wave, axis)
      } else if (ev.type === 'impact') {
        this.ctx.audio.beep(110, 0.16, 'sawtooth', 0.22)
        this.spawnImpactDebris(ev.axis ?? this.logic.axis)
      } else if (ev.type === 'eliminated' && ev.playerId) {
        this.ctx.audio.fail()
        this.spawnEliminationFx(ev.playerId, ev.x ?? ARENA_CX, ev.y ?? ARENA_CY)
        const sec = this.logic.survivalSeconds(ev.playerId)
        const scoreText = `${sec.toFixed(1)} 秒`
        this.lastScoreText.set(ev.playerId, scoreText)
        this.sendPlayerState(
          ev.playerId,
          { prompt: '🧱 你被石牆夾扁淘汰了！觀戰中…', locked: true, score: scoreText },
          true,
        )
      } else if (ev.type === 'bump' && ev.x !== undefined && ev.y !== undefined) {
        this.bumps.push({ x: ev.x, y: ev.y, age: 0, life: 0.25 })
        this.ctx.audio.beep(260, 0.04, 'sine', 0.1)
      }
    }
  }

  update(dt: number, now: number) {
    const safeDt = Math.max(0, Math.min(dt, 0.1))
    this.animTime += safeDt

    if (this.started && !this.logic.finished) {
      const events = this.logic.step(safeDt, now, (id) => this.stick.get(id))
      this.handleEvents(events)

      // 節流更新存活玩家的即時秒數到手機
      for (const p of this.logic.alivePlayers) {
        const text = `${this.logic.survivalSeconds(p.id).toFixed(1)} 秒`
        if (text !== this.lastScoreText.get(p.id) && now - (this.lastSent.get(p.id) ?? -1) >= 0.5) {
          this.lastScoreText.set(p.id, text)
          this.sendPlayerState(p.id, { score: text })
        }
      }

      if (this.logic.finished && !this.ended) {
        this.ended = true
        this.ctx.end()
      }
    }

    // 更新視覺特效
    this.shake = Math.max(0, this.shake - safeDt * 34)
    for (const f of this.crushFxs) {
      f.age += safeDt
      f.vy += 1700 * safeDt
      f.x += f.vx * safeDt
      f.y += f.vy * safeDt
      f.rot += f.vrot * safeDt
    }
    this.crushFxs = this.crushFxs.filter((f) => f.age < f.life)

    for (const d of this.debris) {
      d.age += safeDt
      d.vy += 680 * safeDt
      d.x += d.vx * safeDt
      d.y += d.vy * safeDt
      d.rot += d.vrot * safeDt
    }
    this.debris = this.debris.filter((d) => d.age < d.life)

    for (const b of this.bumps) b.age += safeDt
    this.bumps = this.bumps.filter((b) => b.age < b.life)

    this.render()
  }

  private renderArenaFloor(g: CanvasRenderingContext2D) {
    // 競技場石造外框
    draw.roundRect(g, ARENA_LEFT - 18, ARENA_TOP - 18, ARENA_W + 36, ARENA_H + 36, 26, '#273043', '#526585', 6)

    // 地板底色與明亮石板格紋
    g.save()
    g.beginPath()
    g.roundRect(ARENA_LEFT, ARENA_TOP, ARENA_W, ARENA_H, 14)
    g.clip()

    g.fillStyle = '#f2ede2'
    g.fillRect(ARENA_LEFT, ARENA_TOP, ARENA_W, ARENA_H)

    const tile = 80
    for (let x = ARENA_LEFT; x < ARENA_RIGHT; x += tile) {
      for (let y = ARENA_TOP; y < ARENA_BOTTOM; y += tile) {
        const col = Math.floor((x - ARENA_LEFT) / tile)
        const row = Math.floor((y - ARENA_TOP) / tile)
        if ((col + row) % 2 === 0) {
          g.fillStyle = '#e7dfd0'
          g.fillRect(x, y, tile, tile)
        }
      }
    }

    // 中央淡淡合攏基準線
    g.strokeStyle = 'rgba(130, 115, 95, 0.22)'
    g.lineWidth = 4
    g.setLineDash([14, 14])
    g.beginPath()
    if (this.logic.axis === 'horizontal') {
      g.moveTo(ARENA_CX, ARENA_TOP)
      g.lineTo(ARENA_CX, ARENA_BOTTOM)
    } else {
      g.moveTo(ARENA_LEFT, ARENA_CY)
      g.lineTo(ARENA_RIGHT, ARENA_CY)
    }
    g.stroke()
    g.setLineDash([])

    // 安全缺口預警區與箭頭
    if (this.logic.phase !== 'rest' && this.logic.gaps.length > 0) {
      this.renderSafeZones(g)
    }

    g.restore()
  }

  private renderSafeZones(g: CanvasRenderingContext2D) {
    const t = this.animTime
    const pulse = 0.5 + 0.5 * Math.sin(t * 10)
    const isWarn = this.logic.phase === 'warn'
    const isClosing = this.logic.phase === 'closing'
    const isClamped = this.logic.phase === 'clamped'

    // 非缺口合攏線的淡紅危險帶提示（預警與合攏中）
    if (isWarn || isClosing) {
      const segs = solidSegments(this.logic.axis, this.logic.gaps)
      g.fillStyle = `rgba(255, 77, 77, ${0.12 + pulse * 0.1})`
      for (const s of segs) {
        if (this.logic.axis === 'horizontal') {
          g.fillRect(ARENA_CX - 18, s.start, 36, s.end - s.start)
        } else {
          g.fillRect(s.start, ARENA_CY - 18, s.end - s.start, 36)
        }
      }
    }

    // 綠色安全缺口虛線框與箭頭
    for (const gap of this.logic.gaps) {
      const r = gapRect(this.logic.axis, gap)
      const alpha = isClamped ? 0.34 : 0.2 + pulse * 0.16

      g.save()
      g.fillStyle = `rgba(46, 213, 115, ${alpha})`
      g.beginPath()
      g.roundRect(r.x, r.y, r.w, r.h, 14)
      g.fill()

      g.strokeStyle = isClamped ? '#20bf6b' : '#1dd16a'
      g.lineWidth = isWarn ? 6 : 5
      g.setLineDash([16, 10])
      g.lineDashOffset = -t * 48
      g.stroke()
      g.setLineDash([])

      // 缺口中央「安全」字樣
      draw.text(g, '安全區', r.x + r.w / 2, r.y + r.h / 2, 24, '#0d7a3c', 'center', 900)

      // 預警與合攏中：缺口兩側加上跳動指向箭頭
      if (isWarn || isClosing) {
        const bounce = Math.sin(t * 12) * 10
        const cx = r.x + r.w / 2
        const cy = r.y + r.h / 2
        g.fillStyle = '#14b85b'
        if (this.logic.axis === 'horizontal') {
          this.drawArrow(g, r.x - 42 + bounce, cy, 0, 26)
          this.drawArrow(g, r.x + r.w + 42 - bounce, cy, Math.PI, 26)
        } else {
          this.drawArrow(g, cx, r.y - 42 + bounce, Math.PI / 2, 26)
          this.drawArrow(g, cx, r.y + r.h + 42 - bounce, -Math.PI / 2, 26)
        }
      }
      g.restore()
    }
  }

  private drawArrow(g: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number) {
    g.save()
    g.translate(x, y)
    g.rotate(angle)
    g.beginPath()
    g.moveTo(size * 0.7, 0)
    g.lineTo(-size * 0.5, -size * 0.65)
    g.lineTo(-size * 0.2, 0)
    g.lineTo(-size * 0.5, size * 0.65)
    g.closePath()
    g.fill()
    g.restore()
  }

  /** 繪製帶安全凹槽的單側石磚牆 */
  private drawBrickWallRects(
    g: CanvasRenderingContext2D,
    rects: Array<{ x: number; y: number; w: number; h: number }>,
    axis: SqueezeAxis,
    side: 'a' | 'b',
  ) {
    if (rects.length === 0) return

    g.save()
    // 建立聯集裁切區（每個矩形拼成一體成形的帶凹槽石牆）
    g.beginPath()
    for (const r of rects) {
      if (r.w > 0 && r.h > 0) g.rect(r.x, r.y, r.w, r.h)
    }
    g.clip()

    // 主牆體漸層（紅陶石磚色）
    const grad =
      axis === 'horizontal'
        ? g.createLinearGradient(ARENA_LEFT, 0, ARENA_RIGHT, 0)
        : g.createLinearGradient(0, ARENA_TOP, 0, ARENA_BOTTOM)
    grad.addColorStop(0, '#a83c2b')
    grad.addColorStop(0.5, '#c95338')
    grad.addColorStop(1, '#a83c2b')
    g.fillStyle = grad
    g.fillRect(ARENA_LEFT, ARENA_TOP, ARENA_W, ARENA_H)

    // 交錯石磚紋理
    const brickW = 64
    const brickH = 36
    g.strokeStyle = 'rgba(65, 22, 14, 0.45)'
    g.lineWidth = 3
    for (let row = 0; row * brickH <= ARENA_H + brickH; row++) {
      const y = ARENA_TOP + row * brickH
      g.beginPath()
      g.moveTo(ARENA_LEFT, y)
      g.lineTo(ARENA_RIGHT, y)
      g.stroke()

      const offset = (row % 2) * (brickW / 2)
      for (let x = ARENA_LEFT - brickW + offset; x <= ARENA_RIGHT + brickW; x += brickW) {
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x, y + brickH)
        g.stroke()
      }
    }

    // 每一段前沿的黃黑警示邊條（高辨識度夾擊面）
    const stripeW = 16
    for (const r of rects) {
      if (r.w <= 0 || r.h <= 0) continue
      let sx = r.x
      let sy = r.y
      let sw = r.w
      let sh = r.h
      if (axis === 'horizontal') {
        sw = Math.min(stripeW, r.w)
        sx = side === 'a' ? r.x + r.w - sw : r.x
      } else {
        sh = Math.min(stripeW, r.h)
        sy = side === 'a' ? r.y + r.h - sh : r.y
      }
      g.fillStyle = '#ffc12e'
      g.fillRect(sx, sy, sw, sh)

      // 黑色警示斜條紋
      g.save()
      g.beginPath()
      g.rect(sx, sy, sw, sh)
      g.clip()
      g.strokeStyle = '#241914'
      g.lineWidth = 8
      const span = axis === 'horizontal' ? sh : sw
      for (let d = -24; d < span + 40; d += 24) {
        g.beginPath()
        if (axis === 'horizontal') {
          g.moveTo(sx - 6, sy + d)
          g.lineTo(sx + sw + 6, sy + d + 16)
        } else {
          g.moveTo(sx + d, sy - 6)
          g.lineTo(sx + d + 16, sy + sh + 6)
        }
        g.stroke()
      }
      g.restore()
    }

    g.restore()

    // 外輪廓描邊讓凹槽形狀更立體
    g.strokeStyle = '#5c1d14'
    g.lineWidth = 4
    for (const r of rects) {
      if (r.w > 0 && r.h > 0) g.strokeRect(r.x, r.y, r.w, r.h)
    }
  }

  private renderWalls(g: CanvasRenderingContext2D) {
    if (this.logic.wallProgress <= 0.001) return

    const axis = this.logic.axis
    const { a, b } = wallFronts(axis, this.logic.wallProgress)
    const segs = solidSegments(axis, this.logic.gaps)

    const rectsA: Array<{ x: number; y: number; w: number; h: number }> = []
    const rectsB: Array<{ x: number; y: number; w: number; h: number }> = []

    if (axis === 'horizontal') {
      // 實心區段延伸至 a / b
      for (const s of segs) {
        rectsA.push({ x: ARENA_LEFT, y: s.start, w: a - ARENA_LEFT, h: s.end - s.start })
        rectsB.push({ x: b, y: s.start, w: ARENA_RIGHT - b, h: s.end - s.start })
      }
      // 缺口區段向內退縮 NOTCH_HALF_DEPTH
      const notchA = Math.max(ARENA_LEFT, a - NOTCH_HALF_DEPTH)
      const notchB = Math.min(ARENA_RIGHT, b + NOTCH_HALF_DEPTH)
      for (const gap of this.logic.gaps) {
        if (notchA > ARENA_LEFT) {
          rectsA.push({ x: ARENA_LEFT, y: gap.start, w: notchA - ARENA_LEFT, h: gap.end - gap.start })
        }
        if (notchB < ARENA_RIGHT) {
          rectsB.push({ x: notchB, y: gap.start, w: ARENA_RIGHT - notchB, h: gap.end - gap.start })
        }
      }
    } else {
      for (const s of segs) {
        rectsA.push({ x: s.start, y: ARENA_TOP, w: s.end - s.start, h: a - ARENA_TOP })
        rectsB.push({ x: s.start, y: b, w: s.end - s.start, h: ARENA_BOTTOM - b })
      }
      const notchA = Math.max(ARENA_TOP, a - NOTCH_HALF_DEPTH)
      const notchB = Math.min(ARENA_BOTTOM, b + NOTCH_HALF_DEPTH)
      for (const gap of this.logic.gaps) {
        if (notchA > ARENA_TOP) {
          rectsA.push({ x: gap.start, y: ARENA_TOP, w: gap.end - gap.start, h: notchA - ARENA_TOP })
        }
        if (notchB < ARENA_BOTTOM) {
          rectsB.push({ x: gap.start, y: notchB, w: gap.end - gap.start, h: ARENA_BOTTOM - notchB })
        }
      }
    }

    g.save()
    g.beginPath()
    g.roundRect(ARENA_LEFT, ARENA_TOP, ARENA_W, ARENA_H, 14)
    g.clip()

    // 預警階段牆面微震動
    let jitter = 0
    if (this.logic.phase === 'warn') {
      jitter = Math.sin(this.animTime * 42) * 3
    }
    if (jitter !== 0) {
      g.translate(axis === 'horizontal' ? jitter : 0, axis === 'vertical' ? jitter : 0)
    }

    this.drawBrickWallRects(g, rectsA, axis, 'a')
    this.drawBrickWallRects(g, rectsB, axis, 'b')

    // 預警階段在牆緣顯示進攻方向箭頭
    if (this.logic.phase === 'warn') {
      const flash = 0.55 + 0.45 * Math.sin(this.animTime * 14)
      g.fillStyle = `rgba(255, 77, 77, ${flash})`
      if (axis === 'horizontal') {
        for (let i = 0; i < 4; i++) {
          const y = ARENA_TOP + 120 + i * 210
          this.drawArrow(g, a + 28, y, 0, 24)
          this.drawArrow(g, b - 28, y, Math.PI, 24)
        }
      } else {
        for (let i = 0; i < 5; i++) {
          const x = ARENA_LEFT + 140 + i * 250
          this.drawArrow(g, x, a + 28, Math.PI / 2, 24)
          this.drawArrow(g, x, b - 28, -Math.PI / 2, 24)
        }
      }
    }

    g.restore()
  }

  private renderPlayers(g: CanvasRenderingContext2D) {
    const t = this.animTime
    const checkDanger = this.logic.phase === 'warn' || this.logic.phase === 'closing'

    for (const p of this.logic.players) {
      if (!p.alive) continue
      const rp = this.ctx.player(p.id)
      if (!rp) continue
      const { x, y, vx, vy } = p.body

      // 腳下陰影
      g.beginPath()
      g.ellipse(x, y + PLAYER_RADIUS * 0.78, PLAYER_RADIUS * 0.85, PLAYER_RADIUS * 0.36, 0, 0, Math.PI * 2)
      g.fillStyle = 'rgba(0,0,0,0.28)'
      g.fill()

      // 若已進安全區顯示綠光圈；還沒進去在合攏中顯示紅警示圈
      if (checkDanger && this.logic.gaps.length > 0) {
        const inGap = findContainingGap(this.logic.axis, this.logic.gaps, x, y) !== null
        if (inGap) {
          g.beginPath()
          g.arc(x, y, PLAYER_RADIUS + 8, 0, Math.PI * 2)
          g.strokeStyle = '#20bf6b'
          g.lineWidth = 5
          g.stroke()
        } else if (this.logic.phase === 'closing') {
          const ringR = PLAYER_RADIUS + 9 + Math.sin(t * 22) * 4
          g.beginPath()
          g.arc(x, y, ringR, 0, Math.PI * 2)
          g.strokeStyle = '#ff3b30'
          g.lineWidth = 5
          g.stroke()
        }
      }

      const speed = Math.hypot(vx, vy)
      const hop = speed > 40 ? Math.abs(Math.sin(t * 16)) * 5 : 0
      draw.avatar(g, rp, x, y - hop, PLAYER_RADIUS)

      // 玩家名稱膠囊
      const labelW = Math.min(128, Math.max(64, rp.name.length * 19 + 20))
      draw.roundRect(g, x - labelW / 2, y + PLAYER_RADIUS + 5, labelW, 25, 12, 'rgba(20,25,40,0.84)', rp.hex, 2)
      draw.text(g, rp.name, x, y + PLAYER_RADIUS + 18, 16, '#ffffff', 'center', 700)
    }

    // 被夾扁彈飛特效
    for (const f of this.crushFxs) {
      const alpha = Math.max(0, 1 - f.age / f.life)
      g.save()
      g.globalAlpha = alpha
      g.translate(f.x, f.y)
      g.rotate(f.rot)
      // 沿夾擊方向壓扁變形
      if (f.axis === 'horizontal') g.scale(0.45, 1.35)
      else g.scale(1.35, 0.45)
      draw.avatar(g, f.player, 0, 0, PLAYER_RADIUS * 1.05)
      g.restore()
    }

    // 碰撞波紋
    for (const b of this.bumps) {
      const p = b.age / b.life
      g.save()
      g.globalAlpha = 1 - p
      g.beginPath()
      g.arc(b.x, b.y, 14 + p * 40, 0, Math.PI * 2)
      g.strokeStyle = '#ffffff'
      g.lineWidth = 5
      g.stroke()
      g.restore()
    }

    // 碎石與火星粒子
    for (const d of this.debris) {
      const alpha = Math.max(0, 1 - d.age / d.life)
      g.save()
      g.globalAlpha = alpha
      g.translate(d.x, d.y)
      g.rotate(d.rot)
      g.fillStyle = d.color
      g.fillRect(-d.size / 2, -d.size / 2, d.size, d.size)
      g.restore()
    }
  }

  private renderSideCards(g: CanvasRenderingContext2D) {
    const n = this.ctx.players.length
    const leftCount = Math.ceil(n / 2)
    const panelW = 264
    const topY = ARENA_TOP
    const totalH = ARENA_H

    this.ctx.players.forEach((rp, i) => {
      const ps = this.logic.playerMap.get(rp.id)
      if (!ps) return
      const side = i < leftCount ? 0 : 1
      const idx = side ? i - leftCount : i
      const count = side ? n - leftCount : leftCount
      const slotH = Math.min(206, totalH / Math.max(1, count))
      const x = side === 0 ? 24 : 1920 - 24 - panelW
      const y = topY + idx * slotH + 6
      const cardH = slotH - 12

      const bg = ps.alive ? 'rgba(255,255,255,0.95)' : 'rgba(32,38,56,0.78)'
      const border = ps.alive ? rp.hex : 'rgba(255,255,255,0.2)'
      draw.roundRect(g, x, y, panelW, cardH, 20, bg, border, ps.alive ? 5 : 3)

      const avR = Math.min(28, cardH * 0.22)
      g.save()
      if (!ps.alive) g.globalAlpha = 0.45
      draw.avatar(g, rp, x + avR + 16, y + cardH * 0.38, avR)
      g.restore()

      const nameColor = ps.alive ? '#1e273d' : 'rgba(255,255,255,0.55)'
      draw.text(g, rp.name, x + avR * 2 + 26, y + cardH * 0.34, Math.min(25, cardH * 0.19), nameColor, 'left', 800)

      const sec = this.logic.survivalSeconds(rp.id)
      const statusText = ps.alive ? `✅ ${sec.toFixed(1)}s` : `🧱 ${sec.toFixed(1)}s 淘汰`
      const statusColor = ps.alive ? '#15944d' : '#ff6b57'
      draw.text(g, statusText, x + avR * 2 + 26, y + cardH * 0.68, Math.min(22, cardH * 0.17), statusColor, 'left', 800)
    })
  }

  private renderHud(g: CanvasRenderingContext2D) {
    const remaining = Math.max(0, this.ctx.duration - this.logic.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左上標題 + 波次
    draw.text(g, '🧱 磚塊夾擊', 32, 48, 38, '#fff7eb', 'left', 900)
    const waveLabel = this.logic.wave > 0 ? `第 ${this.logic.wave} 波` : '準備開始'
    draw.roundRect(g, 304, 24, 152, 46, 23, 'rgba(217,107,67,0.3)', '#f4a261', 3)
    draw.text(g, waveLabel, 380, 47, 26, '#ffd699', 'center', 800)

    // 右上存活人數與夾擊狀態
    const alive = this.logic.aliveCount
    const total = this.logic.players.length
    draw.roundRect(g, 1340, 24, 210, 46, 23, 'rgba(61,220,132,0.2)', '#3ddc84', 3)
    draw.text(g, `存活 ${alive} / ${total} 人`, 1445, 47, 25, '#8affbe', 'center', 800)

    const dirLabel = this.logic.axis === 'horizontal' ? '⬅️➡️ 左右夾擊' : '⬆️⬇️ 上下夾擊'
    let phaseText = '準備下一波…'
    let phaseBg = 'rgba(255,255,255,0.12)'
    let phaseBorder = 'rgba(255,255,255,0.35)'
    let phaseColor = '#ffffff'
    if (this.logic.phase === 'warn') {
      phaseText = `⚠️ ${dirLabel}`
      phaseBg = 'rgba(255,193,46,0.25)'
      phaseBorder = '#ffc12e'
      phaseColor = '#ffe484'
    } else if (this.logic.phase === 'closing') {
      phaseText = `🧱 正在合攏！`
      phaseBg = 'rgba(255,77,77,0.3)'
      phaseBorder = '#ff4d4d'
      phaseColor = '#ffb3aa'
    } else if (this.logic.phase === 'clamped') {
      phaseText = `💥 夾擊合攏！`
      phaseBg = 'rgba(255,42,26,0.35)'
      phaseBorder = '#ff4d4d'
      phaseColor = '#ffd0ca'
    } else if (this.logic.phase === 'retracting') {
      phaseText = `✅ 過關！退牆中`
      phaseBg = 'rgba(46,213,115,0.25)'
      phaseBorder = '#3ddc84'
      phaseColor = '#9bffc5'
    }
    draw.roundRect(g, 1570, 24, 318, 46, 23, phaseBg, phaseBorder, 3)
    draw.text(g, phaseText, 1729, 47, 25, phaseColor, 'center', 800)

    // 底部規則提示
    draw.text(
      g,
      `看清綠色安全缺口並搶先卡位！最後倖存或撐到結束額外 +${SURVIVOR_BONUS} 分`,
      960,
      1048,
      24,
      'rgba(255,240,220,0.8)',
      'center',
      700,
    )
  }

  private render() {
    const { g } = this.c
    draw.clear(g, '#222d4a', '#12182b')

    g.save()
    if (this.shake > 0.2) {
      const sx = (this.ctx.random() - 0.5) * this.shake * 2
      const sy = (this.ctx.random() - 0.5) * this.shake * 2
      g.translate(sx, sy)
    }
    this.renderArenaFloor(g)
    this.renderWalls(g)
    this.renderPlayers(g)
    g.restore()

    this.renderSideCards(g)
    this.renderHud(g)
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.stick.clear(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const ps = this.logic.playerMap.get(playerId)
    if (!ps) return
    const sec = this.logic.survivalSeconds(playerId)
    if (ps.alive) {
      this.sendPlayerState(
        playerId,
        {
          prompt: this.phasePrompt(this.logic.phase, this.logic.wave, this.logic.axis),
          locked: false,
          score: `${sec.toFixed(1)} 秒`,
        },
        true,
      )
    } else {
      this.sendPlayerState(
        playerId,
        { prompt: '🧱 你被石牆夾扁淘汰了！觀戰中…', locked: true, score: `${sec.toFixed(1)} 秒` },
        true,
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

  destroy() {
    this.crushFxs = []
    this.debris = []
    this.bumps = []
  }
}

export default defineGame({
  gameId: '065-block-squeeze',
  thumbnail: '🧱',
  instructions: [
    '用手機搖桿在石磚機關場地中自由移動，2～8 人可互相推擠卡位',
    '每波左右或上下巨型石磚牆會往中央合攏，預警時快躲進綠色虛線安全缺口！',
    `存活秒數即為分數（精確到 0.1 秒），最後唯一倖存者或撐到結束者額外 +${SURVIVOR_BONUS} 分！`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new BlockSqueezeGame(ctx),
})
