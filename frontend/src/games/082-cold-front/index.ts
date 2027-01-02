import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { ColdFrontLogic, FREEZE_LIMIT } from './logic'
import {
  buildColdFrontScene,
  CHAR_SCALE,
  FIELD_W,
  RING_SEGS,
  toWorldX,
  toWorldZ,
  WS,
  type ColdFrontSceneRefs,
} from './scene3d'

const SEND_GAP_MS = 320
const PODIUM_SEC = 5.5
const ICE_BLUE = new THREE.Color(0x7dd3fc)
const FIELD_SNOW = new THREE.Color(0xf5fbff)
const FIELD_COLD = new THREE.Color(0xa9d4f2)

interface Popup {
  x: number
  y: number
  z: number
  text: string
  color: string
  at: number
}

/** 角色材質原色（受凍時往冰藍色偏移） */
interface TintEntry {
  mat: THREE.MeshStandardMaterial
  base: THREE.Color
}

class ColdFrontGame implements MiniGame {
  private logic!: ColdFrontLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: ColdFrontSceneRefs
  private particles!: three.ParticleSystem
  private readonly plates = new three.LabelStack()
  private chars = new Map<string, three.PartyCharacter>()
  private tints = new Map<string, TintEntry[]>()
  private facingAngle = new Map<string, number>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumEnded = false

