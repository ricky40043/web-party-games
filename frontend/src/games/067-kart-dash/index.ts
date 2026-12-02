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
  CX,
  CY,
  INNER_WALL_R,
  KART_R,
  LX,
  OUTER_WALL_R,
  RX,
  TOTAL_LAPS,
  TRACK_HALF_W,
  TRACK_R,
  KartDashLogic,
  sampleTrack,
  type BoostPad,
  type KartState,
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
}

interface Popup {
  x: number
  y: number
  text: string
  color: string
  at: number
}

interface TreeDeco {
  x: number
  y: number
  r: number
  tone: string
}

/** 畫一個跑道形（Stadium）路徑，半徑為 r */
function traceStadium(g: CanvasRenderingContext2D, r: number) {
  g.beginPath()
  g.moveTo(LX, CY - r)
  g.lineTo(RX, CY - r)
  g.arc(RX, CY, r, -Math.PI / 2, Math.PI / 2)
  g.lineTo(LX, CY + r)
  g.arc(LX, CY, r, Math.PI / 2, Math.PI * 1.5)
  g.closePath()
}

class KartDashGame implements MiniGame {
  private logic!: KartDashLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private endCalled = false
  private shake = 0
  private particles: Particle[] = []
  private popups: Popup[] = []
  private trees: TreeDeco[] = []
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private lastStatus = new Map<string, string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new KartDashLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )

    // 賽道外圍四角的裝飾小樹（遠離賽道，絕不遮擋視線）
    const treeCoords: Array<[number, number, number]> = [
      [82, 165, 30],
      [148, 128, 24],
      [1838, 165, 30],
      [1772, 128, 24],
      [84, 955, 32],
      [158, 1005, 25],
      [1836, 955, 32],
      [1762, 1005, 25],
    ]
    const tones = ['#2e8b42', '#3aa34f', '#257636']
    treeCoords.forEach(([x, y, r], i) => {
      this.trees.push({ x, y, r, tone: tones[i % tones.length] })
    })

    this.c = this.ctx.createCanvas()
    this.render()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: '傾斜轉向！前傾加速・後傾煞車過彎，衝刺 3 圈！',
      score: `第 1/${TOTAL_LAPS} 圈`,
      locked: false,
    })
  }

  private sendThrottled(id: string, state: ControllerState) {
    const k = this.logic.karts.get(id)
    if (!k || k.finishedAt !== null) return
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
      const cur = this.logic.karts.get(id)
      if (!s || !cur || cur.finishedAt !== null) return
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
    if (input.inputType !== 'tilt' && input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.logic.setTilt(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && !this.endCalled) {
      const ev = this.logic.step(safeDt, now)

      // 小車擦撞特效
      for (const b of ev.bumps) {
        this.ctx.audio.hit()
        this.shake = Math.min(7, Math.max(this.shake, Math.min(7, b.impact / 70)))
        for (let i = 0; i < 6; i++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 90 + this.ctx.random() * 180
          this.particles.push({
            x: b.x,
            y: b.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 4 + this.ctx.random() * 4,
            color: i % 2 === 0 ? '#ffe066' : '#ffffff',
            life: 0,
            maxLife: 0.28,
          })
        }
      }

      // 踩到金色加速帶特效
      for (const bs of ev.boosts) {
        this.ctx.audio.whoosh()
        const k = this.logic.karts.get(bs.playerId)!
        for (let i = 0; i < 12; i++) {
          const a = k.heading + Math.PI + (this.ctx.random() - 0.5) * 1.1
          const sp = 140 + this.ctx.random() * 240
          this.particles.push({
            x: k.x,
            y: k.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 5 + this.ctx.random() * 6,
            color: i % 2 === 0 ? '#ffd23f' : '#ff8c24',
            life: 0,
            maxLife: 0.36,
          })
        }
        this.sendThrottled(bs.playerId, {
          prompt: '⚡ 踩中加速帶！全速衝刺！',
          score: `第 ${Math.min(k.laps + 1, TOTAL_LAPS)}/${TOTAL_LAPS} 圈`,
        })
      }

      // 完成一圈（尚未衝線）
      for (const lp of ev.laps) {
        if (lp.lap < TOTAL_LAPS) {
          this.ctx.audio.beep(880 + lp.lap * 140, 0.16, 'triangle', 0.22)
          const rp = this.ctx.player(lp.playerId)
          const k = this.logic.karts.get(lp.playerId)!
          const text = lp.lap === TOTAL_LAPS - 1 ? `🔥 ${rp?.name ?? ''} 最後一圈！` : `🏁 ${rp?.name ?? ''} 完成第 ${lp.lap} 圈`
          this.popups.push({
            x: draw.clamp(k.x, 220, 1700),
            y: draw.clamp(k.y - 36, 150, 960),
            text,
            color: lp.lap === TOTAL_LAPS - 1 ? '#ff9f1c' : '#7ef9ff',
            at: now,
          })
          this.sendThrottled(lp.playerId, {
            prompt: lp.lap === TOTAL_LAPS - 1 ? '🔥 最後一圈！全力衝線！' : `👍 完成第 ${lp.lap} 圈！繼續衝！`,
            score: `第 ${lp.lap + 1}/${TOTAL_LAPS} 圈`,
          })
        }
      }

      // 完賽衝線
      for (const fn of ev.finishes) {
        this.ctx.audio.success()
        const rp = this.ctx.player(fn.playerId)
        const k = this.logic.karts.get(fn.playerId)!
        const medal = fn.rank === 1 ? '🥇' : fn.rank === 2 ? '🥈' : fn.rank === 3 ? '🥉' : '🏁'
        this.popups.push({
          x: draw.clamp(k.x, 240, 1680),
          y: draw.clamp(k.y - 40, 150, 960),
          text: `${medal} ${rp?.name ?? ''} 第 ${fn.rank} 名衝線！`,
          color: '#ffd23f',
          at: now,
        })
        for (let i = 0; i < 20; i++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 110 + this.ctx.random() * 260
          this.particles.push({
            x: k.x,
            y: k.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 5 + this.ctx.random() * 6,
            color: ['#ffd23f', '#ff5ca8', '#4cc9f0', '#3ddc84'][i % 4],
            life: 0,
            maxLife: 0.65,
          })
        }
        this.sendImmediate(fn.playerId, {
          locked: true,
          prompt: `${medal} 完賽！第 ${fn.rank} 名（${fn.time.toFixed(1)} 秒）`,
          score: `🏁 3/${TOTAL_LAPS} 圈完成`,
        })
      }

      // 持續粒子（加速尾焰 / 草地草屑）與狀態同步
      for (const rp of this.ctx.players) {
        const k = this.logic.karts.get(rp.id)!
        if (k.finishedAt !== null) continue

        if (k.boostTimer > 0 && this.ctx.random() < 0.8) {
          const backX = k.x - Math.cos(k.heading) * (KART_R + 4)
          const backY = k.y - Math.sin(k.heading) * (KART_R + 4)
          this.particles.push({
            x: backX + (this.ctx.random() - 0.5) * 10,
            y: backY + (this.ctx.random() - 0.5) * 10,
            vx: -Math.cos(k.heading) * (110 + this.ctx.random() * 80),
            vy: -Math.sin(k.heading) * (110 + this.ctx.random() * 80),
            r: 7 + this.ctx.random() * 6,
            color: this.ctx.random() < 0.5 ? '#ffd23f' : '#ff6b35',
            life: 0,
            maxLife: 0.24,
          })
        } else if (k.onGrass && k.speed > 90 && this.ctx.random() < 0.45) {
          const backX = k.x - Math.cos(k.heading) * KART_R
          const backY = k.y - Math.sin(k.heading) * KART_R
          this.particles.push({
            x: backX + (this.ctx.random() - 0.5) * 14,
            y: backY + (this.ctx.random() - 0.5) * 14,
            vx: (this.ctx.random() - 0.5) * 80,
            vy: (this.ctx.random() - 0.5) * 80,
            r: 4 + this.ctx.random() * 4,
            color: '#63cc55',
            life: 0,
            maxLife: 0.3,
          })
        }

        // 逆向或草地狀態變化時才節流提示手機
        const statusKey = k.wrongWay ? 'wrong' : k.onGrass ? 'grass' : `lap-${k.laps}`
        if (statusKey !== this.lastStatus.get(rp.id)) {
          this.lastStatus.set(rp.id, statusKey)
          if (k.wrongWay) {
            this.sendThrottled(rp.id, {
              prompt: '↩️ 逆向了！快轉回順時針方向！',
              score: `第 ${Math.min(k.laps + 1, TOTAL_LAPS)}/${TOTAL_LAPS} 圈`,
            })
          } else if (k.onGrass) {
            this.sendThrottled(rp.id, {
              prompt: '🌿 踩到草地會減速，快回柏油路！',
              score: `第 ${Math.min(k.laps + 1, TOTAL_LAPS)}/${TOTAL_LAPS} 圈`,
            })
          } else {
            this.sendThrottled(rp.id, {
              prompt: '🏎️ 傾斜轉向！前傾加速・後傾過彎',
              score: `第 ${Math.min(k.laps + 1, TOTAL_LAPS)}/${TOTAL_LAPS} 圈`,
            })
          }
        }
      }

      if (this.logic.isOver(now)) {
        this.endCalled = true
        this.ctx.audio.success()
        this.ctx.end()
      }
    }

    // 粒子與震動更新
    this.shake = Math.max(0, this.shake - safeDt * 24)
    for (const pt of this.particles) {
      pt.life += safeDt
      pt.x += pt.vx * safeDt
      pt.y += pt.vy * safeDt
      pt.vx *= Math.exp(-4 * safeDt)
      pt.vy *= Math.exp(-4 * safeDt)
    }
    this.particles = this.particles.filter((pt) => pt.life < pt.maxLife)
    this.popups = this.popups.filter((pp) => now - pp.at < 1.5)

    this.render()
  }

  private render() {
    const { g } = this.c
    const t = this.now

    g.save()
    if (this.shake > 0.2) {
      g.translate(Math.sin(t * 79) * this.shake, Math.cos(t * 97) * this.shake)
    }

    // 1. 陽光草坪背景與淺綠斜條紋
    g.fillStyle = '#47ad52'
    g.fillRect(-20, -20, 1960, 1120)
    g.fillStyle = 'rgba(255, 255, 255, 0.055)'
    for (let x = -300; x < 2200; x += 110) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x + 55, 0)
      g.lineTo(x - 180, 1080)
      g.lineTo(x - 235, 1080)
      g.closePath()
      g.fill()
    }

    // 2. 外圍護欄（紅白相間邊界）
    traceStadium(g, OUTER_WALL_R + 10)
    g.fillStyle = '#2d6e35'
    g.fill()

    traceStadium(g, OUTER_WALL_R)
    g.fillStyle = '#53bd5e' // 草地減速區底色（較亮，清楚區分）
    g.fill()
    g.lineWidth = 14
    g.strokeStyle = '#ffffff'
    g.stroke()
    g.setLineDash([28, 28])
    g.strokeStyle = '#ef476f'
    g.stroke()
    g.setLineDash([])

    // 3. 柏油賽道與紅白路肩
    traceStadium(g, TRACK_R + TRACK_HALF_W + 10)
    g.fillStyle = '#ffffff'
    g.fill()
    g.lineWidth = 10
    g.setLineDash([22, 22])
    g.strokeStyle = '#e63946'
    g.stroke()
    g.setLineDash([])

    // 主柏油路面
    traceStadium(g, TRACK_R + TRACK_HALF_W)
    g.fillStyle = '#383e4a'
    g.fill()

    // 賽道中央導引虛線
    traceStadium(g, TRACK_R)
    g.strokeStyle = 'rgba(255, 255, 255, 0.3)'
    g.lineWidth = 5
    g.setLineDash([32, 28])
    g.stroke()
    g.setLineDash([])

    // 賽道順時針大箭頭標記（清晰防逆向）
    for (const s of [0.16, 0.42, 0.66, 0.91]) {
      const p = sampleTrack(s, 0)
      g.save()
      g.translate(p.x, p.y)
      g.rotate(p.angle)
      g.fillStyle = 'rgba(255, 255, 255, 0.2)'
      g.beginPath()
      g.moveTo(28, 0)
      g.lineTo(-14, -22)
      g.lineTo(-4, 0)
      g.lineTo(-14, 22)
      g.closePath()
      g.fill()
      g.restore()
    }

    // 檢查點淡藍標線（s = 0.25, 0.50, 0.75）
    for (const s of [0.25, 0.5, 0.75]) {
      const inner = sampleTrack(s, -TRACK_HALF_W + 6)
      const outer = sampleTrack(s, TRACK_HALF_W - 6)
      g.strokeStyle = 'rgba(76, 201, 240, 0.35)'
      g.lineWidth = 5
      g.setLineDash([12, 10])
      g.beginPath()
      g.moveTo(inner.x, inner.y)
      g.lineTo(outer.x, outer.y)
      g.stroke()
      g.setLineDash([])
    }

    // 4. 內場草地減速區與內護欄
    traceStadium(g, TRACK_R - TRACK_HALF_W)
    g.fillStyle = '#53bd5e'
    g.fill()
    g.lineWidth = 10
    g.strokeStyle = '#ffffff'
    g.stroke()
    g.setLineDash([20, 20])
    g.strokeStyle = '#e63946'
    g.stroke()
    g.setLineDash([])

    // 內場核心公園區（內護欄）
    traceStadium(g, INNER_WALL_R)
    g.fillStyle = '#338a40'
    g.fill()
    g.lineWidth = 12
    g.strokeStyle = '#ffffff'
    g.stroke()
    g.setLineDash([24, 24])
    g.strokeStyle = '#ef476f'
    g.stroke()
    g.setLineDash([])

    // 內場中央看板：標題與即時前三名
    this.drawInfieldBoard(g)

    // 5. 起跑／終點棋盤線（上方直道中央 x = CX）
    this.drawStartFinishLine(g)

    // 6. 金色加速帶（動態發光箭頭）
    for (const pad of this.logic.boostPads) {
      this.drawBoostPad(g, pad, t)
    }

    // 7. 四角裝飾小樹
    for (const tr of this.trees) {
      g.fillStyle = 'rgba(15, 48, 20, 0.28)'
      g.beginPath()
      g.arc(tr.x + 5, tr.y + 7, tr.r, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = tr.tone
      g.beginPath()
      g.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = 'rgba(190, 255, 165, 0.28)'
      g.beginPath()
      g.arc(tr.x - tr.r * 0.28, tr.y - tr.r * 0.28, tr.r * 0.48, 0, Math.PI * 2)
      g.fill()
    }

    // 8. 粒子效果
    for (const pt of this.particles) {
      const k = pt.life / pt.maxLife
      g.globalAlpha = Math.max(0, 1 - k)
      g.fillStyle = pt.color
      g.beginPath()
      g.arc(pt.x, pt.y, pt.r * (1 - k * 0.35), 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1

    // 9. 繪製全部小車
    for (const rp of this.ctx.players) {
      const k = this.logic.karts.get(rp.id)!
      this.drawKart(g, rp, k, t)
    }

    // 10. 漂浮事件文字
    for (const pp of this.popups) {
      const k = (t - pp.at) / 1.5
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, pp.x, pp.y - k * 48, 34, pp.color)
      g.globalAlpha = 1
    }

    g.restore()

    // 11. 頂部 HUD（避開中央 timerBar）
    this.drawHud(g, t)

    if (!this.started) {
      draw.roundRect(g, 530, 505, 860, 125, 32, 'rgba(18, 28, 42, 0.86)', '#ffd23f', 4)
      draw.text(g, '🏎️ 傾斜轉向・前傾加速・後傾過彎！', 960, 548, 36, '#ffffff')
      draw.text(g, `搶佔金色加速帶，最快跑完 ${TOTAL_LAPS} 圈奪冠！`, 960, 594, 26, '#ffd23f')
    }
  }

  private drawStartFinishLine(g: CanvasRenderingContext2D) {
    const topY = CY - TRACK_R - TRACK_HALF_W
    const h = TRACK_HALF_W * 2
    const cols = 2
    const rows = 14
    const cw = 14
    const ch = h / rows
    const x0 = CX - cw

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        g.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#1b1f27'
        g.fillRect(x0 + c * cw, topY + r * ch, cw, ch)
      }
    }

    // 上下旗幟小柱
    draw.text(g, '🏁', CX, topY - 22, 30)
    draw.text(g, '🏁', CX, topY + h + 22, 30)
  }

  private drawBoostPad(g: CanvasRenderingContext2D, pad: BoostPad, t: number) {
    g.save()
    g.translate(pad.x, pad.y)
    g.rotate(pad.angle)

    const w = 96
    const h = 44
    // 外層光暈
    g.fillStyle = 'rgba(255, 206, 46, 0.25)'
    draw.roundRect(g, -w / 2 - 6, -h / 2 - 6, w + 12, h + 12, 14, 'rgba(255, 206, 46, 0.24)')

    // 金色底板
    const grad = g.createLinearGradient(-w / 2, 0, w / 2, 0)
    grad.addColorStop(0, '#f59f00')
    grad.addColorStop(0.5, '#ffd43b')
    grad.addColorStop(1, '#fff3bf')
    draw.roundRect(g, -w / 2, -h / 2, w, h, 10, undefined, '#fff8db', 3)
    g.fillStyle = grad
    g.fill()

    // 流動的三個加速箭頭
    const phase = (t * 4.2) % 1
    for (let i = 0; i < 3; i++) {
      const ax = -28 + i * 24 + phase * 14 - 7
      const alpha = 0.55 + 0.45 * Math.sin(t * 10 - i * 1.3)
      g.strokeStyle = `rgba(120, 42, 0, ${alpha})`
      g.lineWidth = 5
      g.lineCap = 'round'
      g.lineJoin = 'round'
      g.beginPath()
      g.moveTo(ax - 7, -11)
      g.lineTo(ax + 6, 0)
      g.lineTo(ax - 7, 11)
      g.stroke()
    }
    g.restore()
  }

  private drawInfieldBoard(g: CanvasRenderingContext2D) {
    draw.roundRect(g, CX - 260, CY - 84, 520, 168, 28, 'rgba(18, 52, 26, 0.72)', 'rgba(255, 255, 255, 0.28)', 3)
    draw.text(g, '🏎️ 小車衝刺・3 圈競速', CX, CY - 46, 30, '#ffe066')

    const ranked = this.logic.rankings().slice(0, 3)
    const medals = ['🥇', '🥈', '🥉']
    ranked.forEach((k, idx) => {
      const rp = this.ctx.player(k.id)
      if (!rp) return
      const rx = CX - 165 + idx * 165
      const ry = CY + 18
      draw.roundRect(g, rx - 74, ry - 36, 148, 72, 16, 'rgba(0, 0, 0, 0.28)', rp.hex, 2.5)
      draw.text(g, `${medals[idx]} ${rp.emoji}`, rx, ry - 12, 24, '#ffffff')
      const sub = k.finishedAt !== null ? `${k.finishedAt.toFixed(1)}s` : `L${k.laps + 1} ${Math.round(k.lapProgress * 100)}%`
      draw.text(g, sub, rx, ry + 18, 20, k.finishedAt !== null ? '#ffd23f' : '#d8f5e0')
    })
  }

  private drawKart(g: CanvasRenderingContext2D, rp: RosterPlayer, k: KartState, t: number) {
    g.save()
    g.translate(k.x, k.y)

    // 加速帶外圈發光
    if (k.boostTimer > 0) {
      g.save()
      g.strokeStyle = '#ffd23f'
      g.lineWidth = 5
      g.shadowColor = '#ffd23f'
      g.shadowBlur = 14
      g.beginPath()
      g.arc(0, 0, KART_R + 8, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }

    g.save()
    g.rotate(k.heading)

    // 陰影
    g.fillStyle = 'rgba(0, 0, 0, 0.28)'
    g.beginPath()
    g.ellipse(2, 5, KART_R + 5, KART_R - 4, 0, 0, Math.PI * 2)
    g.fill()

    // 四顆輪胎（前輪隨轉向微微擺動）
    const steerAng = k.tiltX * 0.35
    const drawWheel = (wx: number, wy: number, ang: number) => {
      g.save()
      g.translate(wx, wy)
      g.rotate(ang)
      draw.roundRect(g, -6, -3.5, 12, 7, 2.5, '#181b20')
      g.restore()
    }
    drawWheel(-12, -16, 0)
    drawWheel(-12, 16, 0)
    drawWheel(13, -15, steerAng)
    drawWheel(13, 15, steerAng)

    // 後擾流板
    draw.roundRect(g, -24, -15, 7, 30, 3, '#1e242d', '#ffffff', 1.5)

    // 主車身（流線卡丁車外型）
    g.beginPath()
    g.moveTo(25, 0)
    g.quadraticCurveTo(22, -13, 6, -15)
    g.lineTo(-18, -14)
    g.quadraticCurveTo(-22, 0, -18, 14)
    g.lineTo(6, 15)
    g.quadraticCurveTo(22, 13, 25, 0)
    g.closePath()
    g.fillStyle = rp.hex
    g.fill()
    g.lineWidth = 3
    g.strokeStyle = '#ffffff'
    g.stroke()

    // 白色賽車中央條紋
    g.fillStyle = 'rgba(255, 255, 255, 0.72)'
    g.fillRect(6, -3, 14, 6)

    // 車頭安全帽圓底
    g.beginPath()
    g.arc(-2, 0, 12, 0, Math.PI * 2)
    g.fillStyle = '#ffffff'
    g.fill()
    g.restore()

    // 玩家角色 emoji（保持正向容易辨認）
    g.font = '20px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(rp.emoji, 0, 1)

    // 逆向警示
    if (k.wrongWay && k.finishedAt === null) {
      const pulse = 0.65 + 0.35 * Math.sin(t * 14)
      g.globalAlpha = pulse
      draw.roundRect(g, -44, -KART_R - 58, 88, 26, 13, 'rgba(220, 38, 38, 0.92)')
      draw.text(g, '↩️ 逆向', 0, -KART_R - 45, 18, '#ffffff')
      g.globalAlpha = 1
    } else {
      // 玩家名牌與圈數
      const tag = k.finishedAt !== null ? '🏁' : `L${k.laps + 1}`
      draw.roundRect(g, -48, -KART_R - 34, 96, 24, 12, 'rgba(15, 24, 38, 0.76)')
      draw.text(g, `${rp.name.slice(0, 3)} ${tag}`, 0, -KART_R - 21, 16, k.finishedAt !== null ? '#ffd23f' : '#ffffff')
    }

    g.restore()
  }

  private drawHud(g: CanvasRenderingContext2D, t: number) {
    const players = this.ctx.players
    const n = players.length
    const half = Math.ceil(n / 2)
    const w = Math.min(285, 600 / half)

    players.forEach((p, i) => {
      const k = this.logic.karts.get(p.id)!
      const left = i < half
      const j = left ? i : i - half
      const x = left ? 36 + j * w : 1884 - (n - half - j) * w
      const done = k.finishedAt !== null
      draw.roundRect(
        g,
        x,
        20,
        w - 10,
        56,
        28,
        done ? 'rgba(20, 56, 36, 0.84)' : 'rgba(16, 26, 40, 0.74)',
        done ? '#ffd23f' : p.hex,
        done ? 4 : 3,
      )
      draw.avatar(g, p, x + 28, 48, 20)
      draw.text(g, p.name.slice(0, w > 210 ? 5 : 2), x + 56, 48, 21, '#ffffff', 'left')
      const badge = done ? `🏁#${k.finishRank}` : `${k.laps}/${TOTAL_LAPS}圈`
      draw.text(g, badge, x + w - 22, 48, 22, done ? '#ffd23f' : '#a8e6ff', 'right')
    })

    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)

    // 左下角完賽進度
    draw.roundRect(g, 36, 1008, 280, 48, 24, 'rgba(16, 26, 40, 0.72)', 'rgba(255, 255, 255, 0.35)', 2.5)
    draw.text(g, `🏁 完賽 ${this.logic.finishedCount()} / ${n} 人`, 176, 1032, 24, '#ffffff')

    // 右下角操作小提示
    draw.roundRect(g, 1450, 1008, 434, 48, 24, 'rgba(16, 26, 40, 0.72)', 'rgba(255, 210, 63, 0.45)', 2.5)
    draw.text(g, '📱 左右傾轉向・前傾加速・後傾過彎', 1667, 1032, 22, '#ffe89c')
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
  gameId: '067-kart-dash',
  thumbnail: '🏎️',
  instructions: [
    '傾斜手機控制卡丁車：左右傾斜轉向，往前傾加速、往後傾煞車過彎',
    '善用賽道上的金色加速帶衝刺，避開內外草地減速區與護欄',
    '順時針跑完 3 圈即衝線！越快完賽分數越高（未完賽依圈數與進度計分）',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new KartDashGame(ctx),
})
