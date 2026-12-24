import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { ARENA, BALL_LIFE, type SnowBrawlLogic } from './logic'

function mesh(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.58, flatShading: true }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z)
}
function sphere(r: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.SphereGeometry(r, 14, 10), color, x, y, z)
}

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S

interface FighterView {
  ch: three.PartyCharacter
  king: THREE.Group
  ice: THREE.Mesh
  ring: THREE.Mesh
  arrow: THREE.Mesh
}

function snowman() {
  const g = new THREE.Group()
  g.add(sphere(1.05, 0xf3f9ff, 0, 0.95), sphere(0.75, 0xf9fcff, 0, 2.15))
  g.add(box(1.0, 0.2, 0.9, 0x283747, 0, 2.82), box(0.68, 0.52, 0.62, 0x283747, 0, 3.12))
  const nose = mesh(new THREE.ConeGeometry(0.16, 0.62, 8), 0xff8a28, 0, 2.14, 0.72)
  nose.rotation.x = Math.PI / 2
  g.add(nose)
  for (const x of [-0.25, 0.25]) g.add(sphere(0.085, 0x233343, x, 2.32, 0.64))
  for (const y of [0.85, 1.25]) g.add(sphere(0.11, 0x324456, 0, y, 0.98))
  for (const d of [-1, 1]) {
    const arm = box(1.0, 0.1, 0.1, 0x9b7045, d * 1.1, 1.45)
    arm.rotation.z = d * 0.35
    g.add(arm)
  }
  return g
}

