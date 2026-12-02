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
  ARENA_CX,
  ARENA_CY,
  ARENA_R,
  ARM_HALF_WIDTH,
  ARM_WARMUP,
  JUMP_COOLDOWN,
  JUMP_DURATION,
  PLAYER_R,
  SECOND_ARM_TIME,
  SECOND_ARM_WARN,
  SpinDodgeLogic,
  TOWER_R,
  type SpinArm,
  type SpinPlayer,
} from './logic'

interface FloatingText {
  x: number
  y: number
  text: string
  color: string
  age: number
  life: number
}

interface KnockOutFx {
  playerId: string
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  age: number
  life: number
}

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  r: number
  age: number
  life: number
}

class SpinDodgeGame implements MiniGame {
  private logic!: SpinDodgeLogic
  private c!: Canvas2D
  private started = false
  private paused = false
  private endCalled = false

  private floats: FloatingText[] = []
  private knockouts: KnockOutFx[] = []
  private sparks: Spark[] = []
  private bannerText = ''
  private bannerUntil = -1

  private lastBroadcast = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SpinDodgeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  start() {
    this.started = true
    this.paused = false
    this.lastBroadcast = 0
    this.ctx.sendToPlayers({
      prompt: '搖桿跑位，橫臂掃來按「跳！」躍過！',
      locked: false,
      score: '存活中',
    })
  }

  pause() {
    this.paused = true
  }

  resume() {
    this.paused = false
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setStick(id, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (input.inputType === 'press') {
      if (!this.started || this.paused) return
      const d = input.inputData ?? {}
      if (d.id !== undefined && d.id !== 'a') return
      if (this.logic.tryJump(id)) {
        this.ctx.audio.whoosh()
      }
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.clearStick(playerId)
  }

  update(dt: number, _now: number) {
    if (this.started && !this.paused && !this.logic.ended) {
      const events = this.logic.step(dt)
      for (const ev of events) {
        if (ev.type === 'arm1-active') {
          this.bannerText = '⚡ 光能橫臂啟動！'
          this.bannerUntil = this.logic.now + 1.8
          this.ctx.audio.beep(520, 0.14, 'triangle', 0.2)
        } else if (ev.type === 'arm2-warn') {
          this.bannerText = '⚠️ 反向第二光臂即將啟動！'
          this.bannerUntil = SECOND_ARM_TIME
          this.ctx.audio.beep(440, 0.18, 'sawtooth', 0.18)
        } else if (ev.type === 'arm2-active') {
          this.bannerText = '🌀 雙光臂全速啟動！'
          this.bannerUntil = this.logic.now + 2.2
          this.ctx.audio.beep(780, 0.22, 'sawtooth', 0.22)
        } else if (ev.type === 'dodged' && ev.playerId) {
          this.floats.push({
            x: ev.x ?? ARENA_CX,
            y: (ev.y ?? ARENA_CY) - 42,
            text: '✨ 跳過！',
            color: '#ffe066',
            age: 0,
            life: 0.75,
          })
          this.ctx.audio.beep(880, 0.06, 'sine', 0.12)
        } else if (ev.type === 'eliminated' && ev.playerId) {
          const p = this.logic.getPlayer(ev.playerId)
          const rp = this.ctx.player(ev.playerId)
          const x = ev.x ?? ARENA_CX
          const y = ev.y ?? ARENA_CY
          this.ctx.audio.hit()
          this.ctx.audio.fail()
          this.knockouts.push({
            playerId: ev.playerId,
            x,
            y,
            vx: p?.knockVx ?? 400,
            vy: p?.knockVy ?? -300,
            rot: 0,
            age: 0,
            life: 0.9,
          })
          this.floats.push({
            x,
            y: y - 36,
            text: '💥 淘汰！',
            color: '#ff6b6b',
            age: 0,
            life: 1.0,
          })
          this.spawnSparks(x, y, rp?.hex ?? '#ff6b6b', 16)
          const sec = (p?.eliminatedAt ?? this.logic.now).toFixed(1)
          this.ctx.sendToPlayers(
            {
              locked: true,
              prompt: `💥 被橫臂掃中！存活 ${sec} 秒`,
              score: `${sec} 秒`,
            },
            [ev.playerId],
          )
        }
      }

      // 節流更新存活玩家的手機分數顯示（每 0.5 秒）
      if (this.logic.now - this.lastBroadcast >= 0.5) {
        this.lastBroadcast = this.logic.now
        const aliveIds = this.logic.players.filter((p) => p.alive).map((p) => p.id)
        if (aliveIds.length > 0) {
          this.ctx.sendToPlayers(
            { score: `存活 ${this.logic.now.toFixed(1)} 秒` },
            aliveIds,
          )
        }
      }

      if (this.logic.ended && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    }

    // 推進視覺特效（即使剛結束也讓飛出特效跑完）
    if (!this.paused) {
      const fxDt = Math.min(dt, 0.05)
      for (const f of this.floats) {
        f.age += fxDt
        f.y -= 55 * fxDt
      }
      this.floats = this.floats.filter((f) => f.age < f.life)

      for (const k of this.knockouts) {
        k.age += fxDt
        k.x += k.vx * fxDt
        k.y += k.vy * fxDt
        k.rot += 9 * fxDt
      }
      this.knockouts = this.knockouts.filter((k) => k.age < k.life)

      for (const s of this.sparks) {
        s.age += fxDt
        s.x += s.vx * fxDt
        s.y += s.vy * fxDt
        s.vx *= Math.exp(-3.5 * fxDt)
        s.vy *= Math.exp(-3.5 * fxDt)
      }
      this.sparks = this.sparks.filter((s) => s.age < s.life)
    }

    this.render()
  }

  private spawnSparks(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const sp = 140 + this.ctx.random() * 360
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        color: i % 3 === 0 ? '#ffffff' : color,
        r: 4 + this.ctx.random() * 5,
        age: 0,
        life: 0.45 + this.ctx.random() * 0.35,
      })
    }
  }

