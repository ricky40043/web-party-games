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
  CoinRushLogic,
  DASH_COOLDOWN,
  DROP_LOCK_DURATION,
  GEM_LIFETIME,
  GEM_VALUE,
  RUSH_TIME,
  type Loot,
} from './logic'
import {
  buildCoinRushScene,
  CHAR_SCALE,
  RING_SEGS,
  toWorldX,
  toWorldZ,
  WS,
  type CoinRushSceneRefs,
  type LootRig,
} from './scene3d'

const PODIUM_SEC = 5.5
const FLY_SEC = 0.32
/** 被撞噴出的金幣在空中飛行的秒數（拋物線） */
const ARC_SEC = 0.55
const ARC_H = 1.9

interface FloatFx {
  x: number
  y: number
  z: number
  text: string
  color: string
  at: number
  big: boolean
}

class CoinRush implements MiniGame {
  private logic!: CoinRushLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: CoinRushSceneRefs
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

  private lootRigs = new Map<number, LootRig>()
  private lootKinds = new Map<number, Loot['kind']>()
  private collectedIds = new Set<number>()
  private landed = new Set<number>()
  private seen = new Set<number>()
  private floats: FloatFx[] = []
  private rushBannerUntil = -1
  private lastHitSoundAt = -1
  private lastTrailAt = 0

  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpV = new THREE.Vector3()
  private ownerColors = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CoinRushLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.droppedCoins,
    )
    this.ctx.players.forEach((p) => this.ownerColors.set(p.id, new THREE.Color(p.hex).getHex()))

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xd4f4ff,
      fogColor: 0xc8eefc,
      fogNear: 70,
      fogFar: 210,
      fov: 42,
    })

    this.scene3d = buildCoinRushScene(this.ctx.players, GEM_VALUE)
    this.engine.scene.add(this.scene3d.root)
    this.engine.sun.position.set(14, 34, 18)
    this.engine.sun.target.position.set(0, 0, 0)

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(CHAR_SCALE)
      const facing = new THREE.Group()
      const pack = this.scene3d.backpacks.get(p.id)
      if (pack) facing.add(pack.group)
      ch.root.add(facing)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.facingGroups.set(p.id, facing)
      const c = this.logic.players.get(p.id)
      if (c) this.facingAngle.set(p.id, Math.atan2(c.facingX, c.facingY))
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
    return this.logic.rush
      ? '✨ 尋寶狂潮！金幣大增，衝刺撞飛對手搶金幣！'
      : `搖桿搜刮金幣！🪙+${COIN_VALUE} 💎+${GEM_VALUE}，按衝刺撞飛對手`
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(142)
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
        const p = this.logic.players.get(id)
        if (p) {
          this.spawnRing(p.body.x, p.body.y, this.ownerColors.get(id) ?? 0xffffff, 88)
          this.particles.spawnDust(toWorldX(p.body.x), 0, toWorldZ(p.body.y), 5)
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

    if (ev.rushStarted) {
      this.rushBannerUntil = now + 3.2
      this.ctx.audio.beep(660, 0.12, 'triangle', 0.18)
      this.ctx.after(0.14, () => this.ctx.audio.beep(880, 0.18, 'triangle', 0.2))
      this.ctx.sendToPlayers({ prompt: this.prompt() })
    }

    for (const g of ev.gemsSpawned) {
      this.ctx.audio.beep(1040, 0.14, 'sine', 0.16)
      this.spawnRing(g.body.x, g.body.y, 0x4cc9f0, 135)
      this.particles.spawnSparks(toWorldX(g.body.x), 0.5, toWorldZ(g.body.y), 0x64dfdf, 12)
    }

    for (const col of ev.collects) {
      const wx = toWorldX(col.loot.body.x)
      const wz = toWorldZ(col.loot.body.y)
      this.collectedIds.add(col.loot.id)
      if (col.loot.kind === 'gem') {
        this.ctx.audio.success()
        this.floats.push({ x: wx, y: 2.8, z: wz, text: `+${col.value} 💎`, color: '#64dfdf', at: now, big: true })
        this.spawnRing(col.loot.body.x, col.loot.body.y, 0x4cc9f0, 145)
        this.particles.spawnSparks(wx, 1.0, wz, 0x64dfdf, 14)
        this.particles.spawnConfetti(wx, 1.4, wz, 20)
      } else {
        this.ctx.audio.beep(780 + (col.loot.id % 6) * 45, 0.06, 'sine', 0.15)
        this.floats.push({
          x: wx,
          y: 2.4,
          z: wz,
          text: `+${col.value}`,
          color: col.loot.kind === 'dropped' ? '#ffe066' : (this.ctx.player(col.playerId)?.hex ?? '#ffd43b'),
          at: now,
          big: false,
        })
        this.spawnRing(col.loot.body.x, col.loot.body.y, 0xffc12e, 84)
        this.particles.spawnSparks(wx, 0.7, wz, 0xffd43b, 6)
      }
      this.launchFlyer(col.playerId, wx, wz)
      this.dirty.add(col.playerId)
    }

    for (const drop of ev.drops) {
      const wx = toWorldX(drop.x)
      const wz = toWorldZ(drop.y)
      this.floats.push({ x: wx, y: 3.4, z: wz, text: `-${drop.lostValue} 💥`, color: '#ff4d4d', at: now, big: true })
      this.spawnRing(drop.x, drop.y, 0xff595e, 120)
      this.particles.spawnSparks(wx, 1.4, wz, 0xffd43b, 10)
      this.hitUntil.set(drop.victimId, now + 0.45)
      this.dirty.add(drop.victimId)
    }

    if (ev.hits.length > 0) {
      for (const h of ev.hits) {
        this.particles.spawnSparks(toWorldX(h.x), 1.0, toWorldZ(h.y), 0xfff3b0, 7)
        if ((this.hitUntil.get(h.a) ?? -1) < now) this.hitUntil.set(h.a, now + 0.25)
        if ((this.hitUntil.get(h.b) ?? -1) < now) this.hitUntil.set(h.b, now + 0.25)
      }
      if (now - this.lastHitSoundAt > 0.14) {
        this.lastHitSoundAt = now
        this.ctx.audio.hit()
      }
    }

    if (now - this.lastTrailAt >= 0.05) {
      this.lastTrailAt = now
      for (const p of this.ctx.players) {
        if (!this.logic.isDashing(p.id, now)) continue
        const c = this.logic.players.get(p.id)!
        this.particles.spawnDust(toWorldX(c.body.x), 0, toWorldZ(c.body.y), 2)
      }
    }

    for (const id of this.dirty) {
      if (now - (this.lastSent.get(id) ?? -1) < 0.3) continue
      this.dirty.delete(id)
      this.lastSent.set(id, now)
      const sc = this.logic.players.get(id)?.score ?? 0
      this.ctx.sendToPlayers({ score: `${sc} 分` }, [id])
    }

    this.floats = this.floats.filter((f) => now - f.at < 0.85)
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

  private launchFlyer(playerId: string, wx: number, wz: number) {
    const fl = this.scene3d.flyers.find((f) => !f.active)
    if (!fl) return
    fl.active = true
    fl.at = this.now
    fl.to = playerId
    fl.from.set(wx, 0.6, wz)
    fl.mesh.position.copy(fl.from)
    fl.mesh.visible = true
  }

  private lootAge(l: Loot) {
    if (l.spawnedAt === 0) return this.preTime + this.now
    return this.now - l.spawnedAt
  }

  private syncWorld(dt: number, live: boolean) {
    const t = this.started ? this.now : this.preTime

    // ── 金幣與寶石袋 ──
    this.seen.clear()
    for (const l of this.logic.loots) {
      this.seen.add(l.id)
      let rig = this.lootRigs.get(l.id)
      if (!rig) {
        rig = this.scene3d.acquireLoot(l.kind === 'gem' ? 'gem' : 'coin')
        if (rig.coinMesh) rig.coinMesh.material = l.kind === 'dropped' ? this.scene3d.droppedMat : this.scene3d.coinMat
        this.lootRigs.set(l.id, rig)
        this.lootKinds.set(l.id, l.kind)
      }
      rig.group.position.set(toWorldX(l.body.x), 0, toWorldZ(l.body.y))
      this.animateLoot(rig, l, t, live)
    }
    for (const [id, rig] of this.lootRigs) {
      if (this.seen.has(id)) continue
      if (!this.collectedIds.has(id) && live) {
        this.particles.spawnDust(rig.group.position.x, 0.3, rig.group.position.z, 6)
      }
      this.collectedIds.delete(id)
      this.landed.delete(id)
      this.lootKinds.delete(id)
      this.scene3d.releaseLoot(rig)
      this.lootRigs.delete(id)
    }

    // ── 飛進背包的金幣 ──
    for (const fl of this.scene3d.flyers) {
      if (!fl.active) continue
      const k = (this.now - fl.at) / FLY_SEC
      const ch = this.chars.get(fl.to)
      if (k >= 1 || !ch) {
        fl.active = false
        fl.mesh.visible = false
        continue
      }
      fl.mesh.position.set(
        THREE.MathUtils.lerp(fl.from.x, ch.root.position.x, k),
        THREE.MathUtils.lerp(fl.from.y, 1.6, k) + Math.sin(k * Math.PI) * 1.6,
        THREE.MathUtils.lerp(fl.from.z, ch.root.position.z, k),
      )
      fl.mesh.rotation.y = k * Math.PI * 6
      fl.mesh.scale.setScalar(1 - k * 0.55)
    }

    // ── 角色 ──
    for (const p of this.ctx.players) {
      const c = this.logic.players.get(p.id)
      const ch = this.chars.get(p.id)
      const facing = this.facingGroups.get(p.id)
      const pack = this.scene3d.backpacks.get(p.id)
      const fx = this.scene3d.playerFx.get(p.id)
      if (!c || !ch || !facing || !pack || !fx) continue

      const wx = toWorldX(c.body.x)
      const wz = toWorldZ(c.body.y)
      const dropAge = this.now - c.lastDropAt
      const shake = live && dropAge < 0.28 ? Math.sin(this.now * 60) * 0.1 * (1 - dropAge / 0.28) : 0
      ch.root.position.set(wx + shake, 0, wz)

      const target = Math.atan2(c.facingX, c.facingY)
      let cur = this.facingAngle.get(p.id) ?? target
      let diff = target - cur
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      cur += diff * Math.min(1, dt * 14 + (live ? 0 : 1))
      this.facingAngle.set(p.id, cur)
      ch.setFacing(cur)
      facing.rotation.y = cur

      const speed = Math.hypot(c.body.vx, c.body.vy)
      const dashing = live && this.logic.isDashing(p.id, this.now)
      if (live && (this.hitUntil.get(p.id) ?? -1) > this.now) ch.setAnimation('hit', 1.2)
      else if (dashing) ch.setAnimation('run', 2.6)
      else if (speed > 40) ch.setAnimation('run', Math.max(0.8, Math.min(2.2, speed / 260)))
      else ch.setAnimation('idle', 1)

      const collectAge = this.now - c.lastCollectAt
      const bounce = live && collectAge < 0.2 ? 1 + Math.sin((collectAge / 0.2) * Math.PI) * 0.18 : 1
      ch.root.scale.setScalar(CHAR_SCALE * bounce)
      ch.update(dt)

      // 背包大小＝目前持有的分數（被撞掉會縮回去）
      const fill = Math.min(1, c.score / 200)
      const packScale = 0.75 + fill * 1.05 + (live && collectAge < 0.2 ? Math.sin((collectAge / 0.2) * Math.PI) * 0.15 : 0)
      pack.sack.scale.setScalar(packScale)
      pack.group.position.z = -0.42 - fill * 0.22
      const shownCoins = c.score <= 0 ? 0 : Math.min(4, Math.ceil(c.score / 40))
      pack.coins.forEach((m, k) => (m.visible = k < shownCoins))

      const cd = live ? this.logic.dashCooldownRemaining(p.id, this.now) : 0
      fx.cdRing.position.set(wx, 0.04, wz)
      if (cd > 0) {
        fx.cdGeo.setDrawRange(0, Math.max(1, Math.ceil((1 - cd / DASH_COOLDOWN) * RING_SEGS)) * 6)
        fx.cdMat.opacity = 0.85
      } else {
        fx.cdGeo.setDrawRange(0, Infinity)
        fx.cdMat.opacity = 0.5
      }
      fx.dashDisc.visible = dashing
      if (dashing) {
        fx.dashDisc.position.set(wx, 0.035, wz)
        fx.dashMat.opacity = 0.38 + 0.14 * Math.sin(this.now * 30)
      }
      fx.flashDisc.visible = live && dropAge < 0.35
      if (fx.flashDisc.visible) {
        fx.flashDisc.position.set(wx, 0.05, wz)
        fx.flashMat.opacity = 0.6 * (1 - dropAge / 0.35)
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

    this.scene3d.rushBorder.visible = this.logic.rush
    this.scene3d.updateAmbient(dt, t)
  }

  private animateLoot(rig: LootRig, l: Loot, t: number, live: boolean) {
    const age = Math.max(0, this.lootAge(l))

    if (l.kind === 'gem') {
      const k = Math.min(1, age / 0.4)
      const s = k < 1 ? 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2) : 1
      rig.lift.scale.setScalar(Math.max(0.01, s))
      rig.lift.position.y = Math.sin(t * 5.2 + l.id * 1.5) * 0.08
      rig.spinner.rotation.y = t * 1.6
      rig.glow.scale.setScalar(1 + Math.sin(t * 8) * 0.1)
      rig.glowMat.opacity = 0.28 + 0.1 * Math.sin(t * 8)
      rig.ring.visible = l.expiresAt !== null
      if (l.expiresAt !== null) {
        const ratio = Math.max(0, Math.min(1, (l.expiresAt - this.now) / GEM_LIFETIME))
        rig.ringGeo.setDrawRange(0, Math.ceil(ratio * RING_SEGS) * 6)
        rig.ringMat.color.setHex(0x00b4d8)
        const left = l.expiresAt - this.now
        rig.lift.visible = !(left < 2.2 && Math.floor(this.now * 10) % 2 === 0)
      }
      return
    }

    rig.lift.visible = true
    if (l.kind === 'dropped') {
      // 被撞噴出：拋物線飛出（水平位移由邏輯的滑行決定），落地後小彈跳
      let y = 0
      if (age < ARC_SEC) {
        const k = age / ARC_SEC
        y = 4 * ARC_H * k * (1 - k)
        rig.spinner.rotation.x = age * 22
      } else {
        const b = (age - ARC_SEC) / 0.22
        y = b < 1 ? Math.sin(b * Math.PI) * 0.25 : 0
        rig.spinner.rotation.x = 0
        if (!this.landed.has(l.id)) {
          this.landed.add(l.id)
          if (live) this.particles.spawnDust(rig.group.position.x, 0, rig.group.position.z, 2)
        }
      }
      rig.lift.position.y = y
      rig.lift.scale.setScalar(1)
      rig.spinner.rotation.y = t * 5 + l.id
      rig.glowMat.opacity = 0.3 + 0.12 * Math.sin(t * 18 + l.id)
      rig.glow.scale.setScalar(1)
      // 原主人鎖定倒數環（對手一眼看出可以搶）
      const locked = this.now < l.ownerLockedUntil
      rig.ring.visible = locked
      if (locked) {
        const ratio = Math.max(0, (l.ownerLockedUntil - this.now) / DROP_LOCK_DURATION)
        rig.ringGeo.setDrawRange(0, Math.ceil(ratio * RING_SEGS) * 6)
        rig.ringMat.color.setHex((l.ownerId && this.ownerColors.get(l.ownerId)) || 0xff595e)
      }
      return
    }

    // 普通金幣：冒出縮放、上下浮動、旋轉發光
    const k = Math.min(1, age / 0.2)
    rig.lift.scale.setScalar(k < 1 ? 0.45 + 0.55 * Math.sin(k * (Math.PI / 2)) : 1)
    rig.lift.position.y = Math.sin(t * 5.2 + l.id * 1.5) * 0.1
    rig.spinner.rotation.x = 0
    rig.spinner.rotation.y = t * 3.2 + l.id
    rig.glowMat.opacity = 0.24 + 0.1 * Math.sin(t * 6 + l.id)
    rig.glow.scale.setScalar(1)
    rig.ring.visible = false
  }

  private enterPodium() {
    this.podiumStartAt = this.now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！看大螢幕頒獎典禮', locked: true })
    this.scene3d.playerFx.forEach((fx) => {
      fx.cdRing.visible = false
      fx.dashDisc.visible = false
      fx.flashDisc.visible = false
    })
    this.scene3d.rushBorder.visible = false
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
      const c = this.logic.players.get(p.id)
      if (!c) continue
      stats[p.id] = full
        ? `${c.score}分 🪙${c.coinsCollected}${c.gemsCollected > 0 ? ` 💎${c.gemsCollected}` : ''}`
        : `${c.score}分`
    }
    return three.rankByScores(this.ctx.players, this.logic.scores(), stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '金幣大搜刮頒獎典禮', this.ctx.players, this.currentRanks(true), width, height)
      return
    }

    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

    draw.roundRect(g, 24, 20, 520, 50, 25, 'rgba(15, 23, 42, 0.72)', 'rgba(255,255,255,0.35)', 2.5)
    draw.text(g, `🪙 +${COIN_VALUE}　💎 +${GEM_VALUE}　衝刺撞人噴 ${this.logic.droppedCoins} 枚`, 284, 46, 22, '#ffffff')

    if (this.logic.rush) {
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 10)
      draw.roundRect(g, 780, 78, 360, 34, 17, `rgba(255, 145, 0, ${0.86 + pulse * 0.14})`, '#fff3b0', 3)
      draw.text(g, '✨ 尋寶狂潮！金幣寶石加量！', 960, 96, 22, '#ffffff', 'center', 900)
    }

    // 每位玩家頭上的持有分數（名牌上方）
    for (const p of this.ctx.players) {
      const c = this.logic.players.get(p.id)
      const ch = this.chars.get(p.id)
      if (!c || !ch) continue
      const s = this.project(ch.root.position.x, 3.85, ch.root.position.z)
      if (!s) continue
      const label = `🪙 ${c.score}`
      const w = 34 + label.length * 13
      draw.roundRect(g, s.x - w / 2, s.y - 17, w, 34, 17, 'rgba(120, 72, 0, 0.82)', '#ffd43b', 2.5)
      draw.text(g, label, s.x, s.y + 1, 22, '#fff3b0', 'center', 900)
    }

    for (const f of this.floats) {
      const age = (this.now - f.at) / 0.85
      const s = this.project(f.x, f.y, f.z)
      if (!s) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - age * age)
      const size = f.big ? 48 : 38
      g.font = `900 ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 7
      g.strokeStyle = 'rgba(42, 26, 0, 0.85)'
      g.strokeText(f.text, s.x, s.y - age * 70)
      g.fillStyle = f.color
      g.fillText(f.text, s.x, s.y - age * 70)
      g.restore()
    }

    if (this.now < this.rushBannerUntil) {
      const remain = this.rushBannerUntil - this.now
      g.save()
      g.globalAlpha = remain < 0.6 ? remain / 0.6 : 1
      draw.roundRect(g, 560, 420, 800, 130, 32, 'rgba(217, 119, 6, 0.94)', '#fef08a', 6)
      draw.text(g, `✨ 最後 ${RUSH_TIME} 秒！尋寶狂潮！ ✨`, 960, 468, 48, '#ffffff', 'center', 900)
      draw.text(g, '金幣與寶石袋大增，衝刺撞飛對手搶分數！', 960, 518, 28, '#fef9c3', 'center', 700)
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
    const sc = this.logic.players.get(playerId)?.score ?? 0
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
  gameId: '072-coin-rush',
  thumbnail: '🪙',
  instructions: ({ droppedCoins }) => [
    `用搖桿在寶藏廣場搜刮金幣！普通金幣 🪙 +${COIN_VALUE} 分、寶石袋 💎 +${GEM_VALUE} 分`,
    `按「衝刺」短暫加速（冷卻 ${DASH_COOLDOWN} 秒），高速撞擊對手${droppedCoins === undefined ? '可撞出金幣' : droppedCoins ? `可撞出最多 ${droppedCoins} 枚金幣` : '只會撞開，不會掉金幣'}！`,
    `掉落的金幣在 ${DROP_LOCK_DURATION} 秒內原主人無法立刻撿回，趁機搶走吧！時間到最高分勝`,
  ],
  controller: { type: 'joystick', actionButton: '衝刺' },
  scoring: { unit: '分' },
  create: (ctx) => new CoinRush(ctx),
})
