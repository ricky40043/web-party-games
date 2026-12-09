import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { COURSE, PATH_HALF, centerAt, terrainAt, type MountainRelayLogic, type Terrain } from './logic'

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
function batch(g: THREE.BufferGeometry, capacity: number) {
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, flatShading: true }), capacity)
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  m.count = 0
  m.frustumCulled = false
  m.receiveShadow = true
  return m
}

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S
const ROAD: Record<Terrain, number> = { slope: 0xd9b77e, curve: 0xe3c48c, gravel: 0xb7a58a }
const LAND: Record<Terrain, number> = { slope: 0x7cc96b, curve: 0x9ed36a, gravel: 0xc9b48a }
const STRIPS = 90
const BUSHES = 36

interface Lane {
  root: THREE.Group
  cam: THREE.PerspectiveCamera
  camX: number
  land: THREE.InstancedMesh
  road: THREE.InstancedMesh
  bushes: THREE.InstancedMesh
  rocks: THREE.Mesh[]
  gates: THREE.Group[]
  chars: Map<string, three.PartyCharacter>
}

/** 左右雙視口獨立追拍鏡頭：每隊鏡頭緊跟當前跑者左右與前進動態，搭配 PBR 山地、立體交棒門與寫實橡樹林。 */
export class MountainScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private lanes: Lane[] = []
  private tmp = new THREE.Object3D()
  private color = new THREE.Color()
  private rockGeo?: THREE.BufferGeometry
  private rockMat?: THREE.MeshStandardMaterial
  private disposed = false

  constructor(ctx: GameContext, L: MountainRelayLogic) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xd9f99d,
      fogColor: 0xcbeeff,
      fogNear: 28,
      fogFar: 95,
      fov: 45,
    })
    this.engine.canvas.dataset.testid = 'mountain-relay-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '112-mountain-relay')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const s = this.engine.scene
    s.add(this.assets.root)

    const valleyFloor = box(160, 0.6, 140, 0x5d9444, 0, -0.65)
    valleyFloor.castShadow = false
    s.add(valleyFloor)

    L.runs.forEach((r, i) => {
      const root = new THREE.Group()
      s.add(root)
      const cam = new THREE.PerspectiveCamera(45, 900 / 1080, 0.1, 180)
      const land = batch(new THREE.BoxGeometry(920 * S, 0.22, 1), STRIPS)
      const road = batch(new THREE.BoxGeometry(PATH_HALF * 600 * S, 0.14, 1), STRIPS)
      const bushes = batch(new THREE.SphereGeometry(0.38, 12, 8), BUSHES)
      const rocks: THREE.Mesh[] = []
      const gates: THREE.Group[] = []
      const chars = new Map<string, three.PartyCharacter>()
      root.add(land, road, bushes)

      for (let k = 0; k < r.team.members.length; k++) {
        const g = new THREE.Group()
        const isTop = k === r.team.members.length - 1
        const c = isTop ? 0xff4d6d : 0xffffff
        g.add(box(8.8, 0.1, 0.4, c, 0, 0.2, 0))
        g.add(box(0.28, 2.5, 0.28, c, -4.4, 1.25, 0), box(0.28, 2.5, 0.28, c, 4.4, 1.25, 0))
        g.visible = false
        root.add(g)
        gates.push(g)
      }

      r.team.members.forEach((id) => {
        const p = ctx.player(id)
        if (!p) return
        const ch = new three.PartyCharacter(p, ctx.players.indexOf(p))
        ch.setLabelVisible(true)
        ch.root.scale.setScalar(1.42)
        root.add(ch.root)
        chars.set(id, ch)
      })

      const cx = 450 + i * 1020
      for (const d of [-1, 1]) {
        const rail = box(0.26, 0.5, 42, 0x886e55, wx(cx + d * 430), 0.25, wz(540))
        rail.castShadow = false
        root.add(rail)
      }
      this.lanes.push({ root, cam, camX: wx(cx), land, road, bushes, rocks, gates, chars })
    })

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [22, 20], roughness: 0.92 }).then((m) => {
          if (!this.disposed) valleyFloor.material = m
        }),
        this.assets.placeModel('nature.tree.oak.01', [
          { x: -19.5, y: -0.3, z: -6, height: 8.5, rotationY: 0.4 },
          { x: -19.5, y: -0.3, z: 3, height: 7.8, rotationY: 1.7 },
          { x: -1.5, y: -0.3, z: -8, height: 8.2, rotationY: 1.1 },
          { x: 1.5, y: -0.3, z: -8, height: 8.2, rotationY: 2.5 },
          { x: 19.5, y: -0.3, z: -6, height: 8.5, rotationY: 2.3 },
          { x: 19.5, y: -0.3, z: 3, height: 7.8, rotationY: -0.8 },
          { x: -10, y: -0.3, z: -18, height: 9.8, rotationY: 2.8 },
          { x: 10, y: -0.3, z: -18, height: 9.8, rotationY: 0.6 },
        ]),
        this.assets.placeModel('nature.rock.volcanic_face.01', [
          { x: -18, y: -3.5, z: -28, height: 18, rotationY: 0.25 },
          { x: 18, y: -3.5, z: -28, height: 18, rotationY: -0.25 },
        ]),
        this.assets.applyHdri(s, 'hdri.day.01', { asBackground: true, backgroundBlurriness: 0.04 }).then(() => {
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

  projectLogic(laneIndex: number, lx: number, ly: number, yWorld = 0.5): { x: number; y: number } {
    const lane = this.lanes[laneIndex]
    const cam = lane?.cam ?? this.engine.camera
    const x0 = laneIndex * 1020
    const w = 900
    const v = new THREE.Vector3(wx(lx), yWorld, wz(ly)).project(cam)
    return { x: x0 + (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * 1080 }
  }

  private instance(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number) {
    this.tmp.position.set(x, y, z)
    this.tmp.scale.set(sx, sy, sz)
    this.tmp.updateMatrix()
    m.setMatrixAt(i, this.tmp.matrix)
    m.setColorAt(i, this.color.setHex(color))
  }
  private finishBatch(m: THREE.InstancedMesh, n: number) {
    m.count = n
    if (n) {
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
  }

  update(dt: number, now: number, L: MountainRelayLogic) {
    const r = this.engine.renderer
    if (!r) return
    const size = r.getSize(new THREE.Vector2())
    const sx = size.x / 1920
    const sy = size.y / 1080
    r.setScissorTest(false)
    r.setViewport(0, 0, size.x, size.y)
    r.setClearColor(0x8fd3ff, 1)
    r.clear()
    r.setScissorTest(true)

    try {
      L.runs.forEach((run, i) => {
        const v = this.lanes[i]
        if (!v) return
        this.lanes.forEach((other, j) => {
          other.root.visible = j === i
        })

        const cx = 450 + i * 1020
        const yOf = (d: number) => 840 - (d - run.d) * 9
        const step = 1.5
        const dBottom = run.d - 240 / 9
        const dTop = run.d + (840 + 360) / 9
        const start = Math.floor(dBottom / step) * step
        let nl = 0
        let nr = 0
        let nb = 0
        for (let k = 0; k < STRIPS; k++) {
          const d = start + k * step
          const from = Math.max(d, dBottom)
          const to = Math.min(d + step, dTop)
          if (to <= from) continue
          const t = terrainAt(Math.max(0, d))
          const len = (to - from) * 9 * S
          this.instance(v.land, nl++, wx(cx), -0.08, wz(yOf((from + to) / 2)), 1, 1, len, d >= COURSE ? 0xf4f8ff : LAND[t])
          const roadFrom = Math.max(0, from)
          const roadTo = Math.min(COURSE, to)
          if (roadTo > roadFrom) {
            this.instance(
              v.road,
              nr++,
              wx(cx + centerAt(Math.max(0, d)) * 300),
              0.12,
              wz(yOf((roadFrom + roadTo) / 2)),
              1,
              1,
              (roadTo - roadFrom) * 9 * S + 0.02,
              ROAD[t],
            )
          }
        }
        for (let d = Math.ceil(Math.max(0, dBottom) / 7.5) * 7.5; d < Math.min(COURSE, dTop) && nb < BUSHES - 1; d += 7.5) {
          const t = terrainAt(d)
          const sc = t === 'gravel' ? 0.65 : 1.1
          for (const side of [-1, 1]) {
            this.instance(v.bushes, nb++, wx(cx + centerAt(d) * 300 + side * (PATH_HALF * 300 + 36)), 0.34, wz(yOf(d)), sc, sc, sc, 0x3f8f47)
          }
        }
        this.finishBatch(v.land, nl)
        this.finishBatch(v.road, nr)
        this.finishBatch(v.bushes, nb)

        v.gates.forEach((g, k) => {
          const y = yOf((k + 1) * run.legLen)
          g.visible = y > -300 && y < 1100
          if (g.visible) g.position.set(wx(cx), 0, wz(y))
        })

        while (v.rocks.length < run.rocks.length) {
          this.rockGeo ??= new THREE.DodecahedronGeometry(0.76, 1)
          this.rockMat ??= new THREE.MeshStandardMaterial({ color: 0x6b645e, roughness: 0.78, flatShading: true })
          const m = new THREE.Mesh(this.rockGeo, this.rockMat)
          m.castShadow = true
          v.root.add(m)
          v.rocks.push(m)
        }
        v.rocks.forEach((m, k) => {
          const rock = run.rocks[k]
          m.visible = !!rock && yOf(rock.d) > -260 && yOf(rock.d) < 1080
          if (rock) {
            m.position.set(wx(cx + rock.x * 300), 0.7, wz(yOf(rock.d)))
            m.rotation.x = rock.traveled * 0.6
          }
        })

        const id = L.runner(run)
        const runnerX = wx(cx + run.x * 300)
        const runnerZ = wz(840)
        v.chars.forEach((ch, pid) => {
          ch.root.visible = pid === id
          if (pid !== id) return
          ch.root.position.set(runnerX, 0.2, runnerZ)
          ch.setFacing(Math.PI)
          ch.setAnimation(run.finishedAt !== null ? 'victory' : now < run.stunUntil ? 'hit' : L.stick(id).y > 0 ? 'run' : 'idle')
          ch.update(dt)
        })

        // 第三人稱斜後方追拍：緊跟跑者左右與奔跑動感
        const k = dt === 0 ? 1 : Math.min(1, dt * 7)
        v.camX += (runnerX - v.camX) * k
        const forwardBoost = L.stick(id).y > 0.2 ? -0.6 : 0
        const x0 = i * 1020
        const vw = 900
        const vx = Math.round(x0 * sx)
        const vwPx = Math.max(1, Math.round(vw * sx))
        const vhPx = Math.max(1, Math.round(1080 * sy))
        v.cam.aspect = vwPx / vhPx
        v.cam.position.set(v.camX, 8.2, runnerZ + 9.8 + forwardBoost)
        v.cam.lookAt(v.camX * 0.92 + wx(cx) * 0.08, 0.8, runnerZ - 5.2)
        v.cam.updateProjectionMatrix()

        r.setViewport(vx, 0, vwPx, vhPx)
        r.setScissor(vx, 0, vwPx, vhPx)
        r.render(this.engine.scene, v.cam)
      })
    } finally {
      r.setScissorTest(false)
      r.setViewport(0, 0, size.x, size.y)
      this.lanes.forEach((l) => (l.root.visible = true))
      this.engine.captureCharacterAudit()
    }
  }

  dispose() {
    this.disposed = true
    this.assets.dispose()
    this.engine.dispose()
  }
}
