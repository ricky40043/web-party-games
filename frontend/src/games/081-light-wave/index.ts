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
  HIT_FLASH_DURATION,
  KO_BONUS,
  LightWaveLogic,
  PLAYER_R,
  START_R,
  SURVIVOR_BONUS,
  WARN_BAND,
  WAVE_COOLDOWN,
  WAVE_R,
  type LightWave,
  type WavePlayer,
} from './logic'

const SEND_GAP_MS = 320
const NEON_COLORS = ['#00f5ff', '#ff5ca8', '#ffd23f', '#a855f7']

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  life: number
  maxLife: number
  kind: 'spark' | 'trail' | 'shard'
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

interface SkyNode {
  x: number
  y: number
  r: number
  color: string
  phase: number
  speed: number
}

class LightWaveGame implements MiniGame {
  private logic!: LightWaveLogic
  private c!: Canvas2D
  private now = 0
  private started = false
  private endCalled = false
  private shake = 0
  private particles: Particle[] = []
  private rings: RingFx[] = []
  private popups: Popup[] = []
  private fallGhosts: FallGhost[] = []
  private skyNodes: SkyNode[] = []
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private prevReady = new Map<string, boolean>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new LightWaveLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    )
    for (const p of this.ctx.players) this.prevReady.set(p.id, true)

    // 高空俯視遠景霓虹城市光點
    for (let i = 0; i < 42; i++) {
      this.skyNodes.push({
        x: this.ctx.random() * 1920,
        y: this.ctx.random() * 1080,
        r: 2.5 + this.ctx.random() * 5.5,
        color: NEON_COLORS[i % NEON_COLORS.length],
        phase: this.ctx.random() * Math.PI * 2,
        speed: 1.5 + this.ctx.random() * 2.5,
      })
    }

    this.c = this.ctx.createCanvas()
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({
      prompt: '搖桿移動並瞄準，按「光波」擊飛對手出界！',
      score: '⚡ 光波就緒 · 擊落 0',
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

  private statusLabel(p: WavePlayer): string {
    const cd = p.waveCd <= 0 ? '⚡ 光波就緒' : `⏳ ${p.waveCd.toFixed(1)}s`
    return `${cd} · 擊落 ${p.waveKOs}`
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (input.inputType === 'press' && input.inputData?.id === 'a') {
      if (!this.started) return
      const wave = this.logic.fireWave(input.playerId)
      if (wave) {
        const p = this.logic.players.get(input.playerId)!
        const rp = this.ctx.player(input.playerId)
        this.prevReady.set(input.playerId, false)
        this.ctx.audio.whoosh()
        this.ctx.audio.beep(780, 0.08, 'triangle', 0.14)

        // 發射瞬間槍口能量環與火花
        this.rings.push({
          x: wave.x,
          y: wave.y,
          r0: 10,
          r1: 58,
          color: rp?.hex ?? '#00f5ff',
          life: 0,
          maxLife: 0.22,
          lw: 5,
        })
        for (let k = 0; k < 8; k++) {
          const baseAng = Math.atan2(wave.dirY, wave.dirX)
          const a = baseAng + (this.ctx.random() - 0.5) * 1.1
          const sp = 140 + this.ctx.random() * 220
          this.particles.push({
            x: wave.x,
            y: wave.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 3.5 + this.ctx.random() * 4,
            color: k % 2 === 0 ? '#ffffff' : (rp?.hex ?? '#00f5ff'),
            life: 0,
            maxLife: 0.22 + this.ctx.random() * 0.12,
            kind: 'spark',
          })
        }

        this.sendThrottled(input.playerId, {
          prompt: '⚡ 光波發射！閃避反擊！',
          score: this.statusLabel(p),
        })
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && !this.logic.ended) {
      const res = this.logic.step(safeDt, now)

      // 飛行中光波產生拖尾火花粒子
      for (const w of this.logic.waves) {
        const owner = this.ctx.player(w.ownerId)
        if (this.ctx.random() < 0.9) {
          this.particles.push({
            x: w.x - w.dirX * 14 + (this.ctx.random() - 0.5) * 16,
            y: w.y - w.dirY * 14 + (this.ctx.random() - 0.5) * 16,
            vx: -w.dirX * (80 + this.ctx.random() * 110) + (this.ctx.random() - 0.5) * 50,
            vy: -w.dirY * (80 + this.ctx.random() * 110) + (this.ctx.random() - 0.5) * 50,
            r: 4 + this.ctx.random() * 5,
            color: this.ctx.random() < 0.45 ? '#ffffff' : (owner?.hex ?? '#00f5ff'),
            life: 0,
            maxLife: 0.24 + this.ctx.random() * 0.12,
            kind: 'trail',
          })
        }
      }

      // 冷卻完成通知手機
      for (const rp of this.ctx.players) {
        const p = this.logic.players.get(rp.id)!
        if (!p.alive) continue
        const ready = p.waveCd <= 0
        if (ready && !this.prevReady.get(rp.id)) {
          this.prevReady.set(rp.id, true)
          this.sendThrottled(rp.id, {
            prompt: '⚡ 光波充能完畢！瞄準對手發射！',
            score: this.statusLabel(p),
          })
        }
      }

      // 光波命中特效與回饋
      for (const hit of res.waveHits) {
        const attacker = this.ctx.player(hit.attackerId)
        const victim = this.ctx.player(hit.victimId)
        this.ctx.audio.hit()
        this.ctx.audio.beep(520, 0.11, 'sawtooth', 0.14)
        this.shake = Math.min(13, Math.max(this.shake, 9))

        this.rings.push({
          x: hit.x,
          y: hit.y,
          r0: 14,
          r1: 118,
          color: attacker?.hex ?? '#00f5ff',
          life: 0,
          maxLife: 0.32,
          lw: 8,
        })
        this.rings.push({
          x: hit.x,
          y: hit.y,
          r0: 8,
          r1: 72,
          color: '#ffffff',
          life: 0,
          maxLife: 0.2,
          lw: 5,
        })

        for (let k = 0; k < 18; k++) {
          const a = Math.atan2(hit.dirY, hit.dirX) + (this.ctx.random() - 0.5) * 2.4
          const sp = 180 + this.ctx.random() * 380
          this.particles.push({
            x: hit.x,
            y: hit.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 4 + this.ctx.random() * 6,
            color: k % 3 === 0 ? '#ffffff' : k % 2 === 0 ? '#00f5ff' : (attacker?.hex ?? '#ffd23f'),
            life: 0,
            maxLife: 0.34 + this.ctx.random() * 0.2,
            kind: 'spark',
          })
        }

        const vp = this.logic.players.get(hit.victimId)
        if (vp && vp.alive) {
          this.sendThrottled(hit.victimId, {
            prompt: `💥 被 ${attacker?.name ?? '對手'} 的光波擊中！快往中央拉回！`,
            score: this.statusLabel(vp),
          })
        }
        const ap = this.logic.players.get(hit.attackerId)
        if (ap && ap.alive) {
          this.sendThrottled(hit.attackerId, {
            prompt: `🎯 光波命中 ${victim?.name ?? '對手'}！繼續追擊！`,
            score: this.statusLabel(ap),
          })
        }
      }

      // 玩家互撞輕微火花
      for (const col of res.collisions) {
        if (col.impact > 120) {
          this.ctx.audio.beep(260, 0.05, 'triangle', 0.1)
          this.shake = Math.min(8, Math.max(this.shake, col.impact / 110))
        }
        this.rings.push({
          x: col.x,
          y: col.y,
          r0: 8,
          r1: 52,
          color: '#e0f7ff',
          life: 0,
          maxLife: 0.22,
          lw: 4,
        })
        for (let k = 0; k < 6; k++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 110 + this.ctx.random() * 180
          this.particles.push({
            x: col.x,
            y: col.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 3.5 + this.ctx.random() * 3.5,
            color: '#aef0ff',
            life: 0,
            maxLife: 0.26,
            kind: 'spark',
          })
        }
      }

      // 淘汰事件特效與即時通知
      for (const el of res.eliminations) {
        const victim = this.ctx.player(el.playerId)
        const killer = el.killerId ? this.ctx.player(el.killerId) : undefined
        const vp = this.logic.players.get(el.playerId)!

        this.ctx.audio.fail()
        this.shake = Math.min(15, this.shake + 7)

        if (victim) {
          this.fallGhosts.push({
            player: victim,
            x: el.x,
            y: el.y,
            vx: vp.fallVx * 0.55,
            vy: vp.fallVy * 0.55,
            angle: Math.atan2(vp.dirY, vp.dirX),
            spin: (this.ctx.random() < 0.5 ? -1 : 1) * 7.5,
            life: 0,
            maxLife: 0.95,
          })
        }

        this.rings.push({
          x: el.x,
          y: el.y,
          r0: 18,
          r1: 145,
          color: killer ? '#ff5ca8' : '#ff7b7b',
          life: 0,
          maxLife: 0.6,
          lw: 7,
        })

        for (let k = 0; k < 22; k++) {
          const a = this.ctx.random() * Math.PI * 2
          const sp = 120 + this.ctx.random() * 320
          this.particles.push({
            x: el.x,
            y: el.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            r: 5 + this.ctx.random() * 6,
            color: NEON_COLORS[k % NEON_COLORS.length],
            life: 0,
            maxLife: 0.55 + this.ctx.random() * 0.25,
            kind: 'shard',
          })
        }

        const label = killer
          ? `⚡ ${killer.name} 擊落 ${victim?.name ?? ''}！+${KO_BONUS}`
          : `💫 ${victim?.name ?? ''} 墜落舞台！`
        this.popups.push({
          x: draw.clamp(el.x, 260, 1660),
          y: draw.clamp(el.y, 170, 950),
          text: label,
          color: killer ? '#ffd23f' : '#ff8ba7',
          at: now,
        })

        // 淘汰者立刻鎖定控制器
        this.sendImmediate(el.playerId, {
          locked: true,
          prompt: killer
            ? `💫 被 ${killer.name} 的光波擊落！存活 ${el.survived.toFixed(1)} 秒`
            : `💫 墜出能量舞台！存活 ${el.survived.toFixed(1)} 秒`,
          score: `已淘汰 · ⏱ ${el.survived.toFixed(1)} 秒`,
        })

        // 光波擊落者提示
        if (el.killerId) {
          const kp = this.logic.players.get(el.killerId)
          if (kp && kp.alive) {
            this.ctx.audio.beep(1040, 0.16, 'triangle', 0.22)
            this.sendThrottled(el.killerId, {
              prompt: `⚡ 漂亮擊落 ${victim?.name ?? '對手'}！+${KO_BONUS} 分`,
              score: this.statusLabel(kp),
            })
          }
        }
      }
    }

    // 特效衰減更新
    this.shake = Math.max(0, this.shake - safeDt * 30)

    for (const pt of this.particles) {
      pt.life += safeDt
      pt.x += pt.vx * safeDt
      pt.y += pt.vy * safeDt
      pt.vx *= Math.exp(-3.6 * safeDt)
      pt.vy *= Math.exp(-3.6 * safeDt)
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

    this.popups = this.popups.filter((pp) => now - pp.at < 1.55)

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
    const arenaR = this.logic.arenaRadius

    g.save()
    if (this.shake > 0.2) {
      const sx = (Math.sin(t * 83) * 0.6 + Math.cos(t * 127) * 0.4) * this.shake
      const sy = (Math.cos(t * 97) * 0.6 + Math.sin(t * 113) * 0.4) * this.shake
      g.translate(sx, sy)
    }

    // 1. 高空霓虹夜空背景
    const bg = g.createRadialGradient(CX, CY, 140, CX, CY, 1260)
    bg.addColorStop(0, '#1e1654')
    bg.addColorStop(0.55, '#110d36')
    bg.addColorStop(1, '#060518')
    g.fillStyle = bg
    g.fillRect(-20, -20, 1960, 1120)

    // 柔和霓虹旋轉雷達光束
    g.save()
    g.translate(CX, CY)
    for (let i = 0; i < 6; i++) {
      const a = t * 0.18 + (i * Math.PI) / 3
      g.fillStyle = i % 2 === 0 ? 'rgba(0, 245, 255, 0.04)' : 'rgba(255, 92, 168, 0.04)'
      g.beginPath()
      g.moveTo(0, 0)
      g.arc(0, 0, 1200, a, a + 0.2)
      g.closePath()
      g.fill()
    }
    g.restore()

    // 遠景高空城市光點
    for (const sn of this.skyNodes) {
      const pulse = 0.2 + 0.22 * Math.sin(t * sn.speed + sn.phase)
      g.globalAlpha = pulse
      g.fillStyle = sn.color
      g.beginPath()
      g.arc(sn.x, sn.y, sn.r, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1

    // 已縮小消散的原始舞台邊界虛影環
    if (START_R - arenaR > 4) {
      g.save()
      g.strokeStyle = 'rgba(0, 245, 255, 0.16)'
      g.lineWidth = 3
      g.setLineDash([16, 14])
      g.beginPath()
      g.arc(CX, CY, START_R, 0, Math.PI * 2)
      g.stroke()
      g.setLineDash([])
      g.restore()
    }

    // 2. 墜落淘汰殘影（畫在舞台下層，呈現高空墜落立體感）
    for (const fg of this.fallGhosts) {
      const k = fg.life / fg.maxLife
      const scale = Math.max(0.12, 1 - k * 0.85)
      g.save()
      g.globalAlpha = Math.max(0, 1 - k)
      g.translate(fg.x, fg.y + k * 65)
      g.scale(scale, scale)
      g.rotate(fg.angle)
      g.fillStyle = fg.player.hex
      g.beginPath()
      g.arc(0, 0, PLAYER_R, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = '#ffffff'
      g.lineWidth = 4
      g.stroke()
      g.font = `${Math.round(PLAYER_R * 1.05)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(fg.player.emoji, 0, 2)
      g.restore()
    }

    // 3. 高空霓虹圓形能量舞台
    // 懸空深影
    g.fillStyle = 'rgba(2, 2, 14, 0.72)'
    g.beginPath()
    g.arc(CX, CY + 34, arenaR + 18, 0, Math.PI * 2)
    g.fill()

    // 霓虹底座外環
    const baseGrad = g.createLinearGradient(CX, CY - arenaR, CX, CY + arenaR + 22)
    baseGrad.addColorStop(0, '#3e4a9c')
    baseGrad.addColorStop(1, '#1a1f4d')
    g.fillStyle = baseGrad
    g.beginPath()
    g.arc(CX, CY + 16, arenaR + 12, 0, Math.PI * 2)
    g.fill()

    // 舞台地板能量主體
    const floorGrad = g.createRadialGradient(CX, CY, 25, CX, CY, arenaR)
    floorGrad.addColorStop(0, '#2e3f82')
    floorGrad.addColorStop(0.65, '#1e275c')
    floorGrad.addColorStop(1, '#14193f')
    g.fillStyle = floorGrad
    g.beginPath()
    g.arc(CX, CY, arenaR, 0, Math.PI * 2)
    g.fill()

    // 裁切在圓台內繪製能量格紋與警戒帶
    g.save()
    g.beginPath()
    g.arc(CX, CY, arenaR, 0, Math.PI * 2)
    g.clip()

    // 6 條能量導線
    g.strokeStyle = 'rgba(0, 245, 255, 0.14)'
    g.lineWidth = 3
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + t * 0.08
      g.beginPath()
      g.moveTo(CX, CY)
      g.lineTo(CX + Math.cos(a) * arenaR, CY + Math.sin(a) * arenaR)
      g.stroke()
    }

    // 同心能量軌道圈
    g.strokeStyle = 'rgba(120, 220, 255, 0.18)'
    g.lineWidth = 2.5
    for (const rr of [90, 185, 285, 385]) {
      if (rr < arenaR - 18) {
        g.beginPath()
        g.arc(CX, CY, rr, 0, Math.PI * 2)
        g.stroke()
      }
    }

    // 中央旋轉電漿核心徽章
    g.save()
    g.translate(CX, CY)
    g.rotate(t * 0.45)
    g.fillStyle = 'rgba(0, 245, 255, 0.1)'
    g.beginPath()
    g.arc(0, 0, 62, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = 'rgba(0, 245, 255, 0.42)'
    g.lineWidth = 3
    g.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const px = Math.cos(a) * 44
      const py = Math.sin(a) * 44
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.closePath()
    g.stroke()
    g.restore()

    // 邊緣霓虹警戒帶
    const warnInner = Math.max(0, arenaR - WARN_BAND)
    const warnPulse = 0.22 + 0.14 * Math.sin(t * 6)
    const stripes = 36
    for (let i = 0; i < stripes; i++) {
      const a0 = (i / stripes) * Math.PI * 2 + t * 0.15
      const a1 = ((i + 1) / stripes) * Math.PI * 2 + t * 0.15
      g.fillStyle = i % 2 === 0 ? `rgba(255, 92, 168, ${warnPulse})` : 'rgba(12, 10, 32, 0.35)'
      g.beginPath()
      g.arc(CX, CY, arenaR, a0, a1)
      g.arc(CX, CY, warnInner, a1, a0, true)
      g.closePath()
      g.fill()
    }

    // 警戒帶內側虛線
    if (warnInner > 20) {
      g.strokeStyle = 'rgba(255, 92, 168, 0.65)'
      g.lineWidth = 3.5
      g.setLineDash([14, 12])
      g.beginPath()
      g.arc(CX, CY, warnInner, 0, Math.PI * 2)
      g.stroke()
      g.setLineDash([])
    }
    g.restore()

    // 舞台霓虹發光外圈
    g.save()
    g.strokeStyle = '#00f5ff'
    g.lineWidth = 7
    g.shadowColor = '#00f5ff'
    g.shadowBlur = 18
    g.beginPath()
    g.arc(CX, CY, arenaR + 2, 0, Math.PI * 2)
    g.stroke()
    g.restore()

    // 外圈流動霓虹能量節點
    const nodeCount = 24
    for (let i = 0; i < nodeCount; i++) {
      const a = (i / nodeCount) * Math.PI * 2 + t * 0.35
      const nx = CX + Math.cos(a) * (arenaR + 9)
      const ny = CY + Math.sin(a) * (arenaR + 9)
      const lit = (i + Math.floor(t * 8)) % 3 === 0
      g.fillStyle = lit ? '#ffffff' : NEON_COLORS[i % NEON_COLORS.length]
      g.beginPath()
      g.arc(nx, ny, lit ? 5.5 : 3.5, 0, Math.PI * 2)
      g.fill()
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
      if (pt.kind === 'shard') {
        g.save()
        g.translate(pt.x, pt.y)
        g.rotate(k * 6)
        g.fillRect(-pt.r * 0.6, -pt.r * 0.35, pt.r * 1.2, pt.r * 0.7)
        g.restore()
      } else {
        g.beginPath()
        g.arc(pt.x, pt.y, pt.r * (1 - k * 0.4), 0, Math.PI * 2)
        g.fill()
      }
    }
    g.globalAlpha = 1

    // 5. 飛行中的高速發光能量波
    for (const w of this.logic.waves) {
      this.drawWave(g, w)
    }

    // 6. 存活中的玩家
    for (const rp of this.ctx.players) {
      const p = this.logic.players.get(rp.id)!
      if (!p.alive) continue
      this.drawPlayer(g, rp, p, t)
    }

    // 7. 漂浮戰報文字
    for (const pp of this.popups) {
      const k = (t - pp.at) / 1.55
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, pp.x, pp.y - 28 - k * 64, 36, pp.color)
      g.globalAlpha = 1
    }

    g.restore()

    // 8. 頂部 HUD（避開中央 timerBar）
    const players = this.ctx.players
    const n = players.length
    const half = Math.ceil(n / 2)
    const w = Math.min(285, 600 / half)
    players.forEach((rp, i) => {
      const p = this.logic.players.get(rp.id)!
      const left = i < half
      const j = left ? i : i - half
      const x = left ? 36 + j * w : 1884 - (n - half - j) * w
      const bgCol = p.alive ? 'rgba(14, 14, 46, 0.8)' : 'rgba(28, 16, 36, 0.5)'
      draw.roundRect(g, x, 20, w - 10, 56, 28, bgCol, p.alive ? rp.hex : 'rgba(255,255,255,0.25)', p.alive ? 3.5 : 2)
      g.globalAlpha = p.alive ? 1 : 0.5
      draw.avatar(g, rp, x + 28, 48, 20)
      draw.text(g, rp.name.slice(0, w > 210 ? 5 : 2), x + 56, 48, 22, '#fff', 'left')
      const rightText = p.alive ? `⚡${p.waveKOs}` : `⏱${(p.eliminatedAt ?? 0).toFixed(1)}`
      draw.text(g, rightText, x + w - 24, 48, 24, p.alive ? '#00f5ff' : '#ff9eb8', 'right')
      g.globalAlpha = 1
    })

    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)

    // 底部左右簡明規則提示牌
    draw.roundRect(g, 36, 1004, 420, 50, 25, 'rgba(12, 12, 42, 0.76)', 'rgba(0, 245, 255, 0.55)', 2.5)
    draw.text(g, `⚡ 按「光波」擊退對手 · 擊落 +${KO_BONUS} 分`, 246, 1030, 23, '#b8faff')

    draw.roundRect(g, 1464, 1004, 420, 50, 25, 'rgba(12, 12, 42, 0.76)', 'rgba(255, 92, 168, 0.55)', 2.5)
    draw.text(g, `🔴 舞台持續縮小 · 活到最後 +${SURVIVOR_BONUS} 分`, 1674, 1030, 23, '#ffc2df')

    if (!this.started) {
      draw.roundRect(g, 480, 500, 960, 112, 32, 'rgba(10, 10, 38, 0.88)', '#00f5ff', 4)
      draw.text(g, '瞄準對手發射光波擊飛出界・活到最後拿大獎！', 960, 556, 37, '#ffffff')
    }
  }

  private drawWave(g: CanvasRenderingContext2D, w: LightWave) {
    const owner = this.ctx.player(w.ownerId)
    const color = owner?.hex ?? '#00f5ff'
    const ang = Math.atan2(w.dirY, w.dirX)

    g.save()
    g.translate(w.x, w.y)
    g.rotate(ang)

    // 後方漸層能量拖尾
    const trailLen = 88
    const tailGrad = g.createLinearGradient(-trailLen, 0, WAVE_R, 0)
    tailGrad.addColorStop(0, 'rgba(0, 245, 255, 0)')
    tailGrad.addColorStop(0.55, color)
    tailGrad.addColorStop(1, '#ffffff')
    g.fillStyle = tailGrad
    g.globalAlpha = 0.72
    g.beginPath()
    g.moveTo(WAVE_R * 0.4, -WAVE_R * 0.9)
    g.lineTo(-trailLen, -4)
    g.lineTo(-trailLen, 4)
    g.lineTo(WAVE_R * 0.4, WAVE_R * 0.9)
    g.closePath()
    g.fill()
    g.globalAlpha = 1

    // 外層霓虹發光月牙能量波
    g.shadowColor = color
    g.shadowBlur = 22
    g.strokeStyle = color
    g.lineWidth = 12
    g.lineCap = 'round'
    g.beginPath()
    g.arc(-6, 0, WAVE_R + 4, -Math.PI * 0.44, Math.PI * 0.44)
    g.stroke()

    // 內層純白高能核心月牙
    g.shadowColor = '#ffffff'
    g.shadowBlur = 12
    g.strokeStyle = '#ffffff'
    g.lineWidth = 6
    g.beginPath()
    g.arc(-4, 0, WAVE_R + 2, -Math.PI * 0.36, Math.PI * 0.36)
    g.stroke()

    // 中心能量球核
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.arc(4, 0, 8, 0, Math.PI * 2)
    g.fill()

    g.restore()
  }

  private drawPlayer(g: CanvasRenderingContext2D, rp: RosterPlayer, p: WavePlayer, t: number) {
    const ang = Math.atan2(p.dirY, p.dirX)
    const ready = p.waveCd <= 0
    const flashing = p.hitFlashTimer > 0

    g.save()

    // 腳底陰影
    g.fillStyle = 'rgba(4, 4, 18, 0.48)'
    g.beginPath()
    g.ellipse(p.x, p.y + PLAYER_R * 0.58, PLAYER_R * 0.98, PLAYER_R * 0.5, 0, 0, Math.PI * 2)
    g.fill()

    // 方向準星箭頭 + 短瞄準虛線
    g.save()
    g.translate(p.x, p.y)
    g.rotate(ang)

    // 短瞄準準星虛線
    g.strokeStyle = ready ? 'rgba(0, 245, 255, 0.52)' : 'rgba(255, 255, 255, 0.22)'
    g.lineWidth = 3
    g.setLineDash([7, 7])
    g.beginPath()
    g.moveTo(PLAYER_R + 18, 0)
    g.lineTo(PLAYER_R + 58, 0)
    g.stroke()
    g.setLineDash([])

    // 醒目方向箭頭三角形
    const tipX = PLAYER_R + 28
    const baseX = PLAYER_R + 9
    g.fillStyle = ready ? '#ffd23f' : 'rgba(255, 255, 255, 0.45)'
    g.strokeStyle = ready ? '#ffffff' : 'rgba(255, 255, 255, 0.55)'
    g.lineWidth = 2.5
    if (ready) {
      g.shadowColor = '#ffd23f'
      g.shadowBlur = 12
    }
    g.beginPath()
    g.moveTo(tipX, 0)
    g.lineTo(baseX, -12)
    g.lineTo(baseX + 4, 0)
    g.lineTo(baseX, 12)
    g.closePath()
    g.fill()
    g.stroke()
    g.restore()

    // 光波充能冷卻進度弧
    if (!ready) {
      const ratio = 1 - p.waveCd / WAVE_COOLDOWN
      g.strokeStyle = 'rgba(10, 12, 34, 0.55)'
      g.lineWidth = 5
      g.beginPath()
      g.arc(p.x, p.y, PLAYER_R + 7, 0, Math.PI * 2)
      g.stroke()

      g.strokeStyle = '#00f5ff'
      g.lineWidth = 5
      g.beginPath()
      g.arc(p.x, p.y, PLAYER_R + 7, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2)
      g.stroke()
    } else {
      // 就緒微光外圈
      const glowAlpha = 0.32 + 0.18 * Math.sin(t * 7)
      g.strokeStyle = `rgba(0, 245, 255, ${glowAlpha})`
      g.lineWidth = 4
      g.beginPath()
      g.arc(p.x, p.y, PLAYER_R + 6, 0, Math.PI * 2)
      g.stroke()
    }

    // 玩家本體圓盤
    g.fillStyle = rp.hex
    g.beginPath()
    g.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2)
    g.fill()
    g.lineWidth = 4.5
    g.strokeStyle = flashing ? '#00f5ff' : '#ffffff'
    g.stroke()

    // 內部深色座艙與 emoji
    g.fillStyle = 'rgba(12, 10, 32, 0.42)'
    g.beginPath()
    g.arc(p.x, p.y, PLAYER_R * 0.72, 0, Math.PI * 2)
    g.fill()

    g.font = `${Math.round(PLAYER_R * 1.05)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(rp.emoji, p.x, p.y + 2)

    // 受擊閃光覆蓋層
    if (flashing) {
      const flashAlpha = Math.min(0.88, (p.hitFlashTimer / HIT_FLASH_DURATION) * 0.9)
      g.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`
      g.beginPath()
      g.arc(p.x, p.y, PLAYER_R + 3, 0, Math.PI * 2)
      g.fill()
    }

    g.restore()

    // 玩家名牌
    draw.roundRect(g, p.x - 46, p.y - PLAYER_R - 36, 92, 24, 12, 'rgba(10, 10, 34, 0.78)')
    draw.text(g, rp.name.slice(0, 4), p.x, p.y - PLAYER_R - 23, 17, '#ffffff')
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
  gameId: '081-light-wave',
  thumbnail: '⚡',
  instructions: [
    '用搖桿移動並決定面朝方向，按「光波」（冷卻 0.85 秒）朝前方發射高速發光能量波！',
    '被光波擊中的對手會受到強力擊退；把對手擊飛出圓形能量舞台即淘汰，每次光波擊落額外 +3 分！',
    '圓形舞台會隨時間不斷縮小，撐滿 60 秒或成為最後唯一倖存者再拿 +10 分！',
  ],
  controller: { type: 'joystick', actionButton: '光波' },
  scoring: { unit: '分' },
  create: (ctx) => new LightWaveGame(ctx),
})
