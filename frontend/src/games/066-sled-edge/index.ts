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
  ROUND_DURATION,
  SledEdgeLogic,
  TOTAL_ROUNDS,
  type SledPlayer,
} from './logic'

const SEND_GAP_MS = 320
const TRACK_LEFT = 260
const TRACK_RIGHT = 1660
const TRACK_WIDTH = TRACK_RIGHT - TRACK_LEFT

interface SnowParticle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  life: number
  maxLife: number
}

interface BgSnowflake {
  x: number
  y: number
  r: number
  vy: number
  drift: number
  phase: number
}

interface Popup {
  x: number
  y: number
  text: string
  color: string
  at: number
}

class SledEdgeGame implements MiniGame {
  private logic!: SledEdgeLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private endCalled = false
  private shake = 0
  private particles: SnowParticle[] = []
  private bgSnow: BgSnowflake[] = []
  private popups: Popup[] = []
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SledEdgeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )

    for (let i = 0; i < 65; i++) {
      this.bgSnow.push({
        x: this.ctx.random() * draw.W,
        y: this.ctx.random() * draw.H,
        r: 2 + this.ctx.random() * 4.5,
        vy: 28 + this.ctx.random() * 55,
        drift: 14 + this.ctx.random() * 24,
        phase: this.ctx.random() * Math.PI * 2,
      })
    }

    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.broadcastRoundStart()
  }

  private broadcastRoundStart() {
    const roundNo = this.logic.roundIndex + 1
    const profile = this.logic.currentProfile
    for (const p of this.ctx.players) {
      const sp = this.logic.players.get(p.id)!
      this.sendImmediate(p.id, {
        locked: false,
        prompt: `第 ${roundNo}/${TOTAL_ROUNDS} 輪【${profile.name}】右推加速・左拉煞車！`,
        score: `🛷 準備出發 · 累計 ${sp.totalScore} 分`,
      })
    }
  }

  private sendThrottled(id: string, state: ControllerState) {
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
      if (!s || this.logic.ended) return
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
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    // 背景飄雪始終更新
    for (const sf of this.bgSnow) {
      sf.y += sf.vy * safeDt
      sf.x += Math.sin(now * 1.4 + sf.phase) * sf.drift * safeDt
      if (sf.y > draw.H + 10) {
        sf.y = -10
        sf.x = this.ctx.random() * draw.W
      }
      if (sf.x < -10) sf.x = draw.W + 10
      if (sf.x > draw.W + 10) sf.x = -10
    }

    if (this.started && !this.logic.ended) {
      const events = this.logic.step(safeDt, now)
      const lanes = draw.lanes(this.ctx.players.length, 118, 1045)

      for (const ev of events) {
        if (ev.type === 'launch' && ev.playerId) {
          this.ctx.audio.whoosh()
          const sp = this.logic.players.get(ev.playerId)!
          this.sendThrottled(ev.playerId, {
            prompt: '🛷 加速滑行中！靠近崖邊時往左拉煞車！',
            score: `進度 ${Math.round(sp.pos * 100)}% · 累計 ${sp.totalScore} 分`,
          })
        } else if (ev.type === 'stopped' && ev.playerId) {
          const idx = this.ctx.players.findIndex((p) => p.id === ev.playerId)
          const sp = this.logic.players.get(ev.playerId)!
          const sc = ev.score ?? sp.roundScore
          if (sc >= 85) {
            this.ctx.audio.success()
          } else {
            this.ctx.audio.beep(740, 0.12, 'triangle', 0.2)
          }
          if (idx >= 0) {
            const lane = lanes[idx]
            const sx = TRACK_LEFT + sp.pos * TRACK_WIDTH
            this.popups.push({
              x: draw.clamp(sx, TRACK_LEFT + 80, TRACK_RIGHT - 40),
              y: lane.y - lane.h * 0.22,
              text: sc >= 90 ? `🔥 神煞車 +${sc} 分！` : `🏁 停穩 +${sc} 分`,
              color: sc >= 90 ? '#ffe066' : '#8ef9b8',
              at: now,
            })
            this.spawnBurst(sx, lane.y, sc >= 90 ? '#ffe066' : '#ffffff', 12)
          }
          this.sendImmediate(ev.playerId, {
            locked: true,
            prompt: sc >= 90 ? `🔥 太神了！貼崖停穩 +${sc} 分！` : `🏁 停穩！本輪 +${sc} 分`,
            score: `本輪 +${sc} 分 · 等待其他玩家…`,
          })
        } else if (ev.type === 'fell' && ev.playerId) {
          this.ctx.audio.fail()
          this.shake = Math.min(12, this.shake + 6)
          const idx = this.ctx.players.findIndex((p) => p.id === ev.playerId)
          if (idx >= 0) {
            const lane = lanes[idx]
            this.popups.push({
              x: TRACK_RIGHT - 40,
              y: lane.y - lane.h * 0.15,
              text: '💥 衝落懸崖！0 分',
              color: '#ff6b6b',
              at: now,
            })
            this.spawnBurst(TRACK_RIGHT + 12, lane.y, '#ff8787', 18)
          }
          this.sendImmediate(ev.playerId, {
            locked: true,
            prompt: '💥 衝落懸崖！本輪 0 分！',
            score: '本輪 0 分 · 等待下一輪…',
          })
        } else if (ev.type === 'roundSettled') {
          this.ctx.audio.tick()
          for (const rp of this.ctx.players) {
            const sp = this.logic.players.get(rp.id)!
            const lastFell = sp.fellHistory[sp.fellHistory.length - 1]
            const lastSc = sp.roundHistory[sp.roundHistory.length - 1] ?? 0
            this.sendImmediate(rp.id, {
              locked: true,
              prompt: lastFell ? '💥 本輪墜崖 0 分，準備下一輪！' : `✅ 本輪 +${lastSc} 分，累計 ${sp.totalScore} 分`,
              score: `累計總分 ${sp.totalScore} 分`,
            })
          }
        } else if (ev.type === 'roundStart') {
          this.ctx.audio.beep(660, 0.14, 'triangle', 0.22)
          this.broadcastRoundStart()
        }
      }

      // 滑行中雪花粒子與手機節流更新
      if (this.logic.phase === 'racing') {
        this.ctx.players.forEach((rp, idx) => {
          const sp = this.logic.players.get(rp.id)!
          const lane = lanes[idx]
          if (sp.status === 'sliding') {
            const sx = TRACK_LEFT + sp.pos * TRACK_WIDTH
            if (sp.braking && this.ctx.random() < 0.85) {
              // 煞車揚雪：向前上方噴出大量白雪
              for (let k = 0; k < 2; k++) {
                this.particles.push({
                  x: sx + 22 + this.ctx.random() * 10,
                  y: lane.y + lane.h * 0.12,
                  vx: 70 + this.ctx.random() * 160,
                  vy: -70 - this.ctx.random() * 110,
                  r: 4 + this.ctx.random() * 5,
                  color: '#ffffff',
                  life: 0,
                  maxLife: 0.35 + this.ctx.random() * 0.2,
                })
              }
            } else if (sp.boosting && this.ctx.random() < 0.7) {
              // 加速噴雪：往後方噴射彩色雪粒
              this.particles.push({
                x: sx - 26,
                y: lane.y + lane.h * 0.12 + (this.ctx.random() - 0.5) * 10,
                vx: -110 - this.ctx.random() * 150,
                vy: -25 + (this.ctx.random() - 0.5) * 45,
                r: 3.5 + this.ctx.random() * 4,
                color: this.ctx.random() < 0.4 ? rp.hex : '#dff6ff',
                life: 0,
                maxLife: 0.3 + this.ctx.random() * 0.15,
              })
            }

            const pct = Math.min(100, Math.round(sp.pos * 100))
            const warn = pct >= 78 ? '⚠️ 快到崖邊！往左煞車！' : sp.braking ? '❄️ 煞車減速中…' : '🛷 右推加速・左拉煞車'
            this.sendThrottled(rp.id, {
              prompt: warn,
              score: `位置 ${pct}% · 累計 ${sp.totalScore} 分`,
            })
          }
        })
      }
    }

    // 更新粒子與震動
    this.shake = Math.max(0, this.shake - safeDt * 28)
    for (const pt of this.particles) {
      pt.life += safeDt
      pt.x += pt.vx * safeDt
      pt.y += pt.vy * safeDt
      pt.vy += 260 * safeDt
    }
    this.particles = this.particles.filter((pt) => pt.life < pt.maxLife)
    this.popups = this.popups.filter((pp) => now - pp.at < 1.35)

    if (this.logic.isOver(now) && !this.endCalled) {
      this.endCalled = true
      this.ctx.audio.success()
      this.ctx.end()
    }

    this.render()
  }

  private spawnBurst(x: number, y: number, color: string, count: number) {
    for (let k = 0; k < count; k++) {
      const a = this.ctx.random() * Math.PI * 2
      const sp = 80 + this.ctx.random() * 240
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 60,
        r: 4 + this.ctx.random() * 5,
        color: k % 3 === 0 ? '#ffffff' : color,
        life: 0,
        maxLife: 0.45 + this.ctx.random() * 0.25,
      })
    }
  }

  private render() {
    const { g } = this.c
    const t = this.now
    const profile = this.logic.currentProfile
    const players = this.ctx.players
    const n = players.length
    const lanes = draw.lanes(n, 118, 1045)

    g.save()
    if (this.shake > 0.2) {
      const sx = Math.sin(t * 79) * this.shake
      const sy = Math.cos(t * 97) * this.shake
      g.translate(sx, sy)
    }

    // 1. 極地雪山背景
    const sky = g.createLinearGradient(0, 0, 0, draw.H)
    sky.addColorStop(0, '#0f3666')
    sky.addColorStop(0.42, '#2468a8')
    sky.addColorStop(1, '#5ca8dc')
    g.fillStyle = sky
    g.fillRect(-20, -20, draw.W + 40, draw.H + 40)

    // 遠山雪峰剪影
    g.fillStyle = 'rgba(210, 240, 255, 0.14)'
    g.beginPath()
    g.moveTo(0, 280)
    g.lineTo(240, 120)
    g.lineTo(480, 250)
    g.lineTo(790, 95)
    g.lineTo(1080, 230)
    g.lineTo(1380, 110)
    g.lineTo(1660, 240)
    g.lineTo(1920, 150)
    g.lineTo(1920, 1080)
    g.lineTo(0, 1080)
    g.closePath()
    g.fill()

    // 2. 右側深邃冰谷懸崖區（TRACK_RIGHT .. 1920）
    const cliffGrad = g.createLinearGradient(TRACK_RIGHT, 118, draw.W, draw.H)
    cliffGrad.addColorStop(0, '#091a33')
    cliffGrad.addColorStop(0.5, '#0e284d')
    cliffGrad.addColorStop(1, '#040d1c')
    g.fillStyle = cliffGrad
    g.fillRect(TRACK_RIGHT, 104, draw.W - TRACK_RIGHT, draw.H - 104)

    // 峽谷底部的淡藍寒霧
    const mist = g.createLinearGradient(TRACK_RIGHT, 780, TRACK_RIGHT, draw.H)
    mist.addColorStop(0, 'rgba(130, 215, 255, 0)')
    mist.addColorStop(1, 'rgba(165, 230, 255, 0.25)')
    g.fillStyle = mist
    g.fillRect(TRACK_RIGHT, 780, draw.W - TRACK_RIGHT, draw.H - 780)

    // 冰崖立體岩壁斷面
    g.fillStyle = '#5eb0dd'
    g.beginPath()
    g.moveTo(TRACK_RIGHT, 110)
    g.lineTo(TRACK_RIGHT + 28, 130)
    g.lineTo(TRACK_RIGHT + 16, 310)
    g.lineTo(TRACK_RIGHT + 34, 520)
    g.lineTo(TRACK_RIGHT + 18, 760)
    g.lineTo(TRACK_RIGHT + 30, 1060)
    g.lineTo(TRACK_RIGHT, 1060)
    g.closePath()
    g.fill()

    // 峽谷懸崖標示文字
    draw.text(g, '⚠️', TRACK_RIGHT + 130, 480, 72, '#ffd43b')
    draw.text(g, '萬丈冰崖', TRACK_RIGHT + 130, 560, 34, '#ff8787')
    draw.text(g, '越線 0 分！', TRACK_RIGHT + 130, 608, 26, 'rgba(255,205,205,0.85)')

    // 3. 平行雪道主體
    const trackBgColors: Record<1 | 2 | 3, [string, string]> = {
      1: ['#edf8ff', '#d6f0ff'],
      2: ['#dff6ff', '#b2e4fc'],
      3: ['#cdeeff', '#93d5fa'],
    }
    const [topIce, botIce] = trackBgColors[profile.slipLevel]

    players.forEach((rp, i) => {
      const lane = lanes[i]
      const sp = this.logic.players.get(rp.id)!
      const padY = Math.min(8, lane.h * 0.08)
      const laneTop = lane.top + padY
      const laneH = lane.h - padY * 2

      // 左側玩家名片區
      draw.roundRect(g, 20, laneTop, 224, laneH, 18, 'rgba(7, 25, 52, 0.78)', rp.hex, 3.5)
      const avR = Math.min(28, laneH * 0.3)
      draw.avatar(g, rp, 62, lane.y, avR)

      const nameSize = n >= 7 ? 20 : 24
      draw.text(g, rp.name.slice(0, 5), 100, lane.y - laneH * 0.18, nameSize, '#ffffff', 'left')
      draw.text(g, `${sp.totalScore} 分`, 100, lane.y + laneH * 0.19, n >= 7 ? 22 : 26, '#ffe066', 'left')

      // 各輪小圓點分數紀錄（靠名片右側）
      for (let r = 0; r < TOTAL_ROUNDS; r++) {
        const dotY = lane.y - (TOTAL_ROUNDS - 1) * 11 + r * 22
        const done = r < sp.roundHistory.length
        const fell = done && sp.fellHistory[r]
        const dotColor = !done
          ? r === this.logic.roundIndex
            ? '#4cc9f0'
            : 'rgba(255,255,255,0.22)'
          : fell
            ? '#ff5a5f'
            : '#3ddc84'
        g.fillStyle = dotColor
        g.beginPath()
        g.arc(224, dotY, 6.5, 0, Math.PI * 2)
        g.fill()
      }

      // 雪道本體（TRACK_LEFT .. TRACK_RIGHT）
      const iceGrad = g.createLinearGradient(TRACK_LEFT, laneTop, TRACK_LEFT, laneTop + laneH)
      iceGrad.addColorStop(0, topIce)
      iceGrad.addColorStop(1, botIce)
      g.beginPath()
      g.roundRect(TRACK_LEFT, laneTop, TRACK_WIDTH, laneH, 12)
      g.fillStyle = iceGrad
      g.fill()
      g.strokeStyle = 'rgba(255,255,255,0.65)'
      g.lineWidth = 2.5
      g.stroke()

      // 冰面反光斜紋（結冰/極凍輪次更明顯）
      g.save()
      g.beginPath()
      g.roundRect(TRACK_LEFT, laneTop, TRACK_WIDTH, laneH, 12)
      g.clip()

      const sheenAlpha = profile.slipLevel === 1 ? 0.16 : profile.slipLevel === 2 ? 0.28 : 0.38
      g.fillStyle = `rgba(255,255,255,${sheenAlpha})`
      for (let sx = TRACK_LEFT + 90; sx < TRACK_RIGHT - 40; sx += 220) {
        g.beginPath()
        g.moveTo(sx, laneTop)
        g.lineTo(sx + 56, laneTop)
        g.lineTo(sx + 16, laneTop + laneH)
        g.lineTo(sx - 40, laneTop + laneH)
        g.closePath()
        g.fill()
      }

      // 高分危險區（80% ~ 100%）金橘漸層提示
      const dangerX = TRACK_LEFT + TRACK_WIDTH * 0.8
      const dangerGrad = g.createLinearGradient(dangerX, laneTop, TRACK_RIGHT, laneTop)
      dangerGrad.addColorStop(0, 'rgba(255, 200, 50, 0.06)')
      dangerGrad.addColorStop(0.65, 'rgba(255, 160, 40, 0.26)')
      dangerGrad.addColorStop(1, 'rgba(255, 75, 75, 0.42)')
      g.fillStyle = dangerGrad
      g.fillRect(dangerX, laneTop, TRACK_RIGHT - dangerX, laneH)

      // 進度虛線刻度（25%, 50%, 75%, 90%）
      const marks = [0.25, 0.5, 0.75, 0.9]
      g.lineWidth = 2
      g.setLineDash([8, 8])
      for (const m of marks) {
        const mx = TRACK_LEFT + TRACK_WIDTH * m
        g.strokeStyle = m >= 0.9 ? 'rgba(220, 50, 50, 0.55)' : 'rgba(40, 110, 165, 0.28)'
        g.beginPath()
        g.moveTo(mx, laneTop)
        g.lineTo(mx, laneTop + laneH)
        g.stroke()
      }
      g.setLineDash([])

      // 滑行雪橇軌跡線（從起點到雪橇位置）
      if (sp.pos > 0.005) {
        const trailEnd = TRACK_LEFT + Math.min(1, sp.pos) * TRACK_WIDTH
        g.strokeStyle = 'rgba(100, 175, 220, 0.48)'
        g.lineWidth = Math.max(3, laneH * 0.06)
        g.beginPath()
        g.moveTo(TRACK_LEFT + 12, lane.y + laneH * 0.16)
        g.lineTo(trailEnd, lane.y + laneH * 0.16)
        g.stroke()
      }

      // 懸崖邊緣紅白警戒帶（最後 16px）
      const stripeX = TRACK_RIGHT - 16
      for (let sy = laneTop; sy < laneTop + laneH; sy += 16) {
        g.fillStyle = Math.floor((sy - laneTop) / 16) % 2 === 0 ? '#ff4d4d' : '#ffffff'
        g.fillRect(stripeX, sy, 16, 16)
      }

      g.restore()

      // 繪製雪橇與玩家
      this.drawSled(g, rp, sp, lane.y, laneH)
    })

    // 刻度數字標籤（畫在第一條雪道上方邊緣附近）
    const labelMarks = [
      { p: 0, label: '起點' },
      { p: 0.25, label: '25%' },
      { p: 0.5, label: '50%' },
      { p: 0.75, label: '75%' },
      { p: 0.9, label: '90% 🔥' },
      { p: 1, label: '崖邊 100%' },
    ]
    for (const lm of labelMarks) {
      const mx = TRACK_LEFT + TRACK_WIDTH * lm.p
      draw.text(
        g,
        lm.label,
        mx,
        102,
        20,
        lm.p >= 0.9 ? '#ffe066' : 'rgba(235, 248, 255, 0.85)',
        'center',
        700,
      )
    }

    // 4. 雪花飛濺粒子
    for (const pt of this.particles) {
      const k = pt.life / pt.maxLife
      g.globalAlpha = Math.max(0, 1 - k)
      g.fillStyle = pt.color
      g.beginPath()
      g.arc(pt.x, pt.y, pt.r * (1 - k * 0.35), 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1

    // 5. 背景飄雪（輕微覆蓋於前景營造雪境感）
    g.fillStyle = 'rgba(255, 255, 255, 0.55)'
    for (const sf of this.bgSnow) {
      g.beginPath()
      g.arc(sf.x, sf.y, sf.r, 0, Math.PI * 2)
      g.fill()
    }

    // 6. 漂浮事件文字
    for (const pp of this.popups) {
      const k = (t - pp.at) / 1.35
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, pp.x, pp.y - k * 42, 32, pp.color)
      g.globalAlpha = 1
    }

    g.restore()

    // 7. 頂部 HUD（避開中央 draw.timerBar 660..1260）
    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)

    // 左上：輪次與雪道滑度特性
    draw.roundRect(g, 24, 18, 600, 56, 28, 'rgba(7, 25, 52, 0.78)', 'rgba(130, 220, 255, 0.7)', 3)
    const stars = '⚡'.repeat(profile.slipLevel)
    draw.text(
      g,
      `第 ${this.logic.roundIndex + 1}/${TOTAL_ROUNDS} 輪 · ${profile.badge} · 滑度 ${stars}`,
      324,
      47,
      26,
      '#e8f8ff',
    )

    // 右上：本輪剩餘時間或結算狀態
    draw.roundRect(g, 1296, 18, 600, 56, 28, 'rgba(7, 25, 52, 0.78)', 'rgba(255, 224, 102, 0.7)', 3)
    if (this.logic.phase === 'settle') {
      draw.text(g, `🏆 第 ${this.logic.roundIndex + 1} 輪結算中…`, 1596, 47, 28, '#ffe066')
    } else if (this.logic.phase === 'finished') {
      draw.text(g, '🎉 全部輪次完成！', 1596, 47, 28, '#8ef9b8')
    } else {
      const roundLeft = Math.max(0, ROUND_DURATION - this.logic.roundElapsed)
      draw.text(
        g,
        `⏱ 本輪剩餘 ${roundLeft.toFixed(1)} 秒 · 右加速 / 左煞車`,
        1596,
        47,
        25,
        roundLeft < 3 ? '#ff8787' : '#ffffff',
      )
    }

    // 輪次結算橫幅
    if (this.started && this.logic.phase === 'settle') {
      draw.roundRect(g, 610, 475, 700, 126, 30, 'rgba(7, 25, 52, 0.88)', '#ffe066', 4)
      const isLast = this.logic.roundIndex + 1 >= TOTAL_ROUNDS
      draw.text(g, `第 ${this.logic.roundIndex + 1} 輪結算完成！`, 960, 518, 38, '#ffe066')
      draw.text(
        g,
        isLast ? '正在統計最終總分…' : `下一輪：${this.logic.profiles[this.logic.roundIndex + 1].badge}`,
        960,
        566,
        28,
        '#d4f2ff',
      )
    }

    // 開場待命提示
    if (!this.started) {
      draw.roundRect(g, 490, 470, 940, 136, 32, 'rgba(7, 25, 52, 0.88)', '#8be8ff', 4)
      draw.text(g, '🛷 搖桿往右加速・往左煞車，停在最靠近懸崖邊！', 960, 518, 36, '#ffffff')
      draw.text(g, '小心冰面慣性，衝過紅白線就會掉下懸崖 0 分！', 960, 568, 26, '#ffe066')
    }
  }

  private drawSled(
    g: CanvasRenderingContext2D,
    rp: RosterPlayer,
    sp: SledPlayer,
    laneY: number,
    laneH: number,
  ) {
    const scale = draw.clamp(laneH / 120, 0.58, 1.08)
    let sx = TRACK_LEFT + sp.pos * TRACK_WIDTH
    let sy = laneY
    let tilt = 0

    if (sp.status === 'fell') {
      // 拋物線翻滾墜落動畫
      const fallDt = Math.max(0, this.logic.roundElapsed - sp.fallAt)
      sx = TRACK_RIGHT + 14 + sp.fallVel * TRACK_WIDTH * 0.45 * fallDt
      sy = laneY + 380 * fallDt * fallDt
      tilt = fallDt * 5.2
      if (sy > draw.H + 100) return
    } else if (sp.boosting) {
      tilt = 0.08
    } else if (sp.braking) {
      tilt = -0.14
    }

    g.save()
    g.translate(sx, sy)
    g.rotate(tilt)

    // 陰影（未墜崖時）
    if (sp.status !== 'fell') {
      g.fillStyle = 'rgba(15, 65, 110, 0.25)'
      g.beginPath()
      g.ellipse(0, 22 * scale, 36 * scale, 10 * scale, 0, 0, Math.PI * 2)
      g.fill()
    }

    // 雪橇滑刀（金屬底架）
    g.strokeStyle = '#334e68'
    g.lineWidth = 5 * scale
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(-34 * scale, 20 * scale)
    g.lineTo(28 * scale, 20 * scale)
    g.quadraticCurveTo(42 * scale, 20 * scale, 44 * scale, 6 * scale)
    g.stroke()

    // 雪橇木座（帶玩家主色條）
    draw.roundRect(
      g,
      -32 * scale,
      2 * scale,
      62 * scale,
      14 * scale,
      6 * scale,
      rp.hex,
      '#ffffff',
      2.5 * scale,
    )

    // 角色頭像坐在雪橇上
    draw.avatar(g, rp, -2 * scale, -14 * scale, 23 * scale)

    // 煞車紅光警示弧
    if (sp.braking && sp.status === 'sliding') {
      g.strokeStyle = '#ff6b6b'
      g.lineWidth = 4 * scale
      g.beginPath()
      g.arc(32 * scale, 10 * scale, 12 * scale, -0.7, 0.7)
      g.stroke()
    }

    g.restore()

    // 停穩時顯示金色分數徽章（不被旋轉影響）
    if (sp.status === 'stopped') {
      const badgeX = draw.clamp(sx, TRACK_LEFT + 60, TRACK_RIGHT - 72)
      const badgeY = laneY - Math.min(36, laneH * 0.32)
      const high = sp.roundScore >= 90
      draw.roundRect(
        g,
        badgeX - 52,
        badgeY - 16,
        104,
        32,
        16,
        high ? '#ffc12e' : 'rgba(7, 25, 52, 0.85)',
        high ? '#ffffff' : '#3ddc84',
        2.5,
      )
      draw.text(
        g,
        `${sp.roundScore} 分`,
        badgeX,
        badgeY + 1,
        20,
        high ? '#2a1a00' : '#8ef9b8',
      )
    } else if (sp.status === 'timeout') {
      draw.roundRect(g, TRACK_LEFT + 20, laneY - 16, 120, 32, 16, 'rgba(7, 25, 52, 0.78)', 'rgba(255,255,255,0.4)', 2)
      draw.text(g, '未出發 0', TRACK_LEFT + 80, laneY + 1, 18, '#cfd8dc')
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
  gameId: '066-sled-edge',
  thumbnail: '🛷',
  instructions: [
    '搖桿往右推加速下滑，往左拉煞車減速；冰面很滑，放開還會滑一段距離！',
    '目標是停穩在最靠近右側懸崖邊緣（0%～100%），越貼近崖邊分數越高！',
    '一旦衝過紅白警戒線掉下懸崖本輪 0 分！共 3 輪不同滑度雪道，累計總分最高勝',
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new SledEdgeGame(ctx),
})