export class SnowScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private fighters = new Map<string, FighterView>()
  private balls: THREE.Mesh[] = []
  private disposed = false

  constructor(ctx: GameContext) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x7dd3fc,
      skyBottom: 0xe0f2fe,
      fogColor: 0xe0f2fe,
      fogNear: 55,
      fogFar: 145,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'snow-brawl-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '099-snow-brawl')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const s = this.engine.scene
    s.add(this.assets.root)

    this.groupCamera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.72, 0.69],
      lookAtOffset: [0, 0.6, 0],
      fov: 42,
      minDistance: 18,
      maxDistance: 36,
      bounds: { minX: -12, maxX: 12, minZ: -8, maxZ: 8 },
    })

    const w = ARENA.right - ARENA.left
    const h = ARENA.bottom - ARENA.top
    const cx = wx((ARENA.left + ARENA.right) / 2)
    const cz = wz((ARENA.top + ARENA.bottom) / 2)

    const outerFloor = box(115, 0.4, 95, 0xc8e0f0, 0, -0.45)
    const border = box(w * S + 0.6, 0.45, h * S + 0.6, 0x7aa9d6, cx, -0.1, cz)
    const innerSnow = box(w * S, 0.14, h * S, 0xf4faff, cx, 0.05, cz)
    s.add(outerFloor, border, innerSnow)

    // 四周低矮雪牆圍邊
    s.add(box(w * S + 0.6, 0.52, 0.36, 0xdbeafe, cx, 0.28, wz(ARENA.top) - 0.2))
    s.add(box(w * S + 0.6, 0.52, 0.36, 0xdbeafe, cx, 0.28, wz(ARENA.bottom) + 0.2))
    s.add(box(0.36, 0.52, h * S + 0.6, 0xdbeafe, wx(ARENA.left) - 0.2, 0.28, cz))
    s.add(box(0.36, 0.52, h * S + 0.6, 0xdbeafe, wx(ARENA.right) + 0.2, 0.28, cz))

    const classicTrees = new THREE.Group()
    for (const [x, y] of [
      [110, 170],
      [1810, 170],
      [110, 1000],
      [1810, 1000],
    ]) {
      const g = new THREE.Group()
      g.position.set(wx(x), 0.12, wz(y))
      g.add(box(0.17, 0.5, 0.17, 0x8b6846, 0, 0.25))
      for (let j = 0; j < 3; j++) g.add(mesh(new THREE.ConeGeometry(0.72 - j * 0.16, 0.9, 8), j % 2 ? 0x78b4a3 : 0x3c8d79, 0, 0.65 + j * 0.46))
      g.add(mesh(new THREE.ConeGeometry(0.38, 0.42, 8), 0xf4faff, 0, 1.92))
      classicTrees.add(g)
    }
    s.add(classicTrees)

    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.setLabelVisible(true)
      ch.root.scale.setScalar(1.38)
      s.add(ch.root)
      const king = snowman()
      s.add(king)
      const ice = box(1.5, 1.4, 1.5, 0x9ddbf3)
      s.add(ice)
      const ring = mesh(new THREE.TorusGeometry(1, 0.08, 8, 28), p.hex)
      ring.rotation.x = Math.PI / 2
      s.add(ring)
      const arrow = mesh(new THREE.ConeGeometry(0.24, 0.6, 6), p.hex)
      arrow.rotation.x = Math.PI / 2
      s.add(arrow)
      this.fighters.set(p.id, { ch, king, ice, ring, arrow })
    })

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      const frost = { tint: 0xe6f4ff, emissive: 0x7aa6cc, emissiveIntensity: 0.45 }
      void Promise.all([
        this.assets.loadPbrMaterial('material.snow.01', { repeat: [18, 14], roughness: 0.88 }).then((m) => {
          if (!this.disposed) outerFloor.material = m
        }),
        this.assets.loadPbrMaterial('material.snow.01', { repeat: [8, 5], roughness: 0.82, color: 0xf8fcff }).then((m) => {
          if (!this.disposed) innerSnow.material = m
        }),
        this.assets.placeModel('nature.tree.oak.01', [
          { x: -20, y: -0.2, z: -13, height: 8.6, rotationY: 0.4, ...frost },
          { x: -8, y: -0.2, z: -14.5, height: 8.2, rotationY: 1.7, ...frost },
          { x: 8, y: -0.2, z: -14.5, height: 8.4, rotationY: 2.5, ...frost },
          { x: 20, y: -0.2, z: -13, height: 8.8, rotationY: 0.9, ...frost },
          { x: -22, y: -0.2, z: 2, height: 8.0, rotationY: 1.2, ...frost },
          { x: 22, y: -0.2, z: 2, height: 8.0, rotationY: -0.8, ...frost },
        ]).then(() => {
          if (!this.disposed) classicTrees.visible = false
        }),
        this.assets.placeModel('nature.rock.volcanic_face.01', [
          { x: -26, y: -3.5, z: -26, height: 15, rotationY: 0.4, ...frost },
          { x: 0, y: -3.5, z: -29, height: 17, rotationY: 0.05, ...frost },
          { x: 26, y: -3.5, z: -26, height: 15, rotationY: -0.4, ...frost },
        ]),
        this.assets.placeModel('animal.polar_bear.01', [
          { x: -16, y: -0.1, z: -13.5, height: 2.8, rotationY: 0.5 },
          { x: 16, y: -0.1, z: -13.5, height: 2.8, rotationY: -0.5 },
        ]),
        this.assets.applyHdri(s, 'hdri.snow.01', { asBackground: true, backgroundBlurriness: 0.04 }).then(() => {
          if (!this.disposed) this.engine.hideSkyDome()
        }),
      ]).then(() => {
        if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'loaded'
      }).catch(() => {
        if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'partial'
      })
    } else {
      this.engine.canvas.dataset.detailedScene = 'classic'
    }
  }

  projectLogic(lx: number, ly: number, yWorld = 0.5): { x: number; y: number } {
    const v = new THREE.Vector3(wx(lx), yWorld, wz(ly)).project(this.engine.camera)
    return { x: (v.x * 0.5 + 0.5) * 1920, y: (-v.y * 0.5 + 0.5) * 1080 }
  }

  update(dt: number, now: number, logic: SnowBrawlLogic) {
    const targets: three.CameraTarget[] = []
    this.fighters.forEach((v, id) => {
      const f = logic.fighter(id)
      v.ch.root.visible = !!f && f.alive && !f.king
      v.king.visible = !!f && f.alive && f.king
      v.ice.visible = !!f && !f.alive
      v.ring.visible = !!f && f.alive
      v.arrow.visible = !!f && f.alive
      if (!f) return
      const x = wx(f.x)
      const z = wz(f.y)
      const face = Math.atan2(f.faceX, f.faceY)
      const speed = Math.hypot(f.vx, f.vy)
      v.ch.root.position.set(x, 0.14, z)
      v.ch.setFacing(face)
      v.ch.setAnimation(now - f.hitAt < 0.25 ? 'hit' : logic.balls.some((b) => b.owner === id && now - b.born < 0.45) ? 'attack' : speed > 30 ? 'run' : 'idle')
      v.ch.update(dt)
      v.king.position.set(x, 0.14, z)
      v.king.rotation.y = face
      v.king.scale.setScalar(now - f.hitAt < 0.15 ? 0.92 : 1.05)
      v.ice.position.set(x, 0.78, z)
      v.ice.scale.setScalar(f.king ? 1.7 : 1)
      v.ring.position.set(x, 0.15, z)
      v.ring.scale.setScalar(f.r * S)
      v.arrow.position.set(x + f.faceX * (f.r * S + 0.45), 0.22, z + f.faceY * (f.r * S + 0.45))
      v.arrow.rotation.set(Math.PI / 2, 0, -face)
      if (f.alive) targets.push({ id, x, y: 1.0, z, radius: f.king ? 2.8 : 1.8 })
    })

    while (this.balls.length < logic.balls.length) {
      const b = sphere(1, 0xffffff)
      this.engine.scene.add(b)
      this.balls.push(b)
    }
    this.balls.forEach((m, i) => {
      const b = logic.balls[i]
      m.visible = !!b
      if (!b) return
      m.position.set(wx(b.x), 0.55, wz(b.y))
      m.scale.setScalar(b.r * S * (now - b.born > BALL_LIFE - 0.25 ? 0.82 : 1))
      ;(m.material as THREE.MeshStandardMaterial).color.set(b.fromKing ? 0xc6e4fa : 0xffffff)
      m.rotation.x = now * 7
      m.rotation.z = now * 5
    })

    if (targets.length === 0) targets.push({ id: 'center', x: 0, y: 0.5, z: 0, radius: 8 })
    this.groupCamera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    this.assets.dispose()
    this.engine.dispose()
  }
}
