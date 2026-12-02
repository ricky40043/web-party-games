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
  ARENA_BOTTOM,
  ARENA_LEFT,
  ARENA_RIGHT,
  ARENA_TOP,
  ColdFrontLogic,
  FREEZE_LIMIT,
  PLAYER_R,
  type ColdPlayer,
  type Heater,
} from './logic'

const SEND_GAP_MS = 320

interface SnowFlake {
  x: number
  y: number
  r: number
  speed: number
  drift: number
  alpha: number
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  life: number
  maxLife: number
  kind: 'ember' | 'ice' | 'spark' | 'smoke'
}

interface Popup {
  x: number
  y: number
  text: string
  color: string
  at: number
}

interface TreeProp {
  x: number
  y: number
  scale: number
}

class ColdFrontGame implements MiniGame {
  private logic!: ColdFrontLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private endCalled = false
  private shake = 0
  private snow: SnowFlake[] = []
  private particles: Particle[] = []
  private popups: Popup[] = []
  private trees: TreeProp[] = []
  private emberAccum = 0
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private prevWarm = new Map<string, boolean>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ColdFrontLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )

    for (const p of this.ctx.players) this.prevWarm.set(p.id, false)

    // 背景飄雪粒子
    for (let i = 0; i < 110; i++) {
      this.snow.push({
        x: this.ctx.random() * draw.W,
        y: this.ctx.random() * draw.H,
        r: 2 + this.ctx.random() * 4.5,
        speed: 65 + this.ctx.random() * 110,
        drift: (this.ctx.random() - 0.5) * 35,
        alpha: 0.35 + this.ctx.random() * 0.5,
      })
    }

    // 場地邊緣外的裝飾雪松樹（不干擾場內視線）
    const treeCoords: [number, number, number][] = [
      [38, 220, 0.85],
      [44, 480, 1.0],
      [36, 760, 0.9],
      [48, 960, 0.8],
      [1880, 210, 0.9],
      [1874, 460, 0.95],
      [1882, 740, 1.0],
      [1870, 955, 0.85],
    ]
    for (const [x, y, scale] of treeCoords) {
      this.trees.push({ x, y, scale })
    }

    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: '用搖桿搶佔橘色營火暖圈，躲避暴風雪寒流！',
      score: '🔥 存活中 · 準備迎接寒流',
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
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && !this.logic.ended) {
      const prevHeaters = this.logic.heaters
      const res = this.logic.step(safeDt, now)

      // 階段切換音效與手機提示
      if (res.phaseChanged === 'warning') {
        this.ctx.audio.beep(660, 0.12, 'triangle', 0.2)
        this.ctx.after(0.16, () => {
          if (!this.logic.ended) this.ctx.audio.beep(880, 0.14, 'triangle', 0.22)
        })
        const aliveIds = this.ctx.players.filter((rp) => this.logic.players.get(rp.id)?.alive).map((rp) => rp.id)
        for (const id of aliveIds) {
          this.sendThrottled(id, {
            prompt: `❄️ 第 ${this.logic.wave} 波寒流警報！快衝進橘色營火暖圈！`,
            score: `🔥 存活中 · 第 ${this.logic.wave} 波`,
          })
        }
      } else if (res.phaseChanged === 'blizzard') {
        this.ctx.audio.whoosh()
        this.shake = Math.min(9, this.shake + 5)
        const aliveIds = this.ctx.players.filter((rp) => this.logic.players.get(rp.id)?.alive).map((rp) => rp.id)
        for (const id of aliveIds) {
          const p = this.logic.players.get(id)!
          this.prevWarm.set(id, p.inWarmZone)
          this.sendThrottled(id, {
            prompt: p.inWarmZone ? '🌨️ 暴風雪來襲！守住暖圈別被擠出去！' : '🥶 暴風雪來了！快衝進暖圈！',
            score: p.inWarmZone ? `🔥 暖圈中 · 第 ${this.logic.wave} 波` : `🥶 快進暖圈！`,
          })
        }
      } else if (res.phaseChanged === 'calm') {
        this.ctx.audio.beep(820, 0.14, 'sine', 0.18)
        // 熄滅舊營火冒白煙
        for (const h of prevHeaters) {
          for (let k = 0; k < 10; k++) {
            this.particles.push({
              x: h.x + (this.ctx.random() - 0.5) * 34,
              y: h.y + (this.ctx.random() - 0.5) * 20,
              vx: (this.ctx.random() - 0.5) * 40,
              vy: -50 - this.ctx.random() * 60,
              r: 10 + this.ctx.random() * 14,
              color: 'rgba(235, 245, 255, 0.75)',
              life: 0,
              maxLife: 0.65 + this.ctx.random() * 0.25,
              kind: 'smoke',
            })
          }
        }
        const aliveIds = this.ctx.players.filter((rp) => this.logic.players.get(rp.id)?.alive).map((rp) => rp.id)
        for (const id of aliveIds) {
          this.sendThrottled(id, {
            prompt: '☀️ 寒流過境！準備迎接下一波營火！',
            score: `🔥 存活中 · 已撐過 ${this.logic.wave} 波`,
          })
        }
      }

      // 暴風雪中進出暖圈即時提示
      if (this.logic.phase === 'blizzard') {
        for (const rp of this.ctx.players) {
          const p = this.logic.players.get(rp.id)!
          if (!p.alive) continue
          const prev = this.prevWarm.get(rp.id) ?? false
          if (p.inWarmZone !== prev) {
            this.prevWarm.set(rp.id, p.inWarmZone)
            this.sendThrottled(rp.id, {
              prompt: p.inWarmZone ? '🔥 回到暖圈！守住位置！' : '🥶 好冷！快回到暖圈內！',
              score: p.inWarmZone ? `🔥 暖圈安全 · 第 ${this.logic.wave} 波` : '🥶 受寒警告！',
            })
          }
        }
      }

      // 玩家互撞火花
      for (const h of res.hits) {
        this.ctx.audio.hit()
        this.shake = Math.min(7, Math.max(this.shake, Math.min(7, h.impact / 110)))
        for (let k = 0; k < 7; k++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 110 + this.ctx.random() * 190
          this.particles.push({
            x: h.x,
            y: h.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 4 + this.ctx.random() * 4,
            color: k % 2 === 0 ? '#ffffff' : '#bae6fd',
            life: 0,
            maxLife: 0.3 + this.ctx.random() * 0.15,
            kind: 'spark',
          })
        }
      }

      // 結冰淘汰特效與手機鎖定通知
      for (const f of res.freezes) {
        const victim = this.ctx.player(f.playerId)
        this.ctx.audio.fail()
        this.shake = Math.min(11, this.shake + 5)

        for (let k = 0; k < 22; k++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 90 + this.ctx.random() * 250
          this.particles.push({
            x: f.x,
            y: f.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 5 + this.ctx.random() * 7,
            color: k % 3 === 0 ? '#ffffff' : k % 3 === 1 ? '#7dd3fc' : '#38bdf8',
            life: 0,
            maxLife: 0.55 + this.ctx.random() * 0.3,
            kind: 'ice',
          })
        }

        this.popups.push({
          x: draw.clamp(f.x, 220, 1700),
          y: draw.clamp(f.y, 170, 960),
          text: `🧊 ${victim?.name ?? ''} 凍成冰塊！`,
          color: '#bae6fd',
          at: now,
        })

        this.sendImmediate(f.playerId, {
          locked: true,
          prompt: '🧊 結成冰塊淘汰！觀戰中…',
          score: `⏱ 存活 ${f.survived.toFixed(1)} 秒`,
        })
      }

      // 營火火星粒子
      if (this.logic.heaters.length > 0) {
        this.emberAccum += safeDt
        if (this.emberAccum >= 0.08) {
          this.emberAccum = 0
          for (const h of this.logic.heaters) {
            this.particles.push({
              x: h.x + (this.ctx.random() - 0.5) * 26,
              y: h.y - 6 + (this.ctx.random() - 0.5) * 14,
              vx: (this.ctx.random() - 0.5) * 35 + (this.logic.phase === 'blizzard' ? this.logic.windDir * 55 : 0),
              vy: -75 - this.ctx.random() * 70,
              r: 3 + this.ctx.random() * 3.5,
              color: this.ctx.random() < 0.5 ? '#ffb703' : '#ff6b35',
              life: 0,
              maxLife: 0.55 + this.ctx.random() * 0.3,
              kind: 'ember',
            })
          }
        }
      }
    }

    // 更新飄雪速度（隨階段變化）
    const blizzard = this.started && this.logic.phase === 'blizzard'
    const warning = this.started && this.logic.phase === 'warning'
    const windMulX = blizzard ? this.logic.windDir * 1150 : warning ? this.logic.windDir * 280 : 18
    const windMulY = blizzard ? 3.8 : warning ? 1.7 : 1.0
    for (const sf of this.snow) {
      sf.x += (sf.drift + windMulX) * safeDt
      sf.y += sf.speed * windMulY * safeDt
      if (sf.y > draw.H + 12) {
        sf.y = -12
        sf.x = this.ctx.random() * draw.W
      }
      if (sf.x > draw.W + 20) sf.x = -20
      else if (sf.x < -20) sf.x = draw.W + 20
    }

    // 更新特效粒子與震動
    this.shake = Math.max(0, this.shake - safeDt * 24)
    for (const pt of this.particles) {
      pt.life += safeDt
      pt.x += pt.vx * safeDt
      pt.y += pt.vy * safeDt
      if (pt.kind !== 'ember' && pt.kind !== 'smoke') {
        pt.vx *= Math.exp(-3.2 * safeDt)
        pt.vy *= Math.exp(-3.2 * safeDt)
      }
    }
    this.particles = this.particles.filter((pt) => pt.life < pt.maxLife)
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
    const blizzard = this.started && this.logic.phase === 'blizzard'
    const warning = this.started && this.logic.phase === 'warning'

    g.save()
    if (this.shake > 0.2) {
      const sx = (Math.sin(t * 71) * 0.6 + Math.cos(t * 113) * 0.4) * this.shake
      const sy = (Math.cos(t * 83) * 0.6 + Math.sin(t * 101) * 0.4) * this.shake
      g.translate(sx, sy)
    }

    // 1. 外圍冬日背景
    const outerBg = g.createLinearGradient(0, 0, 0, draw.H)
    if (blizzard) {
      outerBg.addColorStop(0, '#0f2744')
      outerBg.addColorStop(1, '#1a3d63')
    } else {
      outerBg.addColorStop(0, '#2c537a')
      outerBg.addColorStop(1, '#1e3c5e')
    }
    g.fillStyle = outerBg
    g.fillRect(-20, -20, draw.W + 40, draw.H + 40)

    // 2. 雪原主場地矩形
    const arenaW = ARENA_RIGHT - ARENA_LEFT
    const arenaH = ARENA_BOTTOM - ARENA_TOP

    // 場地陰影
    draw.roundRect(g, ARENA_LEFT - 6, ARENA_TOP - 6, arenaW + 12, arenaH + 12, 34, 'rgba(6, 20, 42, 0.35)')

    // 雪地漸層底色
    const snowGrad = g.createRadialGradient(960, 560, 120, 960, 560, 1050)
    if (blizzard) {
      snowGrad.addColorStop(0, '#cbe9fa')
      snowGrad.addColorStop(0.65, '#9ed0ef')
      snowGrad.addColorStop(1, '#7ab8e0')
    } else {
      snowGrad.addColorStop(0, '#f5fbff')
      snowGrad.addColorStop(0.7, '#dfeffc')
      snowGrad.addColorStop(1, '#c3dff5')
    }
    draw.roundRect(g, ARENA_LEFT, ARENA_TOP, arenaW, arenaH, 28, undefined)
    g.save()
    g.beginPath()
    g.roundRect(ARENA_LEFT, ARENA_TOP, arenaW, arenaH, 28)
    g.fillStyle = snowGrad
    g.fill()
    g.clip()

    // 雪原柔和雪坡起伏紋理
    g.fillStyle = blizzard ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.45)'
    g.beginPath()
    g.ellipse(460, 340, 310, 110, -0.15, 0, Math.PI * 2)
    g.ellipse(1440, 820, 360, 130, 0.12, 0, Math.PI * 2)
    g.ellipse(1350, 290, 240, 80, 0.2, 0, Math.PI * 2)
    g.fill()

    // 3. 暖爐／營火安全圈（繪製在雪原內）
    for (const h of this.logic.heaters) {
      this.drawHeater(g, h, t, warning, blizzard)
    }

    // 4. 暴風雪冷色濾鏡（保留暖爐區域亮感）
    if (blizzard) {
      g.fillStyle = 'rgba(24, 92, 158, 0.22)'
      g.fillRect(ARENA_LEFT, ARENA_TOP, arenaW, arenaH)
      // 在暖圈上補一層柔和暖光提亮，突顯冷暖對比
      for (const h of this.logic.heaters) {
        const warmGlow = g.createRadialGradient(h.x, h.y, 12, h.x, h.y, h.radius * 1.05)
        warmGlow.addColorStop(0, 'rgba(255, 195, 70, 0.34)')
        warmGlow.addColorStop(0.75, 'rgba(255, 130, 45, 0.16)')
        warmGlow.addColorStop(1, 'rgba(255, 120, 40, 0)')
        g.fillStyle = warmGlow
        g.beginPath()
        g.arc(h.x, h.y, h.radius * 1.05, 0, Math.PI * 2)
        g.fill()
      }
    }

    // 5. 已結成冰塊淘汰的玩家（畫在活人下層）
    for (const rp of this.ctx.players) {
      const cp = this.logic.players.get(rp.id)!
      if (!cp.alive && cp.frozen) {
        this.drawFrozenPlayer(g, rp, cp)
      }
    }

    // 6. 存活玩家
    for (const rp of this.ctx.players) {
      const cp = this.logic.players.get(rp.id)!
      if (cp.alive) {
        this.drawAlivePlayer(g, rp, cp, t, blizzard)
      }
    }

    // 7. 特效粒子（火星、煙霧、碰撞火花、碎冰）
    for (const pt of this.particles) {
      const k = pt.life / pt.maxLife
      g.globalAlpha = Math.max(0, 1 - k)
      g.fillStyle = pt.color
      if (pt.kind === 'ice') {
        g.save()
        g.translate(pt.x, pt.y)
        g.rotate(k * 4)
        g.fillRect(-pt.r / 2, -pt.r / 2, pt.r, pt.r * 0.85)
        g.restore()
      } else {
        g.beginPath()
        g.arc(pt.x, pt.y, pt.r * (pt.kind === 'smoke' ? 1 + k * 0.8 : 1 - k * 0.4), 0, Math.PI * 2)
        g.fill()
      }
    }
    g.globalAlpha = 1

    g.restore()

    // 場地邊框
    draw.roundRect(
      g,
      ARENA_LEFT,
      ARENA_TOP,
      arenaW,
      arenaH,
      28,
      undefined,
      blizzard ? 'rgba(147, 224, 255, 0.92)' : 'rgba(255, 255, 255, 0.85)',
      5,
    )

    // 場地兩側裝飾雪松樹
    for (const tr of this.trees) {
      this.drawSnowTree(g, tr.x, tr.y, tr.scale)
    }

    // 8. 飄雪與暴風雪斜向風切線
    if (blizzard) {
      g.strokeStyle = 'rgba(225, 246, 255, 0.42)'
      g.lineWidth = 3
      for (let i = 0; i < 24; i++) {
        const seed = (i * 197 + t * 1400) % 2300
        const sx = this.logic.windDir > 0 ? seed - 200 : draw.W + 200 - seed
        const sy = ((i * 113 + t * 320) % (draw.H + 100)) - 50
        g.beginPath()
        g.moveTo(sx, sy)
        g.lineTo(sx + this.logic.windDir * 135, sy + 34)
        g.stroke()
      }
    }

    for (const sf of this.snow) {
      g.globalAlpha = blizzard ? Math.min(0.95, sf.alpha + 0.35) : sf.alpha
      g.fillStyle = '#ffffff'
      if (blizzard) {
        g.beginPath()
        g.ellipse(sf.x, sf.y, sf.r * 2.6, sf.r * 0.7, this.logic.windDir * 0.22, 0, Math.PI * 2)
        g.fill()
      } else {
        g.beginPath()
        g.arc(sf.x, sf.y, sf.r, 0, Math.PI * 2)
        g.fill()
      }
    }
    g.globalAlpha = 1

    // 暴風雪螢幕四邊冰霜暈影
    if (blizzard) {
      const frost = g.createRadialGradient(960, 540, 520, 960, 540, 1120)
      frost.addColorStop(0, 'rgba(120, 210, 255, 0)')
      frost.addColorStop(1, 'rgba(56, 168, 240, 0.42)')
      g.fillStyle = frost
      g.fillRect(0, 0, draw.W, draw.H)
    }

    // 9. 漂浮事件文字
    for (const pp of this.popups) {
      const k = (t - pp.at) / 1.45
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, pp.x, pp.y - 32 - k * 52, 34, pp.color)
      g.globalAlpha = 1
    }

    g.restore()

    // 10. 頂部 HUD（不受震動影響，左右避開中央 timerBar）
    this.drawHud(g, t, warning, blizzard)
  }

  private drawHeater(g: CanvasRenderingContext2D, h: Heater, t: number, warning: boolean, blizzard: boolean) {
    const urgent = warning && this.logic.phaseTimer < 0.9
    const pulse = urgent ? 1 + Math.sin(t * 18) * 0.03 : 1 + Math.sin(t * 5 + h.id) * 0.012
    const r = h.radius * pulse

    // 外圍暖橘色安全圈漸層
    const glow = g.createRadialGradient(h.x, h.y, 16, h.x, h.y, r)
    glow.addColorStop(0, 'rgba(255, 224, 115, 0.68)')
    glow.addColorStop(0.5, 'rgba(255, 148, 56, 0.38)')
    glow.addColorStop(0.86, 'rgba(255, 102, 42, 0.24)')
    glow.addColorStop(1, 'rgba(255, 90, 35, 0.08)')
    g.fillStyle = glow
    g.beginPath()
    g.arc(h.x, h.y, r, 0, Math.PI * 2)
    g.fill()

    // 安全圈精確半徑實線框（以邏輯半徑 h.radius 繪製，確保視覺與判定完全一致）
    g.strokeStyle = blizzard
      ? 'rgba(255, 184, 77, 0.95)'
      : urgent
        ? 'rgba(255, 96, 48, 0.95)'
        : 'rgba(255, 128, 48, 0.85)'
    g.lineWidth = blizzard ? 6 : 5
    g.beginPath()
    g.arc(h.x, h.y, h.radius, 0, Math.PI * 2)
    g.stroke()

    // 旋轉暖光虛線內環
    g.save()
    g.translate(h.x, h.y)
    g.rotate(t * 0.7)
    g.strokeStyle = 'rgba(255, 240, 180, 0.75)'
    g.lineWidth = 3
    g.setLineDash([14, 14])
    g.beginPath()
    g.arc(0, 0, Math.max(20, h.radius - 8), 0, Math.PI * 2)
    g.stroke()
    g.setLineDash([])
    g.restore()

    // 石頭圍爐
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      const sx = h.x + Math.cos(a) * 26
      const sy = h.y + Math.sin(a) * 21
      g.fillStyle = k % 2 === 0 ? '#64748b' : '#475569'
      g.beginPath()
      g.ellipse(sx, sy, 9, 7, a, 0, Math.PI * 2)
      g.fill()
    }

    // 交叉木柴
    g.strokeStyle = '#7c3f1d'
    g.lineWidth = 9
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(h.x - 19, h.y - 8)
    g.lineTo(h.x + 19, h.y + 10)
    g.moveTo(h.x + 19, h.y - 8)
    g.lineTo(h.x - 19, h.y + 10)
    g.stroke()

    // 動態搖曳火焰（外焰、中焰、內焰）
    const sway = Math.sin(t * 14 + h.id * 2) * 4 + (blizzard ? this.logic.windDir * 5 : 0)
    const fh = 32 + Math.sin(t * 19 + h.id) * 5

    // 外焰（橘紅）
    g.fillStyle = '#ff5a1f'
    g.beginPath()
    g.moveTo(h.x - 18, h.y + 4)
    g.quadraticCurveTo(h.x - 16, h.y - fh * 0.65, h.x + sway, h.y - fh)
    g.quadraticCurveTo(h.x + 16, h.y - fh * 0.65, h.x + 18, h.y + 4)
    g.closePath()
    g.fill()

    // 中焰（金黃）
    g.fillStyle = '#ffb703'
    g.beginPath()
    g.moveTo(h.x - 11, h.y + 3)
    g.quadraticCurveTo(h.x - 10, h.y - fh * 0.45, h.x + sway * 0.65, h.y - fh * 0.72)
    g.quadraticCurveTo(h.x + 10, h.y - fh * 0.45, h.x + 11, h.y + 3)
    g.closePath()
    g.fill()

    // 內焰（亮白）
    g.fillStyle = '#fff5cc'
    g.beginPath()
    g.arc(h.x, h.y - 5, 7, 0, Math.PI * 2)
    g.fill()
  }

  private drawAlivePlayer(
    g: CanvasRenderingContext2D,
    rp: RosterPlayer,
    cp: ColdPlayer,
    t: number,
    blizzard: boolean,
  ) {
    const chilling = blizzard && !cp.inWarmZone
    const chillRatio = draw.clamp(cp.chillTime / FREEZE_LIMIT, 0, 1)
    const shiverX = chilling ? Math.sin(t * 68 + cp.x) * (3 + chillRatio * 5) : 0
    const px = cp.x + shiverX
    const py = cp.y

    // 腳下陰影
    g.fillStyle = 'rgba(15, 45, 80, 0.24)'
    g.beginPath()
    g.ellipse(px, py + PLAYER_R * 0.74, PLAYER_R * 0.9, PLAYER_R * 0.4, 0, 0, Math.PI * 2)
    g.fill()

    // 暖圈保護微光
    if (cp.inWarmZone && this.logic.heaters.length > 0) {
      g.strokeStyle = 'rgba(255, 196, 70, 0.85)'
      g.lineWidth = 5
      g.beginPath()
      g.arc(px, py, PLAYER_R + 6, 0, Math.PI * 2)
      g.stroke()
    }

    // 方向小箭頭
    const ang = Math.atan2(cp.dirY, cp.dirX)
    const tipDist = PLAYER_R + 12
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.moveTo(px + Math.cos(ang) * tipDist, py + Math.sin(ang) * tipDist)
    g.lineTo(px + Math.cos(ang + 0.34) * (PLAYER_R + 2), py + Math.sin(ang + 0.34) * (PLAYER_R + 2))
    g.lineTo(px + Math.cos(ang - 0.34) * (PLAYER_R + 2), py + Math.sin(ang - 0.34) * (PLAYER_R + 2))
    g.closePath()
    g.fill()

    // 玩家本體頭像
    draw.avatar(g, rp, px, py, PLAYER_R)

    // 受寒結冰進度弧線與 🥶 警告
    if (chilling && chillRatio > 0.02) {
      g.fillStyle = `rgba(125, 211, 252, ${0.22 + chillRatio * 0.4})`
      g.beginPath()
      g.arc(px, py, PLAYER_R, 0, Math.PI * 2)
      g.fill()

      g.strokeStyle = 'rgba(10, 35, 65, 0.5)'
      g.lineWidth = 7
      g.beginPath()
      g.arc(px, py, PLAYER_R + 8, 0, Math.PI * 2)
      g.stroke()

      g.strokeStyle = chillRatio > 0.65 ? '#38bdf8' : '#bae6fd'
      g.lineWidth = 7
      g.beginPath()
      g.arc(px, py, PLAYER_R + 8, -Math.PI / 2, -Math.PI / 2 + chillRatio * Math.PI * 2)
      g.stroke()

      draw.text(g, '🥶', px, py - PLAYER_R - 54, 30, '#ffffff')
    }

    // 玩家名牌
    draw.roundRect(g, px - 46, py - PLAYER_R - 34, 92, 24, 12, 'rgba(10, 30, 58, 0.76)')
    draw.text(g, rp.name.slice(0, 5), px, py - PLAYER_R - 21, 18, '#ffffff')
  }

  private drawFrozenPlayer(g: CanvasRenderingContext2D, rp: RosterPlayer, cp: ColdPlayer) {
    const s = PLAYER_R * 1.15
    g.save()
    g.globalAlpha = 0.72

    // 冰塊陰影
    g.fillStyle = 'rgba(15, 45, 80, 0.22)'
    g.beginPath()
    g.ellipse(cp.x, cp.y + s * 0.78, s * 0.95, s * 0.36, 0, 0, Math.PI * 2)
    g.fill()

    // 冰塊內封住的玩家頭像
    g.globalAlpha = 0.58
    draw.avatar(g, rp, cp.x, cp.y, PLAYER_R * 0.76)

    // 半透明立體方冰塊外殼
    g.globalAlpha = 0.78
    const iceGrad = g.createLinearGradient(cp.x - s, cp.y - s, cp.x + s, cp.y + s)
    iceGrad.addColorStop(0, 'rgba(224, 247, 255, 0.72)')
    iceGrad.addColorStop(0.5, 'rgba(125, 211, 252, 0.55)')
    iceGrad.addColorStop(1, 'rgba(56, 189, 248, 0.68)')
    draw.roundRect(g, cp.x - s, cp.y - s, s * 2, s * 2, 16, undefined, '#e0f7ff', 4)
    g.fillStyle = iceGrad
    g.fill()

    // 冰塊反光斜條紋
    g.strokeStyle = 'rgba(255, 255, 255, 0.7)'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(cp.x - s + 12, cp.y - s + 24)
    g.lineTo(cp.x - s + 28, cp.y - s + 8)
    g.moveTo(cp.x - s + 14, cp.y - s + 44)
    g.lineTo(cp.x - s + 44, cp.y - s + 14)
    g.stroke()

    draw.text(g, '🧊', cp.x + s - 12, cp.y - s + 12, 24, '#ffffff')
    g.restore()
  }

  private drawSnowTree(g: CanvasRenderingContext2D, x: number, y: number, scale: number) {
    g.save()
    g.translate(x, y)
    g.scale(scale, scale)
    // 樹幹
    g.fillStyle = '#5c3a21'
    g.fillRect(-6, 16, 12, 18)
    // 兩層雪松
    g.fillStyle = '#1e5c4a'
    g.beginPath()
    g.moveTo(0, -34)
    g.lineTo(-24, 18)
    g.lineTo(24, 18)
    g.closePath()
    g.fill()
    g.fillStyle = '#26735d'
    g.beginPath()
    g.moveTo(0, -48)
    g.lineTo(-19, -4)
    g.lineTo(19, -4)
    g.closePath()
    g.fill()
    // 樹頂積雪
    g.fillStyle = '#f0f9ff'
    g.beginPath()
    g.moveTo(0, -48)
    g.lineTo(-11, -24)
    g.lineTo(11, -24)
    g.closePath()
    g.fill()
    g.restore()
  }

  private drawHud(g: CanvasRenderingContext2D, t: number, warning: boolean, blizzard: boolean) {
    const players = this.ctx.players
    const n = players.length
    const half = Math.ceil(n / 2)
    const w = Math.min(285, 600 / half)

    players.forEach((p, i) => {
      const cp = this.logic.players.get(p.id)!
      const left = i < half
      const j = left ? i : i - half
      const x = left ? 36 + j * w : 1884 - (n - half - j) * w
      const bgCol = cp.alive ? 'rgba(10, 30, 56, 0.76)' : 'rgba(12, 22, 36, 0.45)'
      const borderCol = cp.alive ? p.hex : 'rgba(255,255,255,0.2)'
      draw.roundRect(g, x, 18, w - 10, 54, 27, bgCol, borderCol, cp.alive ? 3.5 : 2)
      g.globalAlpha = cp.alive ? 1 : 0.42
      draw.avatar(g, p, x + 27, 45, 19)
      draw.text(g, p.name.slice(0, w > 210 ? 5 : 2), x + 54, 45, 21, '#fff', 'left')
      if (cp.alive) {
        const badge = blizzard ? (cp.inWarmZone ? '🔥' : '🥶') : cp.inWarmZone ? '🔥' : '❄️'
        draw.text(g, badge, x + w - 26, 45, 24, cp.inWarmZone ? '#ffd166' : '#bae6fd', 'right')
      } else {
        draw.text(g, '🧊', x + w - 26, 45, 24, '#7dd3fc', 'right')
      }
      g.globalAlpha = 1
    })

    // 頂部中央倒數條
    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)

    // 寒流波次與風向警報條（緊接在 timerBar 下方）
    if (this.started) {
      const windLabel = this.logic.windDir > 0 ? '🌬️ 吹雪 ➔' : '⬅️ 吹雪 🌬️'
      if (warning) {
        const flash = this.logic.phaseTimer < 0.9 && Math.floor(t * 10) % 2 === 0
        draw.roundRect(
          g,
          640,
          78,
          640,
          48,
          24,
          flash ? 'rgba(195, 52, 28, 0.92)' : 'rgba(145, 42, 22, 0.85)',
          '#ffb703',
          3,
        )
        draw.text(
          g,
          `❄️ 寒流警報！ ${Math.max(0, this.logic.phaseTimer).toFixed(1)}s  ｜  ${windLabel}`,
          960,
          103,
          25,
          '#fff7ed',
        )
      } else if (blizzard) {
        draw.roundRect(g, 640, 78, 640, 48, 24, 'rgba(14, 74, 128, 0.9)', '#7dd3fc', 3)
        draw.text(
          g,
          `🌨️ 暴風雪來襲！ ${Math.max(0, this.logic.phaseTimer).toFixed(1)}s  ｜  ${windLabel}`,
          960,
          103,
          25,
          '#e0f2fe',
        )
      } else {
        draw.roundRect(g, 710, 78, 500, 46, 23, 'rgba(12, 36, 66, 0.78)', 'rgba(186, 230, 253, 0.5)', 2.5)
        draw.text(
          g,
          this.logic.wave === 0 ? '⛺ 寒流即將來襲，準備搶營火！' : `☀️ 第 ${this.logic.wave} 波過境！下波營火點亮中…`,
          960,
          102,
          23,
          '#e0f2fe',
        )
      }
    }

    // 左下角即時存活資訊
    const alive = this.logic.aliveCount()
    draw.roundRect(g, 36, 1020, 360, 46, 23, 'rgba(10, 30, 56, 0.75)', 'rgba(186, 230, 253, 0.45)', 2.5)
    draw.text(
      g,
      `🔥 存活 ${alive} / ${n} 人  ｜  第 ${Math.max(1, this.logic.wave)} 波`,
      216,
      1044,
      23,
      '#e0f2fe',
    )

    // 右下角暖爐數量提示
    if (this.started && this.logic.heaters.length > 0) {
      draw.roundRect(g, 1614, 1020, 270, 46, 23, 'rgba(120, 45, 16, 0.78)', 'rgba(255, 183, 3, 0.65)', 2.5)
      draw.text(g, `🔥 場上營火：${this.logic.heaters.length} 座`, 1749, 1044, 23, '#ffedd5')
    }

    if (!this.started) {
      draw.roundRect(g, 530, 495, 860, 114, 32, 'rgba(10, 30, 56, 0.86)', '#7dd3fc', 4)
      draw.text(g, '❄️ 寒流來襲前搶佔橘色營火暖圈，別被凍成冰塊！', 960, 553, 34, '#ffffff')
    }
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
  gameId: '082-cold-front',
  thumbnail: '❄️',
  instructions: [
    '用搖桿在雪原上移動，還能互相碰撞推擠搶佔暖爐！',
    '每波「寒流警報」會點亮溫暖營火，請在倒數結束前衝進橘色暖圈',
    '暴風雪期間待在暖圈外超過 0.35 秒就會結成冰塊淘汰！活到最後拿高分',
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new ColdFrontGame(ctx),
})
