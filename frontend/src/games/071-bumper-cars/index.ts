import {
  defineGame,
  draw,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
  type RosterPlayer,
} from '@/sdk'
import {
  ARENA_R,
  BumperCarsLogic,
  CAR_R,
  CX,
  CY,
  DASH_COOLDOWN,
  HIT_SCORE,
  KO_SCORE,
  RESPAWN_DELAY,
  WARN_BAND,
  type BumperCar,
} from './logic'

const SEND_GAP_MS = 320
const BULB_COUNT = 28
const BULB_COLORS = ['#ff5ca8', '#ffd23f', '#4cc9f0', '#3ddc84']

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  life: number
  maxLife: number
  kind: 'spark' | 'trail' | 'confetti'
}

interface RingFx {
  x: number
  y: number
  r0: number
  r1: number
  color: string
  life: number
  maxLife: number
  lw: number
}

interface Popup {
  x: number
  y: number
  text: string
  color: string
  at: number
}

interface FallGhost {
  player: RosterPlayer
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  spin: number
  life: number
  maxLife: number
}

interface BgLight {
  x: number
  y: number
  r: number
  color: string
  phase: number
}

class BumperCarsGame implements MiniGame {
  private logic!: BumperCarsLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private endCalled = false
  private shake = 0
  private particles: Particle[] = []
  private rings: RingFx[] = []
  private popups: Popup[] = []
  private fallGhosts: FallGhost[] = []
  private bgLights: BgLight[] = []
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private prevReady = new Map<string, boolean>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BumperCarsLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    for (const p of this.ctx.players) this.prevReady.set(p.id, true)

