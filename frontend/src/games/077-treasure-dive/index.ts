import * as THREE from 'three'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  CROWN_LIFETIME,
  DEEP_LINE,
  JELLY_OXYGEN_LOSS,
  OXYGEN_MAX,
  SEA,
  SURFACE_LINE,
  TreasureDiveLogic,
  type Treasure,
  type TreasureKind,
} from './logic'
import { buildDiveScene, wx, wy, type BubbleP, type DiveSceneRefs, type DiverRig, type TreasureRig } from './scene3d'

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

interface OpenFx {
  rig: TreasureRig
  kind: TreasureKind
  at: number
}

const PODIUM_SEC = 5.5
/** 角色縮放：身體直徑約等於判定半徑 DIVER_RADIUS×2 */
const DIVER_SCALE = 0.62

class TreasureDive implements MiniGame {
  private logic!: TreasureDiveLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: DiveSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private divers = new Map<string, DiverRig>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private endCalled = false

  private floats: FloatFx[] = []
  private rings: RingFx[] = []
  private opens: OpenFx[] = []
  private treasureRigs = new Map<number, TreasureRig>()
  private treasurePool: Record<TreasureKind, TreasureRig[]> = { shell: [], chest: [], crown: [] }
  private jellyRigs = new Map<number, ReturnType<DiveSceneRefs['makeJelly']>>()