  getResult(): GameResult | null {
    return this.logic.getResult()
  }

  destroy() {
    this.floats = []
    this.knockouts = []
    this.sparks = []
  }

  // ==================== 繪製 ====================

  private render() {
    const { g } = this.c
    const L = this.logic

    // 背景漸層
    draw.clear(g, '#211856', '#0d0a29')

    // 背景柔和裝飾光暈
    g.save()
    const bgGlow = g.createRadialGradient(ARENA_CX, ARENA_CY, 100, ARENA_CX, ARENA_CY, 660)
    bgGlow.addColorStop(0, L.arms[1].active ? 'rgba(255, 76, 150, 0.22)' : 'rgba(76, 201, 240, 0.2)')
    bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)')
    g.fillStyle = bgGlow
    g.fillRect(0, 0, draw.W, draw.H)
    g.restore()

    // 圓形競技場地板
    this.drawArena(g)

    // 旋轉光能橫臂（在地面玩家與跳躍玩家之間分層繪製：先畫地面玩家，再畫橫臂，再畫跳躍玩家！）
    const grounded: SpinPlayer[] = []
    const airborne: SpinPlayer[] = []
    for (const p of L.players) {
      if (!p.alive) continue
      if (p.jumpLeft > 0) airborne.push(p)
      else grounded.push(p)
    }

    // 地面玩家
    for (const p of grounded) this.drawPlayer(g, p)

    // 跳躍玩家的地面陰影（畫在橫臂下方，強化躍過橫臂的立體感）
    for (const p of airborne) this.drawAirborneShadow(g, p)

    // 旋轉光能橫臂
    for (const arm of L.arms) {
      if (arm.active || arm.warning) this.drawArm(g, arm)
    }

