import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { ARENA, CAGE_R, DROP_TIME, RETRACT_TIME, type CageCatchLogic } from './logic'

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
  return mesh(new THREE.SphereGeometry(r, 12, 8), color, x, y, z)
}

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S

export function cageHeight(now: number, dropAt: number, landAt: number, landed: boolean) {
  const k = landed ? Math.min(1, Math.max(0, (now - landAt) / RETRACT_TIME)) : Math.min(1, Math.max(0, (now - dropAt) / DROP_TIME))
  return landed ? Math.max(0, (k - 0.6) / 0.4) * 5 : (1 - k * k) * 5
}

export class CageScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private chars = new Map<string, three.PartyCharacter>()
  private cage = new THREE.Group()
  private cable: THREE.Mesh
  private aimRing: THREE.Mesh
  private dropFill: THREE.Mesh
  private dropRing: THREE.Mesh
  private disposed = false

  constructor(ctx: GameContext) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x3b264d,
      skyBottom: 0x6d597a,
      fogColor: 0x4a345c,
      fogNear: 50,
      fogFar: 140,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'cage-catch-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '100-cage-catch')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const s = this.engine.scene
    s.add(this.assets.root)

    this.groupCamera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.72, 0.69],
      lookAtOffset: [0, 0.7, 0],
      fov: 42,
      minDistance: 18,
      maxDistance: 36,
      bounds: { minX: -12, maxX: 12, minZ: -8, maxZ: 8 },
    })

    const w = ARENA.right - ARENA.left
    const h = ARENA.bottom - ARENA.top
    const cx = wx((ARENA.left + ARENA.right) / 2)
    const cz = wz((ARENA.top + ARENA.bottom) / 2)

    const outerFloor = box(110, 0.45, 90, 0x3d2e4c, 0, -0.5)
    const border = box(w * S + 0.6, 0.45, h * S + 0.6, 0x6d597a, cx, -0.15, cz)
    s.add(outerFloor, border)

    // 場地四周古堡低矮石牆
    s.add(box(w * S + 0.7, 0.6, 0.35, 0x5c4a6b, cx, 0.32, wz(ARENA.top) - 0.22))
    s.add(box(w * S + 0.7, 0.6, 0.35, 0x5c4a6b, cx, 0.32, wz(ARENA.bottom) + 0.22))
    s.add(box(0.35, 0.6, h * S + 0.7, 0x5c4a6b, wx(ARENA.left) - 0.22, 0.32, cz))
    s.add(box(0.35, 0.6, h * S + 0.7, 0x5c4a6b, wx(ARENA.right) + 0.22, 0.32, cz))

    const lightTiles: THREE.Mesh[] = []
    const warmTiles: THREE.Mesh[] = []
    for (let y = ARENA.top; y < ARENA.bottom; y += 92) {
      for (let x = ARENA.left; x < ARENA.right; x += 92) {
        const ww = Math.min(92, ARENA.right - x)
        const hh = Math.min(92, ARENA.bottom - y)
        const odd = (Math.round((x - ARENA.left) / 92) + Math.round((y - ARENA.top) / 92)) % 2
        const tile = box(ww * S - 0.025, 0.1, hh * S - 0.025, odd ? 0xfff1c1 : 0xffe08a, wx(x + ww / 2), 0.04, wz(y + hh / 2))
        s.add(tile)
        if (odd) lightTiles.push(tile)
        else warmTiles.push(tile)
      }
    }

    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.setLabelVisible(true)
      ch.root.scale.setScalar(1.38)
      s.add(ch.root)
      this.chars.set(p.id, ch)
    })

    const r = CAGE_R * S
    for (const y of [0.06, 2.2]) {
      const ring = mesh(new THREE.TorusGeometry(r, 0.12, 8, 48), 0x9a61d0, 0, y)
      ring.rotation.x = Math.PI / 2
      this.cage.add(ring)
    }
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      this.cage.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.15, 6), 0x7446a4, x, 1.12, z))
      const spoke = box(r, 0.08, 0.08, 0x9255c7, x / 2, 2.2, z / 2)
      spoke.rotation.y = -a
      this.cage.add(spoke)
    }
    this.cage.add(sphere(0.36, 0xffd166, 0, 2.38))
    this.cable = mesh(new THREE.CylinderGeometry(0.055, 0.055, 1, 6), 0x54415e)
    s.add(this.cage, this.cable)

    // 3D 地面準星與落籠紅圈（與透視地面 100% 貼合）
    this.aimRing = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.14, r + 0.06, 48),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }),
    )
    this.aimRing.rotation.x = -Math.PI / 2
    this.aimRing.position.y = 0.12
    s.add(this.aimRing)

    this.dropFill = new THREE.Mesh(
      new THREE.CircleGeometry(r, 48),
      new THREE.MeshBasicMaterial({ color: 0x3b175c, transparent: true, opacity: 0.4, depthWrite: false }),
    )
    this.dropFill.rotation.x = -Math.PI / 2
    this.dropFill.position.y = 0.11
    this.dropFill.visible = false
    s.add(this.dropFill)

    this.dropRing = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.16, r + 0.08, 48),
      new THREE.MeshBasicMaterial({ color: 0xff4d6d, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false }),
    )
    this.dropRing.rotation.x = -Math.PI / 2
    this.dropRing.position.y = 0.12
    this.dropRing.visible = false
    s.add(this.dropRing)

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadPbrMaterial('material.volcanic_tiles.01', { repeat: [16, 12], roughness: 0.88, color: 0x6b5a7d }).then((m) => {
          if (!this.disposed) outerFloor.material = m
        }),
        this.assets.loadPbrMaterial('material.marble.01', { repeat: [1, 1], roughness: 0.65, color: 0xfff3cc }).then((m) => {
          if (!this.disposed) lightTiles.forEach((t) => { t.material = m })
        }),
        this.assets.loadPbrMaterial('material.marble.01', { repeat: [1, 1], roughness: 0.7, color: 0xfbe097 }).then((m) => {
          if (!this.disposed) warmTiles.forEach((t) => { t.material = m })
        }),
        this.assets.placeModel('scenery.dungeon.pillar.01', [
          { x: -16, y: -0.2, z: -12.5, height: 6.8, rotationY: 0 },
          { x: -5, y: -0.2, z: -12.5, height: 6.8, rotationY: 0 },
          { x: 6, y: -0.2, z: -12.5, height: 6.8, rotationY: 0 },
          { x: 16, y: -0.2, z: -12.5, height: 6.8, rotationY: 0 },
          { x: -19, y: -0.2, z: 0, height: 6.5, rotationY: Math.PI / 2 },
        ]),
        this.assets.placeModel('scenery.dungeon.torch.01', [
          { x: -10.5, y: -0.2, z: -11.5, height: 3.4, rotationY: 0 },
          { x: 0.5, y: -0.2, z: -11.5, height: 3.4, rotationY: 0 },
          { x: 11.5, y: -0.2, z: -11.5, height: 3.4, rotationY: 0 },
        ]),
        this.assets.placeModel('scenery.dungeon.banner.01', [
          { x: -10.5, y: -0.2, z: -12.8, height: 4.8, rotationY: 0 },
          { x: 0.5, y: -0.2, z: -12.8, height: 4.8, rotationY: 0 },
          { x: 11.5, y: -0.2, z: -12.8, height: 4.8, rotationY: 0 },
        ]),
        this.assets.applyHdri(s, 'hdri.dusk.01', { asBackground: true, backgroundBlurriness: 0.06 }).then(() => {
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

  update(dt: number, now: number, logic: CageCatchLogic) {
    const targets: three.CameraTarget[] = []
    this.chars.forEach((ch, id) => {
      const r = logic.runners.get(id)
      ch.root.visible = !!r && r.caughtAt === null
      if (!r || !ch.root.visible) return
      const rx = wx(r.x)
      const rz = wz(r.y)
      ch.root.position.set(rx, 0.12, rz)
      const speed = Math.hypot(r.vx, r.vy)
      if (speed > 5) ch.setFacing(Math.atan2(r.vx, r.vy))
      ch.setAnimation(speed > 25 ? 'run' : 'idle')
      ch.update(dt)
      targets.push({ id, x: rx, y: 1.0, z: rz, radius: 1.8 })
    })

    const seg = logic.segment
    const showAim = !!seg && logic.phase(now) !== 'closed'
    this.aimRing.visible = showAim
    if (showAim) {
      const ax = wx(logic.aim.x)
      const az = wz(logic.aim.y)
      this.aimRing.position.set(ax, 0.13, az)
      targets.push({ id: 'aim', x: ax, y: 0.8, z: az, radius: 2.8 })
    }

    const c = logic.cage
    this.cage.visible = this.cable.visible = !!c && now < c.readyAt
    this.dropFill.visible = this.dropRing.visible = !!c && !c.landed
    if (c && !c.landed) {
      const cx = wx(c.x)
      const cz = wz(c.y)
      const ratio = Math.max(0.12, logic.shadowRadius(now) / CAGE_R)
      this.dropFill.position.set(cx, 0.11, cz)
      this.dropFill.scale.setScalar(ratio)
      this.dropRing.position.set(cx, 0.12, cz)
    }
    if (c && this.cage.visible) {
      const height = cageHeight(now, c.dropAt, c.landAt, c.landed)
      const cx = wx(c.x)
      const cz = wz(c.y)
      this.cage.position.set(cx, height + 0.14, cz)
      const bottom = height + 0.14 + 2.38 + 0.36
      const top = 12
      this.cable.position.set(cx, (top + bottom) / 2, cz)
      this.cable.scale.y = Math.max(0.1, top - bottom)
      targets.push({ id: 'cage', x: cx, y: 1.5, z: cz, radius: 3.0 })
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