  private lastBubbleAt = 0
  private lastAmbientBubbleAt = 0
  private lastHitSoundAt = -1
  private lastSent = new Map<string, number>()
  private lastStatus = new Map<string, string>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TreasureDiveLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.oxygenPenalty,
    )

    // 水下：藍綠色霧
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xbfefff,
      fogColor: 0x0f6f86,
      fogNear: 30,
      fogFar: 85,
      fov: 40,
    })
    this.scene3d = buildDiveScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(8, 40, 22)
    this.engine.sun.target.position.set(0, 8, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const rig = this.scene3d.makeDiverGear(p.hex)
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(DIVER_SCALE)
      ch.root.position.set(0, -0.6, 0)
      ch.setLabelVisible(false)
      ch.setAnimation('idle', 1)
      rig.turn.add(ch.root)
      ch.strap(rig.tank, 'back', new THREE.Vector3(0, -0.24, -0.23))
      ch.strap(rig.mask, 'face', new THREE.Vector3(0, 0.1, 0.17))
      ch.strap(rig.snorkel, 'face', new THREE.Vector3(0.16, 0.22, 0.06))
      this.engine.scene.add(rig.holder)
      this.chars.set(p.id, ch)
      this.divers.set(p.id, rig)
    })
    for (const j of this.logic.jellies) {
      const jr = this.scene3d.makeJelly()
      this.engine.scene.add(jr.group)
      this.jellyRigs.set(j.id, jr)
    }

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.applyCamera()
    this.syncWorld(0)
    this.engine.render()
    this.renderHud()

    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      const k = Math.min(1, this.preTime / 2.4)
      const ease = 1 - Math.pow(1 - k, 3)
      this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
      this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
      this.applyCamera()
      this.scene3d.updateAmbient(dt, this.preTime)
      this.syncWorld(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private defaultPrompt() {
    return '滑動搖桿潛水尋寶！🐚+15 💎+35 👑+60，記得回水面換氣並閃開水母 🪼'
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(104)
    this.ctx.sendToPlayers({ prompt: this.defaultPrompt(), locked: false, score: '0 分 · 🫧100%' })
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const fxDt = Math.min(0.05, Math.max(0, dt))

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
      const ev = this.logic.step(dt, now)

      for (const crown of ev.crownSpawned) {
        this.ctx.audio.beep(980, 0.12, 'sine', 0.14)
        this.rings.push({ x: crown.x, y: crown.y, color: '#ffd166', at: now, maxR: 150 })
      }

      for (const col of ev.collected) {
        const t = col.treasure
        const hex = this.ctx.player(col.playerId)?.hex ?? '#ffffff'
        if (t.kind === 'crown') {
          this.ctx.audio.success()
          this.floats.push({ x: t.x, y: t.y - 18, text: `+${t.value} 👑`, color: '#ffd166', at: now, big: true })
          this.rings.push({ x: t.x, y: t.y, color: '#ffd166', at: now, maxR: 165 })
          this.particles.spawnSparks(wx(t.x), wy(t.y), 0.3, 0xffd166, 16)
        } else if (t.kind === 'chest') {
          this.ctx.audio.beep(880, 0.1, 'triangle', 0.16)
          this.floats.push({ x: t.x, y: t.y - 16, text: `+${t.value} 💎`, color: '#56f0ff', at: now, big: true })
          this.rings.push({ x: t.x, y: t.y, color: '#56f0ff', at: now, maxR: 120 })
          this.particles.spawnSparks(wx(t.x), wy(t.y), 0.3, 0x56f0ff, 12)
        } else {
          this.ctx.audio.beep(680 + (t.id % 5) * 40, 0.07, 'sine', 0.14)
          this.floats.push({ x: t.x, y: t.y - 12, text: `+${t.value} 🐚`, color: '#fff1c9', at: now, big: false })
          this.rings.push({ x: t.x, y: t.y, color: hex, at: now, maxR: 88 })
        }
        this.spawnBubbleBurst(t.x, t.y, 6)
        // 寶物打開動畫（已計分，純特效）
        const rig = this.treasureRigs.get(t.id)
        if (rig) {
          this.treasureRigs.delete(t.id)
          this.opens.push({ rig, kind: t.kind, at: now })
        }
      }

      for (const hit of ev.jellyHits) {
        this.ctx.audio.hit()
        this.ctx.audio.beep(260, 0.14, 'sawtooth', 0.14)
        this.floats.push({ x: hit.x, y: hit.y - 18, text: `-${JELLY_OXYGEN_LOSS}% 氧氣 ⚡`, color: '#ff70d9', at: now, big: true })
        this.rings.push({ x: hit.x, y: hit.y, color: '#e879f9', at: now, maxR: 115 })
        this.particles.spawnSparks(wx(hit.x), wy(hit.y), 0.3, 0xf0abfc, 10)
        this.spawnBubbleBurst(hit.x, hit.y, 8)
      }

      for (const emg of ev.emergencies) {
        this.ctx.audio.fail()
        this.ctx.audio.whoosh()
        this.floats.push({ x: emg.x, y: emg.y - 24, text: emg.lost > 0 ? `缺氧上浮 -${emg.lost}！` : '缺氧緊急上浮！', color: '#ff595e', at: now, big: true })
        this.rings.push({ x: emg.x, y: emg.y, color: '#ff595e', at: now, maxR: 140 })
        this.spawnBubbleBurst(emg.x, emg.y, 14)
        const diver = this.logic.divers.get(emg.playerId)
        this.lastSent.set(emg.playerId, now)
        this.lastStatus.set(emg.playerId, 'surfacing')
        this.ctx.sendToPlayers(
          { prompt: `🫧 氧氣歸零！緊急上浮回水面（-${this.logic.oxygenPenalty} 分）`, score: `${diver?.score ?? 0} 分 · 🫧0%` },
          [emg.playerId],
        )
      }

      for (const rec of ev.recovered) {
        this.ctx.audio.beep(720, 0.1, 'sine', 0.14)
        this.floats.push({ x: rec.x, y: rec.y + 24, text: '🫧 氧氣補滿！', color: '#6fffe9', at: now, big: false })
        const diver = this.logic.divers.get(rec.playerId)
        this.lastSent.set(rec.playerId, now)
        this.lastStatus.set(rec.playerId, 'normal')
        this.ctx.sendToPlayers({ prompt: this.defaultPrompt(), score: `${diver?.score ?? 0} 分 · 🫧100%` }, [rec.playerId])
      }

      if (ev.playerHits.length > 0) {
        for (const h of ev.playerHits) this.particles.spawnSparks(wx(h.x), wy(h.y), 0.3, 0xbae6fd, 5)
        if (now - this.lastHitSoundAt > 0.16) {
          this.lastHitSoundAt = now
          this.ctx.audio.hit()
        }
      }

      // 呼吸氣泡與緊急上浮氣泡流
      if (now - this.lastBubbleAt >= 0.085) {
        this.lastBubbleAt = now
        for (const d of this.logic.divers.values()) {
          if (d.surfacing) {
            for (let k = 0; k < 2; k++) {
              this.spawnBubble(d.body.x + (this.ctx.random() - 0.5) * 34, d.body.y + 16, (this.ctx.random() - 0.5) * 45, -85 - this.ctx.random() * 90, 4 + this.ctx.random() * 6, 0.9 + this.ctx.random() * 0.5)
            }
          } else if (d.body.y > SURFACE_LINE - 10) {
            const sp = Math.hypot(d.body.vx, d.body.vy)
            if (sp > 65 || this.ctx.random() < 0.38) {
              this.spawnBubble(d.body.x + (this.ctx.random() - 0.5) * 20, d.body.y - 12, (this.ctx.random() - 0.5) * 24 - d.body.vx * 0.08, -65 - this.ctx.random() * 55, 3 + this.ctx.random() * 4.5, 1.0 + this.ctx.random() * 0.6)
            }
          }
        }
      }
      if (now - this.lastAmbientBubbleAt >= 0.24) {
        this.lastAmbientBubbleAt = now
        const vents = [240, 620, 1080, 1460, 1720]
        const vx = vents[Math.floor(this.ctx.random() * vents.length)] + (this.ctx.random() - 0.5) * 50
        this.spawnBubble(vx, SEA.bottom - 14, (this.ctx.random() - 0.5) * 18, -70 - this.ctx.random() * 45, 3.5 + this.ctx.random() * 5, 2.2 + this.ctx.random() * 1.4)
      }

      // 節流更新手機分數與氧氣（≥ 350ms）
      for (const p of this.ctx.players) {
        const d = this.logic.divers.get(p.id)
        if (!d) continue
        if (now - (this.lastSent.get(p.id) ?? -1) < 0.35) continue
        this.lastSent.set(p.id, now)
        const oxyPct = Math.round(d.oxygen)
        const status = d.surfacing ? 'surfacing' : oxyPct <= 28 ? 'low' : 'normal'
        const prevStatus = this.lastStatus.get(p.id)
        const payload: { score: string; prompt?: string } = { score: `${d.score} 分 · 🫧${oxyPct}%` }
        if (status !== prevStatus) {
          this.lastStatus.set(p.id, status)
          if (status === 'low') payload.prompt = '⚠️ 氧氣不足！快往上推搖桿回水面換氣！'
          else if (status === 'normal') payload.prompt = this.defaultPrompt()
        }
        this.ctx.sendToPlayers(payload, [p.id])
      }

      this.floats = this.floats.filter((f) => now - f.at < 0.95)
      this.rings = this.rings.filter((r) => now - r.at < 0.58)

      this.scene3d.updateAmbient(fxDt, now)
      this.syncWorld(fxDt)
      this.updatePlayCamera(fxDt)
      this.particles.update(fxDt)

      if (this.logic.isOver(now)) this.enterPodium(now)
    }

    this.engine.render()
    this.renderHud()
  }

  // ── 氣泡 ──

  private spawnBubble(x: number, y: number, vx: number, vy: number, r: number, life: number) {
    const b = this.scene3d.bubbles.find((p) => p.life <= 0)
    if (!b) return
    b.x = x
    b.y = y
    b.vx = vx
    b.vy = vy
    b.r = r
    b.age = 0
    b.life = life
    b.mesh.visible = true
  }

  private spawnBubbleBurst(x: number, y: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.ctx.random() * 0.5
      const sp = 40 + this.ctx.random() * 90
      this.spawnBubble(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 60, 3.5 + this.ctx.random() * 5, 0.7 + this.ctx.random() * 0.5)
    }
  }

  private updateBubbles(dt: number, t: number) {
    for (const b of this.scene3d.bubbles as BubbleP[]) {
      if (b.life <= 0) continue
      b.age += dt
      b.x += (b.vx + Math.sin(t * 4 + b.r) * 14) * dt
      b.y += b.vy * dt
      if (b.age >= b.life || b.y < SEA.top + 30) {
        b.life = 0
        b.mesh.visible = false
        continue
      }
      b.mesh.position.set(wx(b.x), wy(b.y), 0.4)
      b.mesh.scale.setScalar(b.r * 0.02 * (1 - (b.age / b.life) * 0.4))
    }
  }

  // ── 3D 同步 ──

  private acquireTreasure(kind: TreasureKind): TreasureRig {
    const rig = this.treasurePool[kind].pop() ?? this.scene3d.makeTreasure(kind)
    rig.group.visible = true
    rig.group.scale.setScalar(1)
    if (rig.lid) rig.lid.rotation.set(0, 0, kind === 'shell' ? 0.55 : 0)
    if (!rig.group.parent) this.engine.scene.add(rig.group)
    return rig
  }

  private releaseTreasure(kind: TreasureKind, rig: TreasureRig) {
    rig.group.visible = false
    this.treasurePool[kind].push(rig)
  }

  private syncWorld(dt: number) {
    const t = this.started ? this.now : this.preTime

    // 寶物：依 logic 清單建立 / 回收
    const alive = new Set<number>()
    for (const tr of this.logic.treasures) {
      alive.add(tr.id)
      let rig = this.treasureRigs.get(tr.id)
      if (!rig) {
        rig = this.acquireTreasure(tr.kind)
        this.treasureRigs.set(tr.id, rig)
      }
      this.placeTreasure(rig, tr, t)
    }
    for (const [id, rig] of this.treasureRigs) {
      if (alive.has(id)) continue
      this.treasureRigs.delete(id)
      // 過期王冠：直接回收
      this.releaseTreasure(rig.kind, rig)
    }
    // 打開動畫
    this.opens = this.opens.filter((o) => {
      const age = t - o.at
      if (age > 0.5) {
        this.releaseTreasure(o.kind, o.rig)
        return false
      }
      const k = age / 0.5
      if (o.rig.lid) {
        if (o.kind === 'shell') o.rig.lid.rotation.z = 0.55 + k * 0.9
        else o.rig.lid.rotation.x = -k * 1.6
      }
      o.rig.group.position.y += dt * 1.2
      o.rig.group.scale.setScalar(Math.max(0.05, 1.15 - k))
      return true
    })

    // 水母
    for (const j of this.logic.jellies) {
      const jr = this.jellyRigs.get(j.id)
      if (!jr) continue
      const pulse = Math.sin(t * 4.5 + j.phase)
      jr.group.position.set(wx(j.x), wy(j.y), 0)
      jr.bell.scale.set(1 + pulse * 0.08, 1 - pulse * 0.1, 1 + pulse * 0.08)
      jr.tentacles.forEach((tn, k) => (tn.rotation.z = Math.sin(t * 6 + j.phase + k) * 0.35))
    }

    // 潛水員
    this.ctx.players.forEach((p) => {
      const d = this.logic.divers.get(p.id)
      const rig = this.divers.get(p.id)
      const ch = this.chars.get(p.id)
      if (!d || !rig || !ch) return
      const stunned = this.logic.isStunned(p.id, t)
      const invuln = this.logic.isInvuln(p.id, t)
      const pickAge = t - d.lastPickupAt
      const bounce = pickAge < 0.22 ? 1 + Math.sin((pickAge / 0.22) * Math.PI) * 0.18 : 1
      const wobble = stunned ? Math.sin(t * 42) * 0.09 : 0
      rig.holder.position.set(wx(d.body.x) + wobble, wy(d.body.y), 0)
      rig.holder.scale.setScalar(bounce)
      rig.holder.visible = !(invuln && !stunned && !d.surfacing && Math.floor(t * 14) % 2 === 0)

      if (Math.abs(d.facingX) > 0.2) rig.facing = d.facingX > 0 ? 1 : -1
      const targetYaw = rig.facing > 0 ? 0 : Math.PI
      rig.turn.rotation.y += (targetYaw - rig.turn.rotation.y) * Math.min(1, dt * 10)

      const speed = Math.hypot(d.body.vx, d.body.vy)
      const inSurface = d.body.y <= SURFACE_LINE
      let lean = 0
      if (d.surfacing) {
        ch.setAnimation('hit', 1.2)
      } else if (stunned) {
        ch.setAnimation('hit', 1.4)
      } else if (speed > 60 && !inSurface) {
        // 游泳：身體前傾接近水平，並依上下方向微調
        // 動捕的游泳片段本身就是趴平的，只需加上下潛／上浮的角度
        lean = ch.motionClip ? d.facingY * 1.1 : 1.05 + d.facingY * 0.6
        ch.setAnimation('run', 0.7 + Math.min(1, speed / 400) * 0.5)
      } else if (inSurface) {
        ch.setAnimation('idle', 1)
      } else {
        lean = ch.motionClip ? 0 : 0.5
        ch.setAnimation('swing', 0.7)
      }
      rig.turn.rotation.z += (-Math.max(-1.5, Math.min(1.5, lean)) - rig.turn.rotation.z) * Math.min(1, dt * 8)
      rig.shield.visible = d.surfacing
      // 氧氣瓶顏色隨氧氣量變化
      const oxy = d.oxygen / OXYGEN_MAX
      rig.tankMat.emissive.setHex(d.surfacing || oxy <= 0.28 ? 0xff2d55 : 0x000000)
      rig.tankMat.emissiveIntensity = oxy <= 0.28 ? 0.4 + 0.4 * Math.sin(t * 12) : 0.5
      ch.update(dt)
    })

    this.updateBubbles(dt, t)
  }

  private placeTreasure(rig: TreasureRig, tr: Treasure, t: number) {
    const age = t - tr.spawnedAt
    const pop = age < 0.25 ? 0.35 + 0.65 * Math.sin((age / 0.25) * (Math.PI / 2)) : 1
    const bob = Math.sin(t * 3.8 + tr.id * 1.7) * 0.06
    rig.group.position.set(wx(tr.x), wy(tr.y) + bob, 0)
    rig.group.scale.setScalar(pop)
    rig.spin.rotation.y = tr.kind === 'crown' ? t * 1.6 : Math.sin(t * 1.2 + tr.id) * 0.5
    if (tr.expiresAt !== null) {
      const left = tr.expiresAt - t
      rig.group.visible = !(left < 2.5 && Math.floor(t * 10) % 2 === 0)
    }
  }

  private enterPodium(now: number) {
    if (this.podiumStartAt !== null) return
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
    this.chars.forEach((ch) => {
      this.engine.scene.add(ch.root)
      ch.root.scale.setScalar(1)
      ch.root.rotation.set(0, 0, 0)
    })
    this.engine.scene.fog = null
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private applyCamera() {
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
    this.engine.camera.updateMatrixWorld()
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.applyCamera()
  }

  // ── HUD ──

  /** logic 座標 → HUD 座標（經過 3D 相機投影，與畫面上的物件完全對齊） */
  private toScreen(x: number, y: number, dy = 0) {
    this.projVec.set(wx(x), wy(y) + dy, 0).project(this.engine.camera)
    return { x: (this.projVec.x + 1) * 0.5 * this.hud.width, y: (1 - this.projVec.y) * 0.5 * this.hud.height }
  }

  private pxScale() {
    const a = this.toScreen(SEA.left, 500)
    const b = this.toScreen(SEA.right, 500)
    return (b.x - a.x) / (SEA.right - SEA.left)
  }

  private outlined(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center') {
    g.save()
    g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    g.textAlign = align
    g.textBaseline = 'middle'
    g.lineWidth = 6
    g.strokeStyle = 'rgba(4,24,48,0.85)'
    g.strokeText(text, x, y)
    g.fillStyle = color
    g.fillText(text, x, y)
    g.restore()
  }

  private currentRanks(): three.RankItem[] {
    const details: Record<string, string> = {}
    for (const p of this.ctx.players) {
      const d = this.logic.divers.get(p.id)
      details[p.id] = `${d?.score ?? 0}分`
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), details)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '寶藏潛水頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const t = this.started ? this.now : this.preTime
    const sc = this.pxScale()

    // 深度區標籤
    const z1 = this.toScreen(SEA.left + 32, SURFACE_LINE - 18)
    this.outlined(g, '🫧 水面氧氣補給區（回此區快速補滿氧氣）', z1.x, z1.y, 19, 'rgba(255,255,255,0.92)', 'left')
    const z2 = this.toScreen(SEA.left + 28, SURFACE_LINE + 28)
    this.outlined(g, '🐚 中層淺海區', z2.x, z2.y, 18, 'rgba(224,247,255,0.8)', 'left')
    const z3 = this.toScreen(SEA.left + 28, DEEP_LINE + 28)
    this.outlined(g, '⚓ 深海沉船區（寶藏高分 · 耗氧加速）', z3.x, z3.y, 18, 'rgba(147,197,253,0.9)', 'left')

    // 王冠倒數光環
    for (const tr of this.logic.treasures) {
      if (tr.kind !== 'crown' || tr.expiresAt === null) continue
      const ratio = Math.max(0, Math.min(1, (tr.expiresAt - t) / CROWN_LIFETIME))
      const c = this.toScreen(tr.x, tr.y)
      g.beginPath()
      g.arc(c.x, c.y, tr.r * 1.45 * sc, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.strokeStyle = '#ffd166'
      g.lineWidth = 5
      g.stroke()
    }

    // 光環特效
    for (const ring of this.rings) {
      const age = (t - ring.at) / 0.58
      if (age >= 1) continue
      const c = this.toScreen(ring.x, ring.y)
      g.save()
      g.globalAlpha = 1 - age
      g.beginPath()
      g.arc(c.x, c.y, (20 + age * ring.maxR) * sc, 0, Math.PI * 2)
      g.strokeStyle = ring.color
      g.lineWidth = Math.max(2, 8 * (1 - age))
      g.stroke()
      g.restore()
    }

    // 潛水員：頭上氧氣條 + 狀態 + 名牌
    for (const p of this.ctx.players) {
      const d = this.logic.divers.get(p.id)
      if (!d) continue
      const stunned = this.logic.isStunned(p.id, t)
      const r = d.body.r
      const head = this.toScreen(d.body.x, d.body.y - r - 20)
      const barW = 76
      const barH = 12
      const bx = head.x - barW / 2
      const by = head.y - barH / 2
      const oxyRatio = Math.max(0, Math.min(1, d.oxygen / OXYGEN_MAX))
      const lowOxy = oxyRatio <= 0.28 && !d.surfacing
      const oxyColor = d.surfacing
        ? '#ff595e'
        : oxyRatio > 0.5
          ? '#38f2b7'
          : oxyRatio > 0.28
            ? '#ffd166'
            : Math.floor(t * 10) % 2 === 0
              ? '#ff4d6d'
              : '#ff99ac'
      draw.roundRect(g, bx - 2, by - 2, barW + 4, barH + 4, 7, 'rgba(4,22,46,0.86)', lowOxy ? '#ff4d6d' : 'rgba(255,255,255,0.5)', 2)
      if (oxyRatio > 0) draw.roundRect(g, bx, by, Math.max(6, barW * oxyRatio), barH, 5, oxyColor)
      draw.text(g, `🫧${Math.round(d.oxygen)}`, bx + barW + 8, head.y, 14, '#e0f7ff', 'left', 800)
      if (d.surfacing) this.outlined(g, '緊急上浮!', head.x, by - 14, 17, '#ff6b6b')
      else if (lowOxy) this.outlined(g, '⚠️換氣!', head.x, by - 14, 17, '#ffd166')
      else if (stunned) this.outlined(g, '⚡', head.x, by - 16, 22, '#f0abfc')

      const foot = this.toScreen(d.body.x, d.body.y + r + 20)
      const labelW = Math.min(116, Math.max(62, p.name.length * 16 + 20))
      draw.roundRect(g, foot.x - labelW / 2, foot.y - 12, labelW, 24, 12, 'rgba(4,28,56,0.82)', p.hex, 2)
      draw.text(g, p.name, foot.x, foot.y, 16, '#ffffff', 'center', 700, labelW - 12)
    }

    // 飄浮加減分
    for (const f of this.floats) {
      const age = (t - f.at) / 0.95
      const c = this.toScreen(f.x, f.y - age * 64)
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      this.outlined(g, f.text, c.x, c.y, f.big ? 38 : 28, f.color)
      g.restore()
    }

    // 左上標題；中央倒數條；底部排名
    draw.roundRect(g, 24, 22, 610, 50, 25, 'rgba(4,28,56,0.78)', 'rgba(125,211,252,0.6)', 2)
    draw.text(g, '🤿 寶藏潛水  🐚+15  💎+35  👑+60', 329, 48, 23, '#e0f7ff', 'center', 800)
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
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
    const d = this.logic.divers.get(playerId)
    const sc = d?.score ?? 0
    const oxy = Math.round(d?.oxygen ?? OXYGEN_MAX)
    this.ctx.sendToPlayers({ prompt: this.defaultPrompt(), locked: false, score: `${sc} 分 · 🫧${oxy}%` }, [playerId])
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
    // 回收池中尚未掛到場景的寶物已在場景內，engine.dispose 會一併釋放
  }
}

export default defineGame({
  gameId: '077-treasure-dive',
  thumbnail: '🤿',
  instructions: ({ oxygenPenalty }) => [
    '用搖桿自由潛入海底世界！中層撿珍珠貝 🐚 (+15)，深海沉船搶寶箱 💎 (+35) 與限時黃金皇冠 👑 (+60)',
    `注意頭頂氧氣條！深海耗氧較快，記得游回頂部水面補氣；氧氣歸零會緊急上浮${oxygenPenalty === undefined ? '並可能扣分' : oxygenPenalty ? `並扣 ${oxygenPenalty} 分` : '，但不扣分'}`,
    `小心慢速飄動的發光水母 🪼（碰到扣 ${JELLY_OXYGEN_LOSS}% 氧氣並震退），50 秒內最高分獲勝！`,
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new TreasureDive(ctx),
})
