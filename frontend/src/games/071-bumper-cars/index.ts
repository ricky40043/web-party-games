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
import { BumperCarsLogic, CX, CY, DASH_COOLDOWN, HIT_SCORE, RESPAWN_DELAY, type BumperCar } from './logic'
import { CAR_W, buildBumperScene, S, STAGE_Y, toWorldX, toWorldZ, type BumperSceneRefs, type CarRig } from './scene3d'
import { holdWheel } from '@/animations/holds'

const SEND_GAP_MS = 320
const PODIUM_SEC = 5.5
const POPUP_SEC = 1.45
const CHAR_SCALE = 0.85

interface Popup {
  pos: THREE.Vector3
  text: string
  color: string
  at: number
}

interface FlyOff {
  x: number
  z: number
  vx: number
  vz: number
  angle: number
  spin: number
  t: number
  landed: boolean
}

class BumperCarsGame implements MiniGame {
  private logic!: BumperCarsLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: BumperSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null

  private shake = 0
  private popups: Popup[] = []
  private flyOffs = new Map<string, FlyOff>()
  private hitUntil = new Map<string, number>()
  private cheerUntil = new Map<string, number>()
  private exhaustAccum = 0
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmp = new THREE.Vector3()

  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private prevReady = new Map<string, boolean>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new BumperCarsLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.knockoutPoints,
    )
    for (const p of this.ctx.players) this.prevReady.set(p.id, true)

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xfde7f3,
      fogColor: 0xfde7f3,
      fogNear: 70,
      fogFar: 200,
      fov: 42,
    })

    this.scene3d = buildBumperScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(18, 36, 20)
    this.engine.sun.target.position.set(0, STAGE_Y, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 每台車上坐一隻玩家色動物
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(CHAR_SCALE)
      ch.setFacing(0)
      ch.setAnimation('idle', 1)
      this.scene3d.cars.get(p.id)?.seat.add(ch.root)
      this.chars.set(p.id, ch)
    })
    this.syncCars(0, 0)

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introPos)
    this.camLook.copy(this.scene3d.introLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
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

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(140)
    this.ctx.sendToPlayers({
      prompt: '搖桿駕駛碰碰車，按「衝刺」撞飛對手搶分！',
      score: '0 分 · ⚡ 衝刺就緒',
      locked: false,
    })
  }

  private sendThrottled(id: string, state: ControllerState) {
    const car = this.logic.cars.get(id)
    if (!car || car.state !== 'active') return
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
      const cur = this.logic.cars.get(id)
      if (!s || !cur || cur.state !== 'active') return
      this.lastSent.set(id, this.ctx.now())
      this.ctx.sendToPlayers(s, [id])
    }, SEND_GAP_MS - (nowMs - last))
  }

  private sendImmediate(id: string, state: ControllerState) {
    this.pending.delete(id)
    this.lastSent.set(id, this.ctx.now())
    this.ctx.sendToPlayers(state, [id])
  }

  private scoreLabel(c: BumperCar): string {
    const cd = c.dashCd <= 0 ? '⚡ 衝刺就緒' : `⏳ ${c.dashCd.toFixed(1)}s`
    return `${c.score} 分 · ${cd}`
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
      return
    }
    if (input.inputType === 'press' && input.inputData?.id === 'a') {
      if (!this.started) return
      if (this.logic.dash(input.playerId)) {
        const car = this.logic.cars.get(input.playerId)!
        this.prevReady.set(input.playerId, false)
        this.ctx.audio.whoosh()
        const wx = toWorldX(car.x)
        const wz = toWorldZ(car.y)
        this.scene3d.ripple(wx, wz, 0xffd23f, 1.0, 2.6, 0.3)
        for (let k = 0; k < 10; k++) {
          const a = Math.atan2(-car.dirY, -car.dirX) + (this.ctx.random() - 0.5) * 1.1
          const sp = 2.5 + this.ctx.random() * 3
          this.scene3d.exhaust(wx - car.dirX * 1.1, STAGE_Y + 0.5, wz - car.dirY * 1.1, Math.cos(a) * sp, Math.sin(a) * sp)
        }
        const rig = this.scene3d.cars.get(input.playerId)
        if (rig) rig.pitchV -= 3
        this.sendThrottled(input.playerId, {
          prompt: '🔥 渦輪衝刺中！撞飛對手！',
          score: `${car.score} 分 · 冷卻 ${DASH_COOLDOWN.toFixed(1)}s`,
        })
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) this.ctx.end()
    } else if (this.started) {
      const res = this.logic.step(safeDt, now)
      this.handleEvents(res, now, safeDt)
      this.syncCars(safeDt, now)
      this.scene3d.updateAmbient(safeDt, now)
      this.particles.update(safeDt)
      this.updatePlayCamera(safeDt, now)
    } else {
      this.scene3d.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.shake = Math.max(0, this.shake - safeDt * 2.6)
    this.popups = this.popups.filter((pp) => now - pp.at < POPUP_SEC)
    this.engine.render()
    this.renderHud()
  }

  private handleEvents(res: ReturnType<BumperCarsLogic['step']>, now: number, dt: number) {
    // 衝刺排氣火焰與冷卻就緒通知
    this.exhaustAccum += dt
    const emit = this.exhaustAccum >= 0.03
    if (emit) this.exhaustAccum = 0
    for (const rp of this.ctx.players) {
      const car = this.logic.cars.get(rp.id)!
      if (car.state !== 'active') continue
      if (car.dashTimer > 0 && emit) {
        this.scene3d.exhaust(
          toWorldX(car.x) - car.dirX * 1.15,
          STAGE_Y + 0.5,
          toWorldZ(car.y) - car.dirY * 1.15,
          -car.vx * S * 0.18,
          -car.vy * S * 0.18,
        )
      }
      const ready = car.dashCd <= 0
      if (ready && !this.prevReady.get(rp.id)) {
        this.prevReady.set(rp.id, true)
        this.sendThrottled(rp.id, {
          prompt: '⚡ 衝刺就緒！瞄準對手撞過去！',
          score: this.scoreLabel(car),
        })
      }
    }

    // 碰撞：火花＋車身彈動＋加分回饋
    for (const h of res.collisions) {
      this.ctx.audio.hit()
      this.shake = Math.min(1, Math.max(this.shake, h.impact / 850))
      const wx = toWorldX(h.x)
      const wz = toWorldZ(h.y)
      const strong = h.scorerId !== null
      this.particles.spawnSparks(wx, STAGE_Y + 0.6, wz, 0xffd23f, strong ? 16 : h.dashed ? 12 : 7)
      this.particles.spawnSparks(wx, STAGE_Y + 0.6, wz, 0xfff3b0, strong ? 8 : 4)
      this.scene3d.ripple(wx, wz, strong ? 0xffd23f : 0xffffff, 0.3, strong ? 2.8 : h.dashed ? 2.3 : 1.6, 0.28)
      for (const id of [h.a, h.b]) {
        this.hitUntil.set(id, now + 0.35)
        this.kickCar(id, wx, wz, Math.min(1.4, h.impact / 500))
      }

      if (h.scorerId) {
        const scorer = this.ctx.player(h.scorerId)
        const scorerCar = this.logic.cars.get(h.scorerId)
        this.ctx.audio.beep(880, 0.09, 'triangle', 0.16)
        this.cheerUntil.set(h.scorerId, now + 0.6)
        this.hitUntil.delete(h.scorerId)
        this.popups.push({ pos: new THREE.Vector3(wx, STAGE_Y + 2.6, wz), text: `💥 ${scorer?.name ?? ''} +${HIT_SCORE}`, color: '#ffd23f', at: now })
        if (scorerCar) {
          this.sendThrottled(h.scorerId, {
            prompt: `💥 高速撞擊！+${HIT_SCORE} 分`,
            score: this.scoreLabel(scorerCar),
          })
        }
      }
    }

    // 出界：車子飛過圍欄掉到草地
    for (const ro of res.ringOuts) {
      const victim = this.ctx.player(ro.playerId)
      const killer = ro.killerId ? this.ctx.player(ro.killerId) : undefined
      const victimCar = this.logic.cars.get(ro.playerId)!
      this.ctx.audio.fail()
      this.shake = Math.min(1, this.shake + 0.55)

      const ox = toWorldX(ro.x)
      const oz = toWorldZ(ro.y)
      let vx = victimCar.fallVx * S * 0.6
      let vz = victimCar.fallVy * S * 0.6
      const sp = Math.hypot(vx, vz)
      const od = Math.hypot(ox, oz) || 1
      if (sp < 3) {
        vx = (ox / od) * 3.5
        vz = (oz / od) * 3.5
      } else if (sp > 7) {
        vx *= 7 / sp
        vz *= 7 / sp
      }
      this.flyOffs.set(ro.playerId, {
        x: ox,
        z: oz,
        vx,
        vz,
        angle: Math.atan2(victimCar.dirX, victimCar.dirY),
        spin: this.ctx.random() < 0.5 ? -7.5 : 7.5,
        t: 0,
        landed: false,
      })
      this.particles.spawnConfetti(ox, STAGE_Y + 1, oz, 26)

      const label = killer
        ? `🚀 ${killer.name} 擊飛 ${victim?.name ?? ''}！+${this.logic.knockoutPoints}`
        : `💫 ${victim?.name ?? ''} 衝出舞台！${ro.penaltyApplied > 0 ? `-${ro.penaltyApplied}` : ''}`
      this.popups.push({ pos: new THREE.Vector3(ox, STAGE_Y + 2.8, oz), text: label, color: killer ? '#ff79c6' : '#ff8b8b', at: now })

      this.sendImmediate(ro.playerId, {
        locked: true,
        prompt: killer
          ? `💫 被 ${killer.name} 撞出舞台（-${ro.penaltyApplied}）！1.5 秒後重生…`
          : `💫 衝出舞台（-${ro.penaltyApplied}）！1.5 秒後重生…`,
        score: `${victimCar.score} 分 · 重生中…`,
      })

      if (ro.killerId) {
        const kc = this.logic.cars.get(ro.killerId)
        if (kc) {
          this.ctx.audio.beep(1040, 0.16, 'triangle', 0.22)
          this.cheerUntil.set(ro.killerId, now + 0.9)
          this.sendThrottled(ro.killerId, {
            prompt: `🚀 漂亮擊飛 ${victim?.name ?? '對手'}！+${this.logic.knockoutPoints} 分`,
            score: this.scoreLabel(kc),
          })
        }
      }
    }

    // 重生：中央光圈＋解除鎖定
    for (const rs of res.respawns) {
      const car = this.logic.cars.get(rs.playerId)!
      const rp = this.ctx.player(rs.playerId)
      this.prevReady.set(rs.playerId, true)
      this.flyOffs.delete(rs.playerId)
      this.ctx.audio.beep(620, 0.1, 'sine', 0.15)
      this.scene3d.ripple(toWorldX(rs.x), toWorldZ(rs.y), new THREE.Color(rp?.hex ?? '#4cc9f0').getHex(), 2.6, 0.9, 0.4)
      this.particles.spawnSparks(toWorldX(rs.x), STAGE_Y + 1, toWorldZ(rs.y), 0xaef0ff, 10)
      this.sendImmediate(rs.playerId, {
        locked: false,
        prompt: '✨ 無敵重生！立刻反擊！',
        score: this.scoreLabel(car),
      })
    }
  }

  /** 撞擊時車身彈動：被撞那側先壓下再回彈 */
  private kickCar(id: string, hx: number, hz: number, strength: number) {
    const rig = this.scene3d.cars.get(id)
    const car = this.logic.cars.get(id)
    if (!rig || !car) return
    const dx = hx - toWorldX(car.x)
    const dz = hz - toWorldZ(car.y)
    const d = Math.hypot(dx, dz) || 1
    const front = (dx / d) * car.dirX + (dz / d) * car.dirY
    rig.bounceV += 5 * strength
    rig.pitchV += front * 7 * strength
  }

  private syncCars(dt: number, now: number) {
    let respawning = 0
    let respawnRatio = 0
    for (const rp of this.ctx.players) {
      const car = this.logic.cars.get(rp.id)!
      const rig = this.scene3d.cars.get(rp.id)
      const ch = this.chars.get(rp.id)
      if (!rig || !ch) continue
      this.updateSpring(rig, dt)

      if (car.state === 'respawning') {
        respawning++
        respawnRatio = Math.max(respawnRatio, 1 - car.respawnTimer / RESPAWN_DELAY)
        rig.dashGlow.visible = false
        rig.shield.visible = false
        this.updateFlyOff(rp.id, rig, ch, dt)
        ch.update(dt)
        continue
      }

      const wx = toWorldX(car.x)
      const wz = toWorldZ(car.y)
      rig.root.visible = car.invincibleTimer > 0 ? Math.sin(now * 32) > -0.35 : true
      rig.root.position.set(wx, STAGE_Y, wz)
      rig.root.rotation.set(0, Math.atan2(car.dirX, car.dirY), 0)
      const dashing = car.dashTimer > 0
      rig.dashGlow.visible = dashing
      rig.shield.visible = car.invincibleTimer > 0
      rig.shield.rotation.y = now * 2
      rig.antennaMat.emissiveIntensity = dashing ? 1.4 : car.dashCd <= 0 ? 0.7 + 0.3 * Math.sin(now * 8) : 0.25
      rig.antennaMat.color.setHex(dashing ? 0xffd23f : 0xff5ca8)
      rig.antennaMat.emissive.setHex(dashing ? 0xffd23f : 0xff5ca8)
      rig.antennaBall.scale.setScalar(dashing ? 1.5 : 1)
      rig.headMat.emissiveIntensity = dashing ? 1.4 : 0.6

      const speed = Math.hypot(car.vx, car.vy)
      if ((this.cheerUntil.get(rp.id) ?? -1) > now) ch.setAnimation('victory', 1.3)
      else if ((this.hitUntil.get(rp.id) ?? -1) > now) ch.setAnimation('hit', 1.2)
      else if (dashing) ch.setAnimation('attack', 1.4)
      else if (speed > 60) ch.setAnimation('swing', 0.6 + speed / 600)
      else ch.setAnimation('idle', 1)
      if (ch.currentAction === 'victory') ch.pin(null)
      else holdWheel(ch, rig.seat, { x: 0, y: 0.87, z: CAR_W * 0.32 }, 0.2, { x: 0, y: 0.66, z: -0.08 }, 'z')
      ch.update(dt)
    }

    const ring = this.scene3d.respawnRing
    if (respawning > 0) {
      this.scene3d.respawnMat.opacity = 0.35 + 0.5 * respawnRatio
      ring.scale.setScalar(1.4 - respawnRatio * 0.5)
      ring.rotation.z = now * 3
    } else {
      this.scene3d.respawnMat.opacity = 0
    }
  }

  private updateSpring(rig: CarRig, dt: number) {
    rig.bounceV += (-90 * rig.bounce - 9 * rig.bounceV) * dt
    rig.bounce += rig.bounceV * dt
    rig.pitchV += (-80 * rig.pitch - 8 * rig.pitchV) * dt
    rig.pitch += rig.pitchV * dt
    const b = Math.max(-0.6, Math.min(0.6, rig.bounce))
    rig.bodyPivot.scale.set(1 + b * 0.18, 1 - b * 0.3, 1 + b * 0.18)
    rig.bodyPivot.rotation.x = Math.max(-0.4, Math.min(0.4, rig.pitch * 0.25))
  }

  private updateFlyOff(id: string, rig: CarRig, ch: three.PartyCharacter, dt: number) {
    const f = this.flyOffs.get(id)
    if (!f) {
      rig.root.visible = false
      return
    }
    f.t += dt
    const t = f.t
    f.x += f.vx * dt
    f.z += f.vz * dt
    let y = STAGE_Y + 3.8 * t - 13 * t * t
    if (y <= 0) {
      y = 0
      if (!f.landed) {
        f.landed = true
        this.scene3d.dust(f.x, 0, f.z, 10)
        this.ctx.audio.beep(140, 0.12, 'square', 0.08)
        f.vx *= 0.2
        f.vz *= 0.2
        f.spin *= 0.3
      }
    }
    f.angle += f.spin * dt
    rig.root.position.set(f.x, y, f.z)
    rig.root.rotation.set(f.landed ? 0 : Math.min(0.8, t * 1.6), f.angle, 0)
    rig.root.visible = t < 1.25
    ch.setAnimation('fall', 1.4)
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    // 角色下車走上頒獎台
    this.chars.forEach((ch) => {
      ch.pin(null)
      this.engine.scene.add(ch.root)
      ch.root.scale.setScalar(1)
      ch.root.rotation.set(0, 0, 0)
      ch.root.visible = true
    })
    this.scene3d.cars.forEach((r) => (r.root.visible = false))
    this.scene3d.respawnMat.opacity = 0
    this.scene3d.podium.placeCharacters(this.currentRanks(true), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introPos, this.scene3d.camPos, ease)
    this.camLook.lerpVectors(this.scene3d.introLook, this.scene3d.camLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    const amp = this.shake * 0.38
    this.engine.camera.position.set(this.camPos.x + Math.sin(now * 79) * amp, this.camPos.y + Math.cos(now * 91) * amp, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private currentRanks(final = false): three.RankItem[] {
    const stats: Record<string, string> = {}
    const det = final ? this.logic.details() : null
    for (const p of this.ctx.players) {
      const c = this.logic.cars.get(p.id)!
      stats[p.id] = det ? det[p.id] : c.state === 'active' ? `${c.score}分` : `⏳${c.respawnTimer.toFixed(1)}`
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), stats)
  }

  private project(v: THREE.Vector3) {
    this.tmp.copy(v).project(this.engine.camera)
    return { x: ((this.tmp.x + 1) / 2) * 1920, y: ((1 - this.tmp.y) / 2) * 1080 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '碰碰車頒獎典禮', this.ctx.players, this.currentRanks(true), width, height)
      return
    }
    const t = this.now

    // 每台車頭上：分數＋衝刺冷卻
    let respawnIdx = 0
    for (const rp of this.ctx.players) {
      const car = this.logic.cars.get(rp.id)!
      if (car.state === 'respawning') {
        // 中央重生倒數（跟 2D 版一樣顯示進度弧＋角色）
        const c = this.project(this.tmp.set(toWorldX(CX), STAGE_Y + 0.4, toWorldZ(CY)))
        const rx = c.x + (respawnIdx % 2 === 0 ? -1 : 1) * (respawnIdx > 0 ? 40 * Math.ceil(respawnIdx / 2) : 0)
        const ratio = 1 - car.respawnTimer / RESPAWN_DELAY
        draw.roundRect(g, rx - 26, c.y - 26, 52, 52, 26, 'rgba(18, 12, 46, 0.6)')
        g.strokeStyle = rp.hex
        g.lineWidth = 5
        g.beginPath()
        g.arc(rx, c.y, 28, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2)
        g.stroke()
        draw.text(g, rp.emoji, rx, c.y, 26, '#fff')
        respawnIdx++
        continue
      }
      if (!this.started) continue
      const s = this.project(this.tmp.set(toWorldX(car.x), STAGE_Y + 3.75, toWorldZ(car.y)))
      draw.roundRect(g, s.x - 34, s.y - 15, 68, 30, 15, 'rgba(14, 10, 36, 0.78)', rp.hex, 2)
      draw.text(g, `${car.score}`, s.x, s.y, 20, '#ffd23f')
      if (car.dashCd > 0 && car.invincibleTimer <= 0) {
        const ratio = 1 - car.dashCd / DASH_COOLDOWN
        g.lineWidth = 5
        g.strokeStyle = 'rgba(12, 10, 32, 0.6)'
        g.beginPath()
        g.arc(s.x + 50, s.y, 11, 0, Math.PI * 2)
        g.stroke()
        g.strokeStyle = '#4cc9f0'
        g.beginPath()
        g.arc(s.x + 50, s.y, 11, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2)
        g.stroke()
      } else if (car.dashCd <= 0) {
        draw.text(g, '⚡', s.x + 50, s.y, 20, '#ffd23f')
      }
    }

    // 漂浮加分／擊飛文字
    for (const pp of this.popups) {
      const k = (t - pp.at) / POPUP_SEC
      const s = this.project(pp.pos)
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, draw.clamp(s.x, 260, 1660), draw.clamp(s.y - k * 60, 150, 930), 36, pp.color)
      g.globalAlpha = 1
    }

    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)

    // 左上計分規則牌（避開右上主持人工具列）
    draw.roundRect(g, 36, 22, 390, 48, 24, 'rgba(18, 12, 46, 0.76)', 'rgba(255, 210, 63, 0.6)', 2.5)
    draw.text(g, `💥 猛撞 +${HIT_SCORE} · 🚀 擊飛 +${this.logic.knockoutPoints}`, 231, 47, 24, '#ffe999')
    draw.roundRect(g, 36, 78, 390, 44, 22, 'rgba(18, 12, 46, 0.76)', 'rgba(255, 92, 168, 0.6)', 2.5)
    draw.text(g, '💫 出界 -20（1.5秒無敵重生）', 231, 101, 22, '#ffc2df')

    if (!this.started) {
      draw.roundRect(g, 510, 150, 900, 96, 32, 'rgba(16, 10, 42, 0.86)', '#ffd23f', 4)
      draw.text(g, '衝刺猛撞對手搶分・把人撞出舞台拿大獎！', 960, 198, 38, '#ffffff')
    }

    three.drawHudRankBar(g, this.ctx.players, this.currentRanks(), width, height)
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
  gameId: '071-bumper-cars',
  thumbnail: '🚗',
  instructions: [
    '用搖桿駕駛碰碰車，按「衝刺」爆發加速 0.45 秒（冷卻 2.5 秒）！',
    '高速猛撞比你慢的對手得 +15 分；把對手撞出圓形舞台再賺 +40 分！',
    '被撞出舞台會扣 20 分（最低 0 分）並於 1.5 秒後在中央無敵重生，60 秒內最高分獲勝！',
  ],
  controller: { type: 'joystick', actionButton: '衝刺' },
  scoring: { unit: '分' },
  create: (ctx) => new BumperCarsGame(ctx),
})
