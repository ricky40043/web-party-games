import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { BOSS_SCALE, CX, CY, SPOT_R, type StageStarLogic, type StarPlayer } from './logic'

/** 1920×1080 邏輯座標 → 世界座標（1 px = 0.02 m） */
export const S = 0.02
export const wx = (x: number) => (x - CX) * S
export const wz = (y: number) => (y - CY) * S
const STAGE_TOP = 0
const PIT_Y = -2.6
const CHAR_SCALE = 1.3

interface FallAnim {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  spin: number
  age: number
}

interface PlayerView {
  ch: three.PartyCharacter
  /** 名牌（PartyCharacter 內的 Sprite）：魔王變大時反向縮放，名牌維持原大小 */
  label: THREE.Sprite | null
  labelBase: THREE.Vector3
  ring: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  arrow: THREE.Mesh
  aura: THREE.Mesh
  scale: number
  fall: FallAnim | null
  wasOnStage: boolean
}

/** 布幕：沿寬度方向做正弦皺褶的平面（程序化布料，不是拼湊的方塊） */
function curtainGeometry(width: number, height: number, folds: number, depth: number) {
  const g = new THREE.PlaneGeometry(width, height, folds * 8, 6)
  const pos = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    // 下擺稍微外擴，看起來比較垂墜
    const flare = 1 + (0.5 - y / height) * 0.25
    pos.setZ(i, Math.sin((x / width) * folds * Math.PI * 2) * depth * flare)
  }
  g.computeVertexNormals()
  return g
}

