import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { ARENA, HIGHLAND, DROP_ZONES, type RescueOpLogic, type RescueItem } from './logic'

function mesh(g: THREE.BufferGeometry, c: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, roughness: 0.58, flatShading: true }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function box(w: number, h: number, d: number, c: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), c, x, y, z)
}
function ball(r: number, c: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.SphereGeometry(r, 16, 10), c, x, y, z)
}

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S
function floor(x: number, y: number, w: number, h: number, c: THREE.ColorRepresentation) {
  return box(w * S, 0.2, h * S, c, wx(x + w / 2), -0.08, wz(y + h / 2))
}

interface House {
  x: number
  y: number
  w: number
  h: number
  roof: string
}
interface ItemView {
  root: THREE.Group
  animal: THREE.Group
  crate: THREE.Group
}

function itemView(): ItemView {
  const root = new THREE.Group()
  const animal = new THREE.Group()
  const crate = new THREE.Group()
  animal.add(ball(0.42, 0xe9ba83, 0, 0.42), ball(0.3, 0xffd7a1, 0, 0.88, -0.18))
  for (const d of [-1, 1]) animal.add(ball(0.16, 0x9c734f, d * 0.24, 1.1, -0.18), ball(0.06, 0x252835, d * 0.12, 0.96, -0.44))
  crate.add(
    box(0.95, 0.82, 0.95, 0xc78f4a, 0, 0.42),
    box(0.16, 0.85, 0.98, 0xf4deaa, 0, 0.42),
    box(0.98, 0.85, 0.16, 0xf4deaa, 0, 0.42),
  )
  root.add(animal, crate)
  return { root, animal, crate }
}

