import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { BASE_ANGLES, BASE_HALF, CARRY_MAX, CX, CY, DISC_R, ITEM_R, type TurntableLogic, type ItemKind } from './logic'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.55, flatShading: true }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z)
}

const S = 0.02
const R = DISC_R * S
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S

function starGeometry() {
  const s = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 ? 0.22 : 0.5
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  s.closePath()
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.22,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.04,
    bevelSegments: 1,
    steps: 1,
  })
}

interface Treasure {
  root: THREE.Group
  star: THREE.Mesh
  gem: THREE.Mesh
}
interface PlayerView {
  ch: three.PartyCharacter
  shield: THREE.Mesh
  ring: THREE.Mesh
  carry: Treasure[]
}

function treasure(): Treasure {
  const root = new THREE.Group()
  const star = mesh(starGeometry(), 0xffd13b)
  const gem = mesh(new THREE.OctahedronGeometry(0.48, 0), 0x38d6ff)
  root.add(star, gem)
  return { root, star, gem }
}
function showTreasure(t: Treasure, kind: ItemKind) {
  t.star.visible = kind === 'star'
  t.gem.visible = kind === 'gem'
}

/** 斜 3D 透視 + 動態多人縮放轉盤競技場；盤面旋轉與座標完全取自 logic。 */
export class TurntableScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private disc = new THREE.Group()
  private arrows: THREE.Group[] = []
  private items: Treasure[] = []
  private players = new Map<string, PlayerView>()
  private disposed = false

  constructor(ctx: GameContext, logic: TurntableLogic) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xffe5b4,
      fogColor: 0xfde6c4,
      fogNear: 58,
      fogFar: 155,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'turntable-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '090-turntable')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const scene = this.engine.scene
    scene.add(this.assets.root)

    this.groupCamera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.72, 0.69],
      lookAtOffset: [0, 0.5, 0],
      fov: 42,
      minDistance: 22,
      maxDistance: 38,
      bounds: { minX: -12, maxX: 12, minZ: -9, maxZ: 9 },
    })

    const outerGround = box(120, 0.6, 95, 0x5c9446, 0, -0.95)
    scene.add(outerGround)

    // 廣場圓形石台底座
    const plaza = mesh(new THREE.CylinderGeometry(R + 4.8, R + 5.4, 0.5, 64), 0xd8a373, wx(CX), -0.45, wz(CY))
    scene.add(plaza)

    this.disc.position.set(wx(CX), 0, wz(CY))
    const discBase = mesh(new THREE.CylinderGeometry(R, R, 0.6, 64), 0xbb6b22, 0, -0.35)
    this.disc.add(discBase)
    const evenSlices: THREE.Mesh[] = []
    const oddSlices: THREE.Mesh[] = []
    for (let k = 0; k < 12; k++) {
      const slice = mesh(
        new THREE.CylinderGeometry(R, R, 0.14, 12, 1, false, Math.PI / 2 - ((k + 1) * Math.PI) / 6, Math.PI / 6),
        k % 2 ? 0xffefb9 : 0xf5c967,
        0,
        0,
      )
      this.disc.add(slice)
      if (k % 2) oddSlices.push(slice)
      else evenSlices.push(slice)
    }
    for (const rr of [R * 0.35, R * 0.7, R]) {
      const ring = mesh(new THREE.TorusGeometry(rr, rr === R ? 0.12 : 0.05, 8, 80), 0xbf7b2f, 0, 0.1)
      ring.rotation.x = Math.PI / 2
      this.disc.add(ring)
    }
    this.disc.add(mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.28, 18), 0xba7328, 0, 0.14))
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      const g = new THREE.Group()
      g.position.set(Math.cos(a) * (R - 0.5), 0.19, Math.sin(a) * (R - 0.5))
      const tip = mesh(new THREE.ConeGeometry(0.18, 0.48, 6), 0xc27b2d, 0.13, 0)
      tip.rotation.z = -Math.PI / 2
      g.add(tip)
      this.disc.add(g)
      this.arrows.push(g)
    }
    scene.add(this.disc)

    // 兩側立體基地月台與基地小屋
    logic.teams.forEach((t, i) => {
      const a = BASE_ANGLES[i]
      const base = mesh(new THREE.RingGeometry(R - 0.12, R + 1.6, 32, 1, a - BASE_HALF, BASE_HALF * 2), t.color, wx(CX), 0.14, wz(CY))
      base.rotation.x = Math.PI / 2
      ;(base.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
      scene.add(base)
      const bx = wx(CX) + Math.cos(a) * (R + 2.7)
      const bz = wz(CY) + Math.sin(a) * (R + 2.7)
      scene.add(box(2.1, 1.5, 1.9, t.color, bx, 0.75, bz))
      const roof = mesh(new THREE.ConeGeometry(1.75, 1.05, 4), 0xf8e0b1, bx, 2.0, bz)
      roof.rotation.y = Math.PI / 4
      scene.add(roof)
      scene.add(box(0.55, 0.8, 0.12, 0x4b2c15, bx - Math.cos(a) * 1.05, 0.4, bz))
    })

    for (let i = 0; i < logic.itemTarget(); i++) {
      const t = treasure()
      scene.add(t.root)
      this.items.push(t)
    }

    // 人物全面放大並開啟 3D 頭頂名牌
    ctx.players.forEach((p, i) => {
      const r = logic.runners.get(p.id)
      if (!r) return
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(1.38)
      ch.setLabelVisible(true)
      scene.add(ch.root)
      const ring = mesh(new THREE.TorusGeometry(r.body.r * S + 0.16, 0.09, 8, 28), logic.teams[r.team].color)
      ring.rotation.x = Math.PI / 2
      scene.add(ring)
      const shield = mesh(new THREE.TorusGeometry(r.body.r * S + 0.34, 0.06, 6, 28), 0xffffff)
      shield.rotation.x = Math.PI / 2
      scene.add(shield)
      const carry: Treasure[] = []
      for (let k = 0; k < CARRY_MAX; k++) {
        const t = treasure()
        t.root.scale.setScalar(0.56)
        scene.add(t.root)
        carry.push(t)
      }
      this.players.set(p.id, { ch, ring, shield, carry })
    })

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [20, 16], roughness: 0.92 }).then((m) => {
          if (!this.disposed) outerGround.material = m
        }),
        this.assets.loadPbrMaterial('material.stone.tiles.01', { repeat: [8, 8], roughness: 0.85, color: 0xe6c8a2 }).then((m) => {
          if (!this.disposed) plaza.material = m
        }),
        this.assets.loadPbrMaterial('material.wood.planks.01', { repeat: [2, 2], roughness: 0.72, color: 0xfff0c2 }).then((m) => {
          if (!this.disposed) oddSlices.forEach((s) => (s.material = m))
        }),
        this.assets.loadPbrMaterial('material.wood.planks.01', { repeat: [2, 2], roughness: 0.78, color: 0xefc06b }).then((m) => {
          if (!this.disposed) evenSlices.forEach((s) => (s.material = m))
        }),
        this.assets.placeModel('dungeon.pillar.01', [
          { x: -13.5, y: -0.2, z: -10.5, height: 4.5, rotationY: 0 },
          { x: 13.5, y: -0.2, z: -10.5, height: 4.5, rotationY: 0 },
          { x: -15.5, y: -0.2, z: 6.5, height: 4.2, rotationY: 0 },
          { x: 15.5, y: -0.2, z: 6.5, height: 4.2, rotationY: 0 },
        ]),
        this.assets.placeModel('dungeon.banner.red.01', [
          { x: -13.5, y: 1.6, z: -9.8, height: 2.2, rotationY: 0 },
          { x: 13.5, y: 1.6, z: -9.8, height: 2.2, rotationY: 0 },
        ]),
        this.assets.placeModel('nature.tree.oak.01', [
          { x: -21, y: -0.5, z: -14, height: 9.2, rotationY: 0.5 },
          { x: -9, y: -0.5, z: -16, height: 8.8, rotationY: 1.8 },
          { x: 0, y: -0.5, z: -17, height: 9.6, rotationY: 2.4 },
          { x: 9, y: -0.5, z: -16, height: 8.6, rotationY: 0.9 },
          { x: 21, y: -0.5, z: -14, height: 9.4, rotationY: 2.1 },
          { x: -24, y: -0.5, z: 2, height: 8.8, rotationY: 1.2 },
          { x: 24, y: -0.5, z: 2, height: 8.8, rotationY: -0.8 },
        ]),
        this.assets.placeModel('nature.rock.volcanic_face.01', [
          { x: -28, y: -3.5, z: -28, height: 15, rotationY: 0.35 },
          { x: 28, y: -3.5, z: -28, height: 15, rotationY: -0.35 },
        ]),
        this.assets.applyHdri(scene, 'hdri.day.01', { asBackground: true, backgroundBlurriness: 0.04 }).then(() => {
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

  update(dt: number, now: number, logic: TurntableLogic) {
    this.disc.rotation.y = -logic.angle
    this.arrows.forEach((g, i) => {
      g.rotation.y = -((i * Math.PI) / 4 + (logic.omega >= 0 ? Math.PI / 2 : -Math.PI / 2))
    })
    while (this.items.length < logic.items.length) {
      const t = treasure()
      this.engine.scene.add(t.root)
      this.items.push(t)
    }
    this.items.forEach((t, i) => {
      const it = logic.items[i]
      t.root.visible = !!it
      if (!it) return
      showTreasure(t, it.kind)
      t.root.position.set(wx(it.x), 0.52 + Math.sin(now * 4 + i) * 0.1, wz(it.y))
      t.root.rotation.set(0, now * 2.2 + i, 0)
      t.root.scale.setScalar((Math.max(0.4, Math.min(1, (now - it.spawnedAt) * 2.4 + 0.4)) * ITEM_R) / 20)
      if (it.lockOwner && now < it.lockUntil) t.root.visible = Math.floor(now * 12) % 2 === 0
    })

    const targets: three.CameraTarget[] = [{ id: 'disc-center', x: wx(CX), y: 0.4, z: wz(CY), radius: 6.5 }]
    this.players.forEach((v, id) => {
      const r = logic.runners.get(id)
      if (!r) return
      const x = wx(r.body.x)
      const z = wz(r.body.y)
      const speed = Math.hypot(r.body.vx, r.body.vy)
      v.ch.root.position.set(x, 0.1, z)
      if (speed > 5) v.ch.setFacing(Math.atan2(r.body.vx, r.body.vy))
      v.ch.setAnimation(speed > 30 ? 'run' : 'idle', Math.max(0.8, speed / 180))
      v.ch.update(dt)
      v.ring.position.set(x, 0.14, z)
      v.shield.position.set(x, 0.24, z)
      v.shield.visible = now < r.shieldUntil && Math.floor(now * 12) % 2 === 0
      v.carry.forEach((t, k) => {
        const item = r.carry[k]
        t.root.visible = !!item
        if (!item) return
        showTreasure(t, item.kind)
        t.root.position.set(x + (k - (r.carry.length - 1) / 2) * 0.55, 2.75, z)
        t.root.rotation.set(0, now * 2.4, 0)
      })
      targets.push({ id, x, y: 1.0, z, radius: 2.2 })
    })

    this.groupCamera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    this.assets.dispose()
    this.engine.dispose()
  }
}
