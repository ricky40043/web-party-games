import { defineGame, draw, type Canvas2D, type ControllerState, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ARENA, PLAYER_R, RockDodgeLogic, SURVIVOR_BONUS, type Rock } from './logic'

interface Debris {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  rot: number
  vrot: number
  color: string
  bornAt: number
  life: number
}

interface Crater {
  x: number
  y: number
  r: number
  bornAt: number
  life: number
  giant: boolean
}

interface Popup {
  x: number
  y: number
  text: string
  color: string
  bornAt: number
}

interface Pebble {
  x: number
  y: number
  rx: number
  ry: number
  rot: number
  color: string
}

const FALL_WINDOW = 0.36 // 落地前 0.36 秒從天空俯衝出現

class RockDodge implements MiniGame {
  private logic!: RockDodgeLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private endedSent = false
  private debris: Debris[] = []
  private craters: Crater[] = []
  private popups: Popup[] = []
  private pebbles: Pebble[] = []
  private shakeMag = 0
  private shakeUntil = 0
  private lastHudSent = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RockDodgeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    // 生成峽谷地板小石紋裝飾（純視覺）
    this.pebbles = []
    for (let i = 0; i < 42; i++) {
      this.pebbles.push({
        x: ARENA.left + 30 + this.ctx.random() * (ARENA.right - ARENA.left - 60),
        y: ARENA.top + 30 + this.ctx.random() * (ARENA.bottom - ARENA.top - 60),
        rx: 6 + this.ctx.random() * 14,
        ry: 4 + this.ctx.random() * 8,
        rot: this.ctx.random() * Math.PI,
        color: this.ctx.random() < 0.5 ? 'rgba(164,116,66,0.22)' : 'rgba(255,244,214,0.32)',
      })
    }
    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: '推搖桿閃開紅圈與黑影！活到最後就贏！',
      score: '存活中 · 0.0 秒',
      locked: false,
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  private spawnImpactFx(rock: Rock, now: number) {
    const isGiant = rock.size === 'giant'
    const isLarge = rock.size === 'large'
    this.craters.push({
      x: rock.x,
      y: rock.y,
      r: rock.r,
      bornAt: now,
      life: isGiant ? 3.2 : 2.2,
      giant: isGiant,
    })

    const count = isGiant ? 28 : isLarge ? 18 : 12
    const colors = ['#6b584b', '#877060', '#544339', '#a68c76', '#d8b48a']
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (this.ctx.random() - 0.5) * 0.45
      const speed = (isGiant ? 220 : 140) + this.ctx.random() * (isGiant ? 420 : 280)
      this.debris.push({
        x: rock.x + Math.cos(ang) * rock.r * 0.25,
        y: rock.y + Math.sin(ang) * rock.r * 0.25,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 60,
        r: (isGiant ? 9 : 6) + this.ctx.random() * (isGiant ? 12 : 8),
        rot: this.ctx.random() * Math.PI * 2,
        vrot: (this.ctx.random() - 0.5) * 14,
        color: colors[Math.floor(this.ctx.random() * colors.length)],
        bornAt: now,
        life: 0.45 + this.ctx.random() * 0.35,
      })
    }

    const mag = isGiant ? 16 : isLarge ? 8 : 4
    if (mag >= this.shakeMag || now > this.shakeUntil) {
      this.shakeMag = mag
      this.shakeUntil = now + (isGiant ? 0.32 : 0.16)
    }

