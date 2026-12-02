import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  CROWN_LIFETIME,
  DEEP_LINE,
  JELLY_OXYGEN_LOSS,
  OXYGEN_EMPTY_PENALTY,
  OXYGEN_MAX,
  SEA,
  SURFACE_LINE,
  TreasureDiveLogic,
  type Jellyfish,
  type Treasure,
} from './logic'

interface BubbleFx {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  at: number
  life: number
}

interface FloatFx {
  x: number
  y: number
  text: string
  color: string
  at: number
  big: boolean
}

interface RingFx {
  x: number
  y: number
  color: string
  at: number
  maxR: number
}

interface SparkFx {
  x: number
  y: number
  at: number
  color: string
}

const SEA_W = SEA.right - SEA.left
const SEA_H = SEA.bottom - SEA.top

class TreasureDive implements MiniGame {
  private logic!: TreasureDiveLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private ended = false

  private bubbles: BubbleFx[] = []
  private floats: FloatFx[] = []
  private rings: RingFx[] = []
  private sparks: SparkFx[] = []

  private lastBubbleAt = 0
  private lastAmbientBubbleAt = 0
  private lastHitSoundAt = -1

  private lastSent = new Map<string, number>()
  private lastStatus = new Map<string, string>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TreasureDiveLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  private defaultPrompt() {
    return '滑動搖桿潛水尋寶！🐚+15 💎+35 👑+60，記得回水面換氣並閃開水母 🪼'
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: this.defaultPrompt(),
      locked: false,
      score: '0 分 · 🫧100%',
    })
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(id, Number(d.x) || 0, Number(d.y) || 0)
    }
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.ended) {
      const ev = this.logic.step(dt, now)

      // 黃金皇冠出現提示
      for (const crown of ev.crownSpawned) {
        this.ctx.audio.beep(980, 0.12, 'sine', 0.14)
        this.rings.push({ x: crown.x, y: crown.y, color: '#ffd166', at: now, maxR: 150 })
      }

      // 收集寶藏特效與音效
      for (const col of ev.collected) {
        const t = col.treasure
        const hex = this.ctx.player(col.playerId)?.hex ?? '#ffffff'
        if (t.kind === 'crown') {
          this.ctx.audio.success()
          this.floats.push({
            x: t.x,
            y: t.y - 18,
            text: `+${t.value} 👑`,
            color: '#ffd166',
            at: now,
            big: true,
          })
          this.rings.push({ x: t.x, y: t.y, color: '#ffd166', at: now, maxR: 165 })
        } else if (t.kind === 'chest') {
          this.ctx.audio.beep(880, 0.1, 'triangle', 0.16)
          this.floats.push({
            x: t.x,
            y: t.y - 16,
            text: `+${t.value} 💎`,
            color: '#56f0ff',
            at: now,
            big: true,
          })
          this.rings.push({ x: t.x, y: t.y, color: '#56f0ff', at: now, maxR: 120 })
        } else {
          this.ctx.audio.beep(680 + (t.id % 5) * 40, 0.07, 'sine', 0.14)
          this.floats.push({
            x: t.x,
            y: t.y - 12,
            text: `+${t.value} 🐚`,
            color: '#fff1c9',
            at: now,
            big: false,
          })
          this.rings.push({ x: t.x, y: t.y, color: hex, at: now, maxR: 88 })
        }
        this.spawnBubbleBurst(t.x, t.y, 6, now)
      }

      // 碰到發光水母
      for (const hit of ev.jellyHits) {
        this.ctx.audio.hit()
        this.ctx.audio.beep(260, 0.14, 'sawtooth', 0.14)
        this.floats.push({
          x: hit.x,
          y: hit.y - 18,
          text: `-${JELLY_OXYGEN_LOSS}% 氧氣 ⚡`,
          color: '#ff70d9',
          at: now,
          big: true,
        })
        this.rings.push({ x: hit.x, y: hit.y, color: '#e879f9', at: now, maxR: 115 })
        this.sparks.push({ x: hit.x, y: hit.y, at: now, color: '#f0abfc' })
        this.spawnBubbleBurst(hit.x, hit.y, 8, now)
      }

      // 氧氣歸零緊急上浮（立即通知手機）
      for (const emg of ev.emergencies) {
        this.ctx.audio.fail()
        this.ctx.audio.whoosh()
        this.floats.push({
          x: emg.x,
          y: emg.y - 24,
          text: emg.lost > 0 ? `缺氧上浮 -${emg.lost}！` : '缺氧緊急上浮！',
          color: '#ff595e',
          at: now,
          big: true,
        })
        this.rings.push({ x: emg.x, y: emg.y, color: '#ff595e', at: now, maxR: 140 })
        this.spawnBubbleBurst(emg.x, emg.y, 14, now)

        const diver = this.logic.divers.get(emg.playerId)
        this.lastSent.set(emg.playerId, now)
        this.lastStatus.set(emg.playerId, 'surfacing')
        this.ctx.sendToPlayers(
          {
            prompt: `🫧 氧氣歸零！緊急上浮回水面（-${OXYGEN_EMPTY_PENALTY} 分）`,
            score: `${diver?.score ?? 0} 分 · 🫧0%`,
          },
          [emg.playerId],
        )
      }

      // 緊急上浮回到水面補滿氧氣（立即通知手機）
      for (const rec of ev.recovered) {
        this.ctx.audio.beep(720, 0.1, 'sine', 0.14)
        this.floats.push({
          x: rec.x,
          y: rec.y + 24,
          text: '🫧 氧氣補滿！',
          color: '#6fffe9',
          at: now,
          big: false,
        })
        const diver = this.logic.divers.get(rec.playerId)
        this.lastSent.set(rec.playerId, now)
        this.lastStatus.set(rec.playerId, 'normal')
        this.ctx.sendToPlayers(
          {
            prompt: this.defaultPrompt(),
            score: `${diver?.score ?? 0} 分 · 🫧100%`,
          },
          [rec.playerId],
        )
      }

      // 玩家互撞星花
      if (ev.playerHits.length > 0) {
        for (const h of ev.playerHits) {
          this.sparks.push({ x: h.x, y: h.y, at: now, color: '#bae6fd' })
        }
        if (now - this.lastHitSoundAt > 0.16) {
          this.lastHitSoundAt = now
          this.ctx.audio.hit()
        }
      }

      // 潛水員呼吸氣泡與緊急上浮氣泡流
      if (now - this.lastBubbleAt >= 0.085) {
        this.lastBubbleAt = now
        for (const d of this.logic.divers.values()) {
          if (d.surfacing) {
            for (let k = 0; k < 2; k++) {
              this.bubbles.push({
                x: d.body.x + (this.ctx.random() - 0.5) * 34,
                y: d.body.y + 16,
                vx: (this.ctx.random() - 0.5) * 45,
                vy: -85 - this.ctx.random() * 90,
                r: 4 + this.ctx.random() * 6,
                at: now,
                life: 0.9 + this.ctx.random() * 0.5,
              })
            }
          } else if (d.body.y > SURFACE_LINE - 10) {
            const sp = Math.hypot(d.body.vx, d.body.vy)
            if (sp > 65 || this.ctx.random() < 0.38) {
              this.bubbles.push({
                x: d.body.x + (this.ctx.random() - 0.5) * 20,
                y: d.body.y - 12,
                vx: (this.ctx.random() - 0.5) * 24 - d.body.vx * 0.08,
                vy: -65 - this.ctx.random() * 55,
                r: 3 + this.ctx.random() * 4.5,
                at: now,
                life: 1.0 + this.ctx.random() * 0.6,
              })
            }
          }
        }
      }

      // 深海海底裂縫環境氣泡
      if (now - this.lastAmbientBubbleAt >= 0.24) {
        this.lastAmbientBubbleAt = now
        const vents = [240, 620, 1080, 1460, 1720]
        const vx = vents[Math.floor(this.ctx.random() * vents.length)] + (this.ctx.random() - 0.5) * 50
        this.bubbles.push({
          x: vx,
          y: SEA.bottom - 14,
          vx: (this.ctx.random() - 0.5) * 18,
          vy: -70 - this.ctx.random() * 45,
          r: 3.5 + this.ctx.random() * 5,
          at: now,
          life: 2.2 + this.ctx.random() * 1.4,
        })
      }

      // 推進氣泡粒子
      for (const b of this.bubbles) {
        b.x += (b.vx + Math.sin(now * 4 + b.r) * 14) * dt
        b.y += b.vy * dt
      }

      // 節流更新手機分數與氧氣狀態（≥ 350ms）
      for (const p of this.ctx.players) {
        const d = this.logic.divers.get(p.id)
        if (!d) continue
        if (now - (this.lastSent.get(p.id) ?? -1) < 0.35) continue
        this.lastSent.set(p.id, now)
        const oxyPct = Math.round(d.oxygen)
        const status = d.surfacing ? 'surfacing' : oxyPct <= 28 ? 'low' : 'normal'
        const prevStatus = this.lastStatus.get(p.id)
        const payload: { score: string; prompt?: string } = {
          score: `${d.score} 分 · 🫧${oxyPct}%`,
        }
        if (status !== prevStatus) {
          this.lastStatus.set(p.id, status)
          if (status === 'low') {
            payload.prompt = '⚠️ 氧氣不足！快往上推搖桿回水面換氣！'
          } else if (status === 'normal') {
            payload.prompt = this.defaultPrompt()
          }
        }
        this.ctx.sendToPlayers(payload, [p.id])
      }

      // 清理過期特效
      this.bubbles = this.bubbles.filter((b) => now - b.at < b.life && b.y > SEA.top + 8)
      this.floats = this.floats.filter((f) => now - f.at < 0.95)
      this.rings = this.rings.filter((r) => now - r.at < 0.58)
      this.sparks = this.sparks.filter((s) => now - s.at < 0.32)

      if (this.logic.isOver(now)) {
        this.ended = true
        this.ctx.end()
      }
    }
    this.render()
  }

  private spawnBubbleBurst(x: number, y: number, count: number, now: number) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.ctx.random() * 0.5
      const sp = 40 + this.ctx.random() * 90
      this.bubbles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 60,
        r: 3.5 + this.ctx.random() * 5,
        at: now,
        life: 0.7 + this.ctx.random() * 0.5,
      })
    }
  }

  private render() {
    const { g } = this.c
    const remaining = Math.max(0, this.ctx.duration - this.now)

    // 1. 頂部明亮晴空背景 + 海底世界主體
    draw.clear(g, '#7dd3fc', '#031c3a')
    this.drawOceanWorld(g)

    // 2. 氣泡粒子
    for (const b of this.bubbles) {
      const age = (this.now - b.at) / b.life
      if (age >= 1) continue
      g.save()
      g.globalAlpha = (1 - age * 0.85) * 0.72
      g.beginPath()
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      g.fillStyle = 'rgba(224, 247, 255, 0.35)'
      g.fill()
      g.lineWidth = 1.8
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      g.stroke()
      // 小亮點
      g.beginPath()
      g.arc(b.x - b.r * 0.32, b.y - b.r * 0.32, b.r * 0.25, 0, Math.PI * 2)
      g.fillStyle = '#ffffff'
      g.fill()
      g.restore()
    }

    // 3. 光環特效
    for (const ring of this.rings) {
      const age = (this.now - ring.at) / 0.58
      if (age >= 1) continue
      g.save()
      g.globalAlpha = 1 - age
      g.beginPath()
      g.arc(ring.x, ring.y, 20 + age * ring.maxR, 0, Math.PI * 2)
      g.strokeStyle = ring.color
      g.lineWidth = Math.max(2, 8 * (1 - age))
      g.stroke()
      g.restore()
    }

    // 4. 寶藏（珍珠貝、寶箱、黃金皇冠）
    for (const t of this.logic.treasures) {
      this.drawTreasure(g, t)
    }

    // 5. 發光水母
    for (const j of this.logic.jellies) {
      this.drawJellyfish(g, j)
    }

    // 6. 潛水員（依 y 軸排序）
    const sortedPlayers = [...this.ctx.players].sort((a, b) => {
      const ya = this.logic.divers.get(a.id)?.body.y ?? 0
      const yb = this.logic.divers.get(b.id)?.body.y ?? 0
      return ya - yb
    })
    for (const p of sortedPlayers) {
      this.drawDiver(g, p)
    }

    // 7. 碰撞星花
    for (const sp of this.sparks) {
      const age = (this.now - sp.at) / 0.32
      g.save()
      g.globalAlpha = 1 - age
      g.translate(sp.x, sp.y)
      g.rotate(age * 2.4)
      const sz = 14 + age * 24
      g.strokeStyle = sp.color
      g.lineWidth = 4.5
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 4
        g.beginPath()
        g.moveTo(Math.cos(a) * sz * 0.3, Math.sin(a) * sz * 0.3)
        g.lineTo(Math.cos(a) * sz, Math.sin(a) * sz)
        g.stroke()
      }
      g.restore()
    }

    // 8. 飄浮加減分與狀態文字
    for (const f of this.floats) {
      const age = (this.now - f.at) / 0.95
      const y = f.y - age * 64
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      const size = f.big ? 40 : 30
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(4, 24, 48, 0.85)'
      g.strokeText(f.text, f.x, y)
      g.fillStyle = f.color
      g.fillText(f.text, f.x, y)
      g.restore()
    }

    // 9. 頂部計分板（避開中央 timerBar）+ 倒數條
    this.drawScoreboard(g)
    draw.timerBar(g, remaining, this.ctx.duration)
  }

  private drawOceanWorld(g: CanvasRenderingContext2D) {
    // 外框與海域裁切
    draw.roundRect(g, SEA.left - 8, SEA.top - 6, SEA_W + 16, SEA_H + 16, 26, 'rgba(2, 24, 54, 0.45)')

    g.save()
    g.beginPath()
    g.roundRect(SEA.left, SEA.top, SEA_W, SEA_H, 22)
    g.clip()

    // 蔚藍漸層海水（水面亮青 → 淺海蔚藍 → 深海沉船靛藍）
    const seaGrad = g.createLinearGradient(0, SEA.top, 0, SEA.bottom)
    seaGrad.addColorStop(0, '#5ce1e6')
    seaGrad.addColorStop(0.12, '#22b8cf')
    seaGrad.addColorStop(0.42, '#0b72b5')
    seaGrad.addColorStop(0.66, '#084b83')
    seaGrad.addColorStop(1, '#042347')
    g.fillStyle = seaGrad
    g.fillRect(SEA.left, SEA.top, SEA_W, SEA_H)

    // 陽光透射光束（God rays）
    g.save()
    for (let i = 0; i < 6; i++) {
      const rx = SEA.left + 160 + i * 310 + Math.sin(this.now * 0.45 + i * 1.4) * 35
      const rayGrad = g.createLinearGradient(rx, SEA.top, rx + 90, DEEP_LINE + 90)
      rayGrad.addColorStop(0, 'rgba(224, 255, 255, 0.22)')
      rayGrad.addColorStop(1, 'rgba(224, 255, 255, 0)')
      g.fillStyle = rayGrad
      g.beginPath()
      g.moveTo(rx - 45, SEA.top)
      g.lineTo(rx + 65, SEA.top)
      g.lineTo(rx + 210, DEEP_LINE + 120)
      g.lineTo(rx + 20, DEEP_LINE + 120)
      g.closePath()
      g.fill()
    }
    g.restore()

    // 頂部水面氧氣補給區高亮帶
    const surfGrad = g.createLinearGradient(0, SEA.top, 0, SURFACE_LINE)
    surfGrad.addColorStop(0, 'rgba(186, 255, 255, 0.42)')
    surfGrad.addColorStop(1, 'rgba(125, 245, 255, 0.14)')
    g.fillStyle = surfGrad
    g.fillRect(SEA.left, SEA.top, SEA_W, SURFACE_LINE - SEA.top)

    // 水面動態波浪線
    g.beginPath()
    g.moveTo(SEA.left, SEA.top + 18)
    for (let x = SEA.left; x <= SEA.right; x += 28) {
      const wy = SEA.top + 18 + Math.sin(x * 0.014 + this.now * 2.6) * 5
      g.lineTo(x, wy)
    }
    g.strokeStyle = 'rgba(255, 255, 255, 0.72)'
    g.lineWidth = 4
    g.stroke()

    // 氧氣補給區底緣柔和虛線與標籤
    g.save()
    g.setLineDash([14, 12])
    g.strokeStyle = 'rgba(190, 255, 255, 0.5)'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(SEA.left + 16, SURFACE_LINE)
    g.lineTo(SEA.right - 16, SURFACE_LINE)
    g.stroke()
    g.restore()

    draw.text(g, '🫧 水面氧氣補給區（回此區快速補滿氧氣）', SEA.left + 32, SURFACE_LINE - 18, 20, 'rgba(255,255,255,0.88)', 'left', 800)

    // 背景慢游小魚剪影（淺海裝飾）
    this.drawAmbientFish(g)

    // 深海沉船區分隔虛線與標籤
    g.save()
    g.setLineDash([16, 14])
    g.strokeStyle = 'rgba(125, 211, 252, 0.28)'
    g.lineWidth = 2.5
    g.beginPath()
    g.moveTo(SEA.left + 16, DEEP_LINE)
    g.lineTo(SEA.right - 16, DEEP_LINE)
    g.stroke()
    g.restore()

    draw.text(g, '🐚 中層淺海區', SEA.left + 28, SURFACE_LINE + 28, 19, 'rgba(224, 247, 255, 0.62)', 'left', 700)
    draw.text(
      g,
      '⚓ 深海沉船區（寶藏高分 · 耗氧加速）',
      SEA.left + 28,
      DEEP_LINE + 28,
      19,
      'rgba(147, 197, 253, 0.72)',
      'left',
      700,
    )

    // 深海沉船輪廓 + 海底沙丘 + 搖曳海草
    this.drawShipwreck(g)
    this.drawSeabedAndKelp(g)

    g.restore()

    // 海域外框描邊
    draw.roundRect(g, SEA.left, SEA.top, SEA_W, SEA_H, 22, undefined, '#7dd3fc', 4)
  }

  private drawAmbientFish(g: CanvasRenderingContext2D) {
    g.save()
    for (let i = 0; i < 8; i++) {
      const dir = i % 2 === 0 ? 1 : -1
      const speed = 28 + (i % 3) * 14
      const rawX = (i * 290 + this.now * speed * dir) % (SEA_W + 120)
      const x = SEA.left - 60 + (rawX < 0 ? rawX + SEA_W + 120 : rawX)
      const y = SURFACE_LINE + 70 + (i % 4) * 85 + Math.sin(this.now * 2 + i) * 10
      g.save()
      g.translate(x, y)
      g.scale(dir, 1)
      g.fillStyle = i % 3 === 0 ? 'rgba(255, 214, 102, 0.26)' : 'rgba(186, 230, 253, 0.22)'
      g.beginPath()
      g.ellipse(0, 0, 16, 8, 0, 0, Math.PI * 2)
      g.fill()
      g.beginPath()
      g.moveTo(-14, 0)
      g.lineTo(-24, -8)
      g.lineTo(-24, 8)
      g.closePath()
      g.fill()
      g.restore()
    }
    g.restore()
  }

  private drawShipwreck(g: CanvasRenderingContext2D) {
    // 位於右下至中右深海的沉船剪影
    const cx = 1220
    const cy = SEA.bottom - 95
    g.save()
    g.translate(cx, cy)
    g.rotate(-0.08)

    // 斷裂桅杆與橫帆木
    g.strokeStyle = 'rgba(7, 32, 66, 0.65)'
    g.lineWidth = 14
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(-30, -25)
    g.lineTo(-10, -245)
    g.moveTo(-90, -165)
    g.lineTo(75, -185)
    g.moveTo(110, -20)
    g.lineTo(135, -165)
    g.stroke()

    // 船身主體
    g.fillStyle = 'rgba(6, 28, 58, 0.72)'
    g.beginPath()
    g.moveTo(-250, -35)
    g.lineTo(240, -55)
    g.lineTo(185, 72)
    g.lineTo(-195, 72)
    g.closePath()
    g.fill()

    // 船尾船樓
    g.fillRect(110, -108, 118, 60)

    // 發微光的圓形舷窗
    for (let i = 0; i < 4; i++) {
      g.beginPath()
      g.arc(-120 + i * 75, 4, 11, 0, Math.PI * 2)
      g.fillStyle = 'rgba(253, 224, 71, 0.24)'
      g.fill()
      g.lineWidth = 2.5
      g.strokeStyle = 'rgba(148, 163, 184, 0.28)'
      g.stroke()
    }

    g.restore()
  }

  private drawSeabedAndKelp(g: CanvasRenderingContext2D) {
    // 海底起伏沙丘
    g.beginPath()
    g.moveTo(SEA.left, SEA.bottom)
    for (let x = SEA.left; x <= SEA.right; x += 60) {
      const h = 38 + Math.sin(x * 0.0045) * 18 + Math.cos(x * 0.011) * 10
      g.lineTo(x, SEA.bottom - h)
    }
    g.lineTo(SEA.right, SEA.bottom)
    g.closePath()
    g.fillStyle = '#0a335c'
    g.fill()

    // 搖曳海草與珊瑚點綴
    const kelps = [130, 175, 420, 465, 780, 1520, 1565, 1765, 1810]
    g.save()
    g.lineCap = 'round'
    for (let i = 0; i < kelps.length; i++) {
      const bx = kelps[i]
      const h = 95 + (i % 3) * 42
      const sway = Math.sin(this.now * 1.8 + i * 1.3) * 18
      g.beginPath()
      g.moveTo(bx, SEA.bottom - 18)
      g.quadraticCurveTo(bx + sway * 0.5, SEA.bottom - 18 - h * 0.5, bx + sway, SEA.bottom - 18 - h)
      g.strokeStyle = i % 2 === 0 ? 'rgba(20, 184, 166, 0.42)' : 'rgba(52, 211, 153, 0.36)'
      g.lineWidth = 10
      g.stroke()
    }
    g.restore()
  }

  private drawTreasure(g: CanvasRenderingContext2D, t: Treasure) {
    const age = this.now - t.spawnedAt
    const pop = age < 0.25 ? 0.35 + 0.65 * Math.sin((age / 0.25) * (Math.PI / 2)) : 1
    const bob = Math.sin(this.now * 3.8 + t.id * 1.7) * 4.5

    let alpha = 1
    if (t.expiresAt !== null) {
      const left = t.expiresAt - this.now
      if (left < 2.5 && Math.floor(this.now * 10) % 2 === 0) {
        alpha = 0.45
      }
    }

    g.save()
    g.globalAlpha = alpha
    g.translate(t.x, t.y + bob)
    g.scale(pop, pop)

    if (t.kind === 'crown') {
      // 黃金皇冠：耀眼金光 + 倒數光環
      const pulse = 1 + Math.sin(this.now * 7 + t.id) * 0.1
      g.beginPath()
      g.arc(0, 0, t.r * 1.55 * pulse, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255, 209, 102, 0.26)'
      g.fill()

      if (t.expiresAt !== null) {
        const ratio = Math.max(0, Math.min(1, (t.expiresAt - this.now) / CROWN_LIFETIME))
        g.beginPath()
        g.arc(0, 0, t.r * 1.3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
        g.strokeStyle = '#ffd166'
        g.lineWidth = 5
        g.stroke()
      }

      const grad = g.createRadialGradient(-8, -8, 4, 0, 0, t.r)
      grad.addColorStop(0, '#fff7cc')
      grad.addColorStop(1, '#f59e0b')
      g.beginPath()
      g.arc(0, 0, t.r, 0, Math.PI * 2)
      g.fillStyle = grad
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#fef3c7'
      g.stroke()

      g.font = '38px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('👑', 0, 2)

      draw.roundRect(g, 10, -t.r - 12, 48, 24, 12, '#d97706', '#fffbeb', 2)
      draw.text(g, '+60', 34, -t.r, 15, '#ffffff', 'center', 900)
    } else if (t.kind === 'chest') {
      // 深海寶箱
      g.beginPath()
      g.arc(0, 0, t.r * 1.35, 0, Math.PI * 2)
      g.fillStyle = 'rgba(56, 189, 248, 0.22)'
      g.fill()

      const grad = g.createRadialGradient(-6, -6, 4, 0, 0, t.r)
      grad.addColorStop(0, '#cffafe')
      grad.addColorStop(1, '#0284c7')
      g.beginPath()
      g.arc(0, 0, t.r, 0, Math.PI * 2)
      g.fillStyle = grad
      g.fill()
      g.lineWidth = 3.5
      g.strokeStyle = '#bae6fd'
      g.stroke()

      g.font = '34px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('💎', 0, 2)

      draw.roundRect(g, 8, -t.r - 10, 44, 22, 11, '#0369a1', '#e0f2fe', 2)
      draw.text(g, '+35', 30, -t.r + 1, 14, '#ffffff', 'center', 900)
    } else {
      // 淺海珍珠貝
      g.beginPath()
      g.arc(0, 0, t.r * 1.24, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255, 241, 201, 0.2)'
      g.fill()

      const grad = g.createRadialGradient(-5, -5, 3, 0, 0, t.r)
      grad.addColorStop(0, '#fffdf5')
      grad.addColorStop(1, '#f4a261')
      g.beginPath()
      g.arc(0, 0, t.r, 0, Math.PI * 2)
      g.fillStyle = grad
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#fff5e1'
      g.stroke()

      g.font = '30px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('🐚', 0, 2)
    }

    g.restore()
  }

  private drawJellyfish(g: CanvasRenderingContext2D, j: Jellyfish) {
    const pulse = Math.sin(this.now * 4.5 + j.phase)
    const scaleX = 1 + pulse * 0.08
    const scaleY = 1 - pulse * 0.08

    g.save()
    g.translate(j.x, j.y)

    // 霓虹發光光暈
    const glow = g.createRadialGradient(0, 0, j.r * 0.2, 0, 0, j.r * 1.65)
    glow.addColorStop(0, 'rgba(244, 114, 182, 0.45)')
    glow.addColorStop(0.55, 'rgba(192, 132, 252, 0.22)')
    glow.addColorStop(1, 'rgba(192, 132, 252, 0)')
    g.fillStyle = glow
    g.beginPath()
    g.arc(0, 0, j.r * 1.65, 0, Math.PI * 2)
    g.fill()

    // 擺動發光觸手
    g.strokeStyle = 'rgba(240, 171, 252, 0.78)'
    g.lineWidth = 3.5
    g.lineCap = 'round'
    for (let k = -1.5; k <= 1.5; k += 1) {
      const tx = k * 10
      const wave = Math.sin(this.now * 6 + j.phase + k) * 7
      g.beginPath()
      g.moveTo(tx, 10)
      g.quadraticCurveTo(tx + wave, 26, tx - wave * 0.7, 42)
      g.stroke()
    }

    // 脈動傘蓋
    g.save()
    g.scale(scaleX, scaleY)
    g.beginPath()
    g.arc(0, 0, j.r, 0, Math.PI * 2)
    const bodyGrad = g.createRadialGradient(-8, -10, 4, 0, 0, j.r)
    bodyGrad.addColorStop(0, 'rgba(255, 228, 250, 0.92)')
    bodyGrad.addColorStop(0.65, 'rgba(232, 121, 249, 0.75)')
    bodyGrad.addColorStop(1, 'rgba(147, 51, 234, 0.7)')
    g.fillStyle = bodyGrad
    g.fill()
    g.lineWidth = 3
    g.strokeStyle = '#f5d0fe'
    g.stroke()

    g.font = '34px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('🪼', 0, 2)
    g.restore()

    g.restore()
  }

  private drawDiver(g: CanvasRenderingContext2D, p: GameContext['players'][number]) {
    const d = this.logic.divers.get(p.id)
    if (!d) return
    const { x, y, r } = d.body
    const stunned = this.logic.isStunned(p.id, this.now)
    const invuln = this.logic.isInvuln(p.id, this.now)
    const pickAge = this.now - d.lastPickupAt
    const bounce = pickAge < 0.22 ? 1 + Math.sin((pickAge / 0.22) * Math.PI) * 0.18 : 1
    const wobbleX = stunned ? Math.sin(this.now * 42) * 4.5 : 0

    g.save()
    if (invuln && !stunned && !d.surfacing && Math.floor(this.now * 14) % 2 === 0) {
      g.globalAlpha = 0.58
    }

    // 緊急上浮保護大氣泡
    if (d.surfacing) {
      g.beginPath()
      g.arc(x, y, r + 14, 0, Math.PI * 2)
      g.fillStyle = 'rgba(255, 89, 94, 0.26)'
      g.fill()
      g.lineWidth = 4
      g.strokeStyle = '#ff595e'
      g.stroke()
    }

    // 游動朝向小指示點
    const ax = x + wobbleX + d.facingX * (r + 10)
    const ay = y + d.facingY * (r + 10)
    g.beginPath()
    g.arc(ax, ay, 5, 0, Math.PI * 2)
    g.fillStyle = stunned ? '#f0abfc' : '#ffffff'
    g.fill()
    g.lineWidth = 2
    g.strokeStyle = p.hex
    g.stroke()

    // 玩家頭像
    draw.avatar(g, p, x + wobbleX, y, r * bounce)

    // 潛水呼吸管小裝飾
    g.beginPath()
    g.moveTo(x + wobbleX + r * 0.72, y + 2)
    g.lineTo(x + wobbleX + r * 0.95, y - 16)
    g.strokeStyle = '#fde047'
    g.lineWidth = 5
    g.lineCap = 'round'
    g.stroke()

    // 電擊麻痺閃電標誌
    if (stunned) {
      g.font = '24px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('⚡', x + wobbleX, y - r - 28)
    }

    // 頭頂氧氣條（0..100%）
    const barW = 70
    const barH = 11
    const bx = x - barW / 2
    const by = y - r - 20
    const oxyRatio = Math.max(0, Math.min(1, d.oxygen / OXYGEN_MAX))
    const lowOxy = oxyRatio <= 0.28 && !d.surfacing
    const oxyColor = d.surfacing
      ? '#ff595e'
      : oxyRatio > 0.5
        ? '#38f2b7'
        : oxyRatio > 0.28
          ? '#ffd166'
          : Math.floor(this.now * 10) % 2 === 0
            ? '#ff4d6d'
            : '#ff99ac'

    draw.roundRect(g, bx - 2, by - 2, barW + 4, barH + 4, 7, 'rgba(4, 22, 46, 0.84)', lowOxy ? '#ff4d6d' : 'rgba(255,255,255,0.45)', 2)
    if (oxyRatio > 0) {
      draw.roundRect(g, bx, by, Math.max(6, barW * oxyRatio), barH, 5, oxyColor)
    }

    if (d.surfacing) {
      draw.text(g, '緊急上浮!', x, by - 14, 16, '#ff6b6b', 'center', 900)
    } else if (lowOxy) {
      draw.text(g, '⚠️換氣!', x, by - 14, 16, '#ffd166', 'center', 900)
    }

    // 底部名牌
    const labelW = Math.min(116, Math.max(62, p.name.length * 16 + 20))
    draw.roundRect(g, x - labelW / 2, y + r + 8, labelW, 24, 12, 'rgba(4, 28, 56, 0.82)')
    draw.text(g, p.name.slice(0, 6), x, y + r + 20, 16, '#ffffff', 'center', 700)

    g.restore()
  }

  private drawScoreboard(g: CanvasRenderingContext2D) {
    const players = this.ctx.players
    const n = players.length
    let maxScore = 0
    for (const p of players) {
      const sc = this.logic.divers.get(p.id)?.score ?? 0
      if (sc > maxScore) maxScore = sc
    }

    const leftCount = Math.ceil(n / 2)
    const rightCount = n - leftCount

    const drawSide = (list: typeof players, startX: number, totalW: number) => {
      if (list.length === 0) return
      const gap = 10
      const cardW = Math.min(185, (totalW - gap * (list.length - 1)) / list.length)
      list.forEach((p, idx) => {
        const d = this.logic.divers.get(p.id)
        const sc = d?.score ?? 0
        const isLeader = maxScore > 0 && sc === maxScore
        const cx = startX + idx * (cardW + gap)
        const cy = 18
        const ch = 64
        draw.roundRect(
          g,
          cx,
          cy,
          cardW,
          ch,
          16,
          'rgba(255,255,255,0.95)',
          isLeader ? '#ffc12e' : p.hex,
          isLeader ? 5 : 4,
        )
        draw.avatar(g, p, cx + 26, cy + ch / 2, 20)
        const nameSize = cardW < 150 ? 15 : 18
        draw.text(g, p.name.slice(0, cardW < 150 ? 4 : 5), cx + 52, cy + 20, nameSize, '#0f294a', 'left', 700)
        draw.text(g, `${sc} 分`, cx + 52, cy + 45, 22, p.hex, 'left', 900)
        if (isLeader) {
          draw.text(g, '👑', cx + cardW - 18, cy + 18, 20)
        }
      })
    }

    drawSide(players.slice(0, leftCount), 24, 616)
    drawSide(players.slice(leftCount, leftCount + rightCount), 1280, 616)
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.onDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const d = this.logic.divers.get(playerId)
    const sc = d?.score ?? 0
    const oxy = Math.round(d?.oxygen ?? OXYGEN_MAX)
    this.ctx.sendToPlayers(
      { prompt: this.defaultPrompt(), locked: false, score: `${sc} 分 · 🫧${oxy}%` },
      [playerId],
    )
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
  gameId: '077-treasure-dive',
  thumbnail: '🤿',
  instructions: [
    '用搖桿自由潛入海底世界！中層撿珍珠貝 🐚 (+15)，深海沉船搶寶箱 💎 (+35) 與限時黃金皇冠 👑 (+60)',
    `注意頭頂氧氣條！深海耗氧較快，記得游回頂部水面補氣；氧氣歸零會緊急上浮並扣 ${OXYGEN_EMPTY_PENALTY} 分`,
    `小心慢速飄動的發光水母 🪼（碰到扣 ${JELLY_OXYGEN_LOSS}% 氧氣並震退），50 秒內最高分獲勝！`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new TreasureDive(ctx),
})
