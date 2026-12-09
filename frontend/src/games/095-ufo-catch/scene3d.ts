import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { ARENA, BEAM_R, RUNNER_R, UFO_R, type UfoCatchLogic } from './logic'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.56, flatShading: true }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z)
}

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S

// 原邏輯以角色中心距離 < BEAM_R + RUNNER_R * 0.3 判定捕捉。
export const CAPTURE_RADIUS = (BEAM_R + RUNNER_R * 0.3) * S
const BEAM_HEIGHT = 4.2

export function createBeamGeometry() {
  const geo = new THREE.CylinderGeometry(0.65, CAPTURE_RADIUS, BEAM_HEIGHT, 48, 1, true)
  geo.translate(0, BEAM_HEIGHT / 2, 0)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

/** 斜 3D 透視 + 動態跟隨縮放夜空牧場飛碟追捕場景。 */
export class UfoScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private chars = new Map<string, three.PartyCharacter>()
  private craft = new THREE.Group()
  private dome: THREE.Mesh
  private lights: THREE.Mesh[] = []
  private ring: THREE.Mesh
  private beamRoot = new THREE.Group()
  private pulses: THREE.Mesh[] = []
  private disposed = false

  constructor(private ctx: GameContext, flowers: { x: number; y: number; c: string }[]) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x161240,
      skyBottom: 0x2c2266,
      fogColor: 0x1e1848,
      fogNear: 50,
      fogFar: 140,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'ufo-catch-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '095-ufo-catch')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const scene = this.engine.scene
    scene.add(this.assets.root)

    this.groupCamera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.72, 0.69],
      lookAtOffset: [0, 0.8, 0],
      fov: 42,
      minDistance: 18,
      maxDistance: 36,
      bounds: { minX: -12, maxX: 12, minZ: -8, maxZ: 8 },
    })

    const outerBase = box(110, 0.45, 90, 0x26204d, 0, -0.55)
    scene.add(outerBase)
    const w = ARENA.right - ARENA.left
    const h = ARENA.bottom - ARENA.top
    const cx = wx((ARENA.left + ARENA.right) / 2)
    const cz = wz((ARENA.top + ARENA.bottom) / 2)
    scene.add(box(w * S + 0.5, 0.36, h * S + 0.5, 0x7a542e, cx, -0.15, cz))

    const strips: THREE.Mesh[] = []
    for (let k = 0; k < Math.ceil(w / 120); k++) {
      const left = ARENA.left + k * 120
      const ww = Math.min(120, ARENA.right - left)
      const st = box(ww * S, 0.14, h * S, k % 2 ? 0x56a84c : 0x6ec059, wx(left + ww / 2), 0.03, cz)
      scene.add(st)
      strips.push(st)
    }

    // 牧場立體圍欄
    scene.add(box(w * S + 0.6, 0.55, 0.28, 0x8c6339, cx, 0.32, wz(ARENA.top) - 0.18))
    scene.add(box(w * S + 0.6, 0.55, 0.28, 0x8c6339, cx, 0.32, wz(ARENA.bottom) + 0.18))
    scene.add(box(0.28, 0.55, h * S + 0.6, 0x8c6339, wx(ARENA.left) - 0.18, 0.32, cz))
    scene.add(box(0.28, 0.55, h * S + 0.6, 0x8c6339, wx(ARENA.right) + 0.18, 0.32, cz))

    for (const radius of [90, 200, 320]) {
      const ring = mesh(new THREE.TorusGeometry(radius * S, 0.06, 6, 64), 0xc4e59b, cx, 0.12, cz)
      ring.rotation.x = Math.PI / 2
      scene.add(ring)
    }
    flowers.forEach((f) => {
      const g = new THREE.Group()
      g.position.set(wx(f.x), 0.13, wz(f.y))
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5
        g.add(mesh(new THREE.SphereGeometry(0.08, 6, 5), f.c, Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09))
      }
      g.add(mesh(new THREE.SphereGeometry(0.06, 6, 5), 0xffc34b, 0, 0.03))
      scene.add(g)
    })

    // 人物全面放大並開啟 3D 頭頂名牌
    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(1.38)
      ch.setLabelVisible(true)
      ch.root.visible = false
      scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    // 立體發光飛碟本體
    const radius = UFO_R * S * 1.15
    const saucer = mesh(new THREE.SphereGeometry(radius * 1.18, 28, 14), 0xb8c7de)
    saucer.scale.y = 0.32
    this.craft.add(saucer)
    const edge = mesh(new THREE.TorusGeometry(radius * 1.08, 0.12, 10, 44), 0xe8f2ff, 0, 0.05)
    edge.rotation.x = Math.PI / 2
    this.craft.add(edge)
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.56, 20, 12),
      new THREE.MeshStandardMaterial({ color: 0x4cc9f0, emissive: 0x38bdf8, emissiveIntensity: 0.5, roughness: 0.15, metalness: 0.3 }),
    )
    this.dome.position.y = 0.3
    this.dome.scale.y = 0.78
    this.craft.add(this.dome)
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 8, 6),
        new THREE.MeshStandardMaterial({
          color: k % 2 ? 0xffd166 : 0xff5ca8,
          emissive: k % 2 ? 0xffd166 : 0xff5ca8,
          emissiveIntensity: 1.2,
        }),
      )
      b.position.set(Math.cos(a) * radius, 0.14, Math.sin(a) * radius)
      this.craft.add(b)
      this.lights.push(b)
    }
    scene.add(this.craft)

    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(CAPTURE_RADIUS, 0.08, 8, 60),
      new THREE.MeshBasicMaterial({ color: 0xd9f99d, transparent: true, opacity: 0.8, depthWrite: false }),
    )
    this.ring.rotation.x = Math.PI / 2
    scene.add(this.ring)

    const beam = new THREE.Mesh(
      createBeamGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xd5ff81, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
    )
    this.beamRoot.add(beam)
    for (let k = 0; k < 3; k++) {
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(1, 0.04, 6, 40),
        new THREE.MeshBasicMaterial({ color: 0xe8ffb2, transparent: true, opacity: 0.8, depthWrite: false }),
      )
      r.rotation.x = Math.PI / 2
      this.beamRoot.add(r)
      this.pulses.push(r)
    }
    scene.add(this.beamRoot)

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [1, 7], roughness: 0.88, color: 0xb7e49c }).then((m) => {
          if (!this.disposed) strips.forEach((st, idx) => { if (idx % 2 === 0) st.material = m })
        }),
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [1, 7], roughness: 0.9, color: 0x9bd27e }).then((m) => {
          if (!this.disposed) strips.forEach((st, idx) => { if (idx % 2 === 1) st.material = m })
        }),
        this.assets.loadPbrMaterial('material.volcanic_tiles.01', { repeat: [16, 12], roughness: 0.9, color: 0x5c5488 }).then((m) => {
          if (!this.disposed) outerBase.material = m
        }),
        this.assets.placeModel('nature.tree.oak.01', [
          { x: -18, y: -0.2, z: -13, height: 8.8, rotationY: 0.6 },
          { x: -7, y: -0.2, z: -14, height: 8.2, rotationY: 1.9 },
          { x: 5, y: -0.2, z: -14, height: 8.6, rotationY: 2.7 },
          { x: 16, y: -0.2, z: -13, height: 9.0, rotationY: 0.4 },
          { x: -20, y: -0.2, z: 0, height: 8.4, rotationY: 1.4 },
        ]),
        this.assets.placeModel('scenery.space.module_a.01', [
          { x: -12, y: -0.3, z: -22, height: 7.5, rotationY: 0.2 },
          { x: 12, y: -0.3, z: -22, height: 7.5, rotationY: -0.2 },
        ]),
        this.assets.applyHdri(scene, 'hdri.dusk.01', { asBackground: false }),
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

  update(dt: number, now: number, logic: UfoCatchLogic) {
    const hunter = logic.hunterId()
    const active = !!logic.segment
    const beam = active && logic.beamActive(now)
    const targets: three.CameraTarget[] = []

    this.chars.forEach((ch, id) => {
      const r = logic.runners.get(id)
      const show = active && id !== hunter && !!r && r.caughtAt === null
      ch.root.visible = show
      if (!show || !r) return
      const rx = wx(r.x)
      const rz = wz(r.y)
      ch.root.position.set(rx, 0.1, rz)
      const speed = Math.hypot(r.vx, r.vy)
      if (speed > 8) ch.setFacing(Math.atan2(r.vx, r.vy))
      ch.setAnimation(speed > 20 ? 'run' : 'idle', Math.max(0.9, speed / 220))
      ch.update(dt)
      targets.push({ id, x: rx, y: 1.0, z: rz, radius: 1.8 })
    })

    const ux = wx(logic.ufo.x)
    const uz = wz(logic.ufo.y)
    const floatY = BEAM_HEIGHT + 0.35 + Math.sin(now * 3.2) * 0.25
    this.craft.visible = active
    this.ring.visible = active
    this.beamRoot.visible = beam
    if (active) {
      this.craft.position.set(ux, floatY, uz)
      this.craft.rotation.y = now * 1.4
      const hp = this.ctx.player(hunter ?? '')
      if (hp) (this.dome.material as THREE.MeshStandardMaterial).color.set(hp.hex)
      this.ring.position.set(ux, 0.14, uz)
      ;(this.ring.material as THREE.MeshBasicMaterial).color.set(beam ? 0xe8ff9e : 0xffffff)
      this.beamRoot.position.set(ux, 0.14, uz)
      this.pulses.forEach((p, k) => {
        const f = (now * 2.2 + k / 3) % 1
        p.position.y = f * BEAM_HEIGHT
        p.scale.setScalar(CAPTURE_RADIUS * (1 - f * 0.65))
      })
      targets.push({ id: 'ufo', x: ux, y: 2.0, z: uz, radius: 3.0 })
    }

    if (targets.length === 0) {
      targets.push({ id: 'center', x: wx((ARENA.left + ARENA.right) / 2), y: 0.5, z: wz((ARENA.top + ARENA.bottom) / 2), radius: 8 })
    }

    this.groupCamera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    this.assets.dispose()
    this.engine.dispose()
  }
}
