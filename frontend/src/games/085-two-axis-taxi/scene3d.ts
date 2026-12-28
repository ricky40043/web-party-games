import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { BLOCKS, MAP_H, MAP_W, ROAD_XS, ROAD_YS, type Cab, type TaxiLogic } from './logic'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.58 }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z)
}

type Viewport = { x: number; y: number; w: number; h: number }
interface CityView {
  root: THREE.Group
  cab: THREE.Group
  passenger: THREE.Group
  destination: THREE.Group
  marker: THREE.Mesh
  boost: THREE.Group
  arrow: THREE.Group
  cooldown: THREE.Mesh
  heading: number
  crew: three.PartyCharacter[]
  camX: number
  camZ: number
}

const S = 0.02
const wx = (x: number) => (x - MAP_W / 2) * S
const wz = (y: number) => (y - MAP_H / 2) * S
const colors = [0xffc49b, 0xc4e9a1, 0x9ee7f1, 0xbeb4ff, 0xffb8dc, 0xf7e39a]

/** 每隊一座獨立立體斜 3D 城市；一個 WebGL renderer 分 viewport，斜 3D 透視＋柔和跟車聚焦。 */
export class TaxiScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private views: CityView[] = []
  private lastNow = 0
  private camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 180)
  private disposed = false

  constructor(ctx: GameContext, cabs: Cab[]) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xbae6fd,
      fogColor: 0xcbe8ff,
      fogNear: 42,
      fogFar: 120,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'taxi-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '085-two-axis-taxi')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    this.engine.scene.add(this.assets.root)

    const roadMeshes: THREE.Mesh[] = []
    const sidewalkMeshes: THREE.Mesh[] = []

    cabs.forEach((cab) => {
      const root = new THREE.Group()
      // 外圍綠地底座
      const outer = box(MAP_W * S + 34, 0.3, MAP_H * S + 30, 0x6ea655, 0, -0.3)
      root.add(outer)
      const road = box(MAP_W * S, 0.2, MAP_H * S, 0x4c5568, 0, -0.1)
      root.add(road)
      roadMeshes.push(road)
      // Park belt around the blocks, outside the playable streets.
      const ew = (MAP_W * S) / 2, eh = (MAP_H * S) / 2
      for (let k = 0; k < 9; k++) {
        const tx = -ew - 1 + (k * (ew * 2 + 2)) / 8
        root.add(three.createTree(tx, -eh - 1.7 - (k % 2) * 1.3, 0.55 + (k % 3) * 0.08))
        root.add(three.createTree(tx + 0.7, eh + 2.2 + (k % 2) * 1.2, 0.5 + (k % 2) * 0.1))
      }

      for (const y of ROAD_YS) {
        for (let x = 16; x < MAP_W; x += 40) {
          root.add(box(0.36, 0.02, 0.06, 0xf8fafc, wx(x), 0.015, wz(y)))
        }
      }
      for (const x of ROAD_XS) {
        for (let y = 16; y < MAP_H; y += 40) {
          root.add(box(0.06, 0.02, 0.36, 0xf8fafc, wx(x), 0.016, wz(y)))
        }
      }

      BLOCKS.forEach((r, k) => {
        const sw = box(r.w * S, 0.18, r.h * S, 0xc9c9b9, wx(r.x + r.w / 2), 0.08, wz(r.y + r.h / 2))
        root.add(sw)
        sidewalkMeshes.push(sw)
        for (let i = 0; i < 2; i++) {
          const w = (r.w * S) / 2 - 0.24
          const d = r.h * S - 0.32
          const x = wx(r.x + (r.w * (i + 0.5)) / 2)
          const z = wz(r.y + r.h / 2)
          const h = 0.85 + ((k + i) % 3) * 0.42
          root.add(box(w, h, d, colors[(k * 2 + i) % colors.length], x, 0.16 + h / 2, z))
          root.add(box(w * 0.84, 0.14, d * 0.84, 0x4f5d6e, x, h + 0.22, z))
          for (let j = 0; j < 3; j++) {
            root.add(box(w * 0.18, 0.24, 0.03, 0x5b7798, x + (j - 1) * w * 0.27, h * 0.65 + 0.16, z + d / 2 + 0.02))
          }
        }
      })

      // 放大立體計程車
      const car = new THREE.Group()
      car.add(box(1.16, 0.38, 0.82, cab.team.color, 0, 0.32))
      car.add(box(0.68, 0.36, 0.68, 0x1e3a5f, -0.05, 0.68))
      car.add(box(0.38, 0.14, 0.26, 0xffdc62, -0.05, 0.94))
      for (const x of [-0.38, 0.38]) {
        for (const z of [-0.42, 0.42]) {
          const wheel = mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 12), 0x181c26, x, 0.18, z)
          wheel.rotation.x = Math.PI / 2
          car.add(wheel)
        }
      }
      for (const z of [-0.26, 0.26]) car.add(box(0.08, 0.14, 0.16, 0xfff1af, 0.6, 0.34, z))
      const boost = new THREE.Group()
      for (const z of [-0.25, 0.25]) {
        const flame = mesh(new THREE.ConeGeometry(0.22, 0.85, 8), 0xff8b25, -0.95, 0.28, z)
        flame.rotation.z = Math.PI / 2
        boost.add(flame)
      }
      car.add(boost)
      const cooldown = mesh(new THREE.TorusGeometry(0.82, 0.05, 6, 24), 0xffe066, 0, 0.06, 0)
      cooldown.rotation.x = Math.PI / 2
      car.add(cooldown)
      root.add(car)

      // 放大車頂乘員，清楚呈現人形角色
      const crew = cab.team.members.flatMap((id, i) => {
        const player = ctx.player(id)
        if (!player) return []
        const ch = new three.PartyCharacter(player, ctx.players.indexOf(player))
        ch.setLabelVisible(false)
        ch.root.scale.setScalar(0.65)
        ch.root.position.set(-0.1, 0.96, (i - (cab.team.members.length - 1) / 2) * 0.52)
        ch.setFacing(Math.PI / 2)
        car.add(ch.root)
        return [ch]
      })

      // 放大乘客與終點格旗
      const passenger = new THREE.Group()
      passenger.add(
        mesh(new THREE.CapsuleGeometry(0.28, 0.42, 4, 8), 0x39d6a4, 0, 0.52),
        mesh(new THREE.SphereGeometry(0.3, 10, 8), 0xffd1a1, 0, 1.05),
      )
      const destination = new THREE.Group()
      destination.add(box(0.08, 1.35, 0.08, 0xf8fafc, 0, 0.68))
      for (let y = 0; y < 2; y++) {
        for (let x = 0; x < 3; x++) {
          destination.add(box(0.22, 0.22, 0.05, (x + y) % 2 ? 0x111827 : 0xffffff, 0.14 + x * 0.22, 0.88 + y * 0.22))
        }
      }
      const marker = mesh(new THREE.TorusGeometry(0.82, 0.09, 8, 32), 0xffdd55, 0, 0.1)
      marker.rotation.x = Math.PI / 2
      const arrow = new THREE.Group()
      const tip = mesh(new THREE.ConeGeometry(0.24, 0.52, 8), 0xffe066, 0.24, 0.14)
      tip.rotation.z = -Math.PI / 2
      arrow.add(tip, box(0.38, 0.08, 0.16, 0xffe066, -0.1, 0.14))
      root.add(passenger, destination, marker, arrow)
      this.engine.scene.add(root)
      this.views.push({
        root,
        cab: car,
        passenger,
        destination,
        marker,
        boost,
        arrow,
        cooldown,
        heading: 0,
        crew,
        camX: 0,
        camZ: 0,
      })
    })

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadPbrMaterial('material.asphalt.01', { repeat: [6, 4], roughness: 0.84, color: 0x697285 }).then((m) => {
          if (!this.disposed) roadMeshes.forEach((rm) => (rm.material = m))
        }),
        this.assets.loadPbrMaterial('material.tiles.01', { repeat: [3, 2], roughness: 0.82, color: 0xd8d6c8 }).then((m) => {
          if (!this.disposed) sidewalkMeshes.forEach((sm) => (sm.material = m))
        }),
        this.assets.applyHdri(this.engine.scene, 'hdri.day.01', { asBackground: true, backgroundBlurriness: 0.06 }).then(() => {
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

  update(logic: TaxiLogic, now: number, rects: Viewport[]) {
    const r = this.engine.renderer
    if (!r) return
    const dt = Math.max(0, Math.min(0.1, now - this.lastNow))
    this.lastNow = now
    const size = r.getSize(new THREE.Vector2())
    const sx = size.x / 1920
    const sy = size.y / 1080
    r.setScissorTest(false)
    r.setViewport(0, 0, size.x, size.y)
    r.setClearColor(0x1e3a5f, 1)
    r.clear()
    r.setScissorTest(true)
    try {
      this.views.forEach((v, i) => {
        const c = logic.cabs[i]
        const p = rects[i]
        const f = logic.currentFare(c)
        if (!c || !p || !f) return
        this.views.forEach((other, j) => {
          other.root.visible = j === i
        })
        const cx = wx(c.body.x)
        const cz = wz(c.body.y)
        v.cab.position.set(cx, 0, cz)
        if (Math.hypot(c.body.vx, c.body.vy) > 5) v.heading = -Math.atan2(c.body.vy, c.body.vx)
        v.cab.rotation.y = v.heading
        v.crew.forEach((ch) => {
          ch.setAnimation(now - c.lastDeliverAt < 0.6 ? 'victory' : now - c.lastPickAt < 0.4 ? 'wave' : 'idle')
          ch.update(dt)
        })
        v.boost.visible = logic.isBoosting(c, now)
        v.boost.scale.setScalar(0.9 + 0.12 * Math.sin(now * 25))
        v.cooldown.visible = c.boostReadyAt > now
        v.passenger.visible = !c.carrying
        v.passenger.position.set(wx(f.from.x), 0, wz(f.from.y))
        v.destination.position.set(wx(f.to.x), 0, wz(f.to.y))
        const target = c.carrying ? f.to : f.from
        v.marker.position.set(wx(target.x), 0.08, wz(target.y))
        v.marker.scale.setScalar(1 + 0.12 * Math.sin(now * 6))
        const dx = wx(target.x) - cx
        const dz = wz(target.y) - cz
        const d = Math.hypot(dx, dz)
        v.arrow.visible = d > 1.6
        v.arrow.position.set(cx + (d ? dx / d : 0) * 1.15, 0.18, cz + (d ? dz / d : 0) * 1.15)
        v.arrow.rotation.y = -Math.atan2(dz, dx)

        // 柔和跟隨車子位置的斜 3D 透視鏡頭（同時看得到周圍街區與目標）
        const aimX = cx * 0.35
        const aimZ = cz * 0.35
        const k = dt === 0 ? 1 : Math.min(1, dt * 6)
        v.camX += (aimX - v.camX) * k
        v.camZ += (aimZ - v.camZ) * k

        const x = Math.round(p.x * sx)
        const y = Math.round((1080 - p.y - p.h) * sy)
        const w = Math.max(1, Math.round(p.w * sx))
        const h = Math.max(1, Math.round(p.h * sy))
        this.camera.aspect = w / h
        // Tall panels look down more steeply: the streets fill the height and roofs hide less.
        const tall = this.camera.aspect < 1.4
        this.camera.position.set(v.camX, tall ? 24 : 13.6, v.camZ + (tall ? 9.8 : 9.6))
        this.camera.lookAt(v.camX, 0.2, v.camZ + 0.1)
        this.camera.updateProjectionMatrix()
        r.setViewport(x, y, w, h)
        r.setScissor(x, y, w, h)
        r.render(this.engine.scene, this.camera)
      })
    } finally {
      r.setScissorTest(false)
      r.setViewport(0, 0, size.x, size.y)
      this.views.forEach((v) => (v.root.visible = true))
      this.engine.captureCharacterAudit()
    }
  }

  dispose() {
    this.disposed = true
    this.views.forEach((v) => v.crew.forEach((ch) => ch.disposeModel()))
    this.assets.dispose()
    this.engine.dispose()
  }
}