    // 中央發光能量塔座
    this.drawTower(g)

    // 跳躍中的玩家（蓋在橫臂上方！）
    for (const p of airborne) this.drawPlayer(g, p)

    // 被擊飛的玩家殘影
    for (const k of this.knockouts) {
      const rp = this.ctx.player(k.playerId)
      if (!rp) continue
      const alpha = Math.max(0, 1 - k.age / k.life)
      g.save()
      g.globalAlpha = alpha
      g.translate(k.x, k.y)
      g.rotate(k.rot)
      draw.avatar(g, rp, 0, 0, PLAYER_R * (1 - k.age * 0.25))
      g.restore()
    }

    // 火花粒子
    for (const s of this.sparks) {
      const alpha = Math.max(0, 1 - s.age / s.life)
      g.save()
      g.globalAlpha = alpha
      g.beginPath()
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2)
      g.fillStyle = s.color
      g.fill()
      g.restore()
    }

    // 飄字特效
    for (const f of this.floats) {
      const alpha = Math.max(0, 1 - f.age / f.life)
      g.save()
      g.globalAlpha = alpha
      draw.text(g, f.text, f.x, f.y, 32, f.color)
      g.restore()
    }

    // 頂部 HUD 與兩側玩家卡片
    this.drawHud(g)
  }

  private drawArena(g: CanvasRenderingContext2D) {
    const L = this.logic
    const dualActive = L.arms[1].active

    // 外環陰影
    g.save()
    g.beginPath()
    g.arc(ARENA_CX, ARENA_CY, ARENA_R + 14, 0, Math.PI * 2)
    g.fillStyle = 'rgba(0, 0, 0, 0.4)'
    g.fill()

    // 競技場底板
    const floorGrad = g.createRadialGradient(ARENA_CX, ARENA_CY, TOWER_R, ARENA_CX, ARENA_CY, ARENA_R)
    floorGrad.addColorStop(0, '#2a226b')
    floorGrad.addColorStop(0.65, '#1d1852')
    floorGrad.addColorStop(1, '#15113e')
    g.beginPath()
    g.arc(ARENA_CX, ARENA_CY, ARENA_R, 0, Math.PI * 2)
    g.fillStyle = floorGrad
    g.fill()

    // 同心圓輔助刻度
    g.strokeStyle = 'rgba(120, 210, 255, 0.14)'
    g.lineWidth = 2
    for (const r of [160, 260, 360]) {
      g.beginPath()
      g.arc(ARENA_CX, ARENA_CY, r, 0, Math.PI * 2)
      g.stroke()
    }

    // 8 條放射狀輔助線
    g.strokeStyle = 'rgba(120, 210, 255, 0.1)'
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      g.beginPath()
      g.moveTo(ARENA_CX + Math.cos(a) * TOWER_R, ARENA_CY + Math.sin(a) * TOWER_R)
      g.lineTo(ARENA_CX + Math.cos(a) * ARENA_R, ARENA_CY + Math.sin(a) * ARENA_R)
      g.stroke()
    }

    // 競技場發光外框
    g.beginPath()
    g.arc(ARENA_CX, ARENA_CY, ARENA_R, 0, Math.PI * 2)
    g.strokeStyle = dualActive ? '#ff5ca8' : '#4cc9f0'
    g.lineWidth = 8
    g.shadowColor = dualActive ? '#ff5ca8' : '#4cc9f0'
    g.shadowBlur = 18
    g.stroke()
    g.restore()
  }

  private drawArm(g: CanvasRenderingContext2D, arm: SpinArm) {
    const isMain = arm.id === 1
    const baseColor = isMain ? '#ffc12e' : '#ff4d94'
    const glowColor = isMain ? '#ff9f1c' : '#ff2a78'
    const coreColor = '#fffef0'
    const armLen = ARENA_R - 10

    g.save()
    g.translate(ARENA_CX, ARENA_CY)
    g.rotate(arm.angle)

    if (arm.warning && !arm.active) {
      // 預熱/預警虛線光軌
      const pulse = 0.45 + 0.45 * Math.sin(this.logic.now * 14)
      g.globalAlpha = pulse
      g.strokeStyle = baseColor
      g.lineWidth = ARM_HALF_WIDTH * 1.4
      g.lineCap = 'round'
      g.setLineDash([22, 16])
      g.beginPath()
      g.moveTo(TOWER_R, 0)
      g.lineTo(armLen, 0)
      g.stroke()
      g.setLineDash([])
    } else {
      // 外層光暈
      g.strokeStyle = glowColor
      g.lineWidth = ARM_HALF_WIDTH * 2.4
      g.lineCap = 'round'
      g.shadowColor = glowColor
      g.shadowBlur = 24
      g.beginPath()
      g.moveTo(TOWER_R - 4, 0)
      g.lineTo(armLen, 0)
      g.stroke()

      // 主光束
      g.shadowBlur = 0
      g.strokeStyle = baseColor
      g.lineWidth = ARM_HALF_WIDTH * 1.65
      g.beginPath()
      g.moveTo(TOWER_R - 4, 0)
      g.lineTo(armLen, 0)
      g.stroke()

      // 高亮核心
      g.strokeStyle = coreColor
      g.lineWidth = ARM_HALF_WIDTH * 0.7
      g.beginPath()
      g.moveTo(TOWER_R, 0)
      g.lineTo(armLen - 4, 0)
      g.stroke()

      // 前端能量球
      g.beginPath()
      g.arc(armLen, 0, ARM_HALF_WIDTH * 1.15, 0, Math.PI * 2)
      g.fillStyle = coreColor
      g.fill()
      g.strokeStyle = baseColor
      g.lineWidth = 4
      g.stroke()
    }

    // 明確的旋轉方向箭頭提示（畫在橫臂前進側：dir === 1 在 +y 側，dir === -1 在 -y 側）
    g.shadowBlur = 0
    const side = arm.dir // +1 代表順時針（旋轉向 +y 方向）
    const arrowColor = arm.active ? '#ffffff' : baseColor
    const animOffset = ((this.logic.now * 3) % 1) * 10
    for (const dist of [200, 345]) {
      this.drawDirectionChevron(g, dist, side * (ARM_HALF_WIDTH + 20 + animOffset * 0.5), side, arrowColor, 1)
      this.drawDirectionChevron(g, dist, side * (ARM_HALF_WIDTH + 34 + animOffset * 0.5), side, baseColor, 0.75)
    }

    g.restore()
  }

  /** 在本地座標 (x, y) 畫一個指向 +y (dir=1) 或 -y (dir=-1) 的方向箭頭 */
  private drawDirectionChevron(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    dir: 1 | -1,
    color: string,
    alpha: number,
  ) {
    g.save()
    g.globalAlpha *= alpha
    g.strokeStyle = color
    g.lineWidth = 4.5
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(x - 11, y - dir * 7)
    g.lineTo(x, y + dir * 6)
    g.lineTo(x + 11, y - dir * 7)
    g.stroke()
    g.restore()
  }

  private drawTower(g: CanvasRenderingContext2D) {
    const L = this.logic
    const arm1 = L.arms[0]

    g.save()
    // 底座外圈
    g.beginPath()
    g.arc(ARENA_CX, ARENA_CY, TOWER_R, 0, Math.PI * 2)
    g.fillStyle = '#2d2568'
    g.fill()
    g.lineWidth = 6
    g.strokeStyle = '#70e0ff'
    g.stroke()

    // 內核旋轉環
    g.translate(ARENA_CX, ARENA_CY)
    g.rotate(arm1.angle)
    g.beginPath()
    g.arc(0, 0, TOWER_R * 0.62, 0, Math.PI * 2)
    g.fillStyle = L.arms[1].active ? '#ff4d94' : '#ffc12e'
    g.fill()

    // 內核中心點
    g.beginPath()
    g.arc(0, 0, TOWER_R * 0.3, 0, Math.PI * 2)
    g.fillStyle = '#ffffff'
    g.fill()
    g.restore()

    // 中央顯示方向符號
    const dirSymbol = arm1.dir === 1 ? '↻' : '↺'
    draw.text(g, dirSymbol, ARENA_CX, ARENA_CY + 2, 34, '#24124a', 'center', 900)
  }

  private drawAirborneShadow(g: CanvasRenderingContext2D, p: SpinPlayer) {
    const progress = 1 - p.jumpLeft / JUMP_DURATION
    const h = Math.sin(progress * Math.PI)
    const rx = PLAYER_R * (1 - h * 0.25)
    const ry = PLAYER_R * 0.55 * (1 - h * 0.25)

    g.save()
    g.beginPath()
    g.ellipse(p.body.x, p.body.y + 8, rx, ry, 0, 0, Math.PI * 2)
    g.fillStyle = `rgba(0, 0, 0, ${0.48 - h * 0.18})`
    g.fill()
    g.restore()
  }

  private drawPlayer(g: CanvasRenderingContext2D, p: SpinPlayer) {
    const rp = this.ctx.player(p.id)
    if (!rp) return

    const isJumping = p.jumpLeft > 0
    const progress = isJumping ? 1 - p.jumpLeft / JUMP_DURATION : 0
    const h = isJumping ? Math.sin(progress * Math.PI) : 0
    const scale = 1 + h * 0.45
    const drawY = p.body.y - h * 38
    const radius = PLAYER_R * scale

    // 地面玩家淡淡陰影
    if (!isJumping) {
      g.save()
      g.beginPath()
      g.ellipse(p.body.x, p.body.y + 10, PLAYER_R * 0.92, PLAYER_R * 0.48, 0, 0, Math.PI * 2)
      g.fillStyle = 'rgba(0, 0, 0, 0.35)'
      g.fill()
      g.restore()
    }

    // 跳躍中發光金環
    if (isJumping) {
      g.save()
      g.beginPath()
      g.arc(p.body.x, drawY, radius + 7, 0, Math.PI * 2)
      g.strokeStyle = '#ffe066'
      g.lineWidth = 5
      g.shadowColor = '#ffe066'
      g.shadowBlur = 16
      g.stroke()
      g.restore()
    }

    // 頭像
    draw.avatar(g, rp, p.body.x, drawY, radius)

    // 跳躍冷卻小進度條（落地後冷卻中才顯示）
    if (!isJumping && p.jumpCooldown > 0) {
      const ratio = 1 - p.jumpCooldown / JUMP_COOLDOWN
      const bw = 44
      const bx = p.body.x - bw / 2
      const by = p.body.y + PLAYER_R + 8
      draw.roundRect(g, bx, by, bw, 7, 4, 'rgba(0,0,0,0.55)')
      draw.roundRect(g, bx, by, Math.max(4, bw * ratio), 7, 4, '#4cc9f0')
    }

    // 玩家名字標籤
    draw.text(g, rp.name, p.body.x, drawY - radius - 14, 20, '#ffffff', 'center', 700)
  }

  private drawHud(g: CanvasRenderingContext2D) {
    const L = this.logic
    const remaining = Math.max(0, this.ctx.duration - L.now)

    // 頂部中央倒數條
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左上標題與存活數
    draw.text(g, '🌀 旋轉臂閃避', 42, 46, 38, '#ffffff', 'left', 900)
    draw.text(
      g,
      `存活 ${L.aliveCount()} / ${L.players.length}`,
      42,
      88,
      26,
      '#70e0ff',
      'left',
      800,
    )

    // 右上狀態提示
    if (L.arms[1].active) {
      draw.text(g, '🌀 雙光臂啟動中！', 1878, 46, 32, '#ff6ba8', 'right', 900)
    } else if (L.now >= SECOND_ARM_WARN) {
      const left = Math.max(0, SECOND_ARM_TIME - L.now)
      draw.text(g, `⚠️ 第二臂倒數 ${left.toFixed(1)}s`, 1878, 46, 32, '#ffc12e', 'right', 900)
    } else if (L.now < ARM_WARMUP) {
      draw.text(g, '⚡ 光能橫臂預熱中…', 1878, 46, 30, '#ffe066', 'right', 800)
    } else {
      const left = Math.max(0, SECOND_ARM_TIME - L.now)
      draw.text(g, `⏳ 第二臂於 ${Math.ceil(left)}s 後啟動`, 1878, 46, 28, 'rgba(255,255,255,0.8)', 'right', 700)
    }

    draw.text(g, '按「跳！」躍過橫臂', 1878, 86, 24, 'rgba(255,255,255,0.68)', 'right', 700)

    // 中央事件橫幅
    if (this.bannerText && L.now < this.bannerUntil) {
      draw.roundRect(g, 660, 88, 600, 52, 26, 'rgba(20, 12, 50, 0.85)', '#ffc12e', 3)
      draw.text(g, this.bannerText, 960, 114, 30, '#ffe066', 'center', 900)
    }

    // 左右兩側玩家列表（左最多 4 人，右最多 4 人，完全避開中央競技場）
    const total = L.players.length
    const leftCount = Math.ceil(total / 2)
    L.players.forEach((p, i) => {
      const rp = this.ctx.player(p.id)
      if (!rp) return
      const isLeft = i < leftCount
      const slot = isLeft ? i : i - leftCount
      const x = isLeft ? 40 : draw.W - 40 - 380
      const y = 170 + slot * 185

      const bg = p.alive ? 'rgba(30, 24, 78, 0.82)' : 'rgba(20, 16, 44, 0.55)'
      const border = p.alive ? rp.hex : 'rgba(255,255,255,0.18)'
      draw.roundRect(g, x, y, 380, 150, 22, bg, border, p.alive ? 4 : 2)

      g.save()
      if (!p.alive) g.globalAlpha = 0.45
      draw.avatar(g, rp, x + 64, y + 75, 42)
      g.restore()

      draw.text(g, rp.name, x + 122, y + 46, 28, p.alive ? '#ffffff' : 'rgba(255,255,255,0.5)', 'left', 800)

      if (p.alive) {
        const status =
          p.jumpLeft > 0
            ? '⬆️ 躍起中！'
            : p.jumpCooldown > 0
              ? '⏳ 跳躍冷卻'
              : '✅ 可跳躍'
        draw.text(g, status, x + 122, y + 86, 22, p.jumpLeft > 0 ? '#ffe066' : '#70e0ff', 'left', 700)
        draw.text(g, `${L.now.toFixed(1)} 秒`, x + 122, y + 120, 22, 'rgba(255,255,255,0.75)', 'left', 700)
      } else {
        draw.text(g, '💥 已淘汰', x + 122, y + 86, 24, '#ff6b6b', 'left', 800)
        draw.text(g, `存活 ${(p.eliminatedAt ?? 0).toFixed(1)} 秒`, x + 122, y + 120, 22, 'rgba(255,255,255,0.55)', 'left', 700)
      }
    })
  }
}

export default defineGame({
  gameId: '064-spin-dodge',
  instructions: [
    '用搖桿在圓形競技場跑位，避開中央旋轉的光能橫臂',
    '橫臂掃到腳下時按「跳！」躍起越過（冷卻 0.85 秒）',
    '25 秒後會啟動第二根反向光臂，撐到最後或最高存活秒數獲勝！',
  ],
  thumbnail: '🌀',
  controller: { type: 'joystick', actionButton: '跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new SpinDodgeGame(ctx),
})
