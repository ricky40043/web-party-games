import {
  defineGame,
  draw,
  type Canvas2D,
  type GameContext,
  type GameResult,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import {
  COLLECTIBLE_SLOTS,
  MAX_LEVEL,
  MAX_WORLD_HEIGHT,
  TrampolineLogic,
  getTimingZone,
  type CollectibleItem,
  type CollectibleKind,
  type JumperState,
  type TrampolineEvent,
} from './logic'

interface FloatingText {
  playerId: string
  worldY: number
  text: string
  color: string
  size: number
  age: number
  life: number
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  r: number
  age: number
  life: number
}

const LANE_LEFT = 24
const LANE_RIGHT = 1896
const LANE_TOP = 94
const LANE_BOTTOM = 1058
const CARD_HEIGHT = 68
const SKY_TOP = LANE_TOP + CARD_HEIGHT + 6
const BED_REST_Y = 930
const SKY_HEIGHT = BED_REST_Y - SKY_TOP
const MAX_BED_DIP_PX = 44
const PHONE_THROTTLE_SEC = 0.35

const LEVEL_COLORS = ['#64748b', '#38bdf8', '#3ddc84', '#facc15', '#fb923c', '#ff5ca8', '#ffd700']

const COLLECTIBLE_STYLE: Record<
  CollectibleKind,
  { fill: string; stroke: string; glow: string; label: string }
> = {
  bronze: { fill: '#e08a4b', stroke: '#7c3a14', glow: 'rgba(224,138,75,0.45)', label: '+10' },
  silver: { fill: '#e2f1ff', stroke: '#4a6b8a', glow: 'rgba(180,225,255,0.55)', label: '+20' },
  gold: { fill: '#ffd84d', stroke: '#a16207', glow: 'rgba(255,216,77,0.65)', label: '+40' },
  crown: { fill: '#ffdf3b', stroke: '#b45309', glow: 'rgba(255,223,59,0.8)', label: '+70' },
}

interface LaneLayout {
  x: number
  w: number
  cx: number
}

class TrampolineGame implements MiniGame {
  private logic!: TrampolineLogic
  private c!: Canvas2D
  private started = false
  private paused = false
  private endCalled = false
  private now = 0

  private floats: FloatingText[] = []
  private particles: Particle[] = []
  private lastSentAt = new Map<string, number>()
  private layouts: LaneLayout[] = []

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TrampolineLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.layouts = this.computeLayouts()
    this.render()
  }

  private computeLayouts(): LaneLayout[] {
    const n = Math.max(1, this.ctx.players.length)
    const gap = n >= 6 ? 10 : 16
    const totalW = LANE_RIGHT - LANE_LEFT
    const laneW = (totalW - gap * (n - 1)) / n
    return Array.from({ length: n }, (_, i) => {
      const x = LANE_LEFT + i * (laneW + gap)
      return { x, w: laneW, cx: x + laneW / 2 }
    })
  }

  private worldYToScreenY(worldY: number): number {
    const ratio = draw.clamp(worldY / MAX_WORLD_HEIGHT, -0.2, 1.05)
    return BED_REST_Y - ratio * SKY_HEIGHT
  }

  private laneOf(playerId: string): LaneLayout | undefined {
    const idx = this.ctx.players.findIndex((p) => p.id === playerId)
    return idx >= 0 ? this.layouts[idx] : undefined
  }

  start() {
    this.started = true
    this.paused = false
    this.lastSentAt.clear()
    for (const p of this.ctx.players) {
      this.lastSentAt.set(p.id, -1)
    }
    this.ctx.sendToPlayers({
      prompt: '落到彈跳床發綠光時按「彈跳！」累積高度，越高分越高！',
      locked: false,
      score: '0 分 · Lv.1',
    })
  }

  pause() {
    this.paused = true
  }

  resume() {
    this.paused = false
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.paused || this.logic.ended) return
    if (input.inputType !== 'press') return

    const ev = this.logic.press(input.playerId)
    if (ev) {
      this.handleEvent(ev)
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.setDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setReconnected(playerId)
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.paused) {
      const events = this.logic.step(dt)
      for (const ev of events) {
        this.handleEvent(ev)
      }
      this.updateEffects(dt)

      if ((this.logic.ended || now >= this.ctx.duration) && !this.endCalled) {
        this.logic.ended = true
        this.endCalled = true
        this.sendFinalPhoneStates()
        this.ctx.end()
      }
    }
    this.render()
  }

  private handleEvent(ev: TrampolineEvent) {
    const lane = this.laneOf(ev.playerId)
    const j = this.logic.getJumper(ev.playerId)
    if (!lane || !j) return

    if (ev.type === 'judge') {
      if (ev.judgment === 'perfect') {
        this.ctx.audio.beep(780 + ev.level * 55, 0.09, 'triangle', 0.16)
        this.floats.push({
          playerId: ev.playerId,
          worldY: 0.9,
          text: ev.level >= MAX_LEVEL ? '✨ 完美 MAX!' : '✨ 完美 +2階!',
          color: '#3ddc84',
          size: 30,
          age: 0,
          life: 0.85,
        })
        this.spawnBurst(lane.cx, BED_REST_Y + 12, '#3ddc84', 12, 260)
        this.syncPhone(j, `✨ 完美！目前 Lv.${j.level}`)
      } else if (ev.judgment === 'good') {
        this.ctx.audio.beep(560 + ev.level * 40, 0.08, 'sine', 0.14)
        this.floats.push({
          playerId: ev.playerId,
          worldY: 0.9,
          text: ev.level >= MAX_LEVEL ? '👍 良好 MAX!' : '👍 良好 +1階',
          color: '#4cc9f0',
          size: 26,
          age: 0,
          life: 0.75,
        })
        this.spawnBurst(lane.cx, BED_REST_Y + 12, '#4cc9f0', 7, 190)
        this.syncPhone(j, `👍 良好！目前 Lv.${j.level}`)
      } else {
        this.ctx.audio.beep(200, 0.12, 'sawtooth', 0.12)
        this.floats.push({
          playerId: ev.playerId,
          worldY: Math.max(1.2, j.y),
          text: '💦 失誤 降回Lv.1',
          color: '#ff5c5c',
          size: 25,
          age: 0,
          life: 0.85,
        })
        this.syncPhone(j, '💦 太早或亂按！高度降回 Lv.1')
      }
    } else if (ev.type === 'bounce') {
      if (ev.level >= 4) {
        this.ctx.audio.whoosh()
        this.spawnBurst(lane.cx, BED_REST_Y, LEVEL_COLORS[ev.level], 8, 220)
      }
    } else if (ev.type === 'collect') {
      const sy = this.worldYToScreenY(ev.y)
      const style = COLLECTIBLE_STYLE[ev.kind]
      if (ev.kind === 'crown') {
        this.ctx.audio.success()
        this.spawnBurst(lane.cx, sy, '#ffd700', 18, 340)
      } else if (ev.kind === 'gold') {
        this.ctx.audio.beep(980, 0.1, 'triangle', 0.16)
        this.spawnBurst(lane.cx, sy, '#ffd84d', 12, 260)
      } else {
        this.ctx.audio.beep(ev.kind === 'silver' ? 760 : 620, 0.07, 'sine', 0.13)
        this.spawnBurst(lane.cx, sy, style.fill, 8, 200)
      }
      this.floats.push({
        playerId: ev.playerId,
        worldY: ev.y + 0.3,
        text: ev.kind === 'crown' ? `👑 +${ev.points}!` : `⭐ +${ev.points}`,
        color: style.fill,
        size: ev.kind === 'crown' ? 36 : ev.kind === 'gold' ? 30 : 26,
        age: 0,
        life: 0.85,
      })
      this.syncPhone(j)
    }
  }

  private syncPhone(j: JumperState, prompt?: string, force = false) {
    const last = this.lastSentAt.get(j.id) ?? -1
    if (!force && this.now - last < PHONE_THROTTLE_SEC) return
    this.lastSentAt.set(j.id, this.now)
    this.ctx.sendToPlayers(
      {
        ...(prompt ? { prompt } : {}),
        score: `${j.score} 分 · Lv.${j.level}`,
      },
      [j.id],
    )
  }

  private sendFinalPhoneStates() {
    for (const j of this.logic.jumpers) {
      this.ctx.sendToPlayers(
        {
          prompt: `⏰ 時間到！總分 ${j.score} 分（最高 Lv.${j.maxLevelReached}）`,
          locked: true,
          score: `${j.score} 分`,
        },
        [j.id],
      )
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (this.ctx.random() - 0.5) * 0.4
      const v = speed * (0.45 + this.ctx.random() * 0.7)
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 40,
        color,
        r: 4 + this.ctx.random() * 5,
        age: 0,
        life: 0.45 + this.ctx.random() * 0.25,
      })
    }
  }

  private updateEffects(dt: number) {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]
      f.age += dt
      f.worldY += dt * 1.15
      if (f.age >= f.life) this.floats.splice(i, 1)
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.age += dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 420 * dt
      if (p.age >= p.life) this.particles.splice(i, 1)
    }
  }

  private render() {
    const { g } = this.c
    // 整體高空背景：頂部深空藍紫 → 底部明亮天藍
    draw.clear(g, '#162456', '#3a7bd5')
    this.drawSkyDecor(g)

    // 頂部 HUD
    draw.text(g, '🤸 彈跳床', 36, 46, 40, '#fff', 'left', 900)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.roundRect(g, 1300, 22, 594, 48, 24, 'rgba(15,23,60,0.5)', 'rgba(255,255,255,0.2)', 2)
    draw.text(g, '🥉銅星+10   🥈銀星+20   🥇金星+40   👑皇冠+70', 1597, 47, 22, '#fff', 'center', 700)

    // 計算即時名次（同分同名）
    const sortedScores = [...this.logic.jumpers].map((j) => j.score).sort((a, b) => b - a)

    // 繪製每位玩家的垂直通道
    this.ctx.players.forEach((p, idx) => {
      const lane = this.layouts[idx]
      const j = this.logic.getJumper(p.id)
      if (!lane || !j) return
      const rank = sortedScores.indexOf(j.score) + 1
      this.drawLane(g, p, j, lane, rank)
    })

    // 繪製粒子
    for (const pt of this.particles) {
      const alpha = Math.max(0, 1 - pt.age / pt.life)
      g.save()
      g.globalAlpha = alpha
      g.fillStyle = pt.color
      g.beginPath()
      g.arc(pt.x, pt.y, pt.r * alpha, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }

    // 繪製浮動提示文字
    for (const f of this.floats) {
      const lane = this.laneOf(f.playerId)
      if (!lane) continue
      const alpha = Math.max(0, 1 - f.age / f.life)
      const sy = this.worldYToScreenY(f.worldY)
      const fontSize = Math.min(f.size, Math.max(18, lane.w * 0.12))
      g.save()
      g.globalAlpha = alpha
      g.font = `900 ${fontSize}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 5
      g.strokeStyle = 'rgba(15,23,42,0.8)'
      g.strokeText(f.text, lane.cx, sy)
      g.fillStyle = f.color
      g.fillText(f.text, lane.cx, sy)
      g.restore()
    }

    // 結束橫幅
    if (this.logic.ended) {
      draw.roundRect(g, 560, 440, 800, 170, 36, 'rgba(15,23,60,0.88)', '#ffd84d', 6)
      const best = sortedScores[0] ?? 0
      const winners = this.ctx.players.filter((p) => (this.logic.getJumper(p.id)?.score ?? 0) === best)
      const msg =
        winners.length === 1
          ? `🏆 ${winners[0].name} 奪冠！（${best} 分）`
          : `🏆 並列冠軍！（${best} 分）`
      draw.text(g, '⏰ 時間到！', 960, 495, 42, '#ffd84d', 'center', 900)
      draw.text(g, msg, 960, 560, 44, '#fff', 'center', 900)
    }
  }

  private drawSkyDecor(g: CanvasRenderingContext2D) {
    // 頂部閃爍小星星
    g.save()
    for (let i = 0; i < 28; i++) {
      const sx = ((i * 197 + 83) % 1880) + 20
      const sy = ((i * 97 + 41) % 300) + 100
      const twinkle = 0.35 + 0.55 * Math.abs(Math.sin(this.now * 1.8 + i))
      g.globalAlpha = twinkle * 0.6
      g.fillStyle = '#fff'
      g.beginPath()
      g.arc(sx, sy, (i % 3) + 1.5, 0, Math.PI * 2)
      g.fill()
    }
    // 中層柔和雲朵
    g.globalAlpha = 0.14
    g.fillStyle = '#ffffff'
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 360 + this.now * (10 + i * 2)) % 2100) - 90
      const cy = 540 + (i % 3) * 110
      g.beginPath()
      g.arc(cx, cy, 46, 0, Math.PI * 2)
      g.arc(cx + 38, cy - 12, 54, 0, Math.PI * 2)
      g.arc(cx + 82, cy, 42, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }

  private drawLane(
    g: CanvasRenderingContext2D,
    p: (typeof this.ctx.players)[number],
    j: JumperState,
    lane: LaneLayout,
    rank: number,
  ) {
    const laneH = LANE_BOTTOM - LANE_TOP
    // 通道半透明玻璃底板
    const grad = g.createLinearGradient(0, LANE_TOP, 0, LANE_BOTTOM)
    grad.addColorStop(0, 'rgba(13, 21, 56, 0.72)')
    grad.addColorStop(0.45, 'rgba(32, 58, 128, 0.56)')
    grad.addColorStop(1, 'rgba(72, 149, 239, 0.42)')
    g.beginPath()
    g.roundRect(lane.x, LANE_TOP, lane.w, laneH, 20)
    g.fillStyle = grad
    g.fill()
    g.strokeStyle = 'rgba(255,255,255,0.22)'
    g.lineWidth = 2
    g.stroke()

    // 高度層虛線提示（皇冠 / 金星 / 銀星）
    g.save()
    g.setLineDash([6, 8])
    g.lineWidth = 1.5
    const tiers = [
      { y: 10.0, color: 'rgba(255,223,59,0.26)' },
      { y: 7.0, color: 'rgba(255,216,77,0.2)' },
      { y: 4.5, color: 'rgba(200,235,255,0.18)' },
    ]
    for (const tier of tiers) {
      const ty = this.worldYToScreenY(tier.y)
      g.strokeStyle = tier.color
      g.beginPath()
      g.moveTo(lane.x + 12, ty)
      g.lineTo(lane.x + lane.w - 12, ty)
      g.stroke()
    }
    g.restore()

    // 頂部玩家計分卡
    draw.roundRect(
      g,
      lane.x + 6,
      LANE_TOP + 6,
      lane.w - 12,
      CARD_HEIGHT - 8,
      14,
      'rgba(10, 18, 46, 0.72)',
      p.hex,
      3,
    )
    const nameSize = Math.min(24, Math.max(16, lane.w * 0.1))
    const medal = rank === 1 && j.score > 0 ? '👑 ' : ''
    const displayName = p.name.length > 6 && lane.w < 260 ? `${p.name.slice(0, 5)}…` : p.name
    draw.text(g, `${medal}${displayName}`, lane.cx, LANE_TOP + 24, nameSize, '#fff', 'center', 800)
    const scoreSize = Math.min(24, Math.max(17, lane.w * 0.1))
    draw.text(
      g,
      `${j.score}分 · Lv.${j.level}`,
      lane.cx,
      LANE_TOP + 50,
      scoreSize,
      LEVEL_COLORS[j.level],
      'center',
      900,
    )

    // 繪製空中收集物
    const items = this.logic.getCollectibles(p.id)
    for (const item of items) {
      this.drawCollectible(g, item, lane)
    }

    // 繪製彈跳床（含發綠光時機區提示）
    this.drawTrampolineBed(g, j, lane)

    // 繪製角色
    this.drawJumper(g, p, j, lane)

    // 繪製底部 6 格階數能量條
    this.drawLevelMeter(g, j, lane)
  }

  private drawCollectible(g: CanvasRenderingContext2D, item: CollectibleItem, lane: LaneLayout) {
    if (!item.active) {
      // 尚未再生時顯示淡淡的再生倒數圓環
      const sy = this.worldYToScreenY(item.y)
      const spec = COLLECTIBLE_SLOTS[item.slot]
      const ratio = draw.clamp(1 - item.respawnTimer / spec.respawnSec, 0, 1)
      g.save()
      g.strokeStyle = 'rgba(255,255,255,0.22)'
      g.lineWidth = 3
      g.beginPath()
      g.arc(lane.cx, sy, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.stroke()
      g.restore()
      return
    }

    const sy = this.worldYToScreenY(item.y) + Math.sin(item.phase * 1.4) * 5
    const sway = Math.sin(item.phase) * Math.min(26, lane.w * 0.14)
    const sx = lane.cx + sway
    const style = COLLECTIBLE_STYLE[item.kind]
    const baseR = Math.min(item.kind === 'crown' ? 28 : 22, lane.w * 0.11)
    const scale = item.spawnFlash > 0 ? 1 + Math.sin((item.spawnFlash / 0.45) * Math.PI) * 0.35 : 1
    const r = baseR * scale

    g.save()
    // 光暈
    g.fillStyle = style.glow
    g.beginPath()
    g.arc(sx, sy, r * 1.45, 0, Math.PI * 2)
    g.fill()

    if (item.kind === 'crown') {
      // 高空皇冠
      g.fillStyle = '#fff6b0'
      g.beginPath()
      g.arc(sx, sy, r * 1.05, 0, Math.PI * 2)
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = style.stroke
      g.stroke()
      draw.text(g, '👑', sx, sy + 2, Math.round(r * 1.35))
    } else {
      // 五角星
      this.drawStar(g, sx, sy, 5, r, r * 0.48, style.fill, style.stroke)
    }

    // 分數小標籤
    draw.text(g, style.label, sx, sy + r + 13, Math.min(18, Math.max(13, lane.w * 0.075)), '#fff', 'center', 900)
    g.restore()
  }

  private drawStar(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    spikes: number,
    outerR: number,
    innerR: number,
    fill: string,
    stroke: string,
  ) {
    g.beginPath()
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR
      const a = (i * Math.PI) / spikes - Math.PI / 2
      const x = cx + Math.cos(a) * r
      const y = cy + Math.sin(a) * r
      if (i === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.closePath()
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 2.5
    g.strokeStyle = stroke
    g.stroke()
  }

  private drawTrampolineBed(g: CanvasRenderingContext2D, j: JumperState, lane: LaneLayout) {
    const padMargin = Math.max(16, lane.w * 0.1)
    const leftX = lane.x + padMargin
    const rightX = lane.x + lane.w - padMargin
    const padW = rightX - leftX
    const dipPx = j.bedDip * MAX_BED_DIP_PX
    const zone = getTimingZone(j)

    g.save()

    // 時機區發綠光提示外框（完美區更強金綠光芒 + 脈衝）
    if (zone !== 'none') {
      const isPerfect = zone === 'perfect'
      const pulse = 0.75 + 0.25 * Math.sin(this.now * 28)
      const glowColor = isPerfect ? '#3ddc84' : '#4ade80'
      g.shadowColor = glowColor
      g.shadowBlur = isPerfect ? 34 : 20
      draw.roundRect(
        g,
        leftX - 10,
        BED_REST_Y - 14,
        padW + 20,
        MAX_BED_DIP_PX + 42,
        18,
        isPerfect ? 'rgba(61, 220, 132, 0.22)' : 'rgba(74, 222, 128, 0.12)',
        glowColor,
        isPerfect ? 6 * pulse : 4,
      )
      g.shadowBlur = 0
    }

    // 兩側支架與彈簧
    g.strokeStyle = '#cbd5e1'
    g.lineWidth = 6
    g.lineCap = 'round'
    const legBottom = BED_REST_Y + 62
    g.beginPath()
    g.moveTo(leftX + 4, BED_REST_Y + 4)
    g.lineTo(leftX - 2, legBottom)
    g.moveTo(rightX - 4, BED_REST_Y + 4)
    g.lineTo(rightX + 2, legBottom)
    g.stroke()

    // 彈簧線圈
    g.strokeStyle = zone !== 'none' ? '#3ddc84' : '#94a3b8'
    g.lineWidth = 3
    for (const sx of [leftX + 12, rightX - 12]) {
      g.beginPath()
      g.moveTo(sx, BED_REST_Y + 6)
      for (let k = 1; k <= 4; k++) {
        const yy = BED_REST_Y + 6 + k * 10
        const dx = k % 2 === 0 ? -5 : 5
        g.lineTo(sx + dx, yy)
      }
      g.stroke()
    }

    // 彈性跳墊弧線（隨 bedDip 下陷）
    g.beginPath()
    g.moveTo(leftX, BED_REST_Y)
    g.quadraticCurveTo(lane.cx, BED_REST_Y + dipPx * 2, rightX, BED_REST_Y)
    g.lineWidth = 14
    g.lineCap = 'round'
    g.strokeStyle = zone === 'perfect' ? '#3ddc84' : zone === 'good' ? '#4ade80' : '#ff5ca8'
    g.stroke()

    // 跳墊中心高光
    g.beginPath()
    g.moveTo(leftX + padW * 0.18, BED_REST_Y + dipPx * 0.45)
    g.quadraticCurveTo(lane.cx, BED_REST_Y + dipPx * 1.9, rightX - padW * 0.18, BED_REST_Y + dipPx * 0.45)
    g.lineWidth = 5
    g.strokeStyle = 'rgba(255,255,255,0.75)'
    g.stroke()

    // 時機文字提示
    if (zone === 'perfect') {
      draw.text(g, '⚡ 完美按！', lane.cx, BED_REST_Y + 66, Math.min(24, lane.w * 0.11), '#3ddc84', 'center', 900)
    } else if (zone === 'good') {
      draw.text(g, '按！', lane.cx, BED_REST_Y + 66, Math.min(22, lane.w * 0.1), '#86efac', 'center', 900)
    }

    g.restore()
  }

  private drawJumper(
    g: CanvasRenderingContext2D,
    p: (typeof this.ctx.players)[number],
    j: JumperState,
    lane: LaneLayout,
  ) {
    const r = Math.min(34, lane.w * 0.15)
    const screenY =
      j.phase === 'bed'
        ? BED_REST_Y + j.bedDip * MAX_BED_DIP_PX - r
        : this.worldYToScreenY(j.y) - r

    // 斷線時淡化顯示
    g.save()
    if (j.disconnected) {
      g.globalAlpha = 0.45
    }

    // 高階上升火焰/光環尾跡
    if (j.phase === 'air' && j.level >= 3 && j.vy > 2) {
      const trailH = Math.min(85, j.vy * 3.2)
      const trailGrad = g.createLinearGradient(lane.cx, screenY, lane.cx, screenY + trailH)
      trailGrad.addColorStop(0, LEVEL_COLORS[j.level])
      trailGrad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = trailGrad
      g.beginPath()
      g.moveTo(lane.cx - r * 0.65, screenY + r * 0.2)
      g.lineTo(lane.cx + r * 0.65, screenY + r * 0.2)
      g.lineTo(lane.cx, screenY + r + trailH)
      g.closePath()
      g.fill()
    }

    // 彈性壓扁 / 拉長變形
    let scaleX = 1
    let scaleY = 1
    if (j.phase === 'bed') {
      scaleX = 1 + j.bedDip * 0.26
      scaleY = 1 - j.bedDip * 0.22
    } else {
      const stretch = draw.clamp(Math.abs(j.vy) / 36, 0, 0.2)
      scaleX = 1 - stretch * 0.5
      scaleY = 1 + stretch
    }

    g.translate(lane.cx, screenY)
    g.scale(scaleX, scaleY)
    draw.avatar(g, p, 0, 0, r)
    g.restore()

    // 連擊徽章
    if (j.combo >= 2 && !j.disconnected) {
      draw.text(
        g,
        `🔥${j.combo}連`,
        lane.cx,
        screenY - r - 18,
        Math.min(20, Math.max(14, lane.w * 0.085)),
        '#ffd84d',
        'center',
        900,
      )
    }
  }

  private drawLevelMeter(g: CanvasRenderingContext2D, j: JumperState, lane: LaneLayout) {
    const pad = Math.max(14, lane.w * 0.08)
    const barW = lane.w - pad * 2
    const gap = 4
    const segW = (barW - gap * (MAX_LEVEL - 1)) / MAX_LEVEL
    const y = LANE_BOTTOM - 26

    for (let lv = 1; lv <= MAX_LEVEL; lv++) {
      const sx = lane.x + pad + (lv - 1) * (segW + gap)
      const active = lv <= j.level
      draw.roundRect(
        g,
        sx,
        y,
        segW,
        14,
        6,
        active ? LEVEL_COLORS[lv] : 'rgba(255,255,255,0.16)',
        active ? 'rgba(255,255,255,0.7)' : undefined,
        1.5,
      )
    }
  }

  getResult(): GameResult | null {
    return this.logic.getResult()
  }

  destroy() {}
}

export default defineGame({
  gameId: '073-trampoline',
  thumbnail: '🤸',
  instructions: [
    '角色會在彈跳床上反覆彈跳，落到最低點外框發綠光時按「彈跳！」',
    '完美時機 +2 階、良好時機 +1 階（最高 6 階）；太早按或亂按會降回 1 階',
    '越高空的銅星、銀星、金星與皇冠分數越高，45 秒內總分最高者獲勝！',
  ],
  controller: { type: 'single-button', label: '彈跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new TrampolineGame(ctx),
})
