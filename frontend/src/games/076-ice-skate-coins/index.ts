import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import {
  COIN_VALUE,
  DIAMOND_LIFETIME,
  DIAMOND_VALUE,
  IceSkateCoinsLogic,
  SNOWBALL_RADIUS,
  type Pickup,
} from './logic'
import {
  buildIceScene,
  CHAR_SCALE,
  MAX_MARKS,
  RING_SEGS,
  toWorldX,
  toWorldZ,
  WS,
  type IceSceneRefs,
  type PickupRig,
} from './scene3d'

const PODIUM_SEC = 5.5
const MARK_LIFE = 2.1
/** 身體傾斜：每 1 px/s² 加速度傾斜的弧度與上限 */
const LEAN_PER_ACCEL = 0.00045
const MAX_LEAN = 0.42

interface FloatFx {
  x: number
  y: number
  z: number
  text: string
  color: string
  at: number
  big: boolean
}

interface SkateMark {
  x: number
  z: number
  angle: number
  len: number
  at: number
  color: THREE.Color
}

class IceSkateCoins implements MiniGame {
  private logic!: IceSkateCoinsLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: IceSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumEnded = false

  private pickupRigs = new Map<number, PickupRig>()
  private collectedIds = new Set<number>()
  private seen = new Set<number>()
  private floats: FloatFx[] = []
  private marks: SkateMark[] = []
  private markHead = 0
  private lastMarkAt = 0
  private lastChipAt = 0
  private lastPuffAt = 0
  private lastHitSoundAt = -1