  private shake = 0
  private popups: Popup[] = []
  private emberAccum = 0
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private prevWarm = new Map<string, boolean>()
  private frozenAt = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()
  private fogColor = new THREE.Color()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new ColdFrontLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.blizzardSeconds,
    )
    for (const p of this.ctx.players) this.prevWarm.set(p.id, false)

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x5fa8e0,
      skyBottom: 0xe3f1fc,
      fogColor: 0xe3f1fc,
      fogNear: 60,
      fogFar: 190,
      fov: 42,
    })

    this.scene3d = buildColdFrontScene(this.ctx.players)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(14, 34, 18)
    this.engine.sun.target.position.set(0, 0, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(CHAR_SCALE)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      const entries: TintEntry[] = []
      const seenMats = new Set<THREE.Material>()
      ch.root.traverse((o) => {
        const m = (o as THREE.Mesh).material
        if (!m || Array.isArray(m) || seenMats.has(m)) return
        if (m instanceof THREE.MeshStandardMaterial) {
          seenMats.add(m)
          entries.push({ mat: m, base: m.color.clone() })
        }
      })
      this.tints.set(p.id, entries)
      const cp = this.logic.players.get(p.id)
      if (cp) this.facingAngle.set(p.id, Math.atan2(cp.dirX, cp.dirY))
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.syncWorld(0, false)
    this.renderScene(0)
    this.renderHud()

    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateIntroCamera(dt)
      this.syncWorld(dt, false)
      this.particles.update(dt)
      this.renderScene(dt)
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(120)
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
    const frameDt = Math.min(0.05, safeDt)

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, frameDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(frameDt))
      this.particles.update(frameDt)
      this.scene3d.updateSnow(frameDt, now, 0.3, 1, false)
      if (elapsed >= PODIUM_SEC && !this.podiumEnded) {
        this.podiumEnded = true
        this.ctx.end()
      }
    } else if (this.started) {
      if (!this.logic.ended) this.stepGame(safeDt, now)
      if (this.logic.isOver(now)) {
        this.enterPodium()
      } else {
        this.syncWorld(frameDt, true)
        this.updatePlayCamera(frameDt)
        this.particles.update(frameDt)
      }
    } else {
      this.syncWorld(0, false)
    }

    if (this.ctx.stage.closest('[data-media-capture]')) {
      this.engine.canvas.dataset.previewHeaters = JSON.stringify({
        players: this.ctx.players.map(({ id }) => {
          const { x, y, alive } = this.logic.players.get(id)!
          return alive ? { x, y } : null
        }),
        heaters: this.logic.heaters,
      })
    }
    this.renderScene(safeDt)
    this.renderHud()
  }

  private aliveIds() {
    return this.ctx.players.filter((rp) => this.logic.players.get(rp.id)?.alive).map((rp) => rp.id)
  }

  private stepGame(dt: number, now: number) {
    const prevHeaters = this.logic.heaters
    const res = this.logic.step(dt, now)

    if (res.phaseChanged === 'warning') {
      this.ctx.audio.beep(660, 0.12, 'triangle', 0.2)
      this.ctx.after(0.16, () => {
        if (!this.logic.ended) this.ctx.audio.beep(880, 0.14, 'triangle', 0.22)
      })
      for (const id of this.aliveIds()) {
        this.sendThrottled(id, {
          prompt: `❄️ 第 ${this.logic.wave} 波寒流警報！快衝進橘色營火暖圈！`,
          score: `🔥 存活中 · 第 ${this.logic.wave} 波`,
        })
      }
      for (const h of this.logic.heaters) {
        this.particles.spawnSparks(toWorldX(h.x), 0.8, toWorldZ(h.y), 0xffb703, 12)
      }
    } else if (res.phaseChanged === 'blizzard') {
      this.ctx.audio.whoosh()
      this.shake = Math.min(9, this.shake + 5)
      for (const id of this.aliveIds()) {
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
        this.particles.spawnDust(toWorldX(h.x), 0.4, toWorldZ(h.y), 10)
      }
      for (const id of this.aliveIds()) {
        this.sendThrottled(id, {
          prompt: '☀️ 寒流過境！準備迎接下一波營火！',
          score: `🔥 存活中 · 已撐過 ${this.logic.wave} 波`,
        })
      }
    }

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

    for (const h of res.hits) {
      this.ctx.audio.hit()
      this.shake = Math.min(7, Math.max(this.shake, Math.min(7, h.impact / 110)))
      this.particles.spawnSparks(toWorldX(h.x), 1.0, toWorldZ(h.y), 0xffffff, 5)
      this.particles.spawnSparks(toWorldX(h.x), 1.0, toWorldZ(h.y), 0xbae6fd, 3)
    }

    for (const f of res.freezes) {
      const victim = this.ctx.player(f.playerId)
      this.ctx.audio.fail()
      this.shake = Math.min(11, this.shake + 5)
      this.frozenAt.set(f.playerId, now)
      this.chars.get(f.playerId)?.setAnimation('hit', 1)
      const wx = toWorldX(f.x)
      const wz = toWorldZ(f.y)
      this.particles.spawnSparks(wx, 1.2, wz, 0xffffff, 10)
      this.particles.spawnSparks(wx, 1.2, wz, 0x7dd3fc, 10)
      this.particles.spawnSparks(wx, 1.2, wz, 0x38bdf8, 6)
      this.popups.push({ x: wx, y: 3.6, z: wz, text: `🧊 ${victim?.name ?? ''} 凍成冰塊！`, color: '#bae6fd', at: now })
      this.sendImmediate(f.playerId, {
        locked: true,
        prompt: '🧊 結成冰塊淘汰！觀戰中…',
        score: `⏱ 存活 ${f.survived.toFixed(1)} 秒`,
      })
    }

    // 營火火星
    if (this.logic.heaters.length > 0) {
      this.emberAccum += dt
      if (this.emberAccum >= 0.16) {
        this.emberAccum = 0
        for (const h of this.logic.heaters) {
          this.particles.spawnSparks(toWorldX(h.x), 1.1, toWorldZ(h.y), this.ctx.random() < 0.5 ? 0xffb703 : 0xff6b35, 2)
        }
      }
    }

    this.popups = this.popups.filter((pp) => now - pp.at < 1.45)
  }

  private syncWorld(dt: number, live: boolean) {
    const t = this.started ? this.now : this.preTime
    const blizzard = live && this.logic.phase === 'blizzard'
    const warning = live && this.logic.phase === 'warning'
    const wind = this.logic.windDir

    // ── 暖爐 ──
    const heaters = this.logic.heaters
    this.scene3d.heaters.forEach((rig, i) => {
      const h = heaters[i]
      if (!h) {
        rig.group.visible = false
        rig.light.intensity = 0
        rig.heaterId = -1
        return
      }
      if (rig.heaterId !== h.id) {
        rig.heaterId = h.id
        rig.bornAt = this.now
      }
      rig.group.visible = true
      rig.group.position.set(toWorldX(h.x), 0, toWorldZ(h.y))
      const age = this.now - rig.bornAt
      const grow = Math.min(1, age / 0.4)
      const urgent = warning && this.logic.phaseTimer < 0.9
      const pulse = urgent ? 1 + Math.sin(t * 18) * 0.03 : 1 + Math.sin(t * 5 + h.id) * 0.012
      const r = h.radius * WS
      // 暖圈：縮放到邏輯半徑（判定與畫面一致）
      const zr = r * (1 - Math.pow(1 - grow, 3)) * pulse
      rig.zone.scale.set(Math.max(0.01, zr), 1, Math.max(0.01, zr))
      rig.dashes.scale.set(Math.max(0.01, (r - 8 * WS) * grow), 1, Math.max(0.01, (r - 8 * WS) * grow))
      rig.dashes.rotation.y = -t * 0.7
      rig.edgeMat.color.setHex(blizzard ? 0xffb84d : urgent ? 0xff6030 : 0xff8030)
      rig.zoneMat.opacity = blizzard ? 0.95 : 0.8
      // 火焰搖曳（暴風雪時被風吹斜）
      const lean = blizzard ? wind * 0.35 : Math.sin(t * 7 + h.id) * 0.08
      const fh = 1 + Math.sin(t * 19 + h.id) * 0.15
      rig.flameOuter.scale.set(1, fh, 1)
      rig.flameOuter.rotation.z = -lean
      rig.flameMid.scale.set(1, 1 + Math.sin(t * 23 + h.id * 2) * 0.18, 1)
      rig.flameMid.rotation.z = -lean * 0.8
      rig.flameInner.scale.setScalar(0.9 + Math.sin(t * 29 + h.id) * 0.12)
      rig.core.scale.setScalar(1.35 * grow)
      rig.halo.material.opacity = 0.65 + 0.15 * Math.sin(t * 9 + h.id)
      rig.light.intensity = (blizzard ? 9 : 6) * grow * (0.9 + 0.1 * Math.sin(t * 13 + h.id))
    })

    // ── 寒流雪霧帶：預警時在上風處翻滾逼近，暴風雪時掃過整個場地 ──
    const band = this.scene3d.fogBand
    const edge = FIELD_W / 2 + 4
    if (warning || blizzard) {
      band.visible = true
      let x: number
      let alpha: number
      if (warning) {
        const k = 1 - Math.max(0, this.logic.phaseTimer) / Math.max(0.01, this.logic.phaseDuration)
        x = -wind * (edge + 3 - k * 3)
        alpha = 0.25 + k * 0.35
      } else {
        const k = 1 - Math.max(0, this.logic.phaseTimer) / Math.max(0.01, this.logic.phaseDuration)
        x = -wind * edge + wind * edge * 2 * Math.min(1, k * 1.25)
        alpha = k > 0.85 ? 0.6 * (1 - (k - 0.85) / 0.15) + 0.1 : 0.6
      }
      band.position.x = x
      this.scene3d.fogMats.forEach((m, i) => (m.opacity = alpha * (i < 3 ? 0.75 : 0.45)))
      this.scene3d.fogTex.offset.y = (t * 0.6 * wind) % 1
    } else {
      band.visible = false
    }
    const hazeTarget = blizzard ? 0.22 : warning ? 0.06 : 0
    this.scene3d.hazeMat.opacity += (hazeTarget - this.scene3d.hazeMat.opacity) * Math.min(1, dt * 4 + (live ? 0 : 1))
    this.scene3d.haze.visible = this.scene3d.hazeMat.opacity > 0.01
    // 雪地染冷、霧氣變近
    const cold = this.scene3d.hazeMat.opacity / 0.22
    this.scene3d.snowMat.color.copy(FIELD_SNOW).lerp(FIELD_COLD, cold * 0.6)
    const fog = this.engine.scene.fog as THREE.Fog | null
    if (fog) {
      fog.near = 60 - cold * 35
      fog.far = 190 - cold * 110
      fog.color.copy(this.fogColor.set(0xe3f1fc).lerp(FIELD_COLD, cold))
    }

    // 飄雪
    const windX = blizzard ? wind * 19 : warning ? wind * 4.7 : 0.3
    this.scene3d.updateSnow(dt, t, windX, blizzard ? 3.8 : warning ? 1.7 : 1, blizzard)

    // ── 角色 ──
    for (const rp of this.ctx.players) {
      const cp = this.logic.players.get(rp.id)
      const ch = this.chars.get(rp.id)
      const fx = this.scene3d.playerFx.get(rp.id)
      const tint = this.tints.get(rp.id)
      if (!cp || !ch || !fx || !tint) continue

      const wx = toWorldX(cp.x)
      const wz = toWorldZ(cp.y)

      if (!cp.alive && cp.frozen) {
        // 結成冰塊：停在原地、全身冰藍、外面包一層冰
        ch.root.position.set(wx, 0, wz)
        ch.root.rotation.z = 0
        const fAge = this.now - (this.frozenAt.get(rp.id) ?? this.now)
        if (fAge < 0.35) ch.update(dt)
        this.applyTint(tint, 1, 0.35)
        fx.iceBlock.visible = true
        fx.iceBlock.position.set(wx, 1.15, wz)
        fx.iceBlock.scale.setScalar(Math.min(1, 0.4 + fAge * 3))
        fx.chillRing.visible = false
        fx.warmRing.visible = false
        continue
      }

      const chilling = blizzard && !cp.inWarmZone
      const chillRatio = Math.max(0, Math.min(1, cp.chillTime / FREEZE_LIMIT))
      // 風吹冷意：預警／暴風雪時待在暖圈外會慢慢變藍
      const coldLook = chilling ? 0.45 + chillRatio * 0.55 : blizzard || warning ? (cp.inWarmZone ? 0 : 0.18) : 0
      const shiver = chilling ? Math.sin(t * 68 + cp.x) * (0.05 + chillRatio * 0.09) : 0
      ch.root.position.set(wx + shiver, 0, wz)
      ch.root.rotation.z = chilling ? Math.sin(t * 55) * (0.04 + chillRatio * 0.06) : 0

      const target = Math.atan2(cp.dirX, cp.dirY)
      let cur = this.facingAngle.get(rp.id) ?? target
      let diff = target - cur
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      cur += diff * Math.min(1, dt * 14 + (live ? 0 : 1))
      this.facingAngle.set(rp.id, cur)
      ch.setFacing(cur)

      const speed = Math.hypot(cp.vx, cp.vy)
      if (chilling && speed < 60) ch.setAnimation('hit', 1.6)
      else if (speed > 40) ch.setAnimation('run', Math.max(0.8, Math.min(2.2, speed / 260)))
      else if (live && cp.inWarmZone && this.logic.heaters.length > 0) ch.setAnimation('victory', 0.6)
      else ch.setAnimation('idle', 1)
      ch.update(dt)
      this.applyTint(tint, coldLook, coldLook * 0.3)
      fx.iceBlock.visible = false

      fx.warmRing.visible = live && cp.inWarmZone && this.logic.heaters.length > 0
      if (fx.warmRing.visible) fx.warmRing.position.set(wx, 0.06, wz)
      fx.chillRing.visible = chilling && chillRatio > 0.02
      if (fx.chillRing.visible) {
        fx.chillRing.position.set(wx, 0.07, wz)
        fx.chillGeo.setDrawRange(0, Math.max(1, Math.ceil(chillRatio * RING_SEGS)) * 6)
        fx.chillMat.color.setHex(chillRatio > 0.65 ? 0x38bdf8 : 0xbae6fd)
      }
    }

    this.shake = Math.max(0, this.shake - dt * 24)
  }

  /** k：0 原色～1 全冰藍；glow：冰藍自發光 */
  private applyTint(tint: TintEntry[], k: number, glow: number) {
    for (const e of tint) {
      e.mat.color.copy(e.base).lerp(ICE_BLUE, k * 0.75)
      e.mat.emissive.setRGB(glow * 0.25, glow * 0.6, glow)
    }
  }

  private renderScene(dt: number) {
    if (this.podiumStartAt === null) {
      this.engine.camera.updateMatrixWorld()
      this.plates.update(this.engine.camera, this.chars, dt)
    }
    this.engine.render()
  }

  private enterPodium() {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = this.now
    this.ctx.audio.stopBgm()
    this.ctx.audio.success()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 寒流結束！看大螢幕頒獎典禮', locked: true })
    // 頒獎台上恢復原色、拿掉冰塊與霧
    for (const rp of this.ctx.players) {
      const tint = this.tints.get(rp.id)
      if (tint) {
        for (const e of tint) {
          e.mat.color.copy(e.base)
          e.mat.emissive.setRGB(0, 0, 0)
        }
      }
      const fx = this.scene3d.playerFx.get(rp.id)
      if (fx) {
        fx.iceBlock.visible = false
        fx.chillRing.visible = false
        fx.warmRing.visible = false
      }
      const ch = this.chars.get(rp.id)
      if (ch) ch.root.rotation.z = 0
    }
    this.scene3d.fogBand.visible = false
    this.scene3d.haze.visible = false
    this.scene3d.hazeMat.opacity = 0
    this.scene3d.heaters.forEach((h) => {
      h.group.visible = false
      h.light.intensity = 0
    })
    const fog = this.engine.scene.fog as THREE.Fog | null
    if (fog) {
      fog.near = 60
      fog.far = 190
      fog.color.set(0xe3f1fc)
    }
    this.chars.forEach(ch => {
      ch.zoomLabel(1)
      ch.liftLabel(0)
      ch.shiftLabel(0)
    })
    this.scene3d.podium.placeCharacters(this.currentRanks(true), this.chars, this.particles)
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
    let sx = 0
    let sy = 0
    if (this.shake > 0.2) {
      const t = this.now
      sx = (Math.sin(t * 71) * 0.6 + Math.cos(t * 113) * 0.4) * this.shake * 0.03
      sy = (Math.cos(t * 83) * 0.6 + Math.sin(t * 101) * 0.4) * this.shake * 0.03
    }
    this.engine.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(full = false): three.RankItem[] {
    const scores = this.logic.scores()
    const blizzard = this.started && this.logic.phase === 'blizzard'
    const stats: Record<string, string> = {}
    for (const rp of this.ctx.players) {
      const cp = this.logic.players.get(rp.id)
      if (!cp) continue
      const sc = scores[rp.id] ?? 0
      if (!cp.alive) stats[rp.id] = `🧊${sc.toFixed(1)}`
      else if (full) stats[rp.id] = `🔥${sc.toFixed(1)}分`
      else if (blizzard && !cp.inWarmZone) stats[rp.id] = '🥶受寒'
      else stats[rp.id] = cp.inWarmZone && this.logic.heaters.length > 0 ? '🔥暖圈' : '❄️存活'
    }
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '寒流來襲頒獎典禮', this.ctx.players, this.currentRanks(true), width, height)
      return
    }

    const t = this.now
    const blizzard = this.started && this.logic.phase === 'blizzard'
    const warning = this.started && this.logic.phase === 'warning'
    const n = this.ctx.players.length

    // 暴風雪螢幕四邊冰霜暈影
    if (blizzard) {
      const frost = g.createRadialGradient(960, 540, 520, 960, 540, 1120)
      frost.addColorStop(0, 'rgba(120, 210, 255, 0)')
      frost.addColorStop(1, 'rgba(56, 168, 240, 0.42)')
      g.fillStyle = frost
      g.fillRect(0, 0, width, height)
    }

    // 受凍玩家頭上 🥶
    if (blizzard) {
      for (const rp of this.ctx.players) {
        const cp = this.logic.players.get(rp.id)
        const ch = this.chars.get(rp.id)
        if (!cp || !ch || !cp.alive || cp.inWarmZone) continue
        const s = this.project(ch.root.position.x, 3.95, ch.root.position.z)
        if (s) draw.text(g, '🥶', s.x, s.y, 40, '#ffffff')
      }
    }

    // 事件文字
    for (const pp of this.popups) {
      const k = (t - pp.at) / 1.45
      const s = this.project(pp.x, pp.y, pp.z)
      if (!s) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - k)
      g.font = '900 38px "PingFang TC","Noto Sans TC",system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(10, 30, 58, 0.85)'
      const x = Math.max(240, Math.min(1680, s.x))
      g.strokeText(pp.text, x, s.y - k * 52)
      g.fillStyle = pp.color
      g.fillText(pp.text, x, s.y - k * 52)
      g.restore()
    }

    // 頂部倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - t), this.ctx.duration)

    // 寒流波次與風向警報條
    if (this.started) {
      const windLabel = this.logic.windDir > 0 ? '🌬️ 吹雪 ➔' : '⬅️ 吹雪 🌬️'
      if (warning) {
        const flash = this.logic.phaseTimer < 0.9 && Math.floor(t * 10) % 2 === 0
        draw.roundRect(g, 640, 78, 640, 48, 24, flash ? 'rgba(195, 52, 28, 0.92)' : 'rgba(145, 42, 22, 0.85)', '#ffb703', 3)
        draw.text(g, `❄️ 寒流警報！ ${Math.max(0, this.logic.phaseTimer).toFixed(1)}s  ｜  ${windLabel}`, 960, 103, 25, '#fff7ed')
      } else if (blizzard) {
        draw.roundRect(g, 640, 78, 640, 48, 24, 'rgba(14, 74, 128, 0.9)', '#7dd3fc', 3)
        draw.text(g, `🌨️ 暴風雪來襲！ ${Math.max(0, this.logic.phaseTimer).toFixed(1)}s  ｜  ${windLabel}`, 960, 103, 25, '#e0f2fe')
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

    // 左上：存活人數與波次、場上營火數
    const alive = this.logic.aliveCount()
    draw.roundRect(g, 24, 20, 380, 48, 24, 'rgba(10, 30, 56, 0.78)', 'rgba(186, 230, 253, 0.5)', 2.5)
    draw.text(g, `🔥 存活 ${alive} / ${n} 人  ｜  第 ${Math.max(1, this.logic.wave)} 波`, 214, 45, 23, '#e0f2fe')
    if (this.started && this.logic.heaters.length > 0) {
      draw.roundRect(g, 24, 78, 270, 44, 22, 'rgba(120, 45, 16, 0.8)', 'rgba(255, 183, 3, 0.65)', 2.5)
      draw.text(g, `🔥 場上營火：${this.logic.heaters.length} 座`, 159, 101, 22, '#ffedd5')
    }

    if (!this.started) {
      draw.roundRect(g, 530, 160, 860, 100, 32, 'rgba(10, 30, 56, 0.86)', '#7dd3fc', 4)
      draw.text(g, '❄️ 寒流來襲前搶佔橘色營火暖圈，別被凍成冰塊！', 960, 211, 34, '#ffffff')
    }

    three.drawHudRankBar(g, this.ctx.players, this.currentRanks(), width, height)
  }

  private project(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = this.tmpV.set(x, y, z).project(this.engine.camera)
    if (v.z > 1) return null
    return { x: ((v.x + 1) / 2) * this.hud.width, y: ((1 - v.y) / 2) * this.hud.height }
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.clearInput(playerId)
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