    if (isGiant) {
      this.ctx.audio.beep(85, 0.24, 'sawtooth', 0.24)
      this.ctx.audio.beep(55, 0.3, 'triangle', 0.28)
    } else if (isLarge) {
      this.ctx.audio.beep(115, 0.14, 'triangle', 0.18)
    } else {
      this.ctx.audio.beep(150, 0.09, 'triangle', 0.13)
    }
  }

  private stateForPlayer(id: string): ControllerState {
    const p = this.logic.players.get(id)
    if (!p) return { locked: true }
    const sec = this.logic.survivedSec(id).toFixed(1)
    if (p.alive) {
      return {
        prompt: '推搖桿閃開紅圈與黑影！',
        score: `存活中 · ${sec} 秒`,
        locked: false,
      }
    }
    return {
      prompt: '💥 被落石砸中淘汰！',
      score: `存活 ${sec} 秒`,
      locked: true,
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started) {
      const res = this.logic.step(dt, now)

      for (const rock of res.spawned) {
        if (rock.size === 'giant') {
          this.ctx.audio.whoosh()
        }
      }

      for (const imp of res.impacts) {
        this.spawnImpactFx(imp.rock, now)
        for (const id of imp.eliminated) {
          const pl = this.ctx.player(id)
          const st = this.logic.players.get(id)!
          this.popups.push({
            x: st.x,
            y: st.y - 20,
            text: `💥 ${pl?.name ?? ''} 淘汰！`,
            color: '#ff3b30',
            bornAt: now,
          })
          this.ctx.audio.hit()
          this.ctx.audio.fail()
          // 淘汰為關鍵狀態，立刻通知該玩家手機
          this.ctx.sendToPlayers(this.stateForPlayer(id), [id])
        }
      }

      // 存活玩家手機每秒更新一次存活秒數（≥300ms 節流）
      if (!res.ended && now - this.lastHudSent >= 1) {
        this.lastHudSent = now
        const aliveIds = this.logic.alivePlayers().map((p) => p.id)
        if (aliveIds.length > 0) {
          this.ctx.sendToPlayers({ score: `存活中 · ${now.toFixed(1)} 秒` }, aliveIds)
        }
      }

      // 更新碎石粒子
      const stepDt = Math.min(Math.max(dt, 0), 0.1)
      for (const d of this.debris) {
        d.x += d.vx * stepDt
        d.y += d.vy * stepDt
        d.vy += 420 * stepDt
        d.vx *= Math.exp(-3.2 * stepDt)
        d.rot += d.vrot * stepDt
      }
      this.debris = this.debris.filter((d) => now - d.bornAt < d.life)
      this.craters = this.craters.filter((c) => now - c.bornAt < c.life)
      this.popups = this.popups.filter((p) => now - p.bornAt < 1.2)

      if ((res.ended || this.logic.isOver(now)) && !this.endedSent) {
        this.endedSent = true
        this.ctx.audio.success()
        const alive = this.logic.alivePlayers()
        const msg = alive.length === 1 ? `🏆 ${this.ctx.player(alive[0].id)?.name ?? ''} 最後生還！` : '⏱️ 時間到！'
        this.ctx.sendToPlayers({ prompt: msg, locked: true })
        this.ctx.end()
      }
    }
    this.render()
  }

  private drawPolygonRock(g: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number, rot: number, isGiant: boolean) {
    const sides = 8
    g.save()
    g.translate(x, y)
    g.rotate(rot)

    // 主體不規則多邊形
    g.beginPath()
    const pts: { x: number; y: number }[] = []
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2
      const jitter = 0.84 + 0.24 * Math.sin(seed * 31.7 + i * 2.3)
      const px = Math.cos(a) * r * jitter
      const py = Math.sin(a) * r * jitter
      pts.push({ x: px, y: py })
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.closePath()
    const grad = g.createRadialGradient(-r * 0.28, -r * 0.3, r * 0.1, 0, 0, r * 1.1)
    if (isGiant) {
      grad.addColorStop(0, '#9c7c68')
      grad.addColorStop(0.55, '#664e41')
      grad.addColorStop(1, '#3b2b23')
    } else {
      grad.addColorStop(0, '#a69382')
      grad.addColorStop(0.55, '#706053')
      grad.addColorStop(1, '#443931')
    }
    g.fillStyle = grad
    g.fill()
    g.lineWidth = isGiant ? 5 : 3.5
    g.strokeStyle = '#2d221c'
    g.stroke()

    // 立體切面高光
    g.beginPath()
    g.moveTo(pts[0].x * 0.55, pts[0].y * 0.55)
    g.lineTo(pts[2].x * 0.45, pts[2].y * 0.45)
    g.lineTo(pts[4].x * 0.35, pts[4].y * 0.35)
    g.lineTo(pts[6].x * 0.5, pts[6].y * 0.5)
    g.closePath()
    g.fillStyle = 'rgba(255,240,220,0.16)'
    g.fill()

    // 岩縫裂紋
    g.beginPath()
    g.moveTo(-r * 0.25, -r * 0.15)
    g.lineTo(r * 0.05, r * 0.05)
    g.lineTo(r * 0.3, -r * 0.1)
    g.moveTo(r * 0.05, r * 0.05)
    g.lineTo(-r * 0.08, r * 0.32)
    g.strokeStyle = 'rgba(30,20,15,0.45)'
    g.lineWidth = isGiant ? 4 : 2.5
    g.lineCap = 'round'
    g.stroke()

    g.restore()
  }

  private drawCanyonBg(g: CanvasRenderingContext2D) {
    // 峽谷外圍峭壁底色
    draw.clear(g, '#c9683d', '#8c3d22')

    // 峭壁層次紋理
    g.fillStyle = 'rgba(72,26,12,0.22)'
    g.fillRect(0, 0, 1920, ARENA.top - 10)
    g.fillRect(0, ARENA.bottom + 10, 1920, 1080 - ARENA.bottom)

    // 峽谷場地外陰影與立體岩壁框
    draw.roundRect(g, ARENA.left - 18, ARENA.top - 18, ARENA.right - ARENA.left + 36, ARENA.bottom - ARENA.top + 36, 36, '#6e311a', '#4d2010', 6)

    // 明亮的峽谷沙土地板（高對比度，紅圈、黑影、彩色玩家皆一目了然）
    const floorGrad = g.createLinearGradient(0, ARENA.top, 0, ARENA.bottom)
    floorGrad.addColorStop(0, '#f5dca8')
    floorGrad.addColorStop(0.5, '#ecc787')
    floorGrad.addColorStop(1, '#dfb06d')
    g.save()
    g.beginPath()
    g.roundRect(ARENA.left, ARENA.top, ARENA.right - ARENA.left, ARENA.bottom - ARENA.top, 26)
    g.fillStyle = floorGrad
    g.fill()
    g.clip()

    // 淡淡的沙地等高線紋理
    g.strokeStyle = 'rgba(180,122,62,0.16)'
    g.lineWidth = 4
    for (let i = 0; i < 4; i++) {
      g.beginPath()
      g.ellipse(960 + (i % 2 ? -240 : 220), 570 + (i < 2 ? -140 : 160), 420 + i * 110, 180 + i * 55, 0.15 * (i - 1.5), 0, Math.PI * 2)
      g.stroke()
    }

    // 小石子裝飾
    for (const pb of this.pebbles) {
      g.save()
      g.translate(pb.x, pb.y)
      g.rotate(pb.rot)
      g.fillStyle = pb.color
      g.beginPath()
      g.ellipse(0, 0, pb.rx, pb.ry, 0, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
    g.restore()

    // 場地內邊框高光
    draw.roundRect(g, ARENA.left, ARENA.top, ARENA.right - ARENA.left, ARENA.bottom - ARENA.top, 26, undefined, '#fff0cc', 4)

    // 邊緣小仙人掌裝飾（在場地外圍，不干擾場內辨識）
    g.font = '34px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const cacti: [number, number][] = [
      [44, 240],
      [44, 580],
      [44, 900],
      [1876, 260],
      [1876, 620],
      [1876, 920],
    ]
    for (const [cx, cy] of cacti) g.fillText('🌵', cx, cy)
  }

  private render() {
    const { g } = this.c
    const now = this.now

    g.save()
    // 落地鏡頭微震
    if (now < this.shakeUntil && this.shakeMag > 0) {
      const k = (this.shakeUntil - now) / 0.32
      const amp = this.shakeMag * Math.min(1, k)
      g.translate((Math.sin(now * 95) * 0.7 + Math.cos(now * 143) * 0.3) * amp, Math.cos(now * 115) * amp)
    }

    this.drawCanyonBg(g)

    // 1. 地面撞擊坑（漸淡）
    for (const c of this.craters) {
      const age = (now - c.bornAt) / c.life
      const alpha = Math.max(0, 1 - age)
      g.save()
      g.globalAlpha = alpha * 0.65
      // 衝擊波擴散環（前 0.35 秒）
      if (now - c.bornAt < 0.35) {
        const w = (now - c.bornAt) / 0.35
        g.beginPath()
        g.arc(c.x, c.y, c.r * (0.7 + w * 0.75), 0, Math.PI * 2)
        g.strokeStyle = c.giant ? '#ff6b35' : '#fff2cc'
        g.lineWidth = (c.giant ? 12 : 7) * (1 - w)
        g.stroke()
      }
      // 坑洞底色
      g.beginPath()
      g.ellipse(c.x, c.y, c.r * 0.85, c.r * 0.68, 0, 0, Math.PI * 2)
      g.fillStyle = '#8b5e34'
      g.fill()
      // 放射裂紋
      g.strokeStyle = '#4e2f16'
      g.lineWidth = c.giant ? 4 : 2.5
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + c.x * 0.01
        g.beginPath()
        g.moveTo(c.x + Math.cos(a) * c.r * 0.25, c.y + Math.sin(a) * c.r * 0.2)
        g.lineTo(c.x + Math.cos(a) * c.r * 0.95, c.y + Math.sin(a) * c.r * 0.78)
        g.stroke()
      }
      g.restore()
    }

    // 2. 地面紅色警示圈與逐步擴大的黑影
    for (const rock of this.logic.rocks) {
      const t = draw.clamp((now - rock.spawnAt) / rock.warnDur, 0, 1)
      const isGiant = rock.size === 'giant'
      const pulse = 0.5 + 0.5 * Math.sin(now * (10 + t * 22))

      // 警示填充圓
      g.beginPath()
      g.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2)
      g.fillStyle = isGiant
        ? `rgba(255,40,40,${0.14 + t * 0.2 + pulse * 0.08})`
        : `rgba(255,59,48,${0.1 + t * 0.16 + pulse * 0.06})`
      g.fill()

      // 逐步擴大的落石黑影（從 0.18r 擴大至 0.98r）
      const shadowR = rock.r * (0.18 + 0.8 * (t * t * 0.6 + t * 0.4))
      g.beginPath()
      g.ellipse(rock.x, rock.y, shadowR, shadowR * 0.86, 0, 0, Math.PI * 2)
      g.fillStyle = `rgba(30,18,12,${0.16 + t * 0.42})`
      g.fill()

      // 紅色外框（實線）
      g.beginPath()
      g.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2)
      g.strokeStyle = isGiant ? '#ff1e1e' : '#ff3b30'
      g.lineWidth = isGiant ? 6 : 4
      g.stroke()

      // 內圈倒數進度環（往內縮或轉圈）
      g.beginPath()
      g.arc(rock.x, rock.y, rock.r - (isGiant ? 10 : 7), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t)
      g.strokeStyle = '#ffe066'
      g.lineWidth = isGiant ? 5 : 3.5
      g.stroke()

      if (isGiant && t < 0.85) {
        draw.text(g, '⚠️', rock.x, rock.y, 44, '#fff')
      }
    }

    // 3. 玩家（先畫淘汰殘影，再畫存活玩家）
    for (const p of this.ctx.players) {
      const st = this.logic.players.get(p.id)!
      if (st.alive) continue
      const sinceOut = st.eliminatedAt !== null ? now - st.eliminatedAt : 99
      if (sinceOut > 4) continue
      g.save()
      g.globalAlpha = Math.max(0.18, 0.55 * (1 - sinceOut / 4))
      g.beginPath()
      g.arc(st.x, st.y, PLAYER_R, 0, Math.PI * 2)
      g.fillStyle = '#555'
      g.fill()
      draw.text(g, '💫', st.x, st.y, 30, '#fff')
      g.restore()
    }

    for (const p of this.ctx.players) {
      const st = this.logic.players.get(p.id)!
      if (!st.alive) continue
      // 腳底陰影
      g.beginPath()
      g.ellipse(st.x, st.y + PLAYER_R * 0.85, PLAYER_R * 0.82, PLAYER_R * 0.34, 0, 0, Math.PI * 2)
      g.fillStyle = 'rgba(60,35,15,0.28)'
      g.fill()

      // 移動方向小指示箭頭
      const sp = Math.hypot(st.vx, st.vy)
      if (sp > 40) {
        g.save()
        g.translate(st.x + Math.cos(st.facing) * (PLAYER_R + 10), st.y + Math.sin(st.facing) * (PLAYER_R + 10))
        g.rotate(st.facing)
        g.beginPath()
        g.moveTo(8, 0)
        g.lineTo(-5, -6)
        g.lineTo(-5, 6)
        g.closePath()
        g.fillStyle = p.hex
        g.fill()
        g.strokeStyle = '#fff'
        g.lineWidth = 2
        g.stroke()
        g.restore()
      }

      draw.avatar(g, p, st.x, st.y, PLAYER_R)
      // 名字膠囊
      draw.roundRect(g, st.x - 48, st.y + PLAYER_R + 6, 96, 26, 13, 'rgba(42,24,12,0.72)')
      draw.text(g, p.name.slice(0, 5), st.x, st.y + PLAYER_R + 19, 18, '#fff', 'center', 700)
    }

    // 4. 正在從高空俯衝落下的岩石本體（最後 FALL_WINDOW 秒）
    for (const rock of this.logic.rocks) {
      const rem = rock.impactAt - now
      if (rem > FALL_WINDOW || rem < 0) continue
      const k = 1 - rem / FALL_WINDOW // 0 -> 1
      const fallHeight = (1 - k * k) * (rock.size === 'giant' ? 880 : 680)
      const ry = rock.y - fallHeight

      // 速度線
      g.save()
      g.strokeStyle = 'rgba(255,255,255,0.55)'
      g.lineWidth = rock.size === 'giant' ? 5 : 3
      for (let i = -1; i <= 1; i++) {
        const lx = rock.x + i * rock.r * 0.55
        g.beginPath()
        g.moveTo(lx, ry - rock.r * 0.8)
        g.lineTo(lx, ry - rock.r * 0.8 - 70 - k * 50)
        g.stroke()
      }
      g.restore()

      this.drawPolygonRock(g, rock.x, ry, rock.r * (0.9 + 0.12 * k), rock.seed, rock.rotation + k * 1.4, rock.size === 'giant')
    }

    // 5. 碎石飛濺粒子
    for (const d of this.debris) {
      const age = (now - d.bornAt) / d.life
      g.save()
      g.globalAlpha = Math.max(0, 1 - age)
      g.translate(d.x, d.y)
      g.rotate(d.rot)
      g.fillStyle = d.color
      g.beginPath()
      g.moveTo(-d.r, -d.r * 0.6)
      g.lineTo(d.r * 0.8, -d.r * 0.8)
      g.lineTo(d.r, d.r * 0.7)
      g.lineTo(-d.r * 0.5, d.r)
      g.closePath()
      g.fill()
      g.restore()
    }

    // 6. 淘汰浮動文字
    for (const pp of this.popups) {
      const age = (now - pp.bornAt) / 1.2
      g.save()
      g.globalAlpha = Math.max(0, 1 - age)
      draw.text(g, pp.text, pp.x, pp.y - age * 70, 36, '#fff')
      draw.text(g, pp.text, pp.x, pp.y - age * 70, 34, pp.color)
      g.restore()
    }

    g.restore()

    // 7. 頂部 UI（不受鏡頭震動影響）：左右玩家狀態卡 + 中央倒數條
    const players = this.ctx.players
    const n = players.length
    const half = Math.ceil(n / 2)
    const cardW = Math.min(280, 600 / Math.max(1, half))
    players.forEach((p, i) => {
      const st = this.logic.players.get(p.id)!
      const left = i < half
      const j = left ? i : i - half
      const x = left ? 30 + j * cardW : 1890 - (n - half - j) * cardW
      const bg = st.alive ? 'rgba(42,24,12,0.72)' : 'rgba(30,22,20,0.45)'
      const border = st.alive ? p.hex : 'rgba(180,180,180,0.4)'
      draw.roundRect(g, x, 20, cardW - 10, 56, 28, bg, border, 3)
      g.save()
      if (!st.alive) g.globalAlpha = 0.45
      draw.avatar(g, p, x + 28, 48, 20)
      g.restore()
      const maxChars = cardW > 200 ? 5 : cardW > 150 ? 3 : 2
      draw.text(g, p.name.slice(0, maxChars), x + 56, 39, 20, st.alive ? '#fff' : '#bbb', 'left', 700)
      const statusText = st.alive ? '存活' : `💀 ${this.logic.survivedSec(p.id).toFixed(1)}s`
      draw.text(g, statusText, x + 56, 61, 16, st.alive ? '#3ddc84' : '#ff8a80', 'left', 700)
    })

    draw.timerBar(g, this.ctx.duration - now, this.ctx.duration)

    if (!this.started) {
      draw.roundRect(g, 560, 470, 800, 140, 28, 'rgba(42,24,12,0.82)', '#ffc12e', 5)
      draw.text(g, '🪨 閃開紅圈與落石黑影！', 960, 522, 46, '#fff')
      draw.text(g, `活到最後或最後生還者額外 +${SURVIVOR_BONUS} 分`, 960, 574, 28, '#ffd23f')
    }
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
  }

  onPlayerReconnected(playerId: string) {
    if (!this.started) return
    this.ctx.sendToPlayers(this.stateForPlayer(playerId), [playerId])
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {}
}

export default defineGame({
  gameId: '061-rock-dodge',
  thumbnail: '🪨',
  instructions: [
    '推手機搖桿在峽谷裡自由閃避，別被別人擠進危險區！',
    '地面出現紅色警示圈與漸大黑影時，岩石馬上就要砸下來',
    '隨時間推移落石越來越密，還會有巨型落石從天而降',
    `存活秒數即為分數，撐到最後或最後生還者額外 +${SURVIVOR_BONUS} 分！`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new RockDodge(ctx),
})