  // 慣性傾斜：上一幀速度與平滑後的加速度（邏輯 px/s²）
  private prevVel = new Map<string, { x: number; y: number }>()
  private accel = new Map<string, { x: number; y: number }>()
  private facingAngle = new Map<string, number>()
  private lastPos = new Map<string, { x: number; y: number }>()
  private playerColors = new Map<string, THREE.Color>()

  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()
  private tmpAxis = new THREE.Vector3()
  private tmpObj = new THREE.Object3D()
  private tmpColor = new THREE.Color()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new IceSkateCoinsLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.snowballPenalty,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x7cc8f5,
      skyBottom: 0xe8f6ff,
      fogColor: 0xe8f6ff,
      fogNear: 60,
      fogFar: 190,
      fov: 42,
    })

    // 這款冰面已有腳底接地陰影；不必為八隻多 mesh 角色及整座雪景重畫 shadow map。
    // 限制 Retina 的 WebGL framebuffer 為 CSS 像素，HUD 解析度維持原樣。
    if (this.engine.renderer) {
      this.engine.renderer.shadowMap.enabled = false
      this.engine.renderer.setPixelRatio(1)
      this.engine.resize()
    }
    this.scene3d = buildIceScene(this.ctx.players)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(14, 34, 18)
    this.engine.sun.target.position.set(0, 0, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(CHAR_SCALE)
      const fx = this.scene3d.skaterFx.get(p.id)
      if (fx) ch.root.add(fx.stars)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.playerColors.set(p.id, new THREE.Color(p.hex))
      const s = this.logic.skaters.get(p.id)
      if (s) {
        this.facingAngle.set(p.id, Math.atan2(s.facingX, s.facingY))
        this.lastPos.set(p.id, { x: s.body.x, y: s.body.y })
      }
      this.prevVel.set(p.id, { x: 0, y: 0 })
      this.accel.set(p.id, { x: 0, y: 0 })
    })

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.syncWorld(0, false)
    this.engine.render()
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
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private prompt() {
    return '滑動搖桿在冰面滑行！撿 🪙+10、💎+25，小心躲開滾動雪球 ❄️'
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(128)
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, score: '0 分' })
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
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium()
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.scene3d.updateAmbient(safeDt, now)
      if (elapsed >= PODIUM_SEC && !this.podiumEnded) {
        this.podiumEnded = true
        this.ctx.end()
      }
    } else if (this.started) {
      this.stepGame(dt, now)
      this.syncWorld(safeDt, true)
      this.updatePlayCamera(safeDt)
      this.particles.update(safeDt)
    } else {
      this.syncWorld(0, false)
    }

    this.engine.render()
    this.renderHud()
  }

  private stepGame(dt: number, now: number) {
    const ev = this.logic.step(dt, now)

    for (const d of ev.diamondSpawned) {
      this.ctx.audio.beep(1040, 0.11, 'sine', 0.14)
      this.spawnRing(d.x, d.y, 0x38bdf8, 135)
      this.particles.spawnSparks(toWorldX(d.x), 0.6, toWorldZ(d.y), 0x9ae6ff, 12)
    }

    for (const col of ev.collected) {
      const wx = toWorldX(col.pickup.x)
      const wz = toWorldZ(col.pickup.y)
      this.collectedIds.add(col.pickup.id)
      if (col.pickup.kind === 'diamond') {
        this.ctx.audio.success()
        this.floats.push({ x: wx, y: 2.8, z: wz, text: `+${col.pickup.value} 💎`, color: '#38d9ff', at: now, big: true })
        this.spawnRing(col.pickup.x, col.pickup.y, 0x38d9ff, 150)
        this.particles.spawnSparks(wx, 1.0, wz, 0x9ae6ff, 14)
        this.particles.spawnConfetti(wx, 1.4, wz, 18)
      } else {
        this.ctx.audio.beep(760 + (col.pickup.id % 5) * 45, 0.07, 'triangle', 0.15)
        this.floats.push({ x: wx, y: 2.4, z: wz, text: `+${col.pickup.value} 🪙`, color: '#ffbe0b', at: now, big: false })
        this.spawnRing(col.pickup.x, col.pickup.y, this.playerColors.get(col.playerId)?.getHex() ?? 0xffffff, 88)
        this.particles.spawnSparks(wx, 0.8, wz, 0xffd43b, 7)
      }
      this.dirty.add(col.playerId)
    }

    for (const hit of ev.snowballHits) {
      this.ctx.audio.fail()
      this.ctx.audio.hit()
      const wx = toWorldX(hit.x)
      const wz = toWorldZ(hit.y)
      this.floats.push({
        x: wx,
        y: 3.2,
        z: wz,
        text: hit.lost > 0 ? `-${hit.lost} ❄️` : '打滑！❄️',
        color: '#ff4d6d',
        at: now,
        big: true,
      })
      this.spawnRing(hit.x, hit.y, 0x90e0ef, 115)
      this.particles.spawnSparks(wx, 0.8, wz, 0xffffff, 10)
      this.particles.spawnSparks(wx, 0.8, wz, 0x9ae6ff, 6)
      this.dirty.add(hit.playerId)
    }

    if (ev.playerHits.length > 0) {
      for (const h of ev.playerHits) this.particles.spawnSparks(toWorldX(h.x), 1.0, toWorldZ(h.y), 0xffffff, 6)
      if (now - this.lastHitSoundAt > 0.14) {
        this.lastHitSoundAt = now
        this.ctx.audio.hit()
      }
    }

    // 冰刀刮痕
    if (now - this.lastMarkAt >= 0.032) {
      this.lastMarkAt = now
      for (const p of this.ctx.players) {
        const s = this.logic.skaters.get(p.id)
        if (!s) continue
        const prev = this.lastPos.get(p.id) ?? { x: s.body.x, y: s.body.y }
        const dx = s.body.x - prev.x
        const dy = s.body.y - prev.y
        const dist = Math.hypot(dx, dy)
        const speed = Math.hypot(s.body.vx, s.body.vy)
        if (speed > 75 && dist > 3 && dist < 110) {
          const px = -dy / dist
          const py = dx / dist
          const angle = Math.atan2(dx, dy)
          for (const side of [-1, 1]) {
            this.addMark(
              toWorldX((prev.x + s.body.x) / 2 + px * 9 * side),
              toWorldZ((prev.y + s.body.y) / 2 + py * 9 * side),
              angle,
              dist * WS,
              p.id,
            )
          }
        }
        prev.x = s.body.x
        prev.y = s.body.y
        this.lastPos.set(p.id, prev)
      }
    }

    // 滑行冰屑（速度快、急轉彎時更多）
    if (now - this.lastChipAt >= 0.07) {
      this.lastChipAt = now
      for (const p of this.ctx.players) {
        const s = this.logic.skaters.get(p.id)
        const a = this.accel.get(p.id)
        if (!s || !a) continue
        const speed = Math.hypot(s.body.vx, s.body.vy)
        if (speed < 140) continue
        const turn = Math.hypot(a.x, a.y) > 700
        this.particles.spawnSparks(toWorldX(s.body.x), 0.08, toWorldZ(s.body.y), 0xe0f6ff, turn ? 4 : 1)
      }
    }

    // 雪球滾動雪粉
    if (now - this.lastPuffAt >= 0.15) {
      this.lastPuffAt = now
      for (const sb of this.logic.snowballs) {
        this.particles.spawnDust(toWorldX(sb.body.x), 0, toWorldZ(sb.body.y), 1)
      }
    }

    for (const id of this.dirty) {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      const sc = this.logic.skaters.get(id)?.score ?? 0
      this.ctx.sendToPlayers({ score: `${sc} 分` }, [id])
    }

    this.floats = this.floats.filter((f) => now - f.at < 0.9)
  }

  private addMark(x: number, z: number, angle: number, len: number, playerId: string) {
    const c = this.tmpColor.set(0xffffff).lerp(this.playerColors.get(playerId) ?? this.tmpColor, 0.28)
    if (this.marks.length < MAX_MARKS) {
      this.marks.push({ x, z, angle, len, at: this.now, color: c.clone() })
    } else {
      const m = this.marks[this.markHead]
      m.x = x
      m.z = z
      m.angle = angle
      m.len = len
      m.at = this.now
      m.color.copy(c)
      this.markHead = (this.markHead + 1) % MAX_MARKS
    }
  }

  private spawnRing(lx: number, ly: number, color: number, maxR: number) {
    const ring = this.scene3d.rings.find((r) => !r.active)
    if (!ring) return
    ring.active = true
    ring.at = this.now
    ring.life = 0.55
    ring.r0 = 22 * WS
    ring.r1 = (22 + maxR) * WS
    ring.mat.color.setHex(color)
    ring.mesh.position.x = toWorldX(lx)
    ring.mesh.position.z = toWorldZ(ly)
    ring.mesh.visible = true
  }

  private pickupAge(p: Pickup) {
    if (p.spawnedAt === 0) return this.preTime + this.now
    return this.now - p.spawnedAt
  }

  private syncWorld(dt: number, live: boolean) {
    const t = this.started ? this.now : this.preTime

    // ── 金幣與冰鑽 ──
    this.seen.clear()
    for (const p of this.logic.pickups) {
      this.seen.add(p.id)
      let rig = this.pickupRigs.get(p.id)
      if (!rig) {
        rig = this.scene3d.acquirePickup(p.kind)
        rig.group.position.set(toWorldX(p.x), 0, toWorldZ(p.y))
        this.pickupRigs.set(p.id, rig)
      }
      this.animatePickup(rig, p, t)
    }
    for (const [id, rig] of this.pickupRigs) {
      if (this.seen.has(id)) continue
      if (!this.collectedIds.has(id) && live) {
        this.particles.spawnSparks(rig.group.position.x, 0.6, rig.group.position.z, 0x9ae6ff, 6)
      }
      this.collectedIds.delete(id)
      this.scene3d.releasePickup(rig)
      this.pickupRigs.delete(id)
    }

    // ── 雪球 ──
    this.scene3d.snowballs.forEach((rig, i) => {
      const sb = this.logic.snowballs[i]
      rig.group.visible = !!sb
      if (!sb) return
      const x = toWorldX(sb.body.x)
      const z = toWorldZ(sb.body.y)
      if (dt > 0) {
        const dx = x - rig.group.position.x
        const dz = z - rig.group.position.z
        const dist = Math.hypot(dx, dz)
        if (dist > 1e-5 && dist < 2) {
          this.tmpAxis.set(dz, 0, -dx).normalize()
          rig.ball.rotateOnWorldAxis(this.tmpAxis, dist / (SNOWBALL_RADIUS * WS))
        }
      }
      rig.group.position.set(x, 0, z)
      rig.danger.rotation.y = -t * 1.5
    })

    // ── 溜冰角色 ──
    for (const p of this.ctx.players) {
      const s = this.logic.skaters.get(p.id)
      const ch = this.chars.get(p.id)
      const fx = this.scene3d.skaterFx.get(p.id)
      const pv = this.prevVel.get(p.id)
      const acc = this.accel.get(p.id)
      if (!s || !ch || !fx || !pv || !acc) continue

      const wx = toWorldX(s.body.x)
      const wz = toWorldZ(s.body.y)
      const stunned = live && this.logic.isStunned(p.id, this.now)
      const invuln = live && this.logic.isInvuln(p.id, this.now)
      const wobble = stunned ? Math.sin(this.now * 38) * 0.07 : 0
      ch.root.position.set(wx + wobble, 0, wz)
      fx.shadow.position.set(wx, 0.015, wz)

      // 平滑加速度 → 慣性傾斜（身體倒向加速度方向：轉彎內傾、起步前傾、煞車後仰）
      if (dt > 0) {
        const ax = (s.body.vx - pv.x) / dt
        const ay = (s.body.vy - pv.y) / dt
        const k = Math.min(1, dt * 6)
        acc.x += (Math.max(-3000, Math.min(3000, ax)) - acc.x) * k
        acc.y += (Math.max(-3000, Math.min(3000, ay)) - acc.y) * k
      }
      pv.x = s.body.vx
      pv.y = s.body.vy
      const aMag = Math.hypot(acc.x, acc.y)
      const lean = Math.min(MAX_LEAN, aMag * LEAN_PER_ACCEL)
      if (lean > 0.002) {
        this.tmpAxis.set(acc.y / aMag, 0, -acc.x / aMag)
        ch.root.quaternion.setFromAxisAngle(this.tmpAxis, lean)
      } else {
        ch.root.quaternion.identity()
      }

      const target = Math.atan2(s.facingX, s.facingY)
      let cur = this.facingAngle.get(p.id) ?? target
      let diff = target - cur
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      cur += diff * Math.min(1, dt * 10 + (live ? 0 : 1))
      this.facingAngle.set(p.id, cur)
      ch.setFacing(cur)

      const speed = Math.hypot(s.body.vx, s.body.vy)
      const forwardAcc = speed > 1 ? (acc.x * s.body.vx + acc.y * s.body.vy) / speed : 0
      if (stunned) ch.setAnimation('hit', 1.3)
      else if (speed > 60 && forwardAcc > 120) ch.setAnimation('run', 0.55 + Math.min(0.5, speed / 900))
      else ch.setAnimation('idle', 1)

      const pickAge = this.now - s.lastPickupAt
      const bounce = live && pickAge < 0.22 ? 1 + Math.sin((pickAge / 0.22) * Math.PI) * 0.18 : 1
      ch.root.scale.setScalar(CHAR_SCALE * bounce)
      ch.root.visible = !(invuln && !stunned && Math.floor(this.now * 14) % 2 === 0)
      fx.stars.visible = stunned
      if (stunned) fx.stars.rotation.y = this.now * 7
      ch.update(dt)
    }

    // ── 冰刀刮痕 ──
    const marks = this.scene3d.marks
    let n = 0
    for (const m of this.marks) {
      const age = (this.now - m.at) / MARK_LIFE
      if (age >= 1 || age < 0) continue
      this.tmpObj.position.set(m.x, 0.014, m.z)
      this.tmpObj.rotation.set(0, m.angle, 0)
      this.tmpObj.scale.set(0.06 * (1 - age) + 0.005, 1, m.len + 0.02)
      this.tmpObj.updateMatrix()
      marks.setMatrixAt(n, this.tmpObj.matrix)
      marks.setColorAt(n, m.color)
      n++
    }
    marks.count = n
    if (n > 0) {
      marks.instanceMatrix.needsUpdate = true
      if (marks.instanceColor) {
        marks.instanceColor.setUsage(THREE.DynamicDrawUsage)
        marks.instanceColor.needsUpdate = true
      }
    }

    for (const ring of this.scene3d.rings) {
      if (!ring.active) continue
      const k = (this.now - ring.at) / ring.life
      if (k >= 1 || k < 0) {
        ring.active = false
        ring.mesh.visible = false
        continue
      }
      ring.mesh.scale.setScalar(ring.r0 + (ring.r1 - ring.r0) * k)
      ring.mat.opacity = 1 - k
    }

    this.scene3d.updateAmbient(dt, t)
  }

  private animatePickup(rig: PickupRig, p: Pickup, t: number) {
    const age = Math.max(0, this.pickupAge(p))
    const k = Math.min(1, age / 0.22)
    rig.lift.scale.setScalar(k < 1 ? 0.35 + 0.65 * Math.sin(k * (Math.PI / 2)) : 1)
    rig.lift.position.y = Math.sin(t * 5.2 + p.id * 1.9) * 0.09
    rig.spinner.rotation.y = t * (p.kind === 'diamond' ? 2 : 3.2) + p.id
    rig.glowMat.opacity = 0.24 + 0.1 * Math.sin(t * 7 + p.id)
    rig.glow.scale.setScalar(1 + Math.sin(t * 8 + p.id) * 0.1)
    if (rig.ringGeo && p.expiresAt !== null) {
      const ratio = Math.max(0, Math.min(1, (p.expiresAt - this.now) / DIAMOND_LIFETIME))
      rig.ringGeo.setDrawRange(0, Math.ceil(ratio * RING_SEGS) * 6)
      const left = p.expiresAt - this.now
      rig.lift.visible = !(this.started && left < 2.2 && Math.floor(this.now * 10) % 2 === 0)
    } else {
      rig.lift.visible = true
    }
  }

  private enterPodium() {
    this.podiumStartAt = this.now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！看大螢幕頒獎典禮', locked: true })
    this.chars.forEach((ch) => {
      ch.root.quaternion.identity()
      ch.root.visible = true
    })
    this.scene3d.skaterFx.forEach((fx) => {
      fx.stars.visible = false
    })
    // 頒獎台角色集中，恢復 SDK 的陰影效果。
    if (this.engine.renderer) this.engine.renderer.shadowMap.enabled = true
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
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(full = false): three.RankItem[] {
    const stats: Record<string, string> = {}
    for (const p of this.ctx.players) {
      const s = this.logic.skaters.get(p.id)
      if (!s) continue
      stats[p.id] = full ? `${s.score}分 🪙${s.coins} 💎${s.diamonds}` : `${s.score}分`
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '溜冰撿幣頒獎典禮', this.ctx.players, this.currentRanks(true), width, height)
      return
    }

    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    draw.roundRect(g, 24, 20, 520, 50, 25, 'rgba(15, 45, 78, 0.75)', 'rgba(255,255,255,0.4)', 2.5)
    draw.text(g, `🪙 +${COIN_VALUE}　💎 +${DIAMOND_VALUE}　撞雪球 ❄️ -${this.logic.snowballPenalty}`, 284, 46, 22, '#ffffff')

    for (const f of this.floats) {
      const age = (this.now - f.at) / 0.9
      const s = this.project(f.x, f.y, f.z)
      if (!s) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      const size = f.big ? 48 : 38
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(12, 42, 72, 0.82)'
      g.strokeText(f.text, s.x, s.y - age * 70)
      g.fillStyle = f.color
      g.fillText(f.text, s.x, s.y - age * 70)
      g.restore()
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
    this.logic.onDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    if (this.podiumStartAt !== null) return
    const sc = this.logic.skaters.get(playerId)?.score ?? 0
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, score: `${sc} 分` }, [playerId])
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
  gameId: '076-ice-skate-coins',
  thumbnail: '⛸️',
  instructions: ({ snowballPenalty }) => [
    '用搖桿在超滑的溜冰場上滑行，享受冰面慣性與甩尾轉彎！',
    '收集金幣 🪙 (+10 分) 與限時閃耀冰鑽 💎 (+25 分)，小心對手輕微互撞搶位',
    `閃開場上彈跳的雪球 ❄️！撞到會打滑暈眩${snowballPenalty === undefined ? '並可能扣分' : snowballPenalty ? `並扣 ${snowballPenalty} 分` : '，但不扣分'}，45 秒內最高分獲勝`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new IceSkateCoins(ctx),
})
