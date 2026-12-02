import {
  defineGame,
  draw,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import {
  CX,
  CY,
  DASH_COOLDOWN,
  IcePushLogic,
  PLAYER_R,
  SHRINK_DELAY,
  START_R,
  WARN_BAND,
  type IcePlayer,
} from './logic'

const SEND_GAP_MS = 320

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  life: number
  maxLife: number
  kind: 'spark' | 'splash' | 'chunk' | 'trail'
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

interface BgFloe {
  x: number
  y: number
  r: number
  angle: number
  phase: number
}

interface CrackLine {
  angle: number
  len: number
  bend: number
}

class IcePushGame implements MiniGame {
  private logic!: IcePushLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private endCalled = false
  private shake = 0
  private particles: Particle[] = []
  private rings: RingFx[] = []
  private popups: Popup[] = []
  private bgFloes: BgFloe[] = []
  private cracks: CrackLine[] = []
  private chunkAccum = 0
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private prevReady = new Map<string, boolean>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new IcePushLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    for (const p of this.ctx.players) this.prevReady.set(p.id, true)

    // 背景遠處裝飾浮冰（明顯位於主冰台之外且偏暗，不會混淆邊界）
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + this.ctx.random() * 0.25
      const dist = START_R + 150 + this.ctx.random() * 480
      this.bgFloes.push({
        x: CX + Math.cos(a) * dist * 1.4,
        y: CY + Math.sin(a) * dist * 0.85,
        r: 22 + this.ctx.random() * 34,
        angle: this.ctx.random() * Math.PI * 2,
        phase: this.ctx.random() * Math.PI * 2,
      })
    }

    // 冰台邊緣的固定裂縫紋路
    for (let i = 0; i < 20; i++) {
      this.cracks.push({
        angle: (i / 20) * Math.PI * 2 + (this.ctx.random() - 0.5) * 0.14,
        len: 26 + this.ctx.random() * 34,
        bend: (this.ctx.random() - 0.5) * 0.45,
      })
    }

    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: '搖桿滑行，按「衝撞」把對手撞下浮冰！',
      score: '🧊 存活中 · 衝撞就緒',
      locked: false,
    })
  }

  private sendThrottled(id: string, state: ControllerState) {
    const p = this.logic.players.get(id)
    if (!p || !p.alive) return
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
      const cur = this.logic.players.get(id)
      if (!s || !cur || !cur.alive) return
      this.lastSent.set(id, this.ctx.now())
      this.ctx.sendToPlayers(s, [id])
    }, SEND_GAP_MS - (nowMs - last))
  }

  private sendImmediate(id: string, state: ControllerState) {
    this.pending.delete(id)
    this.lastSent.set(id, this.ctx.now())
    this.ctx.sendToPlayers(state, [id])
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
        const ip = this.logic.players.get(input.playerId)!
        const rp = this.ctx.player(input.playerId)
        this.prevReady.set(input.playerId, false)
        this.ctx.audio.whoosh()
        this.rings.push({
          x: ip.x,
          y: ip.y,
          r0: PLAYER_R * 0.7,
          r1: PLAYER_R * 2.1,
          color: rp?.hex ?? '#4cc9f0',
          life: 0,
          maxLife: 0.3,
          lw: 7,
        })
        for (let k = 0; k < 10; k++) {
          const a = Math.atan2(-ip.dirY, -ip.dirX) + (this.ctx.random() - 0.5) * 1.1
          const sp = 120 + this.ctx.random() * 240
          this.particles.push({
            x: ip.x - ip.dirX * PLAYER_R * 0.6,
            y: ip.y - ip.dirY * PLAYER_R * 0.6,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 5 + this.ctx.random() * 6,
            color: '#e0f7ff',
            life: 0,
            maxLife: 0.35 + this.ctx.random() * 0.15,
            kind: 'trail',
          })
        }
        this.sendThrottled(input.playerId, {
          prompt: '💨 衝撞爆發！',
          score: `🧊 存活中 · 冷卻 ${DASH_COOLDOWN.toFixed(1)}s`,
        })
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && !this.logic.ended) {
      const res = this.logic.step(safeDt, now)

      // 衝撞拖尾粒子與冷卻就緒通知
      for (const rp of this.ctx.players) {
        const ip = this.logic.players.get(rp.id)!
        if (!ip.alive) continue
        if (ip.dashTimer > 0 && this.ctx.random() < 0.75) {
          this.particles.push({
            x: ip.x + (this.ctx.random() - 0.5) * 20,
            y: ip.y + (this.ctx.random() - 0.5) * 20,
            vx: -ip.vx * 0.15,
            vy: -ip.vy * 0.15,
            r: 12 + this.ctx.random() * 10,
            color: rp.hex,
            life: 0,
            maxLife: 0.24,
            kind: 'trail',
          })
        }
        const ready = ip.dashCd <= 0
        if (ready && !this.prevReady.get(rp.id)) {
          this.prevReady.set(rp.id, true)
          this.sendThrottled(rp.id, {
            prompt: '⚡ 衝撞就緒！瞄準對手撞下去！',
            score: ip.knockouts > 0 ? `🧊 存活中 · 💥×${ip.knockouts}` : '🧊 存活中 · 衝撞就緒',
          })
        }
      }

      // 互撞特效
      for (const h of res.hits) {
        this.ctx.audio.hit()
        this.shake = Math.min(10, Math.max(this.shake, Math.min(10, h.impact / 80)))
        this.rings.push({
          x: h.x,
          y: h.y,
          r0: 10,
          r1: h.dashed ? 95 : 65,
          color: h.dashed ? '#ffd23f' : '#ffffff',
          life: 0,
          maxLife: 0.28,
          lw: h.dashed ? 8 : 5,
        })
        const count = h.dashed ? 14 : 8
        for (let k = 0; k < count; k++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 140 + this.ctx.random() * (h.dashed ? 360 : 220)
          this.particles.push({
            x: h.x,
            y: h.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 4 + this.ctx.random() * 5,
            color: h.dashed && k % 2 === 0 ? '#ffd23f' : '#d8f6ff',
            life: 0,
            maxLife: 0.35 + this.ctx.random() * 0.2,
            kind: 'spark',
          })
        }
      }

      // 落水淘汰特效與手機通知
      for (const f of res.falls) {
        const victim = this.ctx.player(f.playerId)
        const killer = f.killerId ? this.ctx.player(f.killerId) : undefined
        this.ctx.audio.fail()
        this.shake = Math.min(12, this.shake + 5)

        this.rings.push({
          x: f.x,
          y: f.y,
          r0: 16,
          r1: 115,
          color: '#b8eeff',
          life: 0,
          maxLife: 0.7,
          lw: 6,
        })
        for (let k = 0; k < 20; k++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 90 + this.ctx.random() * 260
          this.particles.push({
            x: f.x,
            y: f.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 5 + this.ctx.random() * 8,
            color: k % 3 === 0 ? '#ffffff' : '#8be0ff',
            life: 0,
            maxLife: 0.55 + this.ctx.random() * 0.25,
            kind: 'splash',
          })
        }

        const label = killer
          ? `💥 ${killer.name} 撞落 ${victim?.name ?? ''}！`
          : `💦 ${victim?.name ?? ''} 落水淘汰！`
        this.popups.push({
          x: draw.clamp(f.x, 220, 1700),
          y: draw.clamp(f.y, 170, 960),
          text: label,
          color: killer ? '#ffd23f' : '#8be0ff',
          at: now,
        })

        // 淘汰者立刻收到鎖定通知
        this.sendImmediate(f.playerId, {
          locked: true,
          prompt: killer ? `💦 被 ${killer.name} 撞下水了！觀戰中…` : '💦 落水淘汰！觀戰中…',
          score: `⏱ 存活 ${f.survived.toFixed(1)} 秒`,
        })

        // 撞落者加分提示
        if (f.killerId) {
          const kp = this.logic.players.get(f.killerId)
          if (kp && kp.alive) {
            this.ctx.audio.beep(980, 0.14, 'triangle', 0.2)
            this.sendThrottled(f.killerId, {
              prompt: `💥 漂亮！把 ${victim?.name ?? '對手'} 撞下水！+2`,
              score: `🧊 存活中 · 💥×${kp.knockouts}`,
            })
          }
        }
      }

      // 冰台縮小時邊緣剝落小碎冰
      if (now > SHRINK_DELAY && this.logic.iceRadius > 140) {
        this.chunkAccum += safeDt
        if (this.chunkAccum >= 0.18) {
          this.chunkAccum = 0
          const a = this.ctx.random() * Math.PI * 2
          const r = this.logic.iceRadius + 4
          this.particles.push({
            x: CX + Math.cos(a) * r,
            y: CY + Math.sin(a) * r,
            vx: Math.cos(a) * (35 + this.ctx.random() * 45),
            vy: Math.sin(a) * (35 + this.ctx.random() * 45),
            r: 6 + this.ctx.random() * 8,
            color: '#c9f0ff',
            life: 0,
            maxLife: 0.9,
            kind: 'chunk',
          })
        }
      }
    }

    // 更新視覺粒子與震動
    this.shake = Math.max(0, this.shake - safeDt * 28)
    for (const pt of this.particles) {
      pt.life += safeDt
      pt.x += pt.vx * safeDt
      pt.y += pt.vy * safeDt
      pt.vx *= Math.exp(-3.5 * safeDt)
      pt.vy *= Math.exp(-3.5 * safeDt)
    }
    this.particles = this.particles.filter((pt) => pt.life < pt.maxLife)

    for (const rg of this.rings) rg.life += safeDt
    this.rings = this.rings.filter((rg) => rg.life < rg.maxLife)

    this.popups = this.popups.filter((pp) => now - pp.at < 1.4)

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
      const sx = (Math.sin(t * 73) * 0.6 + Math.cos(t * 119) * 0.4) * this.shake
      const sy = (Math.cos(t * 89) * 0.6 + Math.sin(t * 107) * 0.4) * this.shake
      g.translate(sx, sy)
    }

    // 1. 極地冰洋背景
    const bg = g.createRadialGradient(CX, CY, 120, CX, CY, 1180)
    bg.addColorStop(0, '#1775a8')
    bg.addColorStop(0.55, '#0e4c75')
    bg.addColorStop(1, '#07243d')
    g.fillStyle = bg
    g.fillRect(-20, -20, 1960, 1120)

    // 海洋動態同心水波紋
    g.strokeStyle = 'rgba(170, 235, 255, 0.1)'
    g.lineWidth = 3
    for (let i = 0; i < 4; i++) {
      const rr = this.logic.iceRadius + 40 + ((t * 36 + i * 95) % 380)
      g.beginPath()
      g.arc(CX, CY, rr, 0, Math.PI * 2)
      g.stroke()
    }

    // 遠處裝飾浮冰
    for (const fl of this.bgFloes) {
      const fy = fl.y + Math.sin(t * 1.4 + fl.phase) * 5
      g.save()
      g.translate(fl.x, fy)
      g.rotate(fl.angle + Math.sin(t * 0.5 + fl.phase) * 0.05)
      g.fillStyle = 'rgba(130, 210, 245, 0.16)'
      g.beginPath()
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2
        const rr = fl.r * (k % 2 === 0 ? 1 : 0.78)
        if (k === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
        else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
      }
      g.closePath()
      g.fill()
      g.restore()
    }

    // 2. 主圓形浮冰台
    const R = this.logic.iceRadius

    // 冰台在水中的柔和陰影
    g.fillStyle = 'rgba(3, 18, 36, 0.45)'
    g.beginPath()
    g.arc(CX, CY + 34, R + 8, 0, Math.PI * 2)
    g.fill()

    // 冰台立體厚度側面
    const sideGrad = g.createLinearGradient(CX, CY - R, CX, CY + R + 26)
    sideGrad.addColorStop(0, '#72c5ea')
    sideGrad.addColorStop(1, '#2b7ba8')
    g.fillStyle = sideGrad
    g.beginPath()
    g.arc(CX, CY + 22, R, 0, Math.PI * 2)
    g.fill()

    // 冰台頂面主漸層
    const iceGrad = g.createRadialGradient(CX - R * 0.2, CY - R * 0.2, R * 0.08, CX, CY, R)
    iceGrad.addColorStop(0, '#f5fdff')
    iceGrad.addColorStop(0.68, '#d4f2ff')
    iceGrad.addColorStop(0.92, '#a7e0fa')
    iceGrad.addColorStop(1, '#7ecbf0')
    g.fillStyle = iceGrad
    g.beginPath()
    g.arc(CX, CY, R, 0, Math.PI * 2)
    g.fill()

    // 冰面反光高光帶（裁切在圓內）
    g.save()
    g.beginPath()
    g.arc(CX, CY, R, 0, Math.PI * 2)
    g.clip()

    g.fillStyle = 'rgba(255,255,255,0.35)'
    g.beginPath()
    g.ellipse(CX - R * 0.25, CY - R * 0.28, R * 0.55, R * 0.2, -0.45, 0, Math.PI * 2)
    g.fill()

    // 冰面中心雪花微弱標記
    g.strokeStyle = 'rgba(90, 175, 220, 0.22)'
    g.lineWidth = 4
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3
      g.beginPath()
      g.moveTo(CX - Math.cos(a) * 46, CY - Math.sin(a) * 46)
      g.lineTo(CX + Math.cos(a) * 46, CY + Math.sin(a) * 46)
      g.stroke()
    }

    // 邊緣冰裂警告帶
    const warnR = Math.max(0, R - WARN_BAND)
    const shrinking = this.started && t > SHRINK_DELAY
    const pulse = shrinking ? 0.35 + 0.25 * Math.sin(t * 7) : 0.2
    if (warnR > 10) {
      g.strokeStyle = shrinking ? `rgba(255, 92, 110, ${pulse})` : 'rgba(70, 160, 210, 0.28)'
      g.lineWidth = 5
      g.setLineDash([16, 14])
      g.beginPath()
      g.arc(CX, CY, warnR, 0, Math.PI * 2)
      g.stroke()
      g.setLineDash([])
    }

    // 邊緣冰裂紋路
    g.strokeStyle = shrinking ? `rgba(255, 110, 130, ${0.42 + 0.22 * Math.sin(t * 6)})` : 'rgba(65, 155, 205, 0.4)'
    g.lineWidth = 3
    for (const cr of this.cracks) {
      const len = Math.min(cr.len, R * 0.22)
      const x0 = CX + Math.cos(cr.angle) * R
      const y0 = CY + Math.sin(cr.angle) * R
      const x1 = CX + Math.cos(cr.angle + cr.bend * 0.25) * (R - len * 0.55)
      const y1 = CY + Math.sin(cr.angle + cr.bend * 0.25) * (R - len * 0.55)
      const x2 = CX + Math.cos(cr.angle + cr.bend) * (R - len)
      const y2 = CY + Math.sin(cr.angle + cr.bend) * (R - len)
      g.beginPath()
      g.moveTo(x0, y0)
      g.lineTo(x1, y1)
      g.lineTo(x2, y2)
      g.stroke()
    }
    g.restore()

    // 冰台外緣亮邊
    g.strokeStyle = shrinking ? 'rgba(255, 210, 215, 0.9)' : 'rgba(255, 255, 255, 0.92)'
    g.lineWidth = 6
    g.beginPath()
    g.arc(CX, CY, R, 0, Math.PI * 2)
    g.stroke()

    // 3. 擴散波紋與粒子（在玩家下層先畫水花與拖尾）
    for (const rg of this.rings) {
      const k = rg.life / rg.maxLife
      g.globalAlpha = 1 - k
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
      if (pt.kind === 'chunk') {
        g.save()
        g.translate(pt.x, pt.y)
        g.rotate(k * 2.5)
        g.fillRect(-pt.r / 2, -pt.r / 2, pt.r, pt.r * 0.8)
        g.restore()
      } else {
        g.beginPath()
        g.arc(pt.x, pt.y, pt.r * (1 - k * 0.4), 0, Math.PI * 2)
        g.fill()
      }
    }
    g.globalAlpha = 1

    // 4. 存活玩家繪製
    for (const rp of this.ctx.players) {
      const ip = this.logic.players.get(rp.id)!
      if (!ip.alive) continue
      this.drawPlayer(g, rp, ip)
    }

    // 5. 漂浮事件文字
    for (const pp of this.popups) {
      const k = (t - pp.at) / 1.4
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, pp.x, pp.y - 30 - k * 55, 36, pp.color)
      g.globalAlpha = 1
    }

    g.restore()

    // 6. 頂部計分與存活 HUD（不受震動影響，避開中央 timerBar）
    const players = this.ctx.players
    const n = players.length
    const half = Math.ceil(n / 2)
    const w = Math.min(285, 600 / half)
    players.forEach((p, i) => {
      const ip = this.logic.players.get(p.id)!
      const left = i < half
      const j = left ? i : i - half
      const x = left ? 36 + j * w : 1884 - (n - half - j) * w
      const bgCol = ip.alive ? 'rgba(6, 28, 48, 0.72)' : 'rgba(10, 18, 28, 0.45)'
      const borderCol = ip.alive ? p.hex : 'rgba(255,255,255,0.22)'
      draw.roundRect(g, x, 20, w - 10, 56, 28, bgCol, borderCol, ip.alive ? 3.5 : 2)
      g.globalAlpha = ip.alive ? 1 : 0.42
      draw.avatar(g, p, x + 28, 48, 20)
      draw.text(g, p.name.slice(0, w > 210 ? 5 : 2), x + 56, 48, 22, '#fff', 'left')
      if (ip.alive) {
        const badge = ip.knockouts > 0 ? `💥${ip.knockouts}` : ip.dashCd <= 0 ? '⚡' : '🧊'
        draw.text(g, badge, x + w - 26, 48, 24, ip.knockouts > 0 ? '#ffd23f' : '#8be8ff', 'right')
      } else {
        draw.text(g, '💦', x + w - 26, 48, 24, '#8be0ff', 'right')
      }
      g.globalAlpha = 1
    })

    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)

    // 左下角即時狀態資訊
    const alive = this.logic.aliveCount()
    draw.roundRect(g, 36, 1004, 290, 50, 25, 'rgba(6, 28, 48, 0.68)', 'rgba(155, 225, 255, 0.5)', 2.5)
    draw.text(g, `🧊 存活 ${alive} / ${n} 人`, 181, 1030, 26, '#e6f9ff')

    // 右下角冰台警告提示
    if (this.started && t > SHRINK_DELAY) {
      draw.roundRect(g, 1594, 1004, 290, 50, 25, 'rgba(70, 16, 30, 0.65)', 'rgba(255, 130, 145, 0.6)', 2.5)
      draw.text(g, '⚠️ 浮冰持續縮小中！', 1739, 1030, 24, '#ffd4db')
    }

    if (!this.started) {
      draw.roundRect(g, 560, 500, 800, 110, 32, 'rgba(6, 28, 48, 0.82)', '#8be8ff', 4)
      draw.text(g, '滑行推擠・按「衝撞」把對手撞下浮冰！', 960, 556, 38, '#ffffff')
    }
  }

  private drawPlayer(g: CanvasRenderingContext2D, rp: { hex: string; emoji: string; name: string; id: string; avatar: string; color: string; character: string }, ip: IcePlayer) {
    const dashing = ip.dashTimer > 0

    // 腳下陰影
    g.fillStyle = 'rgba(15, 65, 105, 0.28)'
    g.beginPath()
    g.ellipse(ip.x, ip.y + PLAYER_R * 0.72, PLAYER_R * 0.92, PLAYER_R * 0.42, 0, 0, Math.PI * 2)
    g.fill()

    // 衝撞發光外圈
    if (dashing) {
      g.save()
      g.strokeStyle = '#ffd23f'
      g.lineWidth = 8
      g.shadowColor = '#ffd23f'
      g.shadowBlur = 18
      g.beginPath()
      g.arc(ip.x, ip.y, PLAYER_R + 8, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }

    // 方向指示小箭頭
    const ang = Math.atan2(ip.dirY, ip.dirX)
    const tipDist = PLAYER_R + (dashing ? 18 : 13)
    const tx = ip.x + Math.cos(ang) * tipDist
    const ty = ip.y + Math.sin(ang) * tipDist
    g.fillStyle = dashing ? '#ffd23f' : '#ffffff'
    g.beginPath()
    g.moveTo(tx, ty)
    g.lineTo(ip.x + Math.cos(ang + 0.32) * (PLAYER_R + 2), ip.y + Math.sin(ang + 0.32) * (PLAYER_R + 2))
    g.lineTo(ip.x + Math.cos(ang - 0.32) * (PLAYER_R + 2), ip.y + Math.sin(ang - 0.32) * (PLAYER_R + 2))
    g.closePath()
    g.fill()

    // 玩家本體頭像
    draw.avatar(g, rp, ip.x, ip.y, PLAYER_R)

    // 衝撞冷卻弧線
    if (ip.dashCd > 0) {
      const ratio = 1 - ip.dashCd / DASH_COOLDOWN
      g.strokeStyle = 'rgba(12, 40, 70, 0.45)'
      g.lineWidth = 5
      g.beginPath()
      g.arc(ip.x, ip.y, PLAYER_R + 6, 0, Math.PI * 2)
      g.stroke()

      g.strokeStyle = '#4cc9f0'
      g.lineWidth = 5
      g.beginPath()
      g.arc(ip.x, ip.y, PLAYER_R + 6, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2)
      g.stroke()
    }

    // 玩家名牌
    draw.roundRect(g, ip.x - 48, ip.y - PLAYER_R - 36, 96, 26, 13, 'rgba(6, 28, 48, 0.72)')
    draw.text(g, rp.name.slice(0, 5), ip.x, ip.y - PLAYER_R - 22, 19, '#ffffff')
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
  gameId: '059-ice-push',
  thumbnail: '🧊',
  instructions: [
    '用搖桿在光滑的浮冰上移動，冰面很滑會帶慣性！',
    '按「衝撞」鍵朝移動方向爆發衝刺，把對手狠狠撞飛（冷卻 2.5 秒）',
    '浮冰會越來越小，中心超出冰台就會落水淘汰！活到最後（並撞落對手）拿最高分',
  ],
  controller: { type: 'joystick', actionButton: '衝撞' },
  scoring: { unit: '分' },
  create: (ctx) => new IcePushGame(ctx),
})