    // 背景遊樂園遠處柔光彩燈
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + this.ctx.random() * 0.2
      const dist = ARENA_R + 140 + this.ctx.random() * 480
      this.bgLights.push({
        x: CX + Math.cos(a) * dist * 1.45,
        y: CY + Math.sin(a) * dist * 0.85,
        r: 6 + this.ctx.random() * 10,
        color: BULB_COLORS[i % BULB_COLORS.length],
        phase: this.ctx.random() * Math.PI * 2,
      })
    }

    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: '搖桿駕駛碰碰車，按「衝刺」撞飛對手搶分！',
      score: '0 分 · ⚡ 衝刺就緒',
      locked: false,
    })
  }

  private sendThrottled(id: string, state: ControllerState) {
    const car = this.logic.cars.get(id)
    if (!car || car.state !== 'active') return
    const nowMs = this.ctx.now()
    const last = this.lastSent.get(id) ?? -Infinity
    const queued = this.pending.get(id)
    if (queued) {
      Object.assign(queued, state)
      return
    }
    if (nowMs - last >= SEND_GAP_MS) {
      this.lastSent.set(id, nowMs)
      this.ctx.sendToPlayers(state, [id])
      return
    }
    this.pending.set(id, { ...state })
    this.ctx.setTimeout(() => {
      const s = this.pending.get(id)
      this.pending.delete(id)
      const cur = this.logic.cars.get(id)
      if (!s || !cur || cur.state !== 'active') return
      this.lastSent.set(id, this.ctx.now())
      this.ctx.sendToPlayers(s, [id])
    }, SEND_GAP_MS - (nowMs - last))
  }

  private sendImmediate(id: string, state: ControllerState) {
    this.pending.delete(id)
    this.lastSent.set(id, this.ctx.now())
    this.ctx.sendToPlayers(state, [id])
  }

  private scoreLabel(c: BumperCar): string {
    const cd = c.dashCd <= 0 ? '⚡ 衝刺就緒' : `⏳ ${c.dashCd.toFixed(1)}s`
    return `${c.score} 分 · ${cd}`
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (input.inputType === 'press' && input.inputData?.id === 'a') {
      if (!this.started) return
      if (this.logic.dash(input.playerId)) {
        const car = this.logic.cars.get(input.playerId)!
        const rp = this.ctx.player(input.playerId)
        this.prevReady.set(input.playerId, false)
        this.ctx.audio.whoosh()
        this.rings.push({
          x: car.x,
          y: car.y,
          r0: CAR_R * 0.7,
          r1: CAR_R * 2.1,
          color: '#ffd23f',
          life: 0,
          maxLife: 0.3,
          lw: 7,
        })
        for (let k = 0; k < 12; k++) {
          const a = Math.atan2(-car.dirY, -car.dirX) + (this.ctx.random() - 0.5) * 1.1
          const sp = 140 + this.ctx.random() * 260
          this.particles.push({
            x: car.x - car.dirX * CAR_R * 0.7,
            y: car.y - car.dirY * CAR_R * 0.7,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 5 + this.ctx.random() * 6,
            color: k % 2 === 0 ? '#ffd23f' : (rp?.hex ?? '#4cc9f0'),
            life: 0,
            maxLife: 0.35 + this.ctx.random() * 0.15,
            kind: 'trail',
          })
        }
        this.sendThrottled(input.playerId, {
          prompt: '🔥 渦輪衝刺中！撞飛對手！',
          score: `${car.score} 分 · 冷卻 ${DASH_COOLDOWN.toFixed(1)}s`,
        })
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && !this.logic.ended) {
      const res = this.logic.step(safeDt, now)

      // 衝刺拖尾與冷卻就緒通知
      for (const rp of this.ctx.players) {
        const car = this.logic.cars.get(rp.id)!
        if (car.state !== 'active') continue

        if (car.dashTimer > 0 && this.ctx.random() < 0.85) {
          this.particles.push({
            x: car.x - car.dirX * CAR_R * 0.65 + (this.ctx.random() - 0.5) * 18,
            y: car.y - car.dirY * CAR_R * 0.65 + (this.ctx.random() - 0.5) * 18,
            vx: -car.vx * 0.18 + (this.ctx.random() - 0.5) * 60,
            vy: -car.vy * 0.18 + (this.ctx.random() - 0.5) * 60,
            r: 8 + this.ctx.random() * 10,
            color: this.ctx.random() < 0.5 ? '#ffd23f' : '#ff7b29',
            life: 0,
            maxLife: 0.26,
            kind: 'trail',
          })
        }

        const ready = car.dashCd <= 0
        if (ready && !this.prevReady.get(rp.id)) {
          this.prevReady.set(rp.id, true)
          this.sendThrottled(rp.id, {
            prompt: '⚡ 衝刺就緒！瞄準對手撞過去！',
            score: this.scoreLabel(car),
          })
        }
      }

      // 碰撞特效與高速撞擊加分回饋
      for (const h of res.collisions) {
        this.ctx.audio.hit()
        this.shake = Math.min(11, Math.max(this.shake, Math.min(11, h.impact / 75)))
        this.rings.push({
          x: h.x,
          y: h.y,
          r0: 12,
          r1: h.scorerId ? 105 : h.dashed ? 90 : 62,
          color: h.scorerId ? '#ffd23f' : '#ffffff',
          life: 0,
          maxLife: 0.28,
          lw: h.scorerId ? 8 : 5,
        })
        const sparkCount = h.scorerId ? 16 : h.dashed ? 12 : 7
        for (let k = 0; k < sparkCount; k++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 140 + this.ctx.random() * (h.scorerId ? 380 : 220)
          this.particles.push({
            x: h.x,
            y: h.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 4 + this.ctx.random() * 5,
            color: k % 2 === 0 ? '#ffd23f' : '#fff3b0',
            life: 0,
            maxLife: 0.34 + this.ctx.random() * 0.2,
            kind: 'spark',
          })
        }

        if (h.scorerId) {
          const scorer = this.ctx.player(h.scorerId)
          const scorerCar = this.logic.cars.get(h.scorerId)
          this.ctx.audio.beep(880, 0.09, 'triangle', 0.16)
          this.popups.push({
            x: draw.clamp(h.x, 180, 1740),
            y: draw.clamp(h.y, 150, 960),
            text: `💥 ${scorer?.name ?? ''} +${HIT_SCORE}`,
            color: '#ffd23f',
            at: now,
          })
          if (scorerCar) {
            this.sendThrottled(h.scorerId, {
              prompt: `💥 高速撞擊！+${HIT_SCORE} 分`,
              score: this.scoreLabel(scorerCar),
            })
          }
        }
      }

      // 出界擊飛特效與手機通知
      for (const ro of res.ringOuts) {
        const victim = this.ctx.player(ro.playerId)
        const killer = ro.killerId ? this.ctx.player(ro.killerId) : undefined
        const victimCar = this.logic.cars.get(ro.playerId)!

        this.ctx.audio.fail()
        this.shake = Math.min(14, this.shake + 6)

        if (victim) {
          this.fallGhosts.push({
            player: victim,
            x: ro.x,
            y: ro.y,
            vx: victimCar.fallVx * 0.65,
            vy: victimCar.fallVy * 0.65,
            angle: Math.atan2(victimCar.dirY, victimCar.dirX),
            spin: (this.ctx.random() < 0.5 ? -1 : 1) * 7.5,
            life: 0,
            maxLife: 0.85,
          })
        }

        this.rings.push({
          x: ro.x,
          y: ro.y,
          r0: 18,
          r1: 130,
          color: killer ? '#ff5ca8' : '#ff8b8b',
          life: 0,
          maxLife: 0.65,
          lw: 7,
        })

        for (let k = 0; k < 22; k++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 120 + this.ctx.random() * 320
          this.particles.push({
            x: ro.x,
            y: ro.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 5 + this.ctx.random() * 7,
            color: BULB_COLORS[k % BULB_COLORS.length],
            life: 0,
            maxLife: 0.55 + this.ctx.random() * 0.25,
            kind: 'confetti',
          })
        }

        const label = killer
          ? `🚀 ${killer.name} 擊飛 ${victim?.name ?? ''}！+${KO_SCORE}`
          : `💫 ${victim?.name ?? ''} 衝出舞台！${ro.penaltyApplied > 0 ? `-${ro.penaltyApplied}` : ''}`
        this.popups.push({
          x: draw.clamp(ro.x, 260, 1660),
          y: draw.clamp(ro.y, 170, 950),
          text: label,
          color: killer ? '#ff79c6' : '#ff8b8b',
          at: now,
        })

        // 被撞出場者立刻收到鎖定通知（1.5 秒後重生）
        this.sendImmediate(ro.playerId, {
          locked: true,
          prompt: killer
            ? `💫 被 ${killer.name} 撞出舞台（-${ro.penaltyApplied}）！1.5 秒後重生…`
            : `💫 衝出舞台（-${ro.penaltyApplied}）！1.5 秒後重生…`,
          score: `${victimCar.score} 分 · 重生中…`,
        })

        // 擊飛得分者提示
        if (ro.killerId) {
          const kc = this.logic.cars.get(ro.killerId)
          if (kc) {
            this.ctx.audio.beep(1040, 0.16, 'triangle', 0.22)
            this.sendThrottled(ro.killerId, {
              prompt: `🚀 漂亮擊飛 ${victim?.name ?? '對手'}！+${KO_SCORE} 分`,
              score: this.scoreLabel(kc),
            })
          }
        }
      }

      // 重生事件：立刻解除鎖定並給無敵閃爍提示
      for (const rs of res.respawns) {
        const car = this.logic.cars.get(rs.playerId)!
        const rp = this.ctx.player(rs.playerId)
        this.prevReady.set(rs.playerId, true)
        this.ctx.audio.beep(620, 0.1, 'sine', 0.15)
        this.rings.push({
          x: rs.x,
          y: rs.y,
          r0: CAR_R * 2.1,
          r1: CAR_R * 0.9,
          color: rp?.hex ?? '#4cc9f0',
          life: 0,
          maxLife: 0.4,
          lw: 6,
        })
        this.sendImmediate(rs.playerId, {
          locked: false,
          prompt: '✨ 無敵重生！立刻反擊！',
          score: this.scoreLabel(car),
        })
      }
    }

    // 視覺特效更新
    this.shake = Math.max(0, this.shake - safeDt * 30)

    for (const pt of this.particles) {
      pt.life += safeDt
      pt.x += pt.vx * safeDt
      pt.y += pt.vy * safeDt
      pt.vx *= Math.exp(-3.4 * safeDt)
      pt.vy *= Math.exp(-3.4 * safeDt)
    }
    this.particles = this.particles.filter((pt) => pt.life < pt.maxLife)

    for (const rg of this.rings) rg.life += safeDt
    this.rings = this.rings.filter((rg) => rg.life < rg.maxLife)

    for (const fg of this.fallGhosts) {
      fg.life += safeDt
      fg.x += fg.vx * safeDt
      fg.y += fg.vy * safeDt
      fg.angle += fg.spin * safeDt
    }
    this.fallGhosts = this.fallGhosts.filter((fg) => fg.life < fg.maxLife)

    this.popups = this.popups.filter((pp) => now - pp.at < 1.45)

    if (this.logic.isOver(now) && !this.endCalled) {
      this.endCalled = true
      this.ctx.audio.success()
      this.ctx.end()
    }

    this.render()
  }

  private render() {
    const { g } = this.c
    const t = this.now

    g.save()
    if (this.shake > 0.2) {
      const sx = (Math.sin(t * 79) * 0.6 + Math.cos(t * 123) * 0.4) * this.shake
      const sy = (Math.cos(t * 91) * 0.6 + Math.sin(t * 109) * 0.4) * this.shake
      g.translate(sx, sy)
    }

    // 1. 遊樂園夜空嘉年華背景
    const bg = g.createRadialGradient(CX, CY, 160, CX, CY, 1220)
    bg.addColorStop(0, '#2c1e68')
    bg.addColorStop(0.55, '#191242')
    bg.addColorStop(1, '#0c0824')
    g.fillStyle = bg
    g.fillRect(-20, -20, 1960, 1120)

    // 柔和旋轉嘉年華聚光燈束
    g.save()
    g.translate(CX, CY)
    for (let i = 0; i < 6; i++) {
      const a = t * 0.22 + (i * Math.PI) / 3
      g.fillStyle = i % 2 === 0 ? 'rgba(255, 92, 168, 0.045)' : 'rgba(76, 201, 240, 0.045)'
      g.beginPath()
      g.moveTo(0, 0)
      g.arc(0, 0, 1150, a, a + 0.24)
      g.closePath()
      g.fill()
    }
    g.restore()

    // 遠處背景柔光彩燈點綴
    for (const bl of this.bgLights) {
      const pulse = 0.22 + 0.16 * Math.sin(t * 2.5 + bl.phase)
      g.globalAlpha = pulse
      g.fillStyle = bl.color
      g.beginPath()
      g.arc(bl.x, bl.y, bl.r, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1

    // 2. 出界飛落中的車子殘影（畫在舞台下層，呈現掉下舞台的立體感）
    for (const fg of this.fallGhosts) {
      const k = fg.life / fg.maxLife
      const scale = Math.max(0.15, 1 - k * 0.82)
      g.save()
      g.globalAlpha = Math.max(0, 1 - k)
      g.translate(fg.x, fg.y + k * 55)
      g.scale(scale, scale)
      g.rotate(fg.angle)
      g.fillStyle = '#2a2a38'
      g.beginPath()
      g.arc(0, 0, CAR_R, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = fg.player.hex
      g.beginPath()
      g.arc(0, 0, CAR_R * 0.76, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }

    // 3. 主圓形碰碰車舞台
    // 懸空深色陰影
    g.fillStyle = 'rgba(4, 2, 16, 0.65)'
    g.beginPath()
    g.arc(CX, CY + 36, ARENA_R + 18, 0, Math.PI * 2)
    g.fill()

    // 舞台立體金屬底座外框
    const rimGrad = g.createLinearGradient(CX, CY - ARENA_R, CX, CY + ARENA_R + 24)
    rimGrad.addColorStop(0, '#5a4e96')
    rimGrad.addColorStop(1, '#261e4d')
    g.fillStyle = rimGrad
    g.beginPath()
    g.arc(CX, CY + 18, ARENA_R + 14, 0, Math.PI * 2)
    g.fill()

    // 舞台地板主底色（亮藍紫金屬感導電地板）
    const floorGrad = g.createRadialGradient(CX, CY, 30, CX, CY, ARENA_R)
    floorGrad.addColorStop(0, '#46528f')
    floorGrad.addColorStop(0.65, '#333b6e')
    floorGrad.addColorStop(1, '#262b54')
    g.fillStyle = floorGrad
    g.beginPath()
    g.arc(CX, CY, ARENA_R, 0, Math.PI * 2)
    g.fill()

    // 舞台內部裝飾（裁切在圓內）
    g.save()
    g.beginPath()
    g.arc(CX, CY, ARENA_R, 0, Math.PI * 2)
    g.clip()

    // 交替扇區地板格紋
    const sectors = 12
    for (let i = 0; i < sectors; i++) {
      if (i % 2 === 1) continue
      const a0 = (i / sectors) * Math.PI * 2
      const a1 = ((i + 1) / sectors) * Math.PI * 2
      g.fillStyle = 'rgba(255, 255, 255, 0.045)'
      g.beginPath()
      g.moveTo(CX, CY)
      g.arc(CX, CY, ARENA_R - WARN_BAND, a0, a1)
      g.closePath()
      g.fill()
    }

    // 同心金屬軌道線
    g.strokeStyle = 'rgba(160, 210, 255, 0.16)'
    g.lineWidth = 3
    for (const rr of [115, 230, 340]) {
      g.beginPath()
      g.arc(CX, CY, rr, 0, Math.PI * 2)
      g.stroke()
    }

    // 中央霓虹徽章（重生安全區標記）
    g.fillStyle = 'rgba(76, 201, 240, 0.12)'
    g.beginPath()
    g.arc(CX, CY, 78, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = 'rgba(76, 201, 240, 0.42)'
    g.lineWidth = 4
    g.beginPath()
    g.arc(CX, CY, 78, 0, Math.PI * 2)
    g.stroke()

    // 中央小星星圖案
    g.fillStyle = 'rgba(255, 210, 63, 0.24)'
    this.drawStar(g, CX, CY, 5, 36, 16)

    // 邊緣黃黑警戒帶（提示出界會飛出去！）
    const warnOuter = ARENA_R
    const warnInner = ARENA_R - WARN_BAND
    const stripeCount = 36
    for (let i = 0; i < stripeCount; i++) {
      const a0 = (i / stripeCount) * Math.PI * 2
      const a1 = ((i + 1) / stripeCount) * Math.PI * 2
      g.fillStyle = i % 2 === 0 ? 'rgba(255, 198, 41, 0.34)' : 'rgba(20, 16, 36, 0.42)'
      g.beginPath()
      g.arc(CX, CY, warnOuter, a0, a1)
      g.arc(CX, CY, warnInner, a1, a0, true)
      g.closePath()
      g.fill()
    }

    // 警戒帶內側虛線
    g.strokeStyle = 'rgba(255, 210, 63, 0.7)'
    g.lineWidth = 4
    g.setLineDash([16, 12])
    g.beginPath()
    g.arc(CX, CY, warnInner, 0, Math.PI * 2)
    g.stroke()
    g.setLineDash([])
    g.restore()

    // 舞台外框霓虹圓環與遊樂園跑馬燈泡
    g.strokeStyle = '#ff5ca8'
    g.lineWidth = 7
    g.beginPath()
    g.arc(CX, CY, ARENA_R + 3, 0, Math.PI * 2)
    g.stroke()

    const chase = Math.floor(t * 7)
    for (let i = 0; i < BULB_COUNT; i++) {
      const a = (i / BULB_COUNT) * Math.PI * 2
      const bx = CX + Math.cos(a) * (ARENA_R + 10)
      const by = CY + Math.sin(a) * (ARENA_R + 10)
      const lit = (i + chase) % 2 === 0
      const col = BULB_COLORS[i % BULB_COLORS.length]
      g.fillStyle = lit ? col : 'rgba(40, 32, 74, 0.85)'
      g.beginPath()
      g.arc(bx, by, lit ? 7.5 : 5, 0, Math.PI * 2)
      g.fill()
      if (lit) {
        g.fillStyle = 'rgba(255, 255, 255, 0.75)'
        g.beginPath()
        g.arc(bx - 1.5, by - 1.5, 2.5, 0, Math.PI * 2)
        g.fill()
      }
    }

    // 4. 擴散衝擊波與粒子
    for (const rg of this.rings) {
      const k = rg.life / rg.maxLife
      g.globalAlpha = Math.max(0, 1 - k)
      g.strokeStyle = rg.color
      g.lineWidth = rg.lw * (1 - k * 0.5)
      g.beginPath()
      g.arc(rg.x, rg.y, draw.lerp(rg.r0, rg.r1, k), 0, Math.PI * 2)
      g.stroke()
    }
    g.globalAlpha = 1

    for (const pt of this.particles) {
      const k = pt.life / pt.maxLife
      g.globalAlpha = Math.max(0, 1 - k)
      g.fillStyle = pt.color
      if (pt.kind === 'confetti') {
        g.save()
        g.translate(pt.x, pt.y)
        g.rotate(k * 5)
        g.fillRect(-pt.r / 2, -pt.r * 0.35, pt.r, pt.r * 0.7)
        g.restore()
      } else {
        g.beginPath()
        g.arc(pt.x, pt.y, pt.r * (1 - k * 0.4), 0, Math.PI * 2)
        g.fill()
      }
    }
    g.globalAlpha = 1

    // 5. 若有玩家正在中央倒數重生，繪製中央重生進度提示
    let respawningIdx = 0
    for (const rp of this.ctx.players) {
      const car = this.logic.cars.get(rp.id)!
      if (car.state !== 'respawning') continue
      const ratio = 1 - car.respawnTimer / RESPAWN_DELAY
      const rx = CX + (respawningIdx % 2 === 0 ? -1 : 1) * (respawningIdx > 0 ? 36 : 0)
      const ry = CY
      g.strokeStyle = rp.hex
      g.lineWidth = 5
      g.beginPath()
      g.arc(rx, ry, 28, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2)
      g.stroke()
      draw.text(g, rp.emoji, rx, ry, 26, '#fff')
      respawningIdx++
    }

    // 6. 繪製場上碰碰車
    for (const rp of this.ctx.players) {
      const car = this.logic.cars.get(rp.id)!
      if (car.state !== 'active') continue
      this.drawCar(g, rp, car, t)
    }

    // 7. 漂浮加分／擊飛文字
    for (const pp of this.popups) {
      const k = (t - pp.at) / 1.45
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, pp.x, pp.y - 28 - k * 60, 36, pp.color)
      g.globalAlpha = 1
    }

    g.restore()

    // 8. 頂部計分板 HUD（避開中央 timerBar）
    const players = this.ctx.players
    const n = players.length
    const half = Math.ceil(n / 2)
    const w = Math.min(285, 600 / half)
    players.forEach((p, i) => {
      const car = this.logic.cars.get(p.id)!
      const left = i < half
      const j = left ? i : i - half
      const x = left ? 36 + j * w : 1884 - (n - half - j) * w
      const active = car.state === 'active'
      const bgCol = active ? 'rgba(18, 12, 46, 0.78)' : 'rgba(28, 16, 40, 0.52)'
      draw.roundRect(g, x, 20, w - 10, 56, 28, bgCol, active ? p.hex : 'rgba(255,255,255,0.28)', active ? 3.5 : 2)
      g.globalAlpha = active ? 1 : 0.55
      draw.avatar(g, p, x + 28, 48, 20)
      draw.text(g, p.name.slice(0, w > 210 ? 5 : 2), x + 56, 48, 22, '#fff', 'left')
      const rightText = active ? `${car.score}` : `⏳${car.respawnTimer.toFixed(1)}`
      draw.text(g, rightText, x + w - 24, 48, 25, active ? '#ffd23f' : '#ff9eb8', 'right')
      g.globalAlpha = 1
    })

    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)

    // 左下角與右下角簡明計分規則牌
    draw.roundRect(g, 36, 1004, 380, 50, 25, 'rgba(18, 12, 46, 0.72)', 'rgba(255, 210, 63, 0.55)', 2.5)
    draw.text(g, `💥 猛撞 +${HIT_SCORE} · 🚀 擊飛 +${KO_SCORE}`, 226, 1030, 24, '#ffe999')

    draw.roundRect(g, 1524, 1004, 360, 50, 25, 'rgba(18, 12, 46, 0.72)', 'rgba(255, 92, 168, 0.55)', 2.5)
    draw.text(g, '💫 出界 -20（1.5秒無敵重生）', 1704, 1030, 23, '#ffc2df')

    if (!this.started) {
      draw.roundRect(g, 510, 500, 900, 112, 32, 'rgba(16, 10, 42, 0.86)', '#ffd23f', 4)
      draw.text(g, '衝刺猛撞對手搶分・把人撞出舞台拿大獎！', 960, 556, 38, '#ffffff')
    }
  }

  private drawCar(g: CanvasRenderingContext2D, rp: RosterPlayer, car: BumperCar, t: number) {
    const dashing = car.dashTimer > 0
    const invincible = car.invincibleTimer > 0
    const ang = Math.atan2(car.dirY, car.dirX)

    g.save()
    // 無敵保護閃爍透明度
    if (invincible) {
      g.globalAlpha = 0.52 + 0.42 * Math.abs(Math.sin(t * 16))
    }

    // 車底陰影
    g.fillStyle = 'rgba(8, 6, 22, 0.42)'
    g.beginPath()
    g.ellipse(car.x, car.y + CAR_R * 0.55, CAR_R * 1.02, CAR_R * 0.54, 0, 0, Math.PI * 2)
    g.fill()

    // 衝刺發光外圈
    if (dashing) {
      g.save()
      g.strokeStyle = '#ffd23f'
      g.lineWidth = 8
      g.shadowColor = '#ffd23f'
      g.shadowBlur = 20
      g.beginPath()
      g.arc(car.x, car.y, CAR_R + 8, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }

    // 旋轉繪製車身主體
    g.save()
    g.translate(car.x, car.y)
    g.rotate(ang)

    // 車頭燈光束
    const beamGrad = g.createLinearGradient(CAR_R * 0.7, 0, CAR_R * 2.1, 0)
    beamGrad.addColorStop(0, dashing ? 'rgba(255, 220, 90, 0.55)' : 'rgba(255, 248, 200, 0.34)')
    beamGrad.addColorStop(1, 'rgba(255, 248, 200, 0)')
    g.fillStyle = beamGrad
    g.beginPath()
    g.moveTo(CAR_R * 0.7, -14)
    g.lineTo(CAR_R * 2.0, -30)
    g.lineTo(CAR_R * 2.0, 30)
    g.lineTo(CAR_R * 0.7, 14)
    g.closePath()
    g.fill()

    // 厚實橡膠防撞輪胎外圈
    g.fillStyle = '#232334'
    g.beginPath()
    g.arc(0, 0, CAR_R, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = dashing ? '#ffd23f' : '#585a78'
    g.lineWidth = 4
    g.stroke()

    // 防撞輪胎上的反光鉚釘點
    g.fillStyle = 'rgba(255,255,255,0.28)'
    for (let k = 0; k < 8; k++) {
      const ra = (k / 8) * Math.PI * 2
      g.beginPath()
      g.arc(Math.cos(ra) * (CAR_R - 5), Math.sin(ra) * (CAR_R - 5), 2.2, 0, Math.PI * 2)
      g.fill()
    }

    // 彩色車殼本體
    g.fillStyle = rp.hex
    g.beginPath()
    g.arc(0, 0, CAR_R * 0.78, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#ffffff'
    g.lineWidth = 3
    g.stroke()

    // 車頭賽車條紋與小燈
    g.fillStyle = 'rgba(255,255,255,0.45)'
    g.fillRect(CAR_R * 0.15, -5, CAR_R * 0.58, 10)
    g.fillStyle = '#fff9c4'
    g.beginPath()
    g.arc(CAR_R * 0.68, -13, 5, 0, Math.PI * 2)
    g.arc(CAR_R * 0.68, 13, 5, 0, Math.PI * 2)
    g.fill()

    // 車尾導電天線小圓球（碰碰車招牌特徵）
    g.strokeStyle = '#d8e2ff'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(-CAR_R * 0.55, 0)
    g.lineTo(-CAR_R * 0.96, 0)
    g.stroke()
    g.fillStyle = dashing ? '#ffd23f' : '#ff5ca8'
    g.beginPath()
    g.arc(-CAR_R * 0.98, 0, dashing ? 6 : 4.5, 0, Math.PI * 2)
    g.fill()

    g.restore()

    // 駕駛座與正立角色 emoji
    g.fillStyle = 'rgba(18, 14, 38, 0.55)'
    g.beginPath()
    g.arc(car.x, car.y, CAR_R * 0.52, 0, Math.PI * 2)
    g.fill()
    g.font = `${Math.round(CAR_R * 0.86)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(rp.emoji, car.x, car.y + 2)

    // 無敵護盾虛線環
    if (invincible) {
      g.strokeStyle = '#aef0ff'
      g.lineWidth = 4
      g.setLineDash([10, 8])
      g.beginPath()
      g.arc(car.x, car.y, CAR_R + 10, t * 4, t * 4 + Math.PI * 2)
      g.stroke()
      g.setLineDash([])
    } else if (car.dashCd > 0) {
      // 衝刺冷卻進度弧
      const ratio = 1 - car.dashCd / DASH_COOLDOWN
      g.strokeStyle = 'rgba(12, 10, 32, 0.5)'
      g.lineWidth = 5
      g.beginPath()
      g.arc(car.x, car.y, CAR_R + 6, 0, Math.PI * 2)
      g.stroke()

      g.strokeStyle = '#4cc9f0'
      g.lineWidth = 5
      g.beginPath()
      g.arc(car.x, car.y, CAR_R + 6, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2)
      g.stroke()
    }

    g.restore()

    // 玩家名牌與分數（維持清晰不閃爍）
    draw.roundRect(g, car.x - 54, car.y - CAR_R - 38, 108, 26, 13, 'rgba(14, 10, 36, 0.78)')
    draw.text(g, `${rp.name.slice(0, 4)} ${car.score}`, car.x, car.y - CAR_R - 24, 18, '#ffffff')
  }

  private drawStar(g: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outerR: number, innerR: number) {
    let rot = -Math.PI / 2
    const step = Math.PI / spikes
    g.beginPath()
    g.moveTo(cx, cy - outerR)
    for (let i = 0; i < spikes; i++) {
      g.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR)
      rot += step
      g.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR)
      rot += step
    }
    g.closePath()
    g.fill()
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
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
  gameId: '071-bumper-cars',
  thumbnail: '🚗',
  instructions: [
    '用搖桿駕駛碰碰車，按「衝刺」爆發加速 0.45 秒（冷卻 2.5 秒）！',
    '高速猛撞比你慢的對手得 +15 分；把對手撞出圓形舞台再賺 +40 分！',
    '被撞出舞台會扣 20 分（最低 0 分）並於 1.5 秒後在中央無敵重生，60 秒內最高分獲勝！',
  ],
  controller: { type: 'joystick', actionButton: '衝刺' },
  scoring: { unit: '分' },
  create: (ctx) => new BumperCarsGame(ctx),
})
