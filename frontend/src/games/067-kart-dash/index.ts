import { tiedRanks } from '@/sdk/ranks'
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
import { KART_R, KartDashLogic, TOTAL_LAPS, type KartState } from './logic'
import { buildKartScene, paintTag, S, toWorldX, toWorldZ, type KartSceneRefs } from './scene3d'
import { holdWheel } from '@/animations/holds'

const SEND_GAP_MS = 320
const PODIUM_SEC = 5.5

interface Popup {
  world: THREE.Vector3
  text: string
  color: string
  at: number
}

class KartDashGame implements MiniGame {
  private logic!: KartDashLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: KartSceneRefs
  private particles!: three.ParticleSystem
  private artStyle: three.ArtStyle = 'classic'
  private assets!: three.AssetManager
  private groupCamera!: three.GroupCameraController
  private playCameraSnapped = false
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private shake = 0
  private kartsAt = -1
  private popups: Popup[] = []
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()
  private lastStatus = new Map<string, string>()
  private fxAt = new Map<string, number>()
  private bumpedAt = new Map<string, number>()
  private boardAt = -1

  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private readonly mainCamPos = new THREE.Vector3(0, 56, 50)
  private readonly mainCamLook = new THREE.Vector3(0, -1, 4)
  private readonly introCamPos = new THREE.Vector3(-14, 6, -6)
  private readonly introCamLook = new THREE.Vector3(6, 1, -14.75)
  private tmpV = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new KartDashLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.lapCount ?? TOTAL_LAPS,
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xe0f2fe,
      fogColor: 0xe0f2fe,
      fogNear: 90,
      fogFar: 220,
      fov: 40,
    })
    // 賽道較大：陰影範圍放大
    const sc = this.engine.sun.shadow.camera
    sc.left = -56
    sc.right = 56
    sc.top = 56
    sc.bottom = -56
    sc.updateProjectionMatrix()
    this.engine.sun.position.set(20, 45, 26)
    this.engine.sun.target.position.set(0, 0, 0)

    this.scene3d = buildKartScene(this.ctx.players, this.logic.boostPads, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    this.artStyle = three.hostArtStyle.resolveEffective(this.ctx.gameId || '067-kart-dash')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.scene.add(this.assets.root)
    this.engine.canvas.dataset.artStyle = this.artStyle
    this.groupCamera = new three.GroupCameraController({
      preset: 'racing-chase',
      direction: [0, 0.56, 0.83],
      lookAtOffset: [0, 0.9, -1.5],
      fov: 42,
      minDistance: 27,
      maxDistance: 74,
      bounds: { minX: -24, maxX: 24, minZ: -16, maxZ: 16 },
    })

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      const sz = this.scene3d.standZ
      const crowdRoles = ['crowd.knight.01', 'crowd.mage.01', 'crowd.barbarian.01', 'crowd.rogue.01'] as const
      const crowdPlacements: Record<string, three.ModelPlacement[]> = {
        'crowd.knight.01': [],
        'crowd.mage.01': [],
        'crowd.barbarian.01': [],
        'crowd.rogue.01': [],
      }
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 10; i++) {
          const role = crowdRoles[(row * 10 + i) % crowdRoles.length]
          crowdPlacements[role].push({
            x: -22.5 + i * 5.0 + (row % 2 ? 1.8 : 0),
            y: 0.8 + row * 0.8,
            z: sz - row * 1.6,
            height: 1.65,
            rotationY: 0,
          })
        }
      }
      void Promise.all([
        // 1. 地面與賽道真實 PBR 貼圖（ShapeGeometry 為世界公尺 UV，需使用 0.16~0.18 比例呈現清晰顆粒）
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [36, 28], roughness: 0.92 }).then((m) => {
          if (!this.destroyed) this.scene3d.surfaces.ground.material = m
        }),
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [0.16, 0.16], roughness: 0.9 }).then((m) => {
          if (!this.destroyed) {
            this.scene3d.surfaces.outerGrassRing.material = m
            this.scene3d.surfaces.innerGrass.material = m
          }
        }),
        this.assets.loadPbrMaterial('material.asphalt.01', { repeat: [0.18, 0.18], roughness: 0.82, metalness: 0.05 }).then((m) => {
          if (!this.destroyed) this.scene3d.surfaces.asphaltTrack.material = m
        }),
        this.assets.loadPbrMaterial('material.bricks.01', { repeat: [14, 1], roughness: 0.85 }).then((m) => {
          if (!this.destroyed) this.scene3d.surfaces.standSteps.forEach((step) => { step.material = m })
        }),
        // 2. 全面替換原本 12 棵低面數幾何樹為寫實橡樹群（包含看台後方、內場綠地與外圍賽道）
        this.assets.placeModel('nature.tree.oak.01', [
          { x: -10, y: 0, z: 3.5, height: 6.2, rotationY: 0.3 },
          { x: 10, y: 0, z: 3.5, height: 6.4, rotationY: 1.7 },
          { x: -16, y: 0, z: -2.2, height: 5.8, rotationY: 2.4 },
          { x: 16, y: 0, z: -2.2, height: 6.0, rotationY: 0.9 },
          { x: -40, y: 0, z: -22, height: 10.5, rotationY: 0.5 },
          { x: 40, y: 0, z: -22, height: 10.8, rotationY: 2.1 },
          { x: -42, y: 0, z: 18, height: 11.2, rotationY: 1.2 },
          { x: 42, y: 0, z: 18, height: 11.0, rotationY: -0.7 },
          { x: -24, y: 0, z: sz - 6.0, height: 10.2, rotationY: 0.8 },
          { x: -10, y: 0, z: sz - 6.8, height: 9.4, rotationY: 1.9 },
          { x: 10, y: 0, z: sz - 6.8, height: 9.6, rotationY: 0.4 },
          { x: 24, y: 0, z: sz - 6.0, height: 10.4, rotationY: 2.6 },
        ]).then(() => {
          if (!this.destroyed) this.scene3d.classicTrees.visible = false
        }),
        // 3. 看台全面升級為 30 位真正 3D 角色觀眾（騎士／法師／野蠻人／盜賊）
        Promise.all(crowdRoles.map((role) => this.assets.placeModel(role, crowdPlacements[role]))).then(() => {
          if (!this.destroyed) this.scene3d.classicCrowd.visible = false
        }),
        // 4. 遠景寫實山壁環繞
        this.assets.placeModel('nature.rock.volcanic_face.01', [
          { x: -52, y: -2.4, z: -42, height: 19.4, rotationY: 0.45 },
          { x: 0, y: -2.4, z: -50, height: 23.4, rotationY: 0.05 },
          { x: 52, y: -2.4, z: -42, height: 19.4, rotationY: -0.45 },
        ]),
        // 5. 玩家寫實 Go-Kart 模型
        this.assets.loadGltf('vehicle.kart.01').then((gltf) => {
          if (this.destroyed) return
          for (const [, rig] of this.scene3d.karts) {
            const shell = three.fitStaticProp(gltf.scene.clone(true), 1.35)
            shell.rotation.y = Math.PI / 2
            shell.position.set(0, 0.05, 0)
            rig.lean.add(shell)
          }
        }),
        // 6. 360° 真實日光天空 HDRI 背景與環境反射
        this.assets.applyHdri(this.engine.scene, 'hdri.day.01', { asBackground: true, backgroundBlurriness: 0.03 }),
      ]).then(() => {
        if (!this.destroyed) this.engine.canvas.dataset.detailedScene = 'loaded'
      }).catch(() => {
        if (!this.destroyed) this.engine.canvas.dataset.detailedScene = 'partial'
      })
    } else {
      this.engine.canvas.dataset.detailedScene = 'classic'
    }

    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(0.78)
      ch.root.position.set(-0.15, 0.32, 0)
      ch.setAnimation('idle', 1)
      this.scene3d.karts.get(p.id)?.lean.add(ch.root)
      this.chars.set(p.id, ch)
    })
    this.syncKarts(0)
    this.paintBoard()

    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    this.camPos.copy(this.introCamPos)
    this.camLook.copy(this.introCamLook)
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
    this.ctx.audio.startBgm(146)
    this.ctx.sendToPlayers({
      prompt: '方向鍵／搖桿操控！左右轉向・上加速・下煞車過彎，衝刺 3 圈！',
      score: `第 1/${this.logic.lapCount} 圈`,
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
      if (!s || !cur || cur.finishedAt !== null || this.podiumStartAt !== null) return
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
    if (this.podiumStartAt !== null) return
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setJoystick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
    } else if (input.inputType === 'tilt') {
      this.logic.setTilt(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
    }
  }

  private worldOf(k: { x: number; y: number }, y = 0) {
    return new THREE.Vector3(toWorldX(k.x), y, toWorldZ(k.y))
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && this.podiumStartAt === null) {
      this.stepLogic(safeDt, now)
      if (this.logic.isOver(now)) this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      if (elapsed >= PODIUM_SEC) this.ctx.end()
    } else if (this.started) {
      this.syncKarts(safeDt)
      this.updatePlayCamera(safeDt)
      if (now - this.boardAt >= 0.25) {
        this.boardAt = now
        this.paintBoard()
      }
    } else {
      this.chars.forEach((ch) => ch.update(0))
    }

    this.scene3d.updateAmbient(safeDt, now)
    this.particles.update(safeDt)
    this.shake = Math.max(0, this.shake - safeDt * 2.5)
    this.popups = this.popups.filter((pp) => now - pp.at < 1.5)

    this.engine.render()
    this.renderHud()
  }

  private stepLogic(safeDt: number, now: number) {
    const ev = this.logic.step(safeDt, now)

    for (const b of ev.bumps) {
      this.ctx.audio.hit()
      this.shake = Math.min(0.5, Math.max(this.shake, b.impact / 400))
      this.particles.spawnSparks(toWorldX(b.x), 0.8, toWorldZ(b.y), 0xffe066, 6)
      this.bumpedAt.set(b.a, now)
      this.bumpedAt.set(b.b, now)
    }

    for (const bs of ev.boosts) {
      this.ctx.audio.whoosh()
      const k = this.logic.karts.get(bs.playerId)!
      this.particles.spawnSparks(toWorldX(k.x), 0.6, toWorldZ(k.y), 0xffd23f, 10)
      this.sendThrottled(bs.playerId, {
        prompt: '⚡ 踩中加速帶！全速衝刺！',
        score: `第 ${Math.min(k.laps + 1, this.logic.lapCount)}/${this.logic.lapCount} 圈`,
      })
    }

    for (const lp of ev.laps) {
      if (lp.lap < this.logic.lapCount) {
        this.ctx.audio.beep(880 + lp.lap * 140, 0.16, 'triangle', 0.22)
        const rp = this.ctx.player(lp.playerId)
        const k = this.logic.karts.get(lp.playerId)!
        this.popups.push({
          world: this.worldOf(k, 4.2),
          text: lp.lap === this.logic.lapCount - 1 ? `🔥 ${rp?.name ?? ''} 最後一圈！` : `🏁 ${rp?.name ?? ''} 完成第 ${lp.lap} 圈`,
          color: lp.lap === this.logic.lapCount - 1 ? '#ff9f1c' : '#7ef9ff',
          at: now,
        })
        this.sendThrottled(lp.playerId, {
          prompt: lp.lap === this.logic.lapCount - 1 ? '🔥 最後一圈！全力衝線！' : `👍 完成第 ${lp.lap} 圈！繼續衝！`,
          score: `第 ${lp.lap + 1}/${this.logic.lapCount} 圈`,
        })
      }
    }

    for (const fn of ev.finishes) {
      this.ctx.audio.success()
      const rp = this.ctx.player(fn.playerId)
      const k = this.logic.karts.get(fn.playerId)!
      const medal = fn.rank === 1 ? '🥇' : fn.rank === 2 ? '🥈' : fn.rank === 3 ? '🥉' : '🏁'
      this.popups.push({
        world: this.worldOf(k, 4.4),
        text: `${medal} ${rp?.name ?? ''} 第 ${fn.rank} 名衝線！`,
        color: '#ffd23f',
        at: now,
      })
      this.particles.spawnConfetti(toWorldX(k.x), 1.5, toWorldZ(k.y), 40)
      this.sendImmediate(fn.playerId, {
        locked: true,
        prompt: `${medal} 完賽！第 ${fn.rank} 名（${fn.time.toFixed(1)} 秒）`,
        score: `🏁 ${this.logic.lapCount}/${this.logic.lapCount} 圈完成`,
      })
    }

    for (const rp of this.ctx.players) {
      const k = this.logic.karts.get(rp.id)!
      if (k.finishedAt !== null) continue

      const last = this.fxAt.get(rp.id) ?? -1
      if (now - last >= 0.07) {
        const bx = toWorldX(k.x - Math.cos(k.heading) * (KART_R + 4))
        const bz = toWorldZ(k.y - Math.sin(k.heading) * (KART_R + 4))
        if (k.boostTimer > 0) {
          this.fxAt.set(rp.id, now)
          this.particles.spawnSparks(bx, 0.5, bz, this.ctx.random() < 0.5 ? 0xffd23f : 0xff6b35, 2)
        } else if (k.onGrass && k.speed > 90) {
          this.fxAt.set(rp.id, now)
          this.particles.spawnDust(bx, 0.05, bz, 1)
        }
      }

      const statusKey = k.wrongWay ? 'wrong' : k.onGrass ? 'grass' : `lap-${k.laps}`
      if (statusKey !== this.lastStatus.get(rp.id)) {
        this.lastStatus.set(rp.id, statusKey)
        const score = `第 ${Math.min(k.laps + 1, this.logic.lapCount)}/${this.logic.lapCount} 圈`
        if (k.wrongWay) {
          this.sendThrottled(rp.id, { prompt: '↩️ 逆向了！快轉回順時針方向！', score })
        } else if (k.onGrass) {
          this.sendThrottled(rp.id, { prompt: '🌿 踩到草地會減速，快回柏油路！', score })
        } else {
          this.sendThrottled(rp.id, { prompt: '🏎️ 方向鍵／搖桿操控！左右轉向・上加速・下煞車過彎', score })
        }
      }
    }
  }

  /** 小車位置與朝向直接取自邏輯座標（畫面位置 = 判定位置） */
  private syncKarts(dt: number) {
    for (const rp of this.ctx.players) {
      const k = this.logic.karts.get(rp.id)!
      const rig = this.scene3d.karts.get(rp.id)
      const ch = this.chars.get(rp.id)
      if (!rig || !ch) continue
      rig.group.position.set(toWorldX(k.x), 0.04, toWorldZ(k.y))
      rig.group.rotation.y = -k.heading
      const steer = k.finishedAt === null ? k.tiltX : 0
      // 車身隨方向盤（傾斜）往轉彎方向側傾，前輪跟著打角
      const targetLean = steer * 0.3
      rig.lean.rotation.x = THREE.MathUtils.lerp(rig.lean.rotation.x, targetLean, Math.min(1, dt * 10))
      for (const fw of rig.frontWheels) fw.rotation.y = -steer * 0.45
      const spin = (k.speed * S * dt) / 0.3
      for (const w of rig.wheels) w.rotation.y -= spin
      rig.boostGlow.visible = k.boostTimer > 0
      if (rig.boostGlow.visible) rig.boostGlow.scale.setScalar(1 + 0.08 * Math.sin(this.now * 20))

      if (k.finishedAt !== null) {
        const medal = k.finishRank === 1 ? '🥇' : k.finishRank === 2 ? '🥈' : k.finishRank === 3 ? '🥉' : '🏁'
        paintTag(rig.tag, `${medal} 第${k.finishRank}名`, '#ffd23f', 'rgba(15, 24, 38, 0.82)')
      } else if (k.wrongWay) {
        paintTag(rig.tag, '↩️ 逆向', '#ffffff', 'rgba(220, 38, 38, 0.92)')
      } else {
        paintTag(rig.tag, `L${k.laps + 1}/${this.logic.lapCount}`, '#ffffff', 'rgba(15, 24, 38, 0.76)')
      }
      rig.tag.sprite.material.opacity = k.wrongWay && k.finishedAt === null ? 0.65 + 0.35 * Math.sin(this.now * 14) : 1

      const bumped = this.now - (this.bumpedAt.get(rp.id) ?? -9) < 0.4
      if (k.finishedAt !== null) ch.setAnimation('victory', 1.1)
      else if (bumped) ch.setAnimation('hit', 1)
      else if (k.boostTimer > 0) ch.setAnimation('jump', 1)
      else ch.setAnimation('idle', 1)
      if (k.finishedAt !== null) ch.pin(null)
      else holdWheel(ch, rig.lean, { x: 0.38, y: 0.98, z: 0 }, 0.18, { x: -0.16, y: 0.74, z: 0 })
      ch.update(dt)
    }
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })
    this.chars.forEach((ch) => {
      ch.pin(null)
      this.engine.scene.add(ch.root)
      ch.root.rotation.set(0, 0, 0)
      ch.root.scale.setScalar(1)
    })
    this.scene3d.karts.forEach((rig) => (rig.group.visible = false))
    this.scene3d.podium.placeCharacters(this.currentRanks(), this.chars, this.particles)
    const o = this.scene3d.podium.group.position
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.8)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.introCamPos, this.mainCamPos, ease)
    this.camLook.lerpVectors(this.introCamLook, this.mainCamLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  /** 動態多人賽車群組鏡頭：車陣集中時拉近、分散於賽道各彎道時平滑拉遠 */
  private updatePlayCamera(dt: number) {
    const targets: three.CameraTarget[] = this.ctx.players.map((rp) => {
      const k = this.logic.karts.get(rp.id)!
      return {
        id: rp.id,
        x: toWorldX(k.x),
        y: 0.4,
        z: toWorldZ(k.y),
        height: 2.2,
        radius: 2.4,
        active: k.finishedAt === null,
      }
    })
    const activeTargets = targets.some((t) => t.active) ? targets : targets.map((t) => ({ ...t, active: true }))
    const diag = this.groupCamera.update(this.engine.camera, activeTargets, dt, { snap: !this.playCameraSnapped })
    this.playCameraSnapped = true
    this.engine.canvas.dataset.cameraDistance = String(diag.distance)
    this.engine.canvas.dataset.cameraState = diag.state
    if (this.now - this.kartsAt >= 0.2 || this.now < this.kartsAt) {
      // 給自動測試讀車子位置（每秒 5 次），不影響畫面
      this.kartsAt = this.now
      this.engine.canvas.dataset.karts = JSON.stringify(this.ctx.players.map((p) => {
        const k = this.logic.karts.get(p.id)
        return k ? [Math.round(k.x), Math.round(k.y)] : null
      }))
    }
    if (this.shake > 0.01) {
      this.engine.camera.position.x += Math.sin(this.now * 79) * this.shake
      this.engine.camera.position.y += Math.cos(this.now * 97) * this.shake
    }
  }

  private rankedKarts(): KartState[] {
    return this.logic.rankings()
  }

  private currentRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const karts = this.rankedKarts(), rank = tiedRanks(karts.map((k) => scores[k.id] ?? 0))
    return karts.map((k, i) => ({
      id: k.id,
      rank: rank[i],
      score: scores[k.id] ?? 0,
      stat:
        k.finishedAt !== null
          ? `🏁${this.logic.shownFinish(k.finishedAt).toFixed(2)}s`
          : `L${Math.min(k.laps + 1, this.logic.lapCount)}/${this.logic.lapCount} ${Math.round(k.lapProgress * 100)}%`,
    }))
  }

  /** 內場大看板：標題與即時前三名 */
  private paintBoard() {
    const { canvas, tex } = this.scene3d.board
    const g = canvas.getContext('2d')
    if (!g) return
    g.fillStyle = '#12341a'
    g.fillRect(0, 0, 640, 220)
    draw.text(g, `🏎️ 小車衝刺・${this.logic.lapCount} 圈競速`, 320, 40, 38, '#ffe066')
    const medals = ['🥇', '🥈', '🥉']
    this.rankedKarts()
      .slice(0, 3)
      .forEach((k, idx) => {
        const rp = this.ctx.player(k.id)
        if (!rp) return
        const rx = 115 + idx * 205
        draw.roundRect(g, rx - 95, 82, 190, 120, 18, 'rgba(0,0,0,0.3)', rp.hex, 4)
        draw.text(g, `${medals[idx]} ${rp.name}`, rx, 118, 30, '#ffffff', 'center', 800, 178)
        const sub = k.finishedAt !== null ? `${this.logic.shownFinish(k.finishedAt).toFixed(2)}s` : `L${Math.min(k.laps + 1, this.logic.lapCount)} ${Math.round(k.lapProgress * 100)}%`
        draw.text(g, sub, rx, 168, 30, k.finishedAt !== null ? '#ffd23f' : '#d8f5e0')
      })
    tex.needsUpdate = true
  }

  private project(world: THREE.Vector3) {
    const v = this.tmpV.copy(world).project(this.engine.camera)
    return { x: (v.x + 1) * 0.5 * 1920, y: (1 - v.y) * 0.5 * 1080, visible: v.z < 1 }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '小車衝刺頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)

    // 左上：完賽人數與操作提示（避開右上主持人工具列）
    const n = this.ctx.players.length
    draw.roundRect(g, 24, 18, 300, 50, 25, 'rgba(16, 26, 40, 0.78)', 'rgba(255, 255, 255, 0.4)', 2.5)
    draw.text(g, `🏁 完賽 ${this.logic.finishedCount()} / ${n} 人`, 174, 43, 24, '#ffffff')
    draw.roundRect(g, 24, 76, 440, 46, 23, 'rgba(16, 26, 40, 0.72)', 'rgba(255, 210, 63, 0.45)', 2.5)
    draw.text(g, '🕹️ 推動搖桿／方向鍵・指哪開哪', 244, 99, 22, '#ffe89c')

    for (const pp of this.popups) {
      const k = (this.now - pp.at) / 1.5
      const s = this.project(pp.world)
      if (!s.visible) continue
      g.save()
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, draw.clamp(s.x, 220, 1700), draw.clamp(s.y - k * 48, 150, 920), 34, pp.color)
      g.restore()
    }

    if (!this.started) {
      draw.roundRect(g, 530, 380, 860, 125, 32, 'rgba(18, 28, 42, 0.86)', '#ffd23f', 4)
      draw.text(g, '🏎️ 方向鍵／搖桿操控・上加速・下煞車過彎！', 960, 423, 36, '#ffffff')
      draw.text(g, `搶佔金色加速帶，最快跑完 ${this.logic.lapCount} 圈奪冠！`, 960, 469, 26, '#ffd23f')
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
    this.assets?.dispose()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '067-kart-dash',
  thumbnail: '🏎️',
  instructions: [
    '推動圓形搖桿（或方向鍵）：往哪個方向推，小車就往哪個方向轉彎並加速！',
    '善用賽道上的金色加速帶衝刺，避開內外草地減速區與護欄',
    '順時針跑完 3 圈即衝線！越快完賽分數越高（未完賽依圈數與進度計分）',
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new KartDashGame(ctx),
})
