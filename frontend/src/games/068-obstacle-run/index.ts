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
  ACTION_DURATION,
  BASE_SPEED,
  MAX_COMBO_SPEED_BONUS,
  ObstacleRunLogic,
  STUMBLE_DURATION,
  type Obstacle,
  type RunnerState,
} from './logic'

interface FloatingText {
  playerId: string
  offsetX: number
  offsetY: number
  text: string
  color: string
  age: number
  life: number
}

interface Particle {
  playerId: string
  x: number
  y: number
  vx: number
  vy: number
  color: string
  r: number
  age: number
  life: number
}

const CARD_X = 22
const CARD_W = 216
const TRACK_X = 248
const TRACK_W = 1650
const TRACK_RIGHT = TRACK_X + TRACK_W
const PLAYER_SCREEN_X = TRACK_X + 135
const PX_PER_METER = 44
const PHONE_THROTTLE_SEC = 0.45

class ObstacleRunGame implements MiniGame {
  private logic!: ObstacleRunLogic
  private c!: Canvas2D
  private started = false
  private paused = false
  private endCalled = false

  private floats: FloatingText[] = []
  private particles: Particle[] = []
  private lastSentAt = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ObstacleRunLogic(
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
    this.lastSentAt.clear()
    for (const p of this.ctx.players) {
      this.lastSentAt.set(p.id, 0)
    }
    this.ctx.sendToPlayers({
      prompt: '⬆️ 跳過低障礙 · ⬇️ 滑過高障礙！',
      locked: false,
      score: '0 分',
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

    const id = String(input.inputData?.id ?? '')
    if (id !== 'jump' && id !== 'slide') return

    if (this.logic.triggerAction(input.playerId, id)) {
      if (id === 'jump') {
        this.ctx.audio.whoosh()
      } else {
        this.ctx.audio.beep(320, 0.08, 'triangle', 0.14)
      }
      this.spawnActionParticles(input.playerId, id)
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.setDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setReconnected(playerId)
  }

  update(dt: number, _now: number) {
    if (this.started && !this.paused && !this.logic.ended) {
      const events = this.logic.step(dt)
      for (const ev of events) {
        if (ev.type === 'dodge') {
          if (ev.perfect) {
            this.ctx.audio.beep(980, 0.07, 'sine', 0.14)
            this.floats.push({
              playerId: ev.playerId,
              offsetX: 24,
              offsetY: -18,
              text: `✨ 完美 +${ev.points}`,
              color: '#ffe066',
              age: 0,
              life: 0.78,
            })
            this.spawnBurst(ev.playerId, '#ffe066', 10)
          } else {
            this.ctx.audio.beep(660, 0.05, 'sine', 0.1)
            this.floats.push({
              playerId: ev.playerId,
              offsetX: 20,
              offsetY: -12,
              text: `+${ev.points}`,
              color: '#52f29c',
              age: 0,
              life: 0.65,
            })
          }
        } else if (ev.type === 'hit') {
          this.ctx.audio.hit()
          this.floats.push({
            playerId: ev.playerId,
            offsetX: 16,
            offsetY: -18,
            text: '💥 絆倒！',
            color: '#ff5c5c',
            age: 0,
            life: 0.9,
          })
          this.spawnBurst(ev.playerId, '#ff6b6b', 14)
        }
      }

      // 節流更新各玩家手機狀態（嚴格 ≥ 450ms）
      for (const p of this.logic.players) {
        if (p.disconnected) continue
        const last = this.lastSentAt.get(p.id) ?? -1
        if (this.logic.now - last >= PHONE_THROTTLE_SEC) {
          this.lastSentAt.set(p.id, this.logic.now)
          const score = this.logic.getScore(p)
          const comboText = p.combo >= 2 ? ` · 🔥x${p.combo}` : ''
          const prompt =
            p.stumbleLeft > 0
              ? '💫 絆倒減速中！穩住節奏'
              : p.combo >= 5
                ? `🔥 ${p.combo} 連擊極速衝刺！`
                : '⬆️ 跳過低障礙 · ⬇️ 滑過高障礙！'
          this.ctx.sendToPlayers(
            {
              prompt,
              score: `${score} 分${comboText}`,
            },
            [p.id],
          )
        }
      }

      if (this.logic.ended && !this.endCalled) {
        this.endCalled = true
        this.ctx.sendToPlayers({
          prompt: '🏁 衝線！請看大螢幕成績',
          locked: true,
        })
        this.ctx.end()
      }
    }

    // 推進特效粒子與飄字
    if (!this.paused) {
      const fxDt = Math.min(dt, 0.05)
      for (const f of this.floats) {
        f.age += fxDt
        f.offsetY -= 56 * fxDt
      }
      this.floats = this.floats.filter((f) => f.age < f.life)

      for (const pt of this.particles) {
        pt.age += fxDt
        pt.x += pt.vx * fxDt
        pt.y += pt.vy * fxDt
        pt.vx *= Math.exp(-3.2 * fxDt)
      }
      this.particles = this.particles.filter((pt) => pt.age < pt.life)
    }

    this.render()
  }

  getResult(): GameResult | null {
    return this.logic.getResult()
  }

  destroy() {
    this.floats = []
    this.particles = []
    this.lastSentAt.clear()
  }

  // ==================== 特效輔助 ====================

  private spawnActionParticles(playerId: string, action: 'jump' | 'slide') {
    const color = action === 'jump' ? '#52f29c' : '#4cc9f0'
    for (let i = 0; i < 6; i++) {
      this.particles.push({
        playerId,
        x: PLAYER_SCREEN_X - 10 + (this.ctx.random() - 0.5) * 18,
        y: 0,
        vx: -140 - this.ctx.random() * 180,
        vy: action === 'jump' ? 20 + this.ctx.random() * 60 : -20 - this.ctx.random() * 50,
        color,
        r: 3.5 + this.ctx.random() * 3.5,
        age: 0,
        life: 0.35 + this.ctx.random() * 0.2,
      })
    }
  }

  private spawnBurst(playerId: string, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const sp = 90 + this.ctx.random() * 240
      this.particles.push({
        playerId,
        x: PLAYER_SCREEN_X + 10,
        y: -18,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        color: i % 3 === 0 ? '#ffffff' : color,
        r: 3 + this.ctx.random() * 4,
        age: 0,
        life: 0.4 + this.ctx.random() * 0.25,
      })
    }
  }

  // ==================== 主畫面繪製 ====================

  private render() {
    const { g } = this.c
    const L = this.logic

    draw.clear(g, '#1f2861', '#101538')
    this.drawHud(g)

    const lanes = draw.lanes(L.players.length, 114, 1058)
    const leader = L.getLeader()

    L.players.forEach((p, idx) => {
      const lane = lanes[idx]
      const isLeader = leader?.id === p.id && L.getScore(p) > 0
      this.drawLane(g, p, lane.top, lane.h, isLeader, idx)
    })
  }

  private drawHud(g: CanvasRenderingContext2D) {
    const L = this.logic
    const remaining = Math.max(0, this.ctx.duration - L.now)

    // 中央倒數計時條
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左上標題
    draw.text(g, '🚧 障礙跑酷', 36, 44, 38, '#ffffff', 'left', 900)
    draw.text(g, '⬆️ 跳過低障礙 · ⬇️ 滑過高障礙', 36, 86, 22, '#70e0ff', 'left', 700)

    // 右上領先者資訊
    const leader = L.getLeader()
    if (leader) {
      const rp = this.ctx.player(leader.id)
      const score = L.getScore(leader)
      if (rp) {
        draw.text(g, `👑 領先：${rp.name}`, 1884, 42, 30, '#ffe066', 'right', 900)
        draw.text(
          g,
          `${score} 分 · ${Math.round(leader.distance)}m`,
          1884,
          82,
          24,
          'rgba(255,255,255,0.85)',
          'right',
          700,
        )
      }
    }
  }

  private drawLane(
    g: CanvasRenderingContext2D,
    p: RunnerState,
    laneTop: number,
    laneH: number,
    isLeader: boolean,
    idx: number,
  ) {
    const rp = this.ctx.player(p.id)
    if (!rp) return

    const gap = Math.min(10, laneH * 0.06)
    const top = laneTop + gap / 2
    const h = laneH - gap
    const radius = Math.min(20, h * 0.14)

    // ---------- 左側玩家資訊卡 ----------
    const cardBg = p.stumbleLeft > 0 ? 'rgba(90, 22, 36, 0.88)' : 'rgba(22, 30, 74, 0.88)'
    const cardBorder = isLeader ? '#ffc12e' : rp.hex
    draw.roundRect(g, CARD_X, top, CARD_W, h, radius, cardBg, cardBorder, isLeader ? 4 : 3)

    const avatarR = draw.clamp(h * 0.21, 18, 36)
    const avatarX = CARD_X + 16 + avatarR
    const avatarY = top + h * 0.5
    draw.avatar(g, rp, avatarX, avatarY, avatarR)

    if (isLeader) {
      draw.text(g, '👑', avatarX, avatarY - avatarR - 6, draw.clamp(h * 0.16, 16, 26), '#ffe066')
    }

    const infoX = avatarX + avatarR + 12
    const nameSize = draw.clamp(h * 0.18, 17, 26)
    const scoreSize = draw.clamp(h * 0.2, 18, 28)
    const subSize = draw.clamp(h * 0.14, 14, 20)

    const displayName = rp.name.length > 6 ? `${rp.name.slice(0, 6)}…` : rp.name
    draw.text(g, displayName, infoX, top + h * 0.27, nameSize, '#ffffff', 'left', 800)
    draw.text(g, `${this.logic.getScore(p)} 分`, infoX, top + h * 0.55, scoreSize, '#ffe066', 'left', 900)

    if (p.disconnected) {
      draw.text(g, '🔌 斷線', infoX, top + h * 0.8, subSize, '#ff8787', 'left', 700)
    } else if (p.stumbleLeft > 0) {
      draw.text(g, '💫 絆倒中', infoX, top + h * 0.8, subSize, '#ff6b6b', 'left', 800)
    } else if (p.combo >= 2) {
      draw.text(g, `🔥 x${p.combo}`, infoX, top + h * 0.8, subSize, '#ff9f1c', 'left', 900)
    } else {
      draw.text(g, `${Math.round(p.distance)} m`, infoX, top + h * 0.8, subSize, '#70e0ff', 'left', 700)
    }

    // ---------- 跑道主體 ----------
    g.save()
    g.beginPath()
    g.roundRect(TRACK_X, top, TRACK_W, h, radius)
    g.clip()

    // 跑道天空背景（奇偶微調色調讓相鄰跑道容易區分）
    const skyGrad = g.createLinearGradient(0, top, 0, top + h)
    if (idx % 2 === 0) {
      skyGrad.addColorStop(0, '#273a80')
      skyGrad.addColorStop(0.75, '#3b57ad')
      skyGrad.addColorStop(1, '#263259')
    } else {
      skyGrad.addColorStop(0, '#223370')
      skyGrad.addColorStop(0.75, '#344c99')
      skyGrad.addColorStop(1, '#212b4d')
    }
    g.fillStyle = skyGrad
    g.fillRect(TRACK_X, top, TRACK_W, h)

    // 遠景捲動山丘／建築剪影（視差 0.25）
    const groundY = top + h * 0.78
    this.drawParallaxBg(g, p.distance, top, h, groundY)

    // 地面跑道帶
    const groundH = top + h - groundY
    const roadGrad = g.createLinearGradient(0, groundY, 0, top + h)
    roadGrad.addColorStop(0, '#3e476e')
    roadGrad.addColorStop(1, '#252b47')
    g.fillStyle = roadGrad
    g.fillRect(TRACK_X, groundY, TRACK_W, groundH)

    // 地面頂部亮色跑道邊線
    g.fillStyle = rp.hex
    g.fillRect(TRACK_X, groundY, TRACK_W, Math.max(3, h * 0.025))

    // 地面捲動虛線與 50m 距離標記
    this.drawRoadMarks(g, p.distance, groundY, groundH)

    // 連擊高速風紋（combo >= 3）
    if (p.combo >= 3 && p.stumbleLeft <= 0) {
      this.drawSpeedLines(g, p, top, groundY)
    }

    // 繪製可見障礙物
    const playerR = draw.clamp(h * 0.175, 16, 38)
    const minVisibleDist = p.distance - 6
    const maxVisibleDist = p.distance + (TRACK_RIGHT - PLAYER_SCREEN_X) / PX_PER_METER + 4

    for (const obs of this.logic.obstacles) {
      if (obs.dist < minVisibleDist) continue
      if (obs.dist > maxVisibleDist) break
      const obsX = PLAYER_SCREEN_X + (obs.dist - p.distance) * PX_PER_METER
      this.drawObstacle(g, obs, obsX, top, groundY, h, playerR)
    }

    // 繪製粒子特效
    for (const pt of this.particles) {
      if (pt.playerId !== p.id) continue
      const alpha = Math.max(0, 1 - pt.age / pt.life)
      g.save()
      g.globalAlpha = alpha
      g.beginPath()
      g.arc(pt.x, groundY + pt.y, pt.r, 0, Math.PI * 2)
      g.fillStyle = pt.color
      g.fill()
      g.restore()
    }

    // 繪製玩家角色
    this.drawRunner(g, p, rp, groundY, h, playerR)

    // 繪製飄字回饋
    for (const f of this.floats) {
      if (f.playerId !== p.id) continue
      const alpha = Math.max(0, 1 - f.age / f.life)
      g.save()
      g.globalAlpha = alpha
      draw.text(
        g,
        f.text,
        PLAYER_SCREEN_X + f.offsetX,
        groundY - playerR * 2.1 + f.offsetY,
        draw.clamp(h * 0.2, 20, 30),
        f.color,
        'left',
        900,
      )
      g.restore()
    }

    // 絆倒時的微紅警示邊罩
    if (p.stumbleLeft > 0) {
      const flash = 0.14 + 0.12 * Math.sin(this.logic.now * 26)
      g.fillStyle = `rgba(255, 60, 60, ${flash})`
      g.fillRect(TRACK_X, top, TRACK_W, h)
    }

    g.restore()

    // 跑道外框
    draw.roundRect(
      g,
      TRACK_X,
      top,
      TRACK_W,
      h,
      radius,
      undefined,
      isLeader ? 'rgba(255, 193, 46, 0.85)' : 'rgba(255, 255, 255, 0.18)',
      isLeader ? 3 : 2,
    )
  }

  private drawParallaxBg(
    g: CanvasRenderingContext2D,
    distance: number,
    top: number,
    h: number,
    groundY: number,
  ) {
    // 遠景剪影柱／小山
    const period = 260
    const offset = (distance * PX_PER_METER * 0.22) % period
    g.fillStyle = 'rgba(255, 255, 255, 0.06)'
    for (let x = TRACK_X - offset; x < TRACK_RIGHT + period; x += period) {
      const peakH = h * 0.26
      g.beginPath()
      g.moveTo(x, groundY)
      g.quadraticCurveTo(x + period * 0.45, groundY - peakH, x + period * 0.9, groundY)
      g.closePath()
      g.fill()
    }

    // 頂部淡淡白雲線條（較高跑道顯示更明顯）
    if (h >= 140) {
      const cloudPeriod = 420
      const cloudOff = (distance * PX_PER_METER * 0.12) % cloudPeriod
      g.fillStyle = 'rgba(255, 255, 255, 0.08)'
      for (let x = TRACK_X - cloudOff; x < TRACK_RIGHT + cloudPeriod; x += cloudPeriod) {
        draw.roundRect(g, x + 40, top + h * 0.14, 96, 18, 9, 'rgba(255, 255, 255, 0.08)')
      }
    }
  }

  private drawRoadMarks(g: CanvasRenderingContext2D, distance: number, groundY: number, groundH: number) {
    // 捲動虛線
    const dashStep = PX_PER_METER * 2.5
    const dashOffset = (distance * PX_PER_METER) % dashStep
    const lineY = groundY + groundH * 0.52
    g.fillStyle = 'rgba(255, 255, 255, 0.22)'
    for (let x = TRACK_X - dashOffset; x < TRACK_RIGHT; x += dashStep) {
      g.fillRect(x, lineY - 2, 34, 4)
    }

    // 每 50m 距離標記線
    const firstMark = Math.ceil((distance - 4) / 50) * 50
    for (let m = Math.max(50, firstMark); ; m += 50) {
      const mx = PLAYER_SCREEN_X + (m - distance) * PX_PER_METER
      if (mx > TRACK_RIGHT + 40) break
      if (mx >= TRACK_X - 40) {
        g.fillStyle = 'rgba(255, 224, 102, 0.55)'
        g.fillRect(mx - 2, groundY + 2, 4, groundH - 2)
        draw.text(
          g,
          `${m}m`,
          mx + 8,
          groundY + groundH * 0.54,
          Math.max(12, Math.min(18, groundH * 0.55)),
          '#ffe066',
          'left',
          800,
        )
      }
    }
  }

  private drawSpeedLines(g: CanvasRenderingContext2D, p: RunnerState, top: number, groundY: number) {
    const intensity = Math.min(1, (p.speed - BASE_SPEED) / MAX_COMBO_SPEED_BONUS)
    const count = Math.floor(3 + intensity * 5)
    g.save()
    g.strokeStyle = p.combo >= 6 ? `rgba(255, 224, 102, ${0.18 + intensity * 0.22})` : `rgba(112, 224, 255, ${0.15 + intensity * 0.18})`
    g.lineWidth = 2.5
    for (let i = 0; i < count; i++) {
      const seed = (i * 197 + Math.floor(this.logic.now * 16 + i * 3)) % 100
      const lx = TRACK_X + ((TRACK_W - ((this.logic.now * 1400 + i * 310) % TRACK_W)) % TRACK_W)
      const ly = top + 12 + (seed / 100) * (groundY - top - 24)
      const len = 60 + intensity * 120
      g.beginPath()
      g.moveTo(lx, ly)
      g.lineTo(lx - len, ly)
      g.stroke()
    }
    g.restore()
  }

  private drawObstacle(
    g: CanvasRenderingContext2D,
    obs: Obstacle,
    x: number,
    top: number,
    groundY: number,
    laneH: number,
    playerR: number,
  ) {
    const w = Math.max(32, obs.halfWidth * 2 * PX_PER_METER * 0.72)

    if (obs.kind === 'low') {
      // ===== 低障礙：貼地，需按 ⬆️ 跳躍越過 =====
      const obsH = Math.min(laneH * 0.34, playerR * 1.48)
      const y = groundY - obsH

      if (obs.variant === 'fence') {
        // 支撐腳座
        g.fillStyle = '#2d3142'
        g.fillRect(x - w * 0.42, y + obsH * 0.2, 6, obsH * 0.8)
        g.fillRect(x + w * 0.42 - 6, y + obsH * 0.2, 6, obsH * 0.8)

        // 紅白斜紋柵欄本體
        const barH = obsH * 0.64
        draw.roundRect(g, x - w / 2, y, w, barH, 6, '#ff4d4d', '#ffffff', 3)

        g.save()
        g.beginPath()
        g.roundRect(x - w / 2 + 2, y + 2, w - 4, barH - 4, 4)
        g.clip()
        g.fillStyle = '#ffffff'
        for (let sx = -w; sx < w * 1.5; sx += 18) {
          g.beginPath()
          g.moveTo(x - w / 2 + sx, y + barH)
          g.lineTo(x - w / 2 + sx + 8, y + barH)
          g.lineTo(x - w / 2 + sx + 18, y)
          g.lineTo(x - w / 2 + sx + 10, y)
          g.closePath()
          g.fill()
        }
        g.restore()
      } else {
        // 警示尖刺排
        const spikes = 3
        const sw = w / spikes
        g.fillStyle = '#ff922b'
        g.strokeStyle = '#fff3bf'
        g.lineWidth = 2.5
        for (let i = 0; i < spikes; i++) {
          const sx = x - w / 2 + i * sw
          g.beginPath()
          g.moveTo(sx, groundY)
          g.lineTo(sx + sw / 2, y)
          g.lineTo(sx + sw, groundY)
          g.closePath()
          g.fill()
          g.stroke()
        }
        // 底座警示條
        draw.roundRect(g, x - w / 2 - 3, groundY - 8, w + 6, 8, 3, '#ffd43b', '#2b2d42', 2)
      }

      // 醒目 ⬆️ 跳躍提示標記
      if (x > PLAYER_SCREEN_X - 20 && x < TRACK_RIGHT - 30) {
        draw.text(g, '⬆️', x, y - Math.max(14, laneH * 0.09), draw.clamp(laneH * 0.14, 15, 24), '#52f29c')
      }
    } else {
      // ===== 高障礙：懸空低垂，底部留出滑行通道，需按 ⬇️ 滑行鑽過 =====
      const clearance = Math.max(playerR * 1.08, laneH * 0.22)
      const bottomY = groundY - clearance
      const beamH = Math.max(22, bottomY - top - 6)

      // 底部藍色可滑行通道光暈（視覺引導玩家鑽過去）
      g.fillStyle = 'rgba(76, 201, 240, 0.16)'
      g.fillRect(x - w * 0.6, bottomY, w * 1.2, clearance)

      if (obs.variant === 'beam') {
        // 頂部懸吊鋼索
        g.fillStyle = '#adb5bd'
        g.fillRect(x - w * 0.34, top, 5, Math.max(8, beamH * 0.4))
        g.fillRect(x + w * 0.34 - 5, top, 5, Math.max(8, beamH * 0.4))

        // 黃黑低垂重型橫樑
        const blockH = Math.min(beamH, Math.max(28, laneH * 0.32))
        const blockY = bottomY - blockH
        draw.roundRect(g, x - w * 0.62, blockY, w * 1.24, blockH, 8, '#ffc12e', '#1a1a2e', 3)

        // 黑黃警示斜紋
        g.save()
        g.beginPath()
        g.roundRect(x - w * 0.62 + 3, blockY + 3, w * 1.24 - 6, blockH - 6, 5)
        g.clip()
        g.fillStyle = '#1f2438'
        for (let sx = -w; sx < w * 2; sx += 20) {
          g.beginPath()
          g.moveTo(x - w * 0.62 + sx, blockY + blockH)
          g.lineTo(x - w * 0.62 + sx + 9, blockY + blockH)
          g.lineTo(x - w * 0.62 + sx + 19, blockY)
          g.lineTo(x - w * 0.62 + sx + 10, blockY)
          g.closePath()
          g.fill()
        }
        g.restore()
      } else {
        // 俯衝飛鳥（動態振翅）
        const cy = bottomY - Math.min(26, laneH * 0.16)
        const flap = Math.sin(this.logic.now * 16 + obs.id) * 10
        const bw = w * 0.65

        // 氣流尾跡
        g.strokeStyle = 'rgba(255, 107, 107, 0.5)'
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(x + bw * 0.5, cy - 4)
        g.lineTo(x + bw * 1.3, cy - 4)
        g.moveTo(x + bw * 0.6, cy + 6)
        g.lineTo(x + bw * 1.15, cy + 6)
        g.stroke()

        // 飛鳥翅膀與身體
        g.fillStyle = '#ff5ca8'
        g.strokeStyle = '#ffffff'
        g.lineWidth = 2.5
        g.beginPath()
        g.moveTo(x - bw * 0.65, cy + 4)
        g.quadraticCurveTo(x - bw * 0.1, cy - 18 - flap, x + bw * 0.55, cy - 2)
        g.quadraticCurveTo(x + bw * 0.1, cy + 12, x - bw * 0.65, cy + 4)
        g.closePath()
        g.fill()
        g.stroke()

        // 鳥嘴與眼睛
        g.fillStyle = '#ffe066'
        g.beginPath()
        g.moveTo(x - bw * 0.62, cy + 2)
        g.lineTo(x - bw * 0.92, cy + 6)
        g.lineTo(x - bw * 0.56, cy + 9)
        g.closePath()
        g.fill()

        g.fillStyle = '#1b1340'
        g.beginPath()
        g.arc(x - bw * 0.42, cy + 2, 3, 0, Math.PI * 2)
        g.fill()
      }

      // 醒目 ⬇️ 滑行提示標記（畫在下方通道中央）
      if (x > PLAYER_SCREEN_X - 20 && x < TRACK_RIGHT - 30) {
        draw.text(g, '⬇️', x, bottomY + clearance * 0.52, draw.clamp(laneH * 0.14, 15, 24), '#4cc9f0')
      }
    }
  }

  private drawRunner(
    g: CanvasRenderingContext2D,
    p: RunnerState,
    rp: { id: string; name: string; avatar: string; color: string; hex: string; character: string; emoji: string },
    groundY: number,
    laneH: number,
    r: number,
  ) {
    const isJumping = p.action === 'jump' && p.actionLeft > 0
    const isSliding = p.action === 'slide' && p.actionLeft > 0
    const isStumbling = p.stumbleLeft > 0

    let liftY = 0
    let scaleX = 1
    let scaleY = 1
    let rot = 0

    if (isJumping) {
      const progress = 1 - p.actionLeft / ACTION_DURATION
      const arc = Math.sin(progress * Math.PI)
      liftY = arc * Math.min(laneH * 0.36, r * 2.45)
      rot = (progress - 0.5) * 0.25
    } else if (isSliding) {
      scaleX = 1.28
      scaleY = 0.58
      rot = -0.22
    } else if (isStumbling) {
      const shake = Math.sin((STUMBLE_DURATION - p.stumbleLeft) * 28)
      rot = shake * 0.35
      liftY = Math.abs(shake) * 4
    } else {
      // 高速奔跑微幅上下彈跳
      liftY = Math.abs(Math.sin(p.distance * 1.45)) * Math.min(6, r * 0.2)
      rot = 0.08
    }

    const drawY = groundY - r * scaleY - liftY

    // 地面陰影
    g.save()
    const shadowScale = Math.max(0.45, 1 - liftY / (laneH * 0.5))
    g.beginPath()
    g.ellipse(PLAYER_SCREEN_X, groundY + 3, r * 0.95 * scaleX * shadowScale, Math.max(4, r * 0.22), 0, 0, Math.PI * 2)
    g.fillStyle = 'rgba(0, 0, 0, 0.38)'
    g.fill()
    g.restore()

    // 高連擊衝刺殘影
    if (p.combo >= 4 && !isStumbling) {
      g.save()
      g.globalAlpha = 0.28
      g.translate(PLAYER_SCREEN_X - 24, drawY)
      g.scale(scaleX, scaleY)
      draw.avatar(g, rp, 0, 0, r * 0.92)
      g.restore()
    }

    // 動作外圈光環（跳躍亮綠、滑行亮藍）
    if (isJumping || isSliding) {
      g.save()
      g.translate(PLAYER_SCREEN_X, drawY)
      g.scale(scaleX, scaleY)
      g.beginPath()
      g.arc(0, 0, r + 5, 0, Math.PI * 2)
      g.strokeStyle = isJumping ? '#52f29c' : '#4cc9f0'
      g.lineWidth = 4
      g.shadowColor = isJumping ? '#52f29c' : '#4cc9f0'
      g.shadowBlur = 12
      g.stroke()
      g.restore()
    }

    // 角色主體
    g.save()
    g.translate(PLAYER_SCREEN_X, drawY)
    g.rotate(rot)
    g.scale(scaleX, scaleY)
    if (isStumbling && Math.floor(this.logic.now * 16) % 2 === 0) {
      g.globalAlpha = 0.6
    }
    draw.avatar(g, rp, 0, 0, r)
    g.restore()

    // 絆倒頭頂暈眩星星
    if (isStumbling) {
      const starX = PLAYER_SCREEN_X + Math.cos(this.logic.now * 12) * (r * 0.7)
      draw.text(g, '💫', starX, drawY - r - 8, Math.max(16, r * 0.75), '#ffe066')
    }
  }
}

export default defineGame({
  gameId: '068-obstacle-run',
  thumbnail: '🚧',
  instructions: [
    '角色在平行跑道自動高速奔跑，所有玩家面對相同的障礙序列！',
    '遇到低障礙（柵欄／尖刺）按「⬆️ 跳躍」；遇到高障礙（橫樑／飛鳥）按「⬇️ 滑行」',
    '連續閃避可累積連擊加速與完美閃避加分；撞到障礙會絆倒減速 1 秒且連擊歸零，50 秒總分最高獲勝！',
  ],
  controller: {
    type: 'multi-button',
    columns: 2,
    buttons: [
      { id: 'jump', label: '⬆️ 跳躍', color: '#2ec27e', hint: '越過低障礙' },
      { id: 'slide', label: '⬇️ 滑行', color: '#3a86ff', hint: '鑽過高障礙' },
    ],
  },
  scoring: { unit: '分' },
  create: (ctx) => new ObstacleRunGame(ctx),
})