/** 斜 3D 透視 + 動態多人縮放小鎮洪水救援場景。 */
export class RescueScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private chars = new Map<string, three.PartyCharacter>()
  private items = new Map<number, ItemView>()
  private water: THREE.Mesh[] = []
  private warnWater: THREE.Mesh[] = []
  private rotor: THREE.Group
  private disposed = false

  constructor(ctx: GameContext, houses: readonly House[], trees: readonly { x: number; y: number; r: number }[], L: RescueOpLogic) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xbae6fd,
      fogColor: 0x93c5fd,
      fogNear: 58,
      fogFar: 165,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'rescue-op-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '110-rescue-op')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const s = this.engine.scene
    s.add(this.assets.root)

    this.groupCamera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.68, 0.73],
      lookAtOffset: [0, 0.5, 0],
      fov: 42,
      minDistance: 15,
      maxDistance: 27,
      bounds: { minX: -14, maxX: 14, minZ: -9, maxZ: 9 },
    })

    const outerOcean = box(130, 0.5, 100, 0x2a6f97, 0, -0.55)
    const townFloor = floor(ARENA.left, ARENA.top, ARENA.right - ARENA.left, ARENA.bottom - ARENA.top, 0xa8d98b)
    const roadH = floor(ARENA.left + 8, 465, ARENA.right - ARENA.left - 16, 56, 0xd8d3c4)
    const roadV = floor(932, ARENA.top + 8, 56, ARENA.bottom - ARENA.top - 16, 0xd8d3c4)
    roadH.position.y = -0.04
    roadV.position.y = -0.035
    s.add(outerOcean, townFloor, roadH, roadV)

    // 小鎮彩屋（立體加高）
    houses.forEach((h) => {
      const x = wx(h.x + h.w / 2)
      const z = wz(h.y + h.h / 2)
      s.add(box(h.w * S, 1.15, h.h * S, 0xf2dfc1, x, 0.58, z))
      const r = mesh(new THREE.ConeGeometry(1, 0.95, 4), h.roof, x, 1.62, z)
      r.rotation.y = Math.PI / 4
      r.scale.set((h.w * S) / 1.38, 1, (h.h * S) / 1.38)
      s.add(r)
    })

    // 經典小樹（精細版會在外部補寫實橡樹林）
    const classicTrees: THREE.Object3D[] = []
    trees.forEach((t) => {
      const tr = box(0.2, 0.85, 0.2, 0x8b5e3c, wx(t.x), 0.42, wz(t.y))
      const cr = ball(t.r * S * 1.08, 0x40916c, wx(t.x), 1.15, wz(t.y))
      s.add(tr, cr)
      classicTrees.push(tr, cr)
    })

    // 高地撤離區
    const highland = box(HIGHLAND.w * S, 0.46, HIGHLAND.h * S, 0x74c668, wx(HIGHLAND.x + HIGHLAND.w / 2), 0.2, wz(HIGHLAND.y + HIGHLAND.h / 2))
    s.add(highland)

    DROP_ZONES.forEach((z) => {
      s.add(mesh(new THREE.CylinderGeometry(z.r * S, z.r * S, 0.2, 40), z.id === 'helipad' ? 0x495057 : 0xd97706, wx(z.x), 0.5, wz(z.y)))
      const rim = mesh(new THREE.TorusGeometry(z.r * S, 0.09, 8, 48), 0xffe066, wx(z.x), 0.62, wz(z.y))
      rim.rotation.x = Math.PI / 2
      s.add(rim)
    })

    // 直升機與避難帳篷
    const h = DROP_ZONES[0]
    const heli = new THREE.Group()
    heli.position.set(wx(h.x), 0.72, wz(h.y))
    heli.add(ball(0.82, 0x47a9c7, 0, 0.6), box(0.32, 0.32, 1.7, 0x47a9c7, 0, 0.58, 1.1), ball(0.5, 0x86dbef, 0, 0.65, -0.52))
    this.rotor = new THREE.Group()
    this.rotor.position.y = 1.48
    this.rotor.add(box(3.1, 0.08, 0.16, 0x26384b), box(0.16, 0.08, 3.1, 0x26384b))
    heli.add(this.rotor)
    s.add(heli)

    const z = DROP_ZONES[1]
    const tent = mesh(new THREE.ConeGeometry(1.45, 2.0, 4), 0xffc359, wx(z.x), 1.45, wz(z.y))
    tent.rotation.y = Math.PI / 4
    s.add(tent)

    // 漲潮水區 + 預警閃爍水膜
    L.floodZones.forEach((f) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(f.w * S, 0.32, f.h * S),
        new THREE.MeshStandardMaterial({ color: 0x1d70b8, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.86 }),
      )
      m.position.set(wx(f.x + f.w / 2), 0.22, wz(f.y + f.h / 2))
      m.visible = false
      s.add(m)
      this.water.push(m)

      const wm = new THREE.Mesh(
        new THREE.BoxGeometry(f.w * S, 0.06, f.h * S),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 }),
      )
      wm.position.set(wx(f.x + f.w / 2), 0.1, wz(f.y + f.h / 2))
      wm.visible = false
      s.add(wm)
      this.warnWater.push(wm)
    })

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
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [12, 8], roughness: 0.9, color: 0xbfe6a2 }).then((m) => {
          if (!this.disposed) townFloor.material = m
        }),
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [4, 3], roughness: 0.88, color: 0x8ad47c }).then((m) => {
          if (!this.disposed) highland.material = m
        }),
        this.assets.loadPbrMaterial('material.asphalt.01', { repeat: [10, 2], roughness: 0.82, color: 0xc2c6ce }).then((m) => {
          if (!this.disposed) {
            roadH.material = m
            roadV.material = m
          }
        }),
        this.assets.placeModel('nature.tree.oak.01', [
          { x: -16.2, y: -0.05, z: -7.2, height: 4.8, rotationY: 0.7 },
          { x: 16.2, y: -0.05, z: -7.2, height: 4.8, rotationY: 2.1 },
          { x: -11.8, y: -0.05, z: -7.6, height: 4.4, rotationY: 1.4 },
          { x: 11.8, y: -0.05, z: -7.6, height: 4.4, rotationY: -0.6 },
          { x: -16.8, y: -0.05, z: 6.8, height: 4.6, rotationY: 1.9 },
          { x: 16.8, y: -0.05, z: 6.8, height: 4.6, rotationY: 0.3 },
        ]).then(() => {
          if (!this.disposed) classicTrees.forEach((o) => (o.visible = false))
        }),
        this.assets.applyHdri(s, 'hdri.day.01', { asBackground: true, backgroundBlurriness: 0.05 }).then(() => {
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
    void classicTrees
  }

  projectLogic(lx: number, ly: number, yWorld = 0.5): { x: number; y: number } {
    const v = new THREE.Vector3(wx(lx), yWorld, wz(ly)).project(this.engine.camera)
    return { x: (v.x * 0.5 + 0.5) * 1920, y: (-v.y * 0.5 + 0.5) * 1080 }
  }

  private showItem(v: ItemView, it: RescueItem, L: RescueOpLogic, now: number) {
    v.root.visible = it.state !== 'rescued'
    v.animal.visible = it.kind === 'animal'
    v.crate.visible = it.kind === 'supply'
    const carrier = it.carrierId ? L.players.find((p) => p.id === it.carrierId) : undefined
    v.root.position.set(wx(carrier?.x ?? it.x), carrier ? 2.75 : 0.2 + Math.sin(now * 4 + it.bobPhase) * 0.08, wz(carrier?.y ?? it.y))
    v.root.rotation.y = now * 0.8
  }

  update(dt: number, now: number, L: RescueOpLogic) {
    this.rotor.rotation.y = now * 8
    L.floodZones.forEach((f, i) => {
      const m = this.water[i]
      m.visible = f.phase === 'flooded'
      m.position.y = 0.22 + Math.sin(now * 3 + i) * 0.04
      const wm = this.warnWater[i]
      wm.visible = f.phase === 'warning'
      if (wm.visible) (wm.material as THREE.MeshBasicMaterial).opacity = 0.22 + 0.2 * Math.sin(now * 12)
    })
    L.items.forEach((it) => {
      let v = this.items.get(it.id)
      if (!v) {
        v = itemView()
        this.items.set(it.id, v)
        this.engine.scene.add(v.root)
      }
      this.showItem(v, it, L, now)
    })

    const targets: three.CameraTarget[] = [
      { id: 'highland', x: wx(HIGHLAND.x + HIGHLAND.w / 2), y: 0.6, z: wz(HIGHLAND.y + HIGHLAND.h / 2), radius: 4.2 },
    ]
    L.players.forEach((p) => {
      const ch = this.chars.get(p.id)
      if (!ch) return
      const px = wx(p.x)
      const pz = wz(p.y)
      ch.root.position.set(px, 0.35, pz)
      if (Math.hypot(p.vx, p.vy) > 5) ch.setFacing(Math.atan2(p.vx, p.vy))
      ch.setAnimation(now - p.washedAt < 0.4 ? 'hit' : Math.hypot(p.vx, p.vy) > 25 ? 'run' : 'idle')
      ch.update(dt)
      targets.push({ id: p.id, x: px, y: 1.0, z: pz, radius: 2.2 })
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
