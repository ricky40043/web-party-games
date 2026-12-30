import * as THREE from 'three'
import {
  defineGame,
  draw,
  physics,
  three,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import {
  ARENA_CX,
  ARENA_CY,
  BlockSqueezeLogic,
  findContainingGap,
  gapRect,
  solidSegments,
  type SqueezeAxis,
  type StepEvent,
  type WavePhase,
} from './logic'
import {
  HALF_W,
  buildBlockSqueezeScene,
  placePad,
  toWorldLen,
  toWorldX,
  toWorldZ,
  type BlockSqueezeSceneRefs,
} from './scene3d'

const SEND_THROTTLE_SEC = 0.4
const PODIUM_SEC = 5.5
const END_HOLD_SEC = 1.2
/** 被夾扁：先壓扁停留，再彈飛到場外觀戰 */
const SQUASH_SEC = 0.5
const FLY_SEC = 0.9
const GRASS_Y = -0.45

interface CrushState {
  axis: SqueezeAxis
  age: number
  x: number
  z: number
  fromX: number
  fromZ: number
  toX: number
  toZ: number
  done: boolean
}

class BlockSqueezeGame implements MiniGame {
  private logic!: BlockSqueezeLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: BlockSqueezeSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private facing = new Map<string, number>()
  private crushes = new Map<string, CrushState>()
  private hud!: Canvas2D
  private stick = new physics.StickState()

  private started = false
  private destroyed = false
  private now = 0
  private animTime = 0
  private preTime = 0
  private preLastMs = 0
  private shake = 0
  private endedAt: number | null = null
  private podiumStartAt: number | null = null
  private endCalled = false
  private spectatorSlots = 0
  private padKey = ''

  private lastSent = new Map<string, number>()
  private lastScoreText = new Map<string, string>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BlockSqueezeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.survivorBonus,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x4dabf7,
      skyBottom: 0xe7f5ff,
      fogColor: 0xe7f5ff,
      fogNear: 60,
      fogFar: 190,
      fov: 42,
    })
    this.scene3d = buildBlockSqueezeScene(this.ctx.players.map((p) => p.id))
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(16, 32, 14)
    this.engine.sun.target.position.set(0, 0, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const ps = this.logic.playerMap.get(p.id)
      if (ps) {
        const x = toWorldX(ps.body.x)
        const z = toWorldZ(ps.body.y)
        ch.root.position.set(x, 0, z)
        const f = Math.atan2(-x, -z)
        ch.setFacing(f)
        this.facing.set(p.id, f)
      }
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.syncArena()
    this.engine.render()
    this.renderHud()

    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.scene3d.updateAmbient(dt, this.preTime)
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private phasePrompt(phase: WavePhase, wave: number, axis: SqueezeAxis): string {
    const dir = axis === 'horizontal' ? '左右' : '上下'
    if (phase === 'warn') return `⚠️ 第 ${wave} 波${dir}夾擊！快躲進綠色安全缺口！`
    if (phase === 'closing') return `🧱 磚牆合攏中！快擠進安全缺口！`
    if (phase === 'clamped') return `💥 夾擊合攏！撐住別被擠出去！`
    if (phase === 'retracting') return `😌 第 ${wave} 波過關！磚牆退開中…`
    return wave === 0 ? '🧱 用搖桿移動，躲進綠色缺口避開磚牆夾擊！' : `😌 準備迎接第 ${wave + 1} 波夾擊…`
  }

  private sendPlayerState(id: string, state: ControllerState, force = false) {
    const now = this.logic.now
    if (!force && now - (this.lastSent.get(id) ?? -1) < SEND_THROTTLE_SEC) return
    this.lastSent.set(id, now)
    this.ctx.sendToPlayers(state, [id])
  }

  private broadcastPhase(phase: WavePhase, wave: number, axis: SqueezeAxis) {
    const prompt = this.phasePrompt(phase, wave, axis)
    const aliveIds = this.logic.alivePlayers.map((p) => p.id)
    if (aliveIds.length === 0) return
    const now = this.logic.now
    for (const id of aliveIds) this.lastSent.set(id, now)
    this.ctx.sendToPlayers({ prompt, locked: false }, aliveIds)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(124)
    const prompt = this.phasePrompt('rest', 0, 'horizontal')
    this.ctx.sendToPlayers({ prompt, locked: false, score: '0.0 秒' })
    for (const p of this.ctx.players) {
      this.lastSent.set(p.id, 0)
      this.lastScoreText.set(p.id, '0.0 秒')
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    this.stick.set(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  private handleEvents(events: StepEvent[]) {
    for (const ev of events) {
      if (ev.type === 'phase' && ev.phase) {
        const wave = ev.wave ?? this.logic.wave
        const axis = ev.axis ?? this.logic.axis
        if (ev.phase === 'warn') this.ctx.audio.beep(680, 0.08, 'triangle', 0.16)
        else if (ev.phase === 'closing') this.ctx.audio.whoosh()
        else if (ev.phase === 'retracting') this.ctx.audio.success()
        this.broadcastPhase(ev.phase, wave, axis)
      } else if (ev.type === 'impact') {
        this.ctx.audio.beep(110, 0.16, 'sawtooth', 0.22)
        this.spawnImpactDust(ev.axis ?? this.logic.axis)
      } else if (ev.type === 'eliminated' && ev.playerId) {
        this.ctx.audio.fail()
        this.startCrush(ev.playerId, ev.x ?? ARENA_CX, ev.y ?? ARENA_CY)
        const sec = this.logic.survivalSeconds(ev.playerId)
        const scoreText = `${sec.toFixed(1)} 秒`
        this.lastScoreText.set(ev.playerId, scoreText)
        this.sendPlayerState(
          ev.playerId,
          { prompt: '🧱 你被磚牆夾扁淘汰了！觀戰中…', locked: true, score: scoreText },
          true,
        )
      } else if (ev.type === 'bump' && ev.x !== undefined && ev.y !== undefined) {
        this.particles.spawnSparks(toWorldX(ev.x), 1.0, toWorldZ(ev.y), 0xffffff, 5)
        this.ctx.audio.beep(260, 0.04, 'sine', 0.1)
      }
    }
  }

  private spawnImpactDust(axis: SqueezeAxis) {
    for (const seg of solidSegments(axis, this.logic.gaps)) {
      const count = Math.max(2, Math.floor((seg.end - seg.start) / 120))
      for (let i = 0; i < count; i++) {
        const pos = seg.start + this.ctx.random() * (seg.end - seg.start)
        const x = axis === 'horizontal' ? 0 : toWorldX(pos)
        const z = axis === 'horizontal' ? toWorldZ(pos) : 0
        this.particles.spawnDust(x, 2.0, z, 3)
      }
    }
    this.shake = Math.max(this.shake, 0.45)
  }

  private startCrush(id: string, px: number, py: number) {
    const x = toWorldX(px)
    const z = toWorldZ(py)
    const axis = this.logic.axis
    // 觀戰位置：場地左右兩側外的草地，依序排開
    const slot = this.spectatorSlots++
    const side = slot % 2 === 0 ? -1 : 1
    const toX = side * (HALF_W + 2.6)
    const toZ = -4.5 + Math.floor(slot / 2) * 2.8
    this.crushes.set(id, { axis, age: 0, x, z, fromX: x, fromZ: z, toX, toZ, done: false })
    const rp = this.ctx.player(id)
    this.particles.spawnSparks(x, 1.0, z, rp ? new THREE.Color(rp.hex).getHex() : 0xff4d4d, 14)
    this.particles.spawnDust(x, 0.2, z, 6)
    this.shake = Math.max(this.shake, 0.6)
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.max(0, Math.min(dt, 0.1))
    const fxDt = Math.min(0.05, safeDt)
    this.animTime += safeDt

    if (this.started && !this.logic.finished) {
      const events = this.logic.step(safeDt, now, (id) => this.stick.get(id))
      this.handleEvents(events)

      for (const p of this.logic.alivePlayers) {
        const text = `${this.logic.survivalSeconds(p.id).toFixed(1)} 秒`
        if (text !== this.lastScoreText.get(p.id) && now - (this.lastSent.get(p.id) ?? -1) >= 0.5) {
          this.lastScoreText.set(p.id, text)
          this.sendPlayerState(p.id, { score: text })
        }
      }
    }

    if (this.started && this.logic.finished && this.endedAt === null) this.endedAt = now
    if (this.endedAt !== null && this.podiumStartAt === null && now - this.endedAt >= END_HOLD_SEC) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(fxDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, fxDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(fxDt))
      this.particles.update(fxDt)
      if (elapsed >= PODIUM_SEC && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    } else if (this.started) {
      this.syncArena()
      this.syncCharacters(fxDt)
      this.scene3d.updateAmbient(fxDt, now)
      this.updatePlayCamera(fxDt)
      this.particles.update(fxDt)
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  /** 磚牆、安全地墊、危險帶 — 全部直接取自 logic 的狀態 */
  private syncArena() {
    const L = this.logic
    const t = this.animTime
    const pulse = 0.5 + 0.5 * Math.sin(t * 10)
    const jitterPx = L.phase === 'warn' ? Math.sin(t * 42) * 3 : 0
    this.scene3d.layoutWalls(L.axis, L.wallProgress, L.gaps, jitterPx)

    this.scene3d.centerLineH.visible = L.axis === 'horizontal'
    this.scene3d.centerLineV.visible = L.axis === 'vertical'

    const showZones = L.phase !== 'rest' && L.gaps.length > 0
    const key = showZones ? `${L.wave}-${L.axis}` : ''
    if (key !== this.padKey) {
      this.padKey = key
      this.scene3d.pads.forEach((pad, i) => {
        const gap = showZones ? L.gaps[i] : undefined
        pad.group.visible = !!gap
        if (gap) placePad(pad, L.axis, gap)
      })
    }
    const isWarn = L.phase === 'warn'
    const isClosing = L.phase === 'closing'
    const isClamped = L.phase === 'clamped'
    for (const pad of this.scene3d.pads) {
      if (!pad.group.visible) continue
      pad.fillMat.emissiveIntensity = isClamped ? 0.75 : 0.35 + pulse * 0.4
      const showArrows = isWarn || isClosing
      const bounce = Math.sin(t * 12) * 0.25
      for (const ar of pad.arrows) {
        ar.visible = showArrows
        const base = ar.userData.base as THREE.Vector3 | undefined
        const dir = (ar.userData.dir as number) ?? 1
        if (base) {
          ar.position.copy(base)
          if (L.axis === 'horizontal') ar.position.x -= dir * bounce
          else ar.position.z -= dir * bounce
        }
      }
    }

    // 危險帶：非缺口的合攏線（預警與合攏中）
    const segs = isWarn || isClosing ? solidSegments(L.axis, L.gaps) : []
    this.scene3d.dangerMat.opacity = 0.25 + pulse * 0.25
    this.scene3d.dangerStrips.forEach((s, i) => {
      const seg = segs[i]
      s.visible = !!seg
      if (!seg) return
      const mid = (seg.start + seg.end) / 2
      const len = toWorldLen(seg.end - seg.start)
      if (L.axis === 'horizontal') {
        s.position.set(0, 0.025, toWorldZ(mid))
        s.scale.set(toWorldLen(36), 1, len)
      } else {
        s.position.set(toWorldX(mid), 0.025, 0)
        s.scale.set(len, 1, toWorldLen(36))
      }
    })
  }

  private syncCharacters(dt: number) {
    const L = this.logic
    const t = this.animTime
    const checkDanger = (L.phase === 'warn' || L.phase === 'closing') && L.gaps.length > 0
    for (const p of L.players) {
      const ch = this.chars.get(p.id)
      const ring = this.scene3d.rings.get(p.id)
      if (!ch) continue
      if (p.alive) {
        const x = toWorldX(p.body.x)
        const z = toWorldZ(p.body.y)
        ch.root.position.set(x, 0, z)
        const sp = Math.hypot(p.body.vx, p.body.vy)
        if (sp > 30) {
          const target = Math.atan2(p.body.vx, p.body.vy)
          const cur = this.facing.get(p.id) ?? target
          let diff = target - cur
          while (diff > Math.PI) diff -= Math.PI * 2
          while (diff < -Math.PI) diff += Math.PI * 2
          const f = cur + diff * Math.min(1, dt * 12)
          this.facing.set(p.id, f)
          ch.setFacing(f)
        }
        ch.setAnimation(sp > 40 ? 'run' : 'idle', sp > 40 ? 0.8 + Math.min(1.4, sp / 320) : 1)

        if (ring) {
          const inGap = findContainingGap(L.axis, L.gaps, p.body.x, p.body.y) !== null
          if (checkDanger && inGap) {
            ring.mesh.visible = true
            ring.mat.color.setHex(0x20c997)
            ring.mat.emissive.setHex(0x20c997)
            ring.mesh.scale.setScalar(1)
          } else if (L.phase === 'closing' && !inGap) {
            ring.mesh.visible = true
            ring.mat.color.setHex(0xff3b30)
            ring.mat.emissive.setHex(0xff3b30)
            ring.mesh.scale.setScalar(1 + Math.sin(t * 22) * 0.12)
          } else {
            ring.mesh.visible = false
          }
          ring.mesh.position.set(x, 0.06, z)
        }
      } else {
        if (ring) ring.mesh.visible = false
        const c = this.crushes.get(p.id)
        if (c && !c.done) {
          c.age += dt
          if (c.age < SQUASH_SEC) {
            // 沿夾擊方向壓扁（左右夾 → X 變薄；前後夾 → Z 變薄）
            const k = Math.min(1, c.age / 0.12)
            const thin = 1 - 0.72 * k
            const wide = 1 + 0.35 * k
            if (c.axis === 'horizontal') ch.root.scale.set(thin, 1 - 0.1 * k, wide)
            else ch.root.scale.set(wide, 1 - 0.1 * k, thin)
            ch.root.position.set(c.x, 0, c.z)
            ch.setAnimation('hit', 1.3)
          } else {
            // 彈回原形並飛出場外
            const f = Math.min(1, (c.age - SQUASH_SEC) / FLY_SEC)
            const s = THREE.MathUtils.lerp(ch.root.scale.x, 1, Math.min(1, dt * 10))
            const sz = THREE.MathUtils.lerp(ch.root.scale.z, 1, Math.min(1, dt * 10))
            ch.root.scale.set(s, 1, sz)
            const x = THREE.MathUtils.lerp(c.fromX, c.toX, f)
            const z = THREE.MathUtils.lerp(c.fromZ, c.toZ, f)
            const y = Math.sin(f * Math.PI) * 5 + GRASS_Y * f
            ch.root.position.set(x, y, z)
            ch.root.rotation.y = f * Math.PI * 4
            ch.setAnimation('fall', 1.4)
            if (f >= 1) {
              c.done = true
              ch.root.scale.set(1, 1, 1)
              ch.root.rotation.y = 0
              ch.setFacing(c.toX < 0 ? Math.PI / 2 : -Math.PI / 2) // 面向場地觀戰
              ch.setAnimation('lose', 1)
              this.particles.spawnDust(c.toX, GRASS_Y, c.toZ, 4)
            }
          }
        }
      }
      ch.update(dt)
    }
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
    this.chars.forEach((ch) => {
      ch.root.scale.set(1, 1, 1)
      ch.root.rotation.y = 0
    })
    this.scene3d.rings.forEach((r) => (r.mesh.visible = false))
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
    this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.shake = Math.max(0, this.shake - dt * 1.6)
    if (this.shake > 0.01) {
      this.engine.camera.position.x += (this.ctx.random() - 0.5) * this.shake
      this.engine.camera.position.y += (this.ctx.random() - 0.5) * this.shake
    }
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(): three.RankItem[] {
    const L = this.logic
    const scores: Record<string, number> = {}
    const details: Record<string, string> = {}
    const final = L.finished ? L.scores() : null
    for (const p of L.players) {
      const sec = L.survivalSeconds(p.id)
      scores[p.id] = final ? final[p.id] : sec
      details[p.id] = p.alive ? `✅${sec.toFixed(1)}s` : `🧱${sec.toFixed(1)}s`
    }
    return three.rankByScores(this.ctx.players, scores, details)
  }

  private project(x: number, y: number, z: number) {
    this.tmpV.set(x, y, z).project(this.engine.camera)
    return {
      x: (this.tmpV.x + 1) * 0.5 * this.hud.width,
      y: (1 - this.tmpV.y) * 0.5 * this.hud.height,
      ok: this.tmpV.z < 1,
    }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const L = this.logic
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '磚塊夾擊頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const remaining = Math.max(0, this.ctx.duration - L.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 左上資訊面板（右上是主持人工具列）
    draw.roundRect(g, 20, 16, 600, 150, 24, 'rgba(15, 23, 42, 0.74)', 'rgba(255,255,255,0.25)', 3)
    draw.text(g, '🧱 磚塊夾擊', 42, 50, 34, '#fff7eb', 'left', 900)
    const waveLabel = L.wave > 0 ? `第 ${L.wave} 波` : '準備開始'
    draw.roundRect(g, 262, 28, 140, 44, 22, 'rgba(217,107,67,0.35)', '#f4a261', 3)
    draw.text(g, waveLabel, 332, 50, 24, '#ffd699', 'center', 800)
    draw.roundRect(g, 414, 28, 190, 44, 22, 'rgba(61,220,132,0.22)', '#3ddc84', 3)
    draw.text(g, `存活 ${L.aliveCount} / ${L.players.length} 人`, 509, 50, 23, '#8affbe', 'center', 800)

    const dirLabel = L.axis === 'horizontal' ? '⬅️➡️ 左右夾擊' : '⬆️⬇️ 上下夾擊'
    let phaseText = '準備下一波…'
    let phaseBg = 'rgba(255,255,255,0.12)'
    let phaseBorder = 'rgba(255,255,255,0.35)'
    let phaseColor = '#ffffff'
    if (L.phase === 'warn') {
      phaseText = `⚠️ ${dirLabel}`
      phaseBg = 'rgba(255,193,46,0.25)'
      phaseBorder = '#ffc12e'
      phaseColor = '#ffe484'
    } else if (L.phase === 'closing') {
      phaseText = '🧱 正在合攏！'
      phaseBg = 'rgba(255,77,77,0.3)'
      phaseBorder = '#ff4d4d'
      phaseColor = '#ffb3aa'
    } else if (L.phase === 'clamped') {
      phaseText = '💥 夾擊合攏！'
      phaseBg = 'rgba(255,42,26,0.35)'
      phaseBorder = '#ff4d4d'
      phaseColor = '#ffd0ca'
    } else if (L.phase === 'retracting') {
      phaseText = '✅ 過關！退牆中'
      phaseBg = 'rgba(46,213,115,0.25)'
      phaseBorder = '#3ddc84'
      phaseColor = '#9bffc5'
    }
    draw.roundRect(g, 36, 84, 280, 42, 21, phaseBg, phaseBorder, 3)
    draw.text(g, phaseText, 176, 105, 23, phaseColor, 'center', 800)
    draw.text(g, `躲進綠色缺口！倖存 +${this.logic.survivorBonus} 分`, 330, 105, 20, 'rgba(255,240,220,0.85)', 'left', 700)
    draw.text(g, '最後倖存或撐到結束都加分', 330, 140, 18, 'rgba(255,240,220,0.6)', 'left', 700)

    // 「安全區」字樣投影到地墊上
    if (L.phase !== 'rest') {
      for (const gap of L.gaps) {
        const r = gapRect(L.axis, gap)
        const s = this.project(toWorldX(r.x + r.w / 2), 0.05, toWorldZ(r.y + r.h / 2))
        if (!s.ok) continue
        draw.roundRect(g, s.x - 50, s.y - 18, 100, 36, 18, 'rgba(8, 80, 45, 0.7)')
        draw.text(g, '安全區', s.x, s.y, 22, '#d3f9d8', 'center', 900)
      }
    }

    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string) {
    this.stick.clear(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const ps = this.logic.playerMap.get(playerId)
    if (!ps) return
    const sec = this.logic.survivalSeconds(playerId)
    if (ps.alive) {
      this.sendPlayerState(
        playerId,
        {
          prompt: this.phasePrompt(this.logic.phase, this.logic.wave, this.logic.axis),
          locked: false,
          score: `${sec.toFixed(1)} 秒`,
        },
        true,
      )
    } else {
      this.sendPlayerState(
        playerId,
        { prompt: '🧱 你被磚牆夾扁淘汰了！觀戰中…', locked: true, score: `${sec.toFixed(1)} 秒` },
        true,
      )
    }
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '065-block-squeeze',
  thumbnail: '🧱',
  instructions: ({ survivorBonus }) => [
    '用手機搖桿在磚塊機關場地中自由移動，2～8 人可互相推擠卡位',
    '每波左右或上下的彩色磚牆會往中央合攏，預警時快躲進綠色安全缺口！',
    `存活秒數即為分數（精確到 0.1 秒），最後唯一倖存者或撐到結束者${survivorBonus === undefined ? '另有加分' : survivorBonus ? `額外 +${survivorBonus} 分` : '沒有額外加分'}！`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new BlockSqueezeGame(ctx),
})
