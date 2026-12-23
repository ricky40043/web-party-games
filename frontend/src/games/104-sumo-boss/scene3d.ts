import { Oni } from './oni'
import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { createSurfaceTexture } from '@/sdk/three/procedural-textures'
import { CY, RING_R, BOSS_R, type SumoBossLogic } from './logic'

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S

function mat(color: THREE.ColorRepresentation, roughness = 0.5, metalness = 0.12, emissive = 0, emissiveIntensity = 0) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness })
  if (emissive) {
    m.emissive.set(emissive)
    m.emissiveIntensity = emissiveIntensity
  }
  return m
}

function addM(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m)
  o.position.set(x, y, z)
  o.castShadow = true
  o.receiveShadow = true
  parent.add(o)
  return o
}

/** 斜 3D 透視 + 動態多人縮放雷神橫綱土俵道場。 */
export class SumoScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private boss = new THREE.Group()
  private oni?: Oni
  private thunderRing = new THREE.Group()
  private leftArm = new THREE.Group()
  private rightArm = new THREE.Group()
  private windupArrow = new THREE.Group()
  private arrowShaft: THREE.Mesh
  private arrowHead: THREE.Mesh
  private chars = new Map<string, three.PartyCharacter>()
  private edge: THREE.Mesh
  private disposed = false

  constructor(ctx: GameContext) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x3b1d5a,
      skyBottom: 0xd97706,
      fogColor: 0x5c2d4a,
      fogNear: 55,
      fogFar: 155,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'sumo-boss-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '104-sumo-boss')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const s = this.engine.scene
    s.add(this.assets.root)

    this.groupCamera = new three.GroupCameraController({
      preset: 'boss-raid',
      direction: [0, 0.66, 0.75],
      lookAtOffset: [0, 0.9, wz(CY)],
      fov: 42,
      minDistance: 15,
      maxDistance: 25,
      bounds: { minX: -12, maxX: 12, minZ: -9, maxZ: 10 },
    })

    const R = RING_R * S
    const z = wz(CY)

    // 祭典木質道場地板 + 沙土紋理土俵 + 四角朱紅金漆柱與發光燈籠
    const woodTex = createSurfaceTexture('wood', 8)
    const sandTex = createSurfaceTexture('sand', 4)
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8c5a32, map: woodTex ?? undefined, roughness: 0.72, metalness: 0.06 })
    const dohyoMat = new THREE.MeshStandardMaterial({ color: 0xecd09e, map: sandTex ?? undefined, roughness: 0.85 })
    const platformMat = mat(0x6b4423, 0.75, 0.08)

    const outerFloor = addM(s, new THREE.BoxGeometry(115, 0.6, 95), woodMat, 0, -0.55, z)
    const platform = addM(s, new THREE.BoxGeometry((RING_R + 75) * S * 2, 0.56, (RING_R + 55) * S * 2), platformMat, 0, -0.18, z)
    const dohyo = addM(s, new THREE.CylinderGeometry(R, R + 0.15, 0.28, 72), dohyoMat, 0, 0.14, z)

    this.edge = addM(s, new THREE.TorusGeometry(R, 0.14, 10, 64), mat(0xfef3c7, 0.45, 0.15), 0, 0.34, z)
    this.edge.rotation.x = Math.PI / 2

    const strawMat = mat(0xb07d44, 0.8, 0.05)
    for (let i = 0; i < 48; i++) {
      const a = (i * Math.PI * 2) / 48
      const m = addM(s, new THREE.BoxGeometry(0.36, 0.12, 0.16), strawMat, Math.cos(a) * R, 0.36, z + Math.sin(a) * R)
      m.rotation.y = -a
    }
    const whiteMat = mat(0xffffff, 0.5, 0)
    for (const x of [-0.9, 0.9]) addM(s, new THREE.BoxGeometry(0.24, 0.03, 2.6), whiteMat, x, 0.3, z)

    // 四角朱紅道場柱與發光燈籠
    const pillarMat = mat(0x991b1b, 0.38, 0.22)
    const goldMat = mat(0xfacc15, 0.22, 0.65, 0xd97706, 0.25)
    const lanternMat = mat(0xfffbeb, 0.2, 0, 0xff9f1c, 1.2)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * (R + 1.55)
        const pz = z + sz * (R + 1.15)
        addM(s, new THREE.CylinderGeometry(0.34, 0.4, 4.6, 12), pillarMat, px, 2.3, pz)
        addM(s, new THREE.CylinderGeometry(0.48, 0.48, 0.3, 12), goldMat, px, 0.25, pz)
        addM(s, new THREE.SphereGeometry(0.5, 12, 10), lanternMat, px, 4.75, pz)
      }
    }

    // 3D 貼地蓄力衝撞預告箭頭（完全貼合土俵透視）
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xff2838, transparent: true, opacity: 0.72 })
    this.arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 1), arrowMat)
    this.arrowShaft.position.set(0, 0.36, 0)
    this.arrowHead = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.0, 4), arrowMat)
    this.arrowHead.rotation.x = Math.PI / 2
    this.arrowHead.rotation.y = Math.PI / 4
    this.arrowHead.position.set(0, 0.36, 1)
    this.windupArrow.add(this.arrowShaft, this.arrowHead)
    this.windupArrow.visible = false
    s.add(this.windupArrow)

    // ── 雷神橫綱鬼面相撲大魔王 ──
    const r = BOSS_R * S
    const skinMat = mat(0xf0ad7e, 0.46, 0.06)
    const muscleMat = mat(0xe69b6a, 0.44, 0.06)
    const crimsonMat = mat(0xdc2626, 0.35, 0.25, 0x7f1d1d, 0.25)
    const darkArmorMat = mat(0x1e1b4b, 0.3, 0.45)
    const ropeMat = mat(0xf8fafc, 0.35, 0.15, 0xe2e8f0, 0.2)
    const hairMat = mat(0x111827, 0.3, 0.25)
    const eyeGlowMat = mat(0xfef08a, 0.15, 0.1, 0xfacc15, 1.5)
    const lightningMat = mat(0x38bdf8, 0.2, 0.2, 0x0ea5e9, 1.2)

    const torso = addM(this.boss, new THREE.CylinderGeometry(r * 0.92, r * 0.78, 1.85, 18), skinMat, 0, 1.55, 0)
    torso.scale.set(1.06, 1, 0.85)
    for (const d of [-1, 1]) {
      const pec = addM(this.boss, new THREE.SphereGeometry(0.66, 14, 10), muscleMat, d * 0.62, 1.98, 0.72)
      pec.scale.set(1.15, 0.78, 0.62)
      const pauldron = addM(this.boss, new THREE.SphereGeometry(0.74, 14, 10), darkArmorMat, d * 1.48, 2.25, 0)
      pauldron.scale.set(1.05, 0.68, 0.92)
      const spike = addM(this.boss, new THREE.ConeGeometry(0.18, 0.65, 6), goldMat, d * 1.92, 2.55, 0)
      spike.rotation.z = -d * 0.75
    }
    addM(this.boss, new THREE.CylinderGeometry(r * 0.86, r * 0.82, 0.68, 20), darkArmorMat, 0, 0.75, 0)
    const apron = addM(this.boss, new THREE.BoxGeometry(1.45, 0.85, 0.18), crimsonMat, 0, 0.56, r * 0.8)
    apron.rotation.x = -0.15
    addM(this.boss, new THREE.BoxGeometry(1.52, 0.12, 0.22), goldMat, 0, 0.22, r * 0.86)

    const tsuna = addM(this.boss, new THREE.TorusGeometry(r * 0.88, 0.2, 12, 32), ropeMat, 0, 1.12, 0)
    tsuna.rotation.x = Math.PI / 2
    for (let k = -2; k <= 2; k++) {
      addM(this.boss, new THREE.ConeGeometry(0.14, 0.52, 5), goldMat, k * 0.36, 0.72, r * 0.88).rotation.x = Math.PI
    }

    for (const d of [-1, 1]) {
      const leg = addM(this.boss, new THREE.CylinderGeometry(0.46, 0.38, 0.9, 12), skinMat, d * 0.88, 0.38, 0.1)
      leg.rotation.z = d * 0.2
      addM(this.boss, new THREE.CylinderGeometry(0.42, 0.42, 0.18, 12), crimsonMat, d * 0.95, 0.16, 0.15)
    }

    const buildArm = (group: THREE.Group, d: number) => {
      group.position.set(d * 1.52, 2.02, 0)
      const upper = addM(group, new THREE.CylinderGeometry(0.38, 0.34, 1.05, 12), skinMat, d * 0.32, -0.35, 0.35)
      upper.rotation.z = d * 0.55
      upper.rotation.x = 0.55
      const bracer = addM(group, new THREE.CylinderGeometry(0.38, 0.35, 0.42, 12), darkArmorMat, d * 0.62, -0.58, 0.88)
      bracer.rotation.x = Math.PI / 2.2
      addM(group, new THREE.TorusGeometry(0.38, 0.06, 8, 16), goldMat, d * 0.62, -0.58, 0.72)
      const palm = addM(group, new THREE.SphereGeometry(0.46, 12, 10), skinMat, d * 0.65, -0.62, 1.32)
      palm.scale.set(0.95, 0.95, 0.55)
      this.boss.add(group)
    }
    buildArm(this.leftArm, -1)
    buildArm(this.rightArm, 1)

    addM(this.boss, new THREE.SphereGeometry(0.86, 18, 14), skinMat, 0, 2.95, 0.12)
    addM(this.boss, new THREE.SphereGeometry(0.78, 16, 12), hairMat, 0, 3.16, -0.02)
    const bun = addM(this.boss, new THREE.CylinderGeometry(0.26, 0.4, 0.72, 12), hairMat, 0, 3.82, -0.05)
    bun.rotation.x = 0.32
    addM(this.boss, new THREE.TorusGeometry(0.32, 0.07, 8, 16), goldMat, 0, 3.6, -0.02).rotation.x = Math.PI / 2
    const headband = addM(this.boss, new THREE.TorusGeometry(0.82, 0.09, 8, 24), crimsonMat, 0, 3.24, 0.12)
    headband.rotation.x = Math.PI / 2
    for (const d of [-1, 1]) {
      const horn = addM(this.boss, new THREE.ConeGeometry(0.16, 0.95, 8), goldMat, d * 0.42, 3.72, 0.62)
      horn.rotation.z = -d * 0.48
      horn.rotation.x = 0.25
      addM(this.boss, new THREE.SphereGeometry(0.14, 10, 8), eyeGlowMat, d * 0.3, 3.0, 0.9)
      const brow = addM(this.boss, new THREE.BoxGeometry(0.38, 0.12, 0.12), hairMat, d * 0.3, 3.18, 0.92)
      brow.rotation.z = -d * 0.32
      const mark = addM(this.boss, new THREE.BoxGeometry(0.32, 0.1, 0.08), crimsonMat, d * 0.46, 2.78, 0.84)
      mark.rotation.z = d * 0.25
    }

    this.thunderRing.position.set(0, 2.85, -1.15)
    addM(this.thunderRing, new THREE.TorusGeometry(2.35, 0.09, 10, 40), lightningMat)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6
      const gx = Math.cos(a) * 2.35
      const gy = Math.sin(a) * 2.35
      const drum = addM(this.thunderRing, new THREE.CylinderGeometry(0.38, 0.38, 0.28, 14), crimsonMat, gx, gy, 0)
      drum.rotation.x = Math.PI / 2
      const face = addM(this.thunderRing, new THREE.CylinderGeometry(0.31, 0.31, 0.31, 14), goldMat, gx, gy, 0)
      face.rotation.x = Math.PI / 2
    }
    this.boss.add(this.thunderRing)
    s.add(this.boss)

    // 人物全面放大並開啟 3D 頭頂名牌
    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.setLabelVisible(true)
      ch.root.scale.setScalar(1.38)
      s.add(ch.root)
      this.chars.set(p.id, ch)
    })

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadGltf('boss.oni.regalia.01').then(({ scene }) => {
          if (this.disposed) return
          this.oni = new Oni(scene)
          this.boss.children.forEach(child => { child.visible = false })
          this.boss.add(scene)
          this.engine.canvas.dataset.bossRig = 'oni'
        }),
        this.assets.loadPbrMaterial('material.planks.01', { repeat: [16, 12], roughness: 0.74, color: 0x9c6b42 }).then((m) => {
          if (!this.disposed) outerFloor.material = m
        }),
        this.assets.loadPbrMaterial('material.wood.01', { repeat: [6, 6], roughness: 0.78, color: 0x7c4e2a }).then((m) => {
          if (!this.disposed) platform.material = m
        }),
        this.assets.loadPbrMaterial('material.sand.01', { repeat: [4, 4], roughness: 0.9, color: 0xf0d6a8 }).then((m) => {
          if (!this.disposed) dohyo.material = m
        }),
        this.assets.placeModel('scenery.dungeon.torch.01', [
          { x: -11.5, y: 0.2, z: z - 8.5, height: 3.4, rotationY: 0 },
          { x: 11.5, y: 0.2, z: z - 8.5, height: 3.4, rotationY: 0 },
          { x: -12.5, y: 0.2, z: z + 2, height: 3.2, rotationY: 0 },
          { x: 12.5, y: 0.2, z: z + 2, height: 3.2, rotationY: 0 },
        ]),
        this.assets.placeModel('scenery.dungeon.banner.01', [
          { x: -9.5, y: 1.5, z: z - 10.5, height: 3.2, rotationY: 0 },
          { x: 0, y: 1.6, z: z - 11.2, height: 3.5, rotationY: 0 },
          { x: 9.5, y: 1.5, z: z - 10.5, height: 3.2, rotationY: 0 },
        ]),
        this.assets.placeModel('nature.tree.oak.01', [
          { x: -18, y: -0.2, z: z - 12, height: 8.8, rotationY: 0.5 },
          { x: 18, y: -0.2, z: z - 12, height: 8.8, rotationY: 2.1 },
          { x: -20, y: -0.2, z: z - 2, height: 8.2, rotationY: 1.3 },
          { x: 20, y: -0.2, z: z - 2, height: 8.2, rotationY: -0.9 },
        ]),
        this.assets.applyHdri(s, 'hdri.dusk.01', { asBackground: true, backgroundBlurriness: 0.05 }).then(() => {
          if (!this.disposed) this.engine.hideSkyDome()
        }),
      ])
        .then(() => {
          if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'loaded'
        })
        .catch(() => {
          if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'partial'
        })
    } else {
      this.engine.canvas.dataset.detailedScene = 'classic'
    }
  }

  projectLogic(lx: number, ly: number, yWorld = 0.4): { x: number; y: number } {
    const v = new THREE.Vector3(wx(lx), yWorld, wz(ly)).project(this.engine.camera)
    return { x: (v.x * 0.5 + 0.5) * 1920, y: (-v.y * 0.5 + 0.5) * 1080 }
  }

  update(dt: number, now: number, L: SumoBossLogic) {
    const b = L.boss
    const bx = wx(b.x)
    const bz = wz(b.y)
    this.boss.position.set(bx, 0.28, bz)
    this.boss.rotation.y = Math.atan2(b.dirX, b.dirY)
    if (this.oni) {
      this.boss.rotation.z = 0
      this.boss.scale.setScalar(1.12)
      this.oni.update(b.state, b.t, b.dur, now)
      this.engine.canvas.dataset.bossAnimation = b.state
    } else {
      this.boss.rotation.z = b.state === 'out' ? Math.min(1.1, b.t * 2) : b.state === 'windup' ? Math.sin(now * 35) * 0.1 : 0
      this.boss.scale.set(1.12, (b.state === 'recover' ? 0.86 : 1 + Math.sin(now * 3.5) * 0.025) * 1.12, 1.12)

      this.thunderRing.rotation.z = now * (b.state === 'windup' ? 3.5 : 0.9)
      const armThrust = b.state === 'charge' ? 0.45 : b.state === 'windup' ? -0.3 : Math.sin(now * 3.2) * 0.12
      this.leftArm.position.z = armThrust
      this.rightArm.position.z = armThrust
    }

    this.windupArrow.visible = b.state === 'windup'
    if (b.state === 'windup') {
      const p = Math.min(1, b.t / Math.max(0.01, b.dur))
      const len = (180 + 260 * p) * S
      const startOff = BOSS_R * 0.65 * S
      this.windupArrow.position.set(bx, 0, bz)
      this.windupArrow.rotation.y = Math.atan2(b.dirX, b.dirY)
      this.arrowShaft.scale.z = Math.max(0.5, len - startOff)
      this.arrowShaft.position.z = startOff + (len - startOff) / 2
      this.arrowHead.position.z = len + 0.85
    }

    ;(this.edge.material as THREE.MeshStandardMaterial).color.set(L.danger() > 0.75 ? 0xff4d6d : 0xfef3c7)

    const targets: three.CameraTarget[] = [{ id: 'boss', x: bx, y: 1.8, z: bz, radius: 3.2 }]
    this.chars.forEach((ch, id) => {
      const w = L.wrestlers.get(id)!
      ch.root.visible = !w.out && (w.invuln <= 0 || Math.floor(now * 12) % 2 !== 0)
      const px = wx(w.x)
      const pz = wz(w.y)
      ch.root.position.set(px, 0.28, pz)
      if (Math.hypot(w.vx, w.vy) > 5) ch.setFacing(Math.atan2(w.vx, w.vy))
      const nearBoss = Math.hypot(w.x - b.x, w.y - b.y) < BOSS_R + 55
      ch.setAnimation(
        w.daze > 0 ? 'hit' : nearBoss && Math.hypot(w.vx, w.vy) > 10 ? 'attack' : Math.hypot(w.vx, w.vy) > 30 ? 'run' : 'idle',
        nearBoss ? 1.35 : 1,
      )
      ch.update(dt)
      if (!w.out) targets.push({ id, x: px, y: 1.0, z: pz, radius: 2.2 })
    })

    this.groupCamera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    this.oni?.root.removeFromParent()
    this.assets.dispose()
    this.engine.dispose()
  }
}
