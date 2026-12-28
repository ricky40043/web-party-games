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
import { DASH_COOLDOWN, FEVER_TIME, FlagGrabLogic, GOLDEN_LIFETIME, type Flag } from './logic'
import {
  buildFlagGrabScene,
  CHAR_SCALE,
  TIMER_SEGS,
  toWorldX,
  toWorldZ,
  WS,
  type FieldFlagRig,
  type FlagGrabSceneRefs,
} from './scene3d'

const PODIUM_SEC = 5.5
const FLY_SEC = 0.38
const DROP_SEC = 0.45

interface FloatFx {
  x: number
  y: number
  z: number
  text: string
  color: string
  at: number
  big: boolean
}

class FlagGrab implements MiniGame {
  private logic!: FlagGrabLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: FlagGrabSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private facingGroups = new Map<string, THREE.Group>()
  private facingAngle = new Map<string, number>()
  private hitUntil = new Map<string, number>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumEnded = false

  private flagRigs = new Map<number, FieldFlagRig>()
  private grabbedIds = new Set<number>()
  private floats: FloatFx[] = []
  private feverBannerUntil = -1
  private lastHitSoundAt = -1
  private lastTrailAt = 0

  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()
  private seen = new Set<number>()
  private pendingFly = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FlagGrabLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.flagCount,
    )

    // 1. 陽光天空 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xd9f3ff,
      fogColor: 0xd9f3ff,
      fogNear: 70,
      fogFar: 210,
      fov: 42,
    })

    // 2. 草地競技場
    this.scene3d = buildFlagGrabScene(this.ctx.players)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(14, 34, 18)
    this.engine.sun.target.position.set(0, 0, 0)

    // 3. 粒子
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 角色（背上旗架、頭頂領先皇冠）
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(CHAR_SCALE)
      const facing = new THREE.Group()
      const back = this.scene3d.backFlags.get(p.id)
      if (back) facing.add(back.group)
      ch.root.add(facing)
      const fx = this.scene3d.playerFx.get(p.id)
      if (fx) ch.root.add(fx.crown)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.facingGroups.set(p.id, facing)
      const r = this.logic.runners.get(p.id)
      if (r) this.facingAngle.set(p.id, Math.atan2(r.facingX, r.facingY))
    })

    // 5. 透明 HUD
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.syncWorld(0, false)
    this.engine.render()
    this.renderHud()

    // 倒數期間：開場運鏡＋角色 idle＋旗子從天而降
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
    return this.logic.fever
      ? '🔥 狂熱搶旗！雙倍旗幟，快衝刺搶分！'
      : '搖桿移動搶旗！🚩+1 🏆+3，按衝刺加速'
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(140)
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, score: '0 分' })
  }

  onPlayerInput(input: PlayerInput) {
    const id = input.playerId
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(id, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (!this.started || this.podiumStartAt !== null) return
    if (input.inputType === 'press' && (d.id === 'a' || d.id === undefined)) {
      if (this.logic.dash(id, this.now)) {
        this.ctx.audio.whoosh()
        const r = this.logic.runners.get(id)
        if (r) {
          this.spawnRing(r.body.x, r.body.y, this.playerColor(id), 86)
          this.particles.spawnDust(toWorldX(r.body.x), 0, toWorldZ(r.body.y), 5)
        }
      }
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

    if (ev.feverStarted) {
      this.feverBannerUntil = now + 3.4
      this.ctx.audio.beep(660, 0.12, 'triangle', 0.14)
      this.ctx.after(0.14, () => this.ctx.audio.beep(880, 0.18, 'triangle', 0.14))
      this.ctx.sendToPlayers({ prompt: this.prompt() })
    }

    for (const f of ev.goldenSpawned) {
      this.ctx.audio.beep(980, 0.12, 'sine', 0.15)
      this.spawnRing(f.x, f.y, 0xffc12e, 130)
      this.particles.spawnSparks(toWorldX(f.x), 0.4, toWorldZ(f.y), 0xffd43b, 12)
    }

    for (const g of ev.grabs) {
      const color = this.playerColor(g.playerId)
      const wx = toWorldX(g.flag.x)
      const wz = toWorldZ(g.flag.y)
      this.grabbedIds.add(g.flag.id)
      if (g.flag.kind === 'golden') {
        this.ctx.audio.success()
        this.floats.push({ x: wx, y: 3.2, z: wz, text: '+3 🏆', color: '#ffd93d', at: now, big: true })
        this.spawnRing(g.flag.x, g.flag.y, 0xffc12e, 145)
        this.particles.spawnConfetti(wx, 1.6, wz, 26)
        this.particles.spawnSparks(wx, 1.2, wz, 0xffd43b, 14)
      } else {
        this.ctx.audio.beep(720 + (g.flag.id % 5) * 45, 0.07, 'triangle', 0.16)
        this.floats.push({
          x: wx,
          y: 2.6,
          z: wz,
          text: '+1',
          color: this.ctx.player(g.playerId)?.hex ?? '#ffffff',
          at: now,
          big: false,
        })
        this.spawnRing(g.flag.x, g.flag.y, color, 92)
        this.particles.spawnSparks(wx, 1.0, wz, color, 8)
      }
      this.launchFlyer(g.playerId, wx, wz, color)
      this.dirty.add(g.playerId)
    }

    if (ev.hits.length > 0) {
      for (const h of ev.hits) {
        this.particles.spawnSparks(toWorldX(h.x), 1.0, toWorldZ(h.y), 0xfff59d, 7)
        this.hitUntil.set(h.a, now + 0.3)
        this.hitUntil.set(h.b, now + 0.3)
      }
      if (now - this.lastHitSoundAt > 0.14) {
        this.lastHitSoundAt = now
        this.ctx.audio.hit()
      }
    }

    // 衝刺揚起草屑
    if (now - this.lastTrailAt >= 0.05) {
      this.lastTrailAt = now
      for (const p of this.ctx.players) {
        if (!this.logic.isDashing(p.id, now)) continue
        const r = this.logic.runners.get(p.id)!
        this.particles.spawnDust(toWorldX(r.body.x), 0, toWorldZ(r.body.y), 2)
      }
    }

    // 節流更新手機分數（≥ 300ms）
    for (const id of this.dirty) {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      const sc = this.logic.runners.get(id)?.score ?? 0
      this.ctx.sendToPlayers({ score: `${sc} 分` }, [id])
    }

    this.floats = this.floats.filter((f) => now - f.at < 0.85)
  }

  private playerColor(id: string) {
    return new THREE.Color(this.ctx.player(id)?.hex ?? '#ffffff').getHex()
  }

  private spawnRing(lx: number, ly: number, color: number, maxR: number) {
    const ring = this.scene3d.rings.find((r) => !r.active)
    if (!ring) return
    ring.active = true
    ring.at = this.now
    ring.life = 0.55
    ring.r0 = 24 * WS
    ring.r1 = (24 + maxR) * WS
    ring.mat.color.setHex(color)
    ring.mesh.position.x = toWorldX(lx)
    ring.mesh.position.z = toWorldZ(ly)
    ring.mesh.visible = true
  }

  private launchFlyer(playerId: string, wx: number, wz: number, color: number) {
    const fl = this.scene3d.flyers.find((f) => !f.active)
    if (!fl) return
    fl.active = true
    fl.at = this.now
    fl.to = playerId
    fl.from.set(wx, 0.4, wz)
    fl.clothMat.color.setHex(color)
    fl.group.position.copy(fl.from)
    fl.group.visible = true
  }

  /** 旗子顯示用的年齡（開場旗子在倒數期間就從天而降） */
  private flagAge(f: Flag) {
    if (f.spawnedAt === 0) return this.preTime + this.now
    return this.now - f.spawnedAt
  }

  /** 同步 3D 世界：旗子、角色、特效 */
  private syncWorld(dt: number, live: boolean) {
    const t = this.started ? this.now : this.preTime

    // ── 旗子 ──
    this.seen.clear()
    for (const f of this.logic.flags) {
      this.seen.add(f.id)
      let rig = this.flagRigs.get(f.id)
      if (!rig) {
        rig = this.scene3d.acquireFlag(f.kind)
        rig.group.position.set(toWorldX(f.x), 0, toWorldZ(f.y))
        this.flagRigs.set(f.id, rig)
      }
      this.animateFlag(rig, f, t, live)
    }
    for (const [id, rig] of this.flagRigs) {
      if (this.seen.has(id)) continue
      if (!this.grabbedIds.has(id) && live) {
        // 金旗過期：噗一聲消失
        this.particles.spawnDust(rig.group.position.x, 0.2, rig.group.position.z, 6)
      }
      this.grabbedIds.delete(id)
      this.scene3d.releaseFlag(rig)
      this.flagRigs.delete(id)
    }

    // ── 飛向背上的小旗 ──
    const pendingFly = this.pendingFly
    pendingFly.clear()
    for (const fl of this.scene3d.flyers) {
      if (!fl.active) continue
      const k = (this.now - fl.at) / FLY_SEC
      const ch = this.chars.get(fl.to)
      if (k >= 1 || !ch) {
        fl.active = false
        fl.group.visible = false
        if (ch && live) this.particles.spawnSparks(ch.root.position.x, 2.0, ch.root.position.z, fl.clothMat.color.getHex(), 6)
        continue
      }
      pendingFly.set(fl.to, (pendingFly.get(fl.to) ?? 0) + 1)
      const tx = ch.root.position.x
      const tz = ch.root.position.z
      fl.group.position.set(
        THREE.MathUtils.lerp(fl.from.x, tx, k),
        THREE.MathUtils.lerp(fl.from.y, 1.6, k) + Math.sin(k * Math.PI) * 2.2,
        THREE.MathUtils.lerp(fl.from.z, tz, k),
      )
      fl.group.rotation.y = k * Math.PI * 3
      fl.group.scale.setScalar(1.1 - k * 0.4)
    }

    // ── 角色 ──
    let maxScore = 0
    for (const r of this.logic.runners.values()) maxScore = Math.max(maxScore, r.score)

    for (const p of this.ctx.players) {
      const r = this.logic.runners.get(p.id)
      const ch = this.chars.get(p.id)
      const facing = this.facingGroups.get(p.id)
      const back = this.scene3d.backFlags.get(p.id)
      const fx = this.scene3d.playerFx.get(p.id)
      if (!r || !ch || !facing || !back || !fx) continue

      const wx = toWorldX(r.body.x)
      const wz = toWorldZ(r.body.y)
      ch.root.position.set(wx, 0, wz)

      // 面向（平滑轉身）
      const target = Math.atan2(r.facingX, r.facingY)
      let cur = this.facingAngle.get(p.id) ?? target
      let diff = target - cur
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      cur += diff * Math.min(1, dt * 14 + (live ? 0 : 1))
      this.facingAngle.set(p.id, cur)
      ch.setFacing(cur)
      facing.rotation.y = cur

      // 動畫
      const speed = Math.hypot(r.body.vx, r.body.vy)
      const dashing = live && this.logic.isDashing(p.id, this.now)
      if (live && (this.hitUntil.get(p.id) ?? -1) > this.now) ch.setAnimation('hit', 1.2)
      else if (dashing) ch.setAnimation('run', 2.6)
      else if (speed > 40) ch.setAnimation('run', Math.max(0.8, Math.min(2.2, speed / 260)))
      else ch.setAnimation('idle', 1)

      const grabAge = this.now - r.lastGrabAt
      const bounce = live && grabAge < 0.22 ? 1 + Math.sin((grabAge / 0.22) * Math.PI) * 0.18 : 1
      ch.root.scale.setScalar(CHAR_SCALE * bounce)
      ch.update(dt)

      // 背上旗數（飛行中的不算，落到背上才插上）
      const shown = Math.min(3, Math.max(0, r.normalCount + r.goldenCount - (pendingFly.get(p.id) ?? 0)))
      const flutter = speed > 40 ? 0.12 : 0.05
      back.poles.forEach((pole, k) => {
        pole.visible = k < shown
        if (pole.visible) back.cloths[k].wave(t, flutter, k * 1.3, speed > 40 ? 11 : 5)
      })
      back.star.visible = r.goldenCount > 0
      if (back.star.visible) back.star.rotation.y = t * 3

      // 腳下衝刺冷卻環
      const cd = live ? this.logic.dashCooldownRemaining(p.id, this.now) : 0
      fx.cdRing.position.set(wx, 0.04, wz)
      if (cd > 0) {
        const ratio = 1 - cd / DASH_COOLDOWN
        fx.cdGeo.setDrawRange(0, Math.max(1, Math.ceil(ratio * 40)) * 6)
        fx.cdMat.opacity = 0.75
      } else {
        fx.cdGeo.setDrawRange(0, Infinity)
        fx.cdMat.opacity = 0.42
      }
      fx.dashDisc.visible = dashing
      if (dashing) {
        fx.dashDisc.position.set(wx, 0.035, wz)
        fx.dashMat.opacity = 0.35 + 0.15 * Math.sin(this.now * 30)
      }

      // 領先者皇冠
      fx.crown.visible = maxScore > 0 && r.score === maxScore
      if (fx.crown.visible) {
        fx.crown.rotation.y = t * 2
        fx.crown.position.y = 3.35 + Math.sin(t * 4) * 0.06
      }
    }

    // ── 擴散光環 ──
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

    this.scene3d.feverBorder.visible = this.logic.fever
    this.scene3d.updateAmbient(dt, t)
  }

  private animateFlag(rig: FieldFlagRig, f: Flag, t: number, live: boolean) {
    const age = this.flagAge(f)
    rig.cloth.wave(t, f.kind === 'golden' ? 0.16 : 0.13, f.id * 1.7)

    if (f.kind === 'normal') {
      // 從天而降，落地彈一下並揚起草屑
      if (age < DROP_SEC) {
        const k = Math.max(0, age) / DROP_SEC
        rig.lift.position.y = 7 * (1 - k * k)
        rig.lift.rotation.z = (1 - k) * 0.5
        rig.baseDisc.scale.setScalar(0.3 + 0.7 * k)
      } else {
        const b = (age - DROP_SEC) / 0.25
        rig.lift.position.y = b < 1 ? Math.sin(b * Math.PI) * 0.3 : 0
        rig.lift.rotation.z = 0
        rig.baseDisc.scale.setScalar(1)
        if (!rig.landed) {
          rig.landed = true
          if (live || !this.started) this.particles.spawnDust(rig.group.position.x, 0, rig.group.position.z, 4)
        }
      }
      return
    }

    // 金色大旗：從地面冒出（回彈縮放）＋光暈＋倒數環
    const k = Math.min(1, Math.max(0, age) / 0.5)
    const s = k < 1 ? 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2) : 1
    rig.lift.scale.set(1, Math.max(0.01, s), 1)
    if (rig.star) rig.star.rotation.y = t * 3
    if (rig.glow && rig.glowMat) {
      rig.glow.scale.setScalar(1 + Math.sin(t * 8) * 0.1)
      rig.glowMat.opacity = 0.26 + 0.1 * Math.sin(t * 8)
    }
    if (rig.timerGeo && f.expiresAt !== null) {
      const ratio = Math.max(0, Math.min(1, (f.expiresAt - this.now) / GOLDEN_LIFETIME))
      rig.timerGeo.setDrawRange(0, Math.ceil(ratio * TIMER_SEGS) * 6)
      const left = f.expiresAt - this.now
      rig.lift.visible = !(left < 2.2 && Math.floor(this.now * 10) % 2 === 0)
    } else {
      rig.lift.visible = true
    }
  }

  private enterPodium() {
    this.podiumStartAt = this.now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！看大螢幕頒獎典禮', locked: true })
    this.scene3d.playerFx.forEach((fx) => {
      fx.cdRing.visible = false
      fx.dashDisc.visible = false
      fx.crown.visible = false
    })
    this.scene3d.feverBorder.visible = false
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
      const r = this.logic.runners.get(p.id)
      if (!r) continue
      stats[p.id] = full
        ? `${r.score}分 🚩${r.normalCount}${r.goldenCount > 0 ? ` 🏆${r.goldenCount}` : ''}`
        : `${r.score}分`
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '搶旗大戰頒獎典禮', this.ctx.players, this.currentRanks(true), width, height)
      return
    }

    // 頂部倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    // 左上規則提示
    draw.roundRect(g, 24, 20, 430, 50, 25, 'rgba(15, 23, 42, 0.72)', 'rgba(255,255,255,0.35)', 2.5)
    draw.text(g, `🚩 +1　🏆 +3　衝刺冷卻 ${DASH_COOLDOWN} 秒`, 239, 46, 22, '#ffffff')

    // 狂熱搶旗徽章
    if (this.logic.fever) {
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 10)
      draw.roundRect(g, 790, 78, 340, 34, 17, `rgba(255, 72, 40, ${0.85 + pulse * 0.15})`, '#ffe066', 3)
      draw.text(g, '🔥 狂熱搶旗 2× 旗幟！', 960, 96, 22, '#ffffff', 'center', 900)
    }

    // 飄浮加分字（投影到 3D 位置）
    for (const f of this.floats) {
      const age = (this.now - f.at) / 0.85
      const s = this.project(f.x, f.y, f.z)
      if (!s) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      const size = f.big ? 50 : 40
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(20, 35, 15, 0.8)'
      g.strokeText(f.text, s.x, s.y - age * 70)
      g.fillStyle = f.color
      g.fillText(f.text, s.x, s.y - age * 70)
      g.restore()
    }

    // 狂熱開始大橫幅
    if (this.now < this.feverBannerUntil) {
      const remain = this.feverBannerUntil - this.now
      g.save()
      g.globalAlpha = remain < 0.6 ? remain / 0.6 : 1
      draw.roundRect(g, 560, 420, 800, 130, 32, 'rgba(220, 45, 25, 0.92)', '#ffd93d', 6)
      draw.text(g, `🔥 最後 ${FEVER_TIME} 秒！狂熱搶旗！ 🔥`, 960, 468, 48, '#ffffff', 'center', 900)
      draw.text(g, '場上旗幟數量加倍，全力衝刺！', 960, 518, 28, '#fff3b0', 'center', 700)
      g.restore()
    }

    // 底部即時排名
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
    const sc = this.logic.runners.get(playerId)?.score ?? 0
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
  gameId: '060-flag-grab',
  thumbnail: '🚩',
  instructions: [
    '用搖桿在草地競技場奔跑，碰到旗幟就能搶下得分！普通旗 🚩 +1 分、金色大旗 🏆 +3 分',
    '按「衝刺」按鈕可短暫加速衝過對手（冷卻 3 秒），小心別被對手撞開',
    `最後 ${FEVER_TIME} 秒進入「狂熱搶旗」，場上雙倍旗幟！時間到分數最高的人獲勝`,
  ],
  controller: { type: 'joystick', actionButton: '衝刺' },
  scoring: { unit: '分' },
  create: (ctx) => new FlagGrab(ctx),
})
