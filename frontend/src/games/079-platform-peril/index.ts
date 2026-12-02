import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import {
  CENTER_SAFE_TIME,
  GONE_DURATION,
  JUMP_COOLDOWN,
  JUMP_DURATION,
  PLAYER_RADIUS,
  PlatformPerilLogic,
  SURVIVOR_BONUS,
  WARNING_DURATION,
  type Platform,
  type PlayerState,
} from './logic'

interface Cloud {
  x: number
  y: number
  scale: number
  speed: number
  alpha: number
  layer: 0 | 1
}

interface RingFx {
  x: number
  y: number
  at: number
  duration: number
  color: string
  maxRadius: number
}

const PLATFORM_VANISH_ANIM = 0.45
const PLATFORM_REAPPEAR_ANIM = 0.35
const PLAYER_FALL_ANIM = 0.8
const SCORE_SYNC_INTERVAL = 0.5

class PlatformPerilGame implements MiniGame {
  private logic!: PlatformPerilLogic
  private c!: Canvas2D
  private started = false
  private now = 0
  private clouds: Cloud[] = []
  private ringFx: RingFx[] = []
  private lastScoreSync = -1
  private lastWarnSound = -1
  private lastVanishSound = -1
  private lastHitSound = -1
  private lastJumpSound = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new PlatformPerilLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.clouds = Array.from({ length: 16 }, (_, i) => {
      const layer: 0 | 1 = i < 8 ? 0 : 1
      return {
        x: this.ctx.random() * draw.W,
        y: layer === 0 ? 110 + this.ctx.random() * 680 : 760 + this.ctx.random() * 240,
        scale: layer === 0 ? 0.75 + this.ctx.random() * 0.95 : 1.2 + this.ctx.random() * 1.1,
        speed: layer === 0 ? 14 + this.ctx.random() * 22 : 26 + this.ctx.random() * 28,
        alpha: layer === 0 ? 0.28 + this.ctx.random() * 0.25 : 0.45 + this.ctx.random() * 0.3,
        layer,
      }
    })
    this.render()
  }

  private alivePrompt() {
    return '滑動搖桿移動，按「跳！」飛越平台空隙！'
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
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setInput(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (input.inputType === 'press') {
      if (!this.started || this.logic.finished) return
      const d = input.inputData ?? {}
      if (d.id && d.id !== 'a') return
      const jumped = this.logic.triggerJump(input.playerId)
      if (jumped) {
        const ps = this.logic.players.find((p) => p.id === input.playerId)
        if (ps) {
          this.ringFx.push({
            x: ps.body.x,
            y: ps.body.y + 8,
            at: this.now,
            duration: 0.32,
            color: '#ffffff',
            maxRadius: 46,
          })
        }
        if (this.now - this.lastJumpSound >= 0.05) {
          this.lastJumpSound = this.now
          this.ctx.audio.beep(640, 0.08, 'sine', 0.16)
        }
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now

    for (const cl of this.clouds) {
      cl.x += cl.speed * dt
      if (cl.x > draw.W + 260) cl.x = -260
    }

    if (this.started && !this.logic.finished) {
      const events = this.logic.step(dt, now)

      if (events.warned.length > 0 && now - this.lastWarnSound >= 0.12) {
        this.lastWarnSound = now
        this.ctx.audio.beep(520, 0.07, 'triangle', 0.14)
      }
      if (events.vanished.length > 0 && now - this.lastVanishSound >= 0.1) {
        this.lastVanishSound = now
        this.ctx.audio.whoosh()
      }
      for (const pid of events.landed) {
        const ps = this.logic.players.find((p) => p.id === pid)
        if (ps && ps.alive) {
          this.ringFx.push({
            x: ps.body.x,
            y: ps.body.y + 10,
            at: now,
            duration: 0.28,
            color: '#e0f7ff',
            maxRadius: 38,
          })
        }
      }
      for (const col of events.collisions) {
        if (col.impact > 75) {
          this.ringFx.push({
            x: col.x,
            y: col.y,
            at: now,
            duration: 0.3,
            color: '#fff59d',
            maxRadius: 48,
          })
          if (now - this.lastHitSound >= 0.08) {
            this.lastHitSound = now
            this.ctx.audio.hit()
          }
        }
      }

      // 淘汰玩家立刻通知手機
      for (const pid of events.eliminated) {
        this.ctx.audio.fail()
        const ps = this.logic.players.find((p) => p.id === pid)
        if (ps) {
          this.ringFx.push({
            x: ps.body.x,
            y: ps.body.y,
            at: now,
            duration: 0.55,
            color: '#ffffff',
            maxRadius: 72,
          })
        }
        const sec = ps ? this.logic.survivedSeconds(ps, now).toFixed(1) : '0.0'
        this.ctx.sendToPlayers(
          {
            prompt: '墜入雲海！等待本局結束…',
            locked: true,
            score: `淘汰 ${sec} 秒`,
          },
          [pid],
        )
      }

      // 存活玩家定期節流更新手機分數（>= 300ms）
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

    this.ringFx = this.ringFx.filter((f) => now - f.at < f.duration)
    this.render()
  }

  private render() {
    const { g } = this.c

    // 1. 高空晴朗天空與雲海背景
    draw.clear(g, '#2980e8', '#b8ecff')
    this.drawClouds(g, 0)
    this.drawCloudSea(g)
    this.drawClouds(g, 1)

    // 2. 先畫已消失平台的虛線殘影與下墜動畫
    for (const pl of this.logic.platforms) {
      if (pl.state === 'gone') this.drawGonePlatform(g, pl)
    }

    // 3. 畫實體與閃爍預警平台（依 y 排序營造微斜視層次感）
    const activePlatforms = this.logic.platforms
      .filter((pl) => pl.state !== 'gone')
      .sort((a, b) => a.y - b.y)
    for (const pl of activePlatforms) {
      this.drawActivePlatform(g, pl)
    }

    // 4. 正在墜入雲海的淘汰玩家（繪於存活玩家下方）
    for (const ps of this.logic.players) {
      if (!ps.alive) this.drawFallingPlayer(g, ps)
    }

    // 5. 存活玩家：先畫地面玩家，再畫空中跳躍玩家（跳起來的玩家在最上層）
    const alivePlayers = this.logic.players.filter((ps) => ps.alive)
    const grounded = alivePlayers.filter((ps) => ps.jumpTimer <= 0).sort((a, b) => a.body.y - b.body.y)
    const airborne = alivePlayers.filter((ps) => ps.jumpTimer > 0).sort((a, b) => a.body.y - b.body.y)
    for (const ps of grounded) this.drawAlivePlayer(g, ps)
    for (const ps of airborne) this.drawAlivePlayer(g, ps)

    // 6. 跳躍 / 碰撞 / 落雲光圈特效
    for (const fx of this.ringFx) {
      const age = (this.now - fx.at) / fx.duration
      if (age < 0 || age > 1) continue
      g.save()
      g.globalAlpha = Math.max(0, (1 - age) * 0.85)
      g.beginPath()
      g.arc(fx.x, fx.y, 12 + age * fx.maxRadius, 0, Math.PI * 2)
      g.strokeStyle = fx.color
      g.lineWidth = 6 * (1 - age)
      g.stroke()
      g.restore()
    }

    // 7. 頂部 HUD（避開中央 timerBar）
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
    draw.text(g, '☁️ 平台危機', 42, 47, 38, '#ffffff', 'left', 900)
    const alive = this.logic.aliveCount()
    const total = this.logic.players.length
    const spd = this.logic.speedMultiplier(this.now).toFixed(1)
    draw.text(g, `存活 ${alive}/${total} 人 · 速度 ${spd}x`, 1878, 47, 30, '#ffffff', 'right', 800)

    // 8. 底部玩家存活狀態列
    this.drawBottomRoster(g)
  }

  private drawClouds(g: CanvasRenderingContext2D, layer: 0 | 1) {
    g.save()
    for (const cl of this.clouds) {
      if (cl.layer !== layer) continue
      g.globalAlpha = cl.alpha
      g.fillStyle = '#ffffff'
      const r = 46 * cl.scale
      g.beginPath()
      g.arc(cl.x, cl.y, r, 0, Math.PI * 2)
      g.arc(cl.x + r * 0.9, cl.y - r * 0.22, r * 0.82, 0, Math.PI * 2)
      g.arc(cl.x + r * 1.75, cl.y + r * 0.08, r * 0.72, 0, Math.PI * 2)
      g.arc(cl.x - r * 0.88, cl.y + r * 0.1, r * 0.68, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }

  private drawCloudSea(g: CanvasRenderingContext2D) {
    // 底部柔和雲海波浪
    g.save()
    const grad = g.createLinearGradient(0, 760, 0, draw.H)
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)')
    grad.addColorStop(0.55, 'rgba(235, 248, 255, 0.55)')
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.88)')
    g.fillStyle = grad
    g.fillRect(0, 760, draw.W, draw.H - 760)
    g.restore()
  }

  private drawGonePlatform(g: CanvasRenderingContext2D, pl: Platform) {
    const left = pl.x - pl.w / 2
    const top = pl.y - pl.h / 2

    // 虛線位置預告框，讓玩家知道平台將在哪裡重現
    g.save()
    g.setLineDash([12, 10])
    g.strokeStyle = 'rgba(255, 255, 255, 0.42)'
    g.lineWidth = 3
    g.beginPath()
    g.roundRect(left + 4, top + 4, pl.w - 8, pl.h - 8, 22)
    g.stroke()
    g.restore()

    // 中央重現倒數圓環
    const remainRatio = draw.clamp(pl.stateTimer / GONE_DURATION, 0, 1)
    g.save()
    g.beginPath()
    g.arc(pl.x, pl.y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - remainRatio))
    g.strokeStyle = 'rgba(255, 255, 255, 0.72)'
    g.lineWidth = 5
    g.stroke()
    draw.text(g, `${pl.stateTimer.toFixed(1)}`, pl.x, pl.y, 18, 'rgba(255,255,255,0.85)', 'center', 800)
    g.restore()

    // 剛消失時的下墜淡出動畫
    if (pl.goneAt !== null) {
      const age = this.now - pl.goneAt
      if (age >= 0 && age < PLATFORM_VANISH_ANIM) {
        const t = age / PLATFORM_VANISH_ANIM
        const scale = 1 - t * 0.42
        const fallY = t * t * 110
        g.save()
        g.globalAlpha = Math.max(0, (1 - t) * 0.85)
        g.translate(pl.x, pl.y + fallY)
        g.scale(scale, scale)
        draw.roundRect(g, -pl.w / 2, -pl.h / 2, pl.w, pl.h, 22, '#ff6b6b', '#ffffff', 4)
        g.restore()
      }
    }
  }

  private drawActivePlatform(g: CanvasRenderingContext2D, pl: Platform) {
    const isWarn = pl.state === 'warning'
    let popScale = 1
    if (pl.reappearedAt !== null) {
      const age = this.now - pl.reappearedAt
      if (age >= 0 && age < PLATFORM_REAPPEAR_ANIM) {
        const t = age / PLATFORM_REAPPEAR_ANIM
        popScale = 0.65 + 0.35 * (1 - Math.pow(1 - t, 3))
      }
    }

    let shakeX = 0
    let shakeY = 0
    let flashOn = false
    let warnProgress = 0
    if (isWarn) {
      warnProgress = draw.clamp(1 - pl.stateTimer / WARNING_DURATION, 0, 1)
      const amp = 2.5 + warnProgress * 6.5
      const phase = this.now * (34 + warnProgress * 26) + pl.id * 2.3
      shakeX = Math.sin(phase) * amp
      shakeY = Math.cos(phase * 1.3) * amp
      flashOn = Math.floor(this.now * (6 + warnProgress * 8)) % 2 === 0
    }

    const w = pl.w * popScale
    const h = pl.h * popScale
    const cx = pl.x + shakeX
    const cy = pl.y + shakeY
    const left = cx - w / 2
    const top = cy - h / 2
    const depth = 16

    // 浮空懸影
    draw.roundRect(g, left + 8, top + depth + 16, w - 16, h - 8, 24, 'rgba(12, 42, 84, 0.2)')

    const topColor = isWarn ? (flashOn ? '#ff5c5c' : '#ffd166') : pl.colorTop
    const sideColor = isWarn ? (flashOn ? '#b82424' : '#c98816') : pl.colorSide
    const borderColor = isWarn ? '#ffffff' : 'rgba(255, 255, 255, 0.92)'

    // 平台側邊立體厚度
    draw.roundRect(g, left, top + depth, w, h - depth + 4, 22, sideColor)

    // 平台上表面
    draw.roundRect(g, left, top, w, h - depth, 22, topColor, borderColor, isWarn ? 5 : 4)

    // 表面高光裝飾條
    draw.roundRect(g, left + 16, top + 10, w - 32, 14, 7, 'rgba(255, 255, 255, 0.36)')

    // 中央主平台裝飾與初期安全倒數
    if (pl.isCenter && !isWarn) {
      draw.text(g, '★', cx, cy - 8, 36, 'rgba(180, 125, 16, 0.42)', 'center', 900)
      if (this.started && this.now < CENTER_SAFE_TIME) {
        const safeLeft = Math.ceil(CENTER_SAFE_TIME - this.now)
        draw.text(g, `安全起跳 ${safeLeft}s`, cx, cy + 32, 20, '#8c620a', 'center', 800)
      }
    }

    // 預警中：顯示 ⚠️ 與消失倒數條
    if (isWarn) {
      draw.text(g, '⚠️ 即將消失', cx, cy - 16, 24, flashOn ? '#ffffff' : '#6b1d00', 'center', 900)
      const barW = w - 48
      const barLeft = left + 24
      const barY = top + h - depth - 24
      draw.roundRect(g, barLeft, barY, barW, 10, 5, 'rgba(0, 0, 0, 0.25)')
      draw.roundRect(g, barLeft, barY, Math.max(6, barW * (1 - warnProgress)), 10, 5, '#ffffff')
    }
  }

  private drawAlivePlayer(g: CanvasRenderingContext2D, ps: PlayerState) {
    const p = this.ctx.player(ps.id)
    if (!p) return
    const { x, y } = ps.body
    const jumpH = this.logic.jumpHeight(ps)
    const isJumping = ps.jumpTimer > 0

    // 1. 腳下陰影（跳躍時陰影留在地面並隨高度縮小淡化）
    g.save()
    const shadowScale = 1 - jumpH * 0.45
    const shadowAlpha = 0.32 - jumpH * 0.16
    g.fillStyle = `rgba(14, 34, 68, ${shadowAlpha})`
    g.beginPath()
    g.ellipse(
      x,
      y + PLAYER_RADIUS * 0.78,
      PLAYER_RADIUS * 0.92 * shadowScale,
      PLAYER_RADIUS * 0.44 * shadowScale,
      0,
      0,
      Math.PI * 2,
    )
    g.fill()
    g.restore()

    // 2. 跳躍垂直抬升與縮放
    const drawY = y - jumpH * 68
    const scale = 1 + jumpH * 0.42
    const r = PLAYER_RADIUS * scale

    // 移動方向指示小三角
    const speed = Math.hypot(ps.body.vx, ps.body.vy)
    if (speed > 25) {
      const ang = ps.facingAngle
      const tipDist = r + 14
      const baseDist = r + 4
      g.save()
      g.fillStyle = p.hex
      g.strokeStyle = '#ffffff'
      g.lineWidth = 2.5
      g.beginPath()
      g.moveTo(x + Math.cos(ang) * tipDist, drawY + Math.sin(ang) * tipDist)
      g.lineTo(x + Math.cos(ang + 0.36) * baseDist, drawY + Math.sin(ang + 0.36) * baseDist)
      g.lineTo(x + Math.cos(ang - 0.36) * baseDist, drawY + Math.sin(ang - 0.36) * baseDist)
      g.closePath()
      g.fill()
      g.stroke()
      g.restore()
    }

    // 跳躍中加亮白光環，強調空中飛越狀態
    if (isJumping) {
      g.save()
      g.beginPath()
      g.arc(x, drawY, r + 6, 0, Math.PI * 2)
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      g.lineWidth = 4
      g.stroke()
      g.restore()
    }

    // 玩家頭像
    draw.avatar(g, p, x, drawY, r)

    // 跳躍冷卻環（落地後尚未冷卻完成時顯示細弧線）
    if (!isJumping && ps.jumpCooldown > 0) {
      const ratio = draw.clamp(ps.jumpCooldown / JUMP_COOLDOWN, 0, 1)
      g.save()
      g.beginPath()
      g.arc(x, drawY, r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.strokeStyle = 'rgba(255, 232, 117, 0.9)'
      g.lineWidth = 4
      g.stroke()
      g.restore()
    }

    // 頭頂名稱膠囊
    const label = p.name.length > 5 ? `${p.name.slice(0, 5)}…` : p.name
    draw.roundRect(g, x - 44, drawY - r - 28, 88, 22, 11, 'rgba(18, 32, 62, 0.74)')
    draw.text(g, label, x, drawY - r - 17, 15, '#ffffff', 'center', 700)
  }

  private drawFallingPlayer(g: CanvasRenderingContext2D, ps: PlayerState) {
    if (ps.eliminatedAt === null) return
    const age = this.now - ps.eliminatedAt
    if (age < 0 || age > PLAYER_FALL_ANIM) return
    const p = this.ctx.player(ps.id)
    if (!p) return

    const t = age / PLAYER_FALL_ANIM
    const scale = Math.max(0.12, 1 - t * 0.86)
    const fallY = t * t * 190
    g.save()
    g.globalAlpha = Math.max(0, 1 - t)
    g.translate(ps.body.x, ps.body.y + fallY)
    g.rotate(t * Math.PI * 2.4)
    g.scale(scale, scale)
    draw.avatar(g, p, 0, 0, PLAYER_RADIUS)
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
        alive ? 'rgba(255, 255, 255, 0.94)' : 'rgba(26, 44, 72, 0.64)',
        alive ? p.hex : 'rgba(255, 255, 255, 0.22)',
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
      draw.text(g, shortName, textX, y + 34, 22, alive ? '#1e2c44' : 'rgba(255,255,255,0.75)', 'left', 800)

      const statusText = alive ? `${sec.toFixed(1)} 秒` : `☁️ ${sec.toFixed(1)} 秒`
      draw.text(g, statusText, textX, y + 70, 22, alive ? '#15994e' : '#ffb4b4', 'left', 800)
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
          prompt: '墜入雲海！等待本局結束…',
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
  gameId: '079-platform-peril',
  thumbnail: '☁️',
  instructions: [
    '9 座彩色浮空平台在雲海中持續滑動，中央主平台初期安全起跳！',
    `滑動搖桿移動，按「跳！」躍起 ${JUMP_DURATION} 秒飛越平台空隙（冷卻 ${JUMP_COOLDOWN} 秒）`,
    `平台閃爍預警 ${WARNING_DURATION} 秒後會消失 ${GONE_DURATION} 秒再重現；落地沒踩到平台即墜落淘汰！`,
    `存活越久越高分，最後倖存者或撐滿 50 秒額外 +${SURVIVOR_BONUS} 分`,
  ],
  controller: { type: 'joystick', actionButton: '跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new PlatformPerilGame(ctx),
})