function radialTexture(inner: string, outer: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  if (g) {
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64)
    grd.addColorStop(0, inner)
    grd.addColorStop(1, outer)
    g.fillStyle = grd
    g.fillRect(0, 0, 128, 128)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function arrowShape() {
  const s = new THREE.Shape()
  s.moveTo(0, 0.95)
  s.lineTo(0.36, 0.5)
  s.lineTo(0.14, 0.5)
  s.lineTo(0.14, 0.2)
  s.lineTo(-0.14, 0.2)
  s.lineTo(-0.14, 0.5)
  s.lineTo(-0.36, 0.5)
  s.closePath()
  const g = new THREE.ShapeGeometry(s)
  g.rotateX(-Math.PI / 2)
  return g
}

/** 歌劇院舞台：圓形木舞台、樂池、紅絲絨布幕、大理石柱、觀眾席與跟人走的聚光燈 */
export class StageStarScene {
  readonly engine: three.PartyThreeEngine
  readonly particles: three.ParticleSystem
  readonly podium: three.PodiumRig
  readonly chars = new Map<string, three.PartyCharacter>()
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private camera: three.GroupCameraController
  private views = new Map<string, PlayerView>()
  private stageMesh: THREE.Mesh
  private spot: THREE.SpotLight
  private spotCone: THREE.Mesh
  private spotConeMat: THREE.MeshBasicMaterial
  private spotDisc: THREE.Mesh
  private spotDiscMat: THREE.MeshBasicMaterial
  private freeRing: THREE.Mesh
  private footlights: THREE.MeshStandardMaterial[] = []
  private spotPos = new THREE.Vector3()
  private disposed = false
  private shakeUntil = 0
  private tmp = new THREE.Vector3()
  readonly stageR: number

  constructor(private ctx: GameContext, logic: StageStarLogic) {
    this.stageR = logic.radius * S
    const R = this.stageR
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x1a0b24,
      skyBottom: 0x2b0f1e,
      fogColor: 0x1a0a16,
      fogNear: 40,
      fogFar: 110,
      fov: 40,
    })
    this.engine.canvas.dataset.testid = 'stage-star-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '298-stage-star')
    this.engine.canvas.dataset.artStyle = this.artStyle
    this.assets = new three.AssetManager(this.artStyle)
    const scene = this.engine.scene
    scene.add(this.assets.root)

    // 劇院偏暗：把引擎的日光調弱，讓聚光燈成為主角
    scene.traverse((o) => {
      if (o instanceof THREE.HemisphereLight) {
        o.intensity = 0.42
        o.color.setHex(0xffe4d0)
        o.groundColor.setHex(0x3b1424)
      }
    })
    this.engine.sun.intensity = 0.55
    this.engine.sun.color.setHex(0xffd9b0)
    this.engine.sun.position.set(8, 30, 18)
    this.engine.sun.target.position.set(0, 0, 0)

    this.camera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.78, 0.63],
      lookAtOffset: [0, 0.6, 0.4],
      fov: 40,
      minDistance: 17,
      maxDistance: 30,
      bounds: { minX: -R, maxX: R, minZ: -R, maxZ: R },
    })

    // 樂池（掉下舞台會落在這裡）
    const pitMat = new THREE.MeshStandardMaterial({ color: 0x2a0d18, roughness: 0.95 })
    const pit = new THREE.Mesh(new THREE.CircleGeometry(R + 9, 64), pitMat)
    pit.rotation.x = -Math.PI / 2
    pit.position.y = PIT_Y
    pit.receiveShadow = true
    scene.add(pit)

    // 圓形木舞台（側面深色、上緣金邊）
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xb7773f, roughness: 0.62 })
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x3d1520, roughness: 0.7 })
    this.stageMesh = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.02, -PIT_Y, 72, 1), [sideMat, floorMat, sideMat])
    this.stageMesh.position.y = PIT_Y / 2
    this.stageMesh.receiveShadow = true
    scene.add(this.stageMesh)
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(R, 0.09, 8, 96),
      new THREE.MeshStandardMaterial({ color: 0xf7c948, metalness: 0.75, roughness: 0.3, emissive: 0x6b4500, emissiveIntensity: 0.4 }),
    )
    trim.rotation.x = Math.PI / 2
    trim.position.y = 0.02
    scene.add(trim)
    // 舞台上的同心圓刻線（方便判斷離邊緣多遠）
    for (const k of [0.35, 0.7]) {
      const line = new THREE.Mesh(
        new THREE.RingGeometry(R * k - 0.03, R * k + 0.03, 96),
        new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.22 }),
      )
      line.rotation.x = -Math.PI / 2
      line.position.y = 0.012
      scene.add(line)
    }
    // 邊緣警示帶
    const edge = new THREE.Mesh(
      new THREE.RingGeometry(R * 0.9, R, 96),
      new THREE.MeshBasicMaterial({ color: 0xff5d5d, transparent: true, opacity: 0.16 }),
    )
    edge.rotation.x = -Math.PI / 2
    edge.position.y = 0.014
    scene.add(edge)

    // 腳燈：舞台前緣一排暖光
    const footN = 15
    for (let i = 0; i < footN; i++) {
      const a = Math.PI * 0.2 + (i / (footN - 1)) * Math.PI * 0.6
      const m = new THREE.MeshStandardMaterial({ color: 0xfff1c1, emissive: 0xffc35a, emissiveIntensity: 1.2 })
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), m)
      bulb.position.set(Math.cos(a) * (R - 0.25), 0.02, Math.sin(a) * (R - 0.25))
      scene.add(bulb)
      this.footlights.push(m)
    }

    // 後方紅絲絨布幕＋上方帷幔
    const velvet = new THREE.MeshStandardMaterial({ color: 0x8e1028, roughness: 0.78, side: THREE.DoubleSide })
    const back = new THREE.Mesh(curtainGeometry(R * 2 + 14, 15, 14, 0.35), velvet)
    back.position.set(0, PIT_Y + 7.5, -R - 3.5)
    back.receiveShadow = true
    scene.add(back)
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(curtainGeometry(6, 15, 4, 0.45), velvet)
      wing.position.set(side * (R + 5.5), PIT_Y + 7.5, -R * 0.35)
      wing.rotation.y = side * -1.1
      scene.add(wing)
    }
    const valance = new THREE.Mesh(
      curtainGeometry(R * 2 + 16, 2.2, 20, 0.25),
      new THREE.MeshStandardMaterial({ color: 0xa3162f, roughness: 0.7, emissive: 0x2a0008, side: THREE.DoubleSide }),
    )
    valance.position.set(0, PIT_Y + 14, -R - 3.2)
    scene.add(valance)
    const pelmet = new THREE.Mesh(
      new THREE.TorusGeometry(R + 7.5, 0.18, 8, 64, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 0.8, roughness: 0.28 }),
    )
    pelmet.position.set(0, PIT_Y + 12.6, -R - 3.3)
    scene.add(pelmet)

    // 聚光燈：上方打下來的光束＋地面光圈
    this.spot = new THREE.SpotLight(0xfff3d6, 260, 40, 0.2, 0.45, 1.4)
    this.spot.position.set(0, 16, 4)
    this.spot.castShadow = true
    scene.add(this.spot)
    scene.add(this.spot.target)
    this.spotConeMat = new THREE.MeshBasicMaterial({
      color: 0xfff1c8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const coneH = 16
    const cone = new THREE.CylinderGeometry(0.25, SPOT_R * S * 1.25, coneH, 40, 1, true)
    cone.translate(0, coneH / 2, 0)
    this.spotCone = new THREE.Mesh(cone, this.spotConeMat)
    scene.add(this.spotCone)
    this.spotDiscMat = new THREE.MeshBasicMaterial({
      map: radialTexture('rgba(255,247,214,0.95)', 'rgba(255,214,120,0)'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.spotDisc = new THREE.Mesh(new THREE.CircleGeometry(SPOT_R * S * 1.35, 48), this.spotDiscMat)
    this.spotDisc.rotation.x = -Math.PI / 2
    this.spotDisc.position.y = 0.02
    scene.add(this.spotDisc)
    this.freeRing = new THREE.Mesh(
      new THREE.RingGeometry(SPOT_R * S * 1.05, SPOT_R * S * 1.25, 48),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85, depthWrite: false }),
    )
    this.freeRing.rotation.x = -Math.PI / 2
    this.freeRing.position.y = 0.03
    scene.add(this.freeRing)

    // 角色＋腳下顏色圈＋面向箭頭（玩家看箭頭抓「按下去會往哪走」）
    const arrowGeo = arrowShape()
    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(CHAR_SCALE)
      ch.setLabelVisible(true)
      ch.setAnimation('idle', 1)
      scene.add(ch.root)
      this.chars.set(p.id, ch)
      const color = new THREE.Color(p.hex)
      const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false })
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 40), ringMat)
      ring.rotation.x = -Math.PI / 2
      scene.add(ring)
      const arrow = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }))
      scene.add(arrow)
      const aura = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.09, 8, 40),
        new THREE.MeshBasicMaterial({ color: 0xff2d55, transparent: true, opacity: 0.85, depthWrite: false }),
      )
      aura.rotation.x = Math.PI / 2
      aura.visible = false
      scene.add(aura)
      const label = (ch.root.children.find((c) => c instanceof THREE.Sprite) as THREE.Sprite | undefined) ?? null
      this.views.set(p.id, {
        ch,
        label,
        labelBase: label ? label.scale.clone() : new THREE.Vector3(1, 1, 1),
        ring,
        ringMat,
        arrow,
        aura,
        scale: 1,
        fall: null,
        wasOnStage: true,
      })
    })

    this.particles = new three.ParticleSystem(ctx.random)
    scene.add(this.particles.group)
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
    scene.add(this.podium.group)

    if (this.artStyle === 'detailed') this.loadDetailed(floorMat, sideMat, velvet)
    else this.engine.canvas.dataset.detailedScene = 'classic'
  }

  private loadDetailed(floorMat: THREE.MeshStandardMaterial, sideMat: THREE.MeshStandardMaterial, velvet: THREE.MeshStandardMaterial) {
    const R = this.stageR
    this.engine.canvas.dataset.detailedScene = 'loading'
    const crowdIds = ['crowd.knight.01', 'crowd.mage.01', 'crowd.barbarian.01', 'crowd.rogue.01']
    const crowd = crowdIds.map((id, k) => {
      const seats: { x: number; y: number; z: number; height: number; rotationY: number }[] = []
      // 舞台兩側的包廂觀眾，面向舞台中央
      for (let row = 0; row < 2; row++) {
        for (let s = 0; s < 3; s++) {
          const side = (k + s) % 2 === 0 ? -1 : 1
          const x = side * (R + 3.2 + row * 1.6)
          const z = -R * 0.2 + (s + k * 0.25) * 2.4
          seats.push({ x, y: PIT_Y + 0.4 + row * 0.9, z, height: 1.9, rotationY: Math.atan2(-x, -z) })
        }
      }
      return this.assets.placeModel(id, seats)
    })
    const done = (p: Promise<unknown>) => p.catch(() => undefined)
    void Promise.all([
      this.assets.loadPbrMaterial('material.planks.01', { repeat: [6, 6], roughness: 0.6, color: 0xe9b98a }).then((m) => {
        if (!this.disposed) (this.stageMesh.material as THREE.Material[])[1] = m
      }),
      this.assets.loadPbrMaterial('material.marble.01', { repeat: [8, 1], roughness: 0.35, color: 0x6b2236 }).then((m) => {
        if (!this.disposed) {
          const mats = this.stageMesh.material as THREE.Material[]
          mats[0] = m
          mats[2] = m
        }
      }),
      this.assets.placeModel('scenery.dungeon.pillar.01', [
        { x: -R - 2.2, y: PIT_Y, z: -R - 1.8, height: 13 },
        { x: R + 2.2, y: PIT_Y, z: -R - 1.8, height: 13 },
        { x: -R - 6.2, y: PIT_Y, z: -R * 0.2, height: 12 },
        { x: R + 6.2, y: PIT_Y, z: -R * 0.2, height: 12 },
      ]),
      this.assets.placeModel('scenery.dungeon.banner.01', [
        { x: -R - 2.2, y: PIT_Y + 6, z: -R - 1.2, height: 5 },
        { x: R + 2.2, y: PIT_Y + 6, z: -R - 1.2, height: 5 },
      ]),
      ...crowd,
      this.assets.applyHdri(this.engine.scene, 'hdri.studio.01', { asBackground: false }),
    ].map(done))
      .then(() => {
        if (this.disposed) return
        floorMat.dispose()
        sideMat.dispose()
        velvet.needsUpdate = true
        this.engine.canvas.dataset.detailedScene = this.assets.hasLoadedDetailedAssets() ? 'loaded' : 'partial'
      })
  }

  /** 邏輯座標投影到 HUD 畫布 */
  project(lx: number, ly: number, yWorld = 0): { x: number; y: number; ok: boolean } {
    this.tmp.set(wx(lx), yWorld, wz(ly)).project(this.engine.camera)
    return { x: (this.tmp.x * 0.5 + 0.5) * 1920, y: (-this.tmp.y * 0.5 + 0.5) * 1080, ok: this.tmp.z < 1 }
  }

  shake(now: number, sec: number) {
    this.shakeUntil = Math.max(this.shakeUntil, now + sec)
  }

  /** 掉下舞台：沿撞擊方向飛出、旋轉、落入樂池 */
  startFall(p: StarPlayer) {
    const v = this.views.get(p.id)
    if (!v) return
    const d = Math.hypot(p.fallX - CX, p.fallY - CY) || 1
    const sp = Math.max(260, Math.hypot(p.fallVx, p.fallVy))
    v.fall = {
      x: wx(p.fallX),
      y: STAGE_TOP,
      z: wz(p.fallY),
      vx: ((p.fallX - CX) / d) * sp * S,
      vy: 5.5,
      vz: ((p.fallY - CY) / d) * sp * S,
      spin: 0,
      age: 0,
    }
    this.particles.spawnDust(v.fall.x, 0, v.fall.z, 6)
  }

  update(dt: number, now: number, logic: StageStarLogic, live: boolean) {
    const targets: three.CameraTarget[] = [{ id: 'stage', x: 0, y: 0.5, z: 0, radius: this.stageR * 0.55 }]
    const holder = logic.holder ? logic.getPlayer(logic.holder) : undefined

    for (const p of logic.players) {
      const v = this.views.get(p.id)
      if (!v) continue
      const targetScale = logic.isBoss(p.id) ? BOSS_SCALE : 1
      v.scale += (targetScale - v.scale) * Math.min(1, dt * 6)
      if (p.onStage) {
        if (!v.wasOnStage) {
          v.fall = null
          this.particles.spawnSparks(wx(p.body.x), 0.6, wz(p.body.y), new THREE.Color(this.ctx.player(p.id)?.hex ?? '#ffffff').getHex(), 14)
        }
        const x = wx(p.body.x)
        const z = wz(p.body.y)
        const f = Math.atan2(Math.cos(p.facing), Math.sin(p.facing))
        v.ch.root.visible = true
        v.ch.root.rotation.set(0, 0, 0)
        v.ch.root.position.set(x, STAGE_TOP, z)
        v.ch.root.scale.setScalar(CHAR_SCALE * v.scale)
        v.label?.scale.copy(v.labelBase).divideScalar(v.scale)
        v.ch.setFacing(f)
        const guard = p.guardLeft > 0
        if (!live) v.ch.setAnimation(logic.holder === p.id ? 'cheer' : 'idle', 1)
        else if (logic.holder === p.id && !p.holding) v.ch.setAnimation('cheer', 1)
        else if (p.holding) v.ch.setAnimation('run', 1.1)
        else v.ch.setAnimation('idle', 1)
        v.ch.root.visible = !guard || Math.floor(now * 12) % 2 === 0
        v.ring.visible = v.arrow.visible = true
        v.ring.position.set(x, 0.025, z)
        v.ring.scale.setScalar(v.scale)
        v.arrow.position.set(x, 0.04, z)
        v.arrow.rotation.y = f
        v.arrow.scale.setScalar(v.scale * (p.holding ? 1.25 : 1))
        v.ringMat.opacity = p.holding ? 1 : 0.75
        v.aura.visible = logic.isBoss(p.id)
        if (v.aura.visible) {
          v.aura.position.set(x, 0.08 + Math.sin(now * 6) * 0.05, z)
          v.aura.scale.setScalar(v.scale * (1 + 0.08 * Math.sin(now * 8)))
        }
        targets.push({ id: p.id, x, y: 1, z, radius: 1.2 * v.scale })
      } else {
        v.ring.visible = v.arrow.visible = v.aura.visible = false
        const k = v.fall
        if (k) {
          k.age += dt
          k.vy -= 22 * dt
          k.x += k.vx * dt
          k.y += k.vy * dt
          k.z += k.vz * dt
          k.spin += 10 * dt
          if (k.y <= PIT_Y) {
            k.y = PIT_Y
            k.vx = k.vz = 0
          }
          v.ch.root.position.set(k.x, k.y, k.z)
          v.ch.root.rotation.set(0, k.spin, 0)
          v.ch.setAnimation(k.y <= PIT_Y ? 'knockdown' : 'fall', 1.2)
          v.ch.root.visible = k.age < 1.4
        } else {
          v.ch.root.visible = false
        }
      }
      v.wasOnStage = p.onStage
      v.ch.update(dt)
    }

    // 聚光燈：有人持有就跟著他；沒人持有就停在地上閃爍等人搶
    const sx = holder?.onStage ? wx(holder.body.x) : wx(logic.spotX)
    const sz = holder?.onStage ? wz(holder.body.y) : wz(logic.spotY)
    if (this.spotPos.lengthSq() === 0) this.spotPos.set(sx, 0, sz)
    this.spotPos.lerp(this.tmp.set(sx, 0, sz), Math.min(1, dt * 14))
    const sScale = holder ? (logic.isBoss(holder.id) ? 1.7 : 1) : 1
    this.spot.position.set(this.spotPos.x * 0.6, 16, this.spotPos.z * 0.6 + 4)
    this.spot.target.position.copy(this.spotPos)
    this.spot.angle = 0.16 * sScale
    this.spotCone.position.copy(this.spotPos)
    this.spotCone.scale.set(sScale, 1, sScale)
    this.spotDisc.position.set(this.spotPos.x, 0.02, this.spotPos.z)
    this.spotDisc.scale.setScalar(sScale)
    const free = !holder
    this.freeRing.visible = free && live
    this.freeRing.position.set(this.spotPos.x, 0.03, this.spotPos.z)
    this.freeRing.rotation.z = now * 2
    this.freeRing.scale.setScalar(1 + 0.12 * Math.sin(now * 7))
    this.spotConeMat.opacity = free ? 0.1 + 0.06 * Math.sin(now * 7) : 0.18
    this.spotDiscMat.opacity = free ? 0.75 : 1
    if (free) targets.push({ id: 'spot', x: this.spotPos.x, y: 0.5, z: this.spotPos.z, radius: 1.5 })
    this.footlights.forEach((m, i) => (m.emissiveIntensity = 1 + 0.35 * Math.sin(now * 3 + i)))

    this.particles.update(dt)
    this.camera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    if (now < this.shakeUntil) {
      const s = (this.shakeUntil - now) * 0.9
      this.engine.camera.position.x += (this.ctx.random() - 0.5) * s
      this.engine.camera.position.y += (this.ctx.random() - 0.5) * s
    }
  }

  /** 頒獎台：隱藏舞台上的輔助標記，交給 PodiumRig 擺位與運鏡 */
  enterPodium(ranks: three.RankItem[]) {
    this.views.forEach((v) => {
      v.ring.visible = v.arrow.visible = v.aura.visible = false
      v.fall = null
      v.scale = 1
      v.ch.root.visible = true
      v.ch.root.rotation.set(0, 0, 0)
      v.ch.root.scale.setScalar(1)
      v.label?.scale.copy(v.labelBase)
    })
    this.freeRing.visible = false
    this.podium.placeCharacters(ranks, this.chars, this.particles)
    const o = this.podium.group.position
    this.engine.sun.intensity = 1.3
    this.engine.sun.position.set(o.x + 16, 30, o.z + 18)
    this.engine.sun.target.position.copy(o)
  }

  updatePodium(dt: number, elapsed: number) {
    this.podium.updateCamera(this.engine.camera, dt, elapsed, this.particles)
    this.chars.forEach((ch) => ch.update(dt))
    this.particles.update(dt)
  }

  render() {
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    this.particles.dispose()
    this.assets.dispose()
    this.engine.dispose()
  }
}
