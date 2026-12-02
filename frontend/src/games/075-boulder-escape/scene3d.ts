import * as THREE from 'three'
import { three } from '@/sdk'
import { BOULDER_CY, BOULDER_RADIUS, LANE_COUNT, LANE_H, TRACK_H, TRACK_TOP, type TrackItem } from './logic'

/**
 * 2D 邏輯座標（1920×1080 畫布像素）→ 3D 世界座標。
 * 2D 的「往右跑」（+x）= 3D 往前（-Z，遠離鏡頭）；2D 的車道 +y（往下）= 3D +X（畫面右側）。
 * 鏡頭在巨石後上方，跑道以 logic 的捲動速度往鏡頭方向流動。
 */
export const WORLD_SCALE = 1 / 64
export const ORIGIN_X = 960
export const toWorldX = (y: number) => (y - BOULDER_CY) * WORLD_SCALE
export const toWorldZ = (x: number) => -(x - ORIGIN_X) * WORLD_SCALE
export const toWorldLen = (v: number) => v * WORLD_SCALE
export const HALF_TRACK = toWorldLen(TRACK_H / 2)
export const BOULDER_R_W = toWorldLen(BOULDER_RADIUS)

const SCROLL_NEAR = 30
const SCROLL_FAR = -46
const SCROLL_SPAN = SCROLL_NEAR - SCROLL_FAR

function toonMat(color: number, roughness = 0.7, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface BoulderEscapeSceneRefs {
  root: THREE.Group
  boulder: THREE.Group
  boulderSpin: THREE.Group
  itemLayer: THREE.Group
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  /** 依捲動距離（世界單位）讓路面標線、兩側岩壁與樹木往鏡頭流動 */
  scrollDecor(dz: number): void
  updateAmbient(dt: number, t: number): void
  /** 依 logic 物件建立 3D 障礙（樹樁／岩石／泥潭／加速墊） */
  createItem(item: TrackItem): THREE.Object3D
}

export function buildBoulderEscapeScene(random: () => number): BoulderEscapeSceneRefs {
  const root = new THREE.Group()

  // ── 地面：兩側草坡 + 中央土石山道 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), toonMat(0x8ccf6a, 0.95))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.05
  grass.receiveShadow = true
  root.add(grass)

  const road = new THREE.Mesh(new THREE.BoxGeometry(HALF_TRACK * 2, 0.1, SCROLL_SPAN + 20), toonMat(0xdcb27c, 0.95))
  road.position.set(0, -0.04, (SCROLL_NEAR + SCROLL_FAR) / 2)
  road.receiveShadow = true
  root.add(road)

  // 路肩石緣
  const curbMat = toonMat(0xa47148, 0.85)
  for (const s of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, SCROLL_SPAN + 20), curbMat)
    curb.position.set(s * (HALF_TRACK + 0.17), 0.1, (SCROLL_NEAR + SCROLL_FAR) / 2)
    curb.receiveShadow = true
    root.add(curb)
  }

  // ── 會流動的裝飾：車道虛線、兩側岩壁、樹木 ──
  const scrollers: THREE.Object3D[] = []
  const dashMat = toonMat(0xf1d7a8, 0.9)
  const dashGeo = new THREE.BoxGeometry(0.1, 0.02, 1.2)
  for (let lane = 1; lane < LANE_COUNT; lane++) {
    const x = toWorldX(TRACK_TOP + lane * LANE_H)
    for (let z = SCROLL_FAR; z < SCROLL_NEAR; z += 2.6) {
      const d = new THREE.Mesh(dashGeo, dashMat)
      d.position.set(x, 0.02, z)
      root.add(d)
      scrollers.push(d)
    }
  }

  const rockMats = [toonMat(0xb45f3a, 0.9), toonMat(0xc97b4a, 0.9), toonMat(0x9c5133, 0.9)]
  const cliffGeo = new THREE.DodecahedronGeometry(1, 0)
  for (const s of [-1, 1]) {
    for (let z = SCROLL_FAR; z < SCROLL_NEAR; z += 3.2) {
      const h = 2.5 + random() * 4.5
      const rock = new THREE.Mesh(cliffGeo, rockMats[Math.floor(random() * rockMats.length)])
      rock.scale.set(1.8 + random() * 1.2, h, 1.8 + random() * 0.8)
      rock.position.set(s * (HALF_TRACK + 2.6 + random() * 1.5), h * 0.45, z + random())
      rock.rotation.y = random() * Math.PI
      rock.castShadow = true
      root.add(rock)
      scrollers.push(rock)
    }
    for (let z = SCROLL_FAR; z < SCROLL_NEAR; z += 7) {
      const t = three.createTree(s * (HALF_TRACK + 6.5 + random() * 3), z + random() * 3, 1.1 + random() * 0.4)
      root.add(t)
      scrollers.push(t)
    }
  }

  // 遠景山峰（不流動）
  const peakMat = toonMat(0x8d6e63, 0.9)
  const snowMat = toonMat(0xffffff, 0.6)
  for (const [px, pz, ph] of [
    [-22, -70, 26],
    [0, -80, 34],
    [24, -72, 28],
    [-40, -60, 20],
    [42, -62, 22],
  ]) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(ph * 0.7, ph, 6), peakMat)
    peak.position.set(px, ph / 2 - 1, pz)
    root.add(peak)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(ph * 0.22, ph * 0.3, 6), snowMat)
    cap.position.set(px, ph - 1 - ph * 0.15, pz)
    root.add(cap)
  }

  // ── 巨型滾石 ──
  const boulder = new THREE.Group()
  const boulderSpin = new THREE.Group()
  boulder.add(boulderSpin)
  const stoneMat = toonMat(0x8a7f74, 0.85)
  const stoneDark = toonMat(0x6b625a, 0.9)
  const core = new THREE.Mesh(new THREE.DodecahedronGeometry(BOULDER_R_W, 1), stoneMat)
  core.castShadow = true
  boulderSpin.add(core)
  // 表面凸塊與裂紋（讓滾動看得出來）
  const lumpGeo = new THREE.DodecahedronGeometry(1, 0)
  for (let i = 0; i < 14; i++) {
    const u = random() * 2 - 1
    const a = random() * Math.PI * 2
    const r = Math.sqrt(1 - u * u)
    const dir = new THREE.Vector3(r * Math.cos(a), u, r * Math.sin(a))
    const lump = new THREE.Mesh(lumpGeo, i % 3 === 0 ? stoneDark : stoneMat)
    lump.scale.setScalar(0.9 + random() * 0.9)
    lump.position.copy(dir.multiplyScalar(BOULDER_R_W * 0.93))
    lump.castShadow = true
    boulderSpin.add(lump)
  }
  // 苔蘚色帶
  const moss = new THREE.Mesh(new THREE.TorusGeometry(BOULDER_R_W * 0.98, 0.35, 5, 16), toonMat(0x6a8f3c, 0.9))
  moss.rotation.y = Math.PI / 2
  boulderSpin.add(moss)
  root.add(boulder)

  const itemLayer = new THREE.Group()
  root.add(itemLayer)

  // ── 障礙物共用幾何／材質 ──
  const stumpMat = toonMat(0x8d5a2b, 0.85)
  const stumpTopMat = toonMat(0xe0b47a, 0.8)
  const rockItemMat = toonMat(0x868e96, 0.85)
  const rockItemMat2 = toonMat(0xa5a39b, 0.85)
  const footMat = new THREE.MeshStandardMaterial({ color: 0x8b5e34, roughness: 1, transparent: true, opacity: 0.45, depthWrite: false })
  const mudMat = toonMat(0x6e4726, 0.4)
  const mudBubbleMat = toonMat(0x8a5a32, 0.4)
  const boostMat = new THREE.MeshStandardMaterial({ color: 0xffd43b, emissive: 0xffb300, emissiveIntensity: 0.6, flatShading: true })
  const boostBaseMat = toonMat(0xf08c00, 0.5)
  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const stumpGeo = new THREE.CylinderGeometry(0.46, 0.52, 1, 8)
  const stumpTopGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.04, 8)
  const rootGeo = new THREE.ConeGeometry(0.14, 0.5, 4)
  const rockGeo = new THREE.DodecahedronGeometry(0.5, 0)
  const mudGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.06, 10)
  const bubbleGeo = new THREE.SphereGeometry(0.12, 6, 4)
  const arrowShape = new THREE.Shape()
  arrowShape.moveTo(0, 0.5)
  arrowShape.lineTo(0.42, 0.02)
  arrowShape.lineTo(0.16, 0.02)
  arrowShape.lineTo(0.16, -0.5)
  arrowShape.lineTo(-0.16, -0.5)
  arrowShape.lineTo(-0.16, 0.02)
  arrowShape.lineTo(-0.42, 0.02)
  arrowShape.closePath()
  const arrowGeo = new THREE.ExtrudeGeometry(arrowShape, { depth: 0.06, bevelEnabled: false })
  arrowGeo.rotateX(-Math.PI / 2) // 箭頭尖端朝 -Z（往前）

  function createItem(item: TrackItem): THREE.Object3D {
    const g = new THREE.Group()
    const w = toWorldLen(item.h) // 2D 高（車道方向）→ 3D X 寬
    const d = toWorldLen(item.w) // 2D 寬（前進方向）→ 3D Z 深
    if (item.kind === 'crate') {
      // 判定範圍：地上淡色方形底印（與 logic 的矩形完全相同）
      const foot = new THREE.Mesh(unitBox, footMat)
      foot.scale.set(w, 0.02, d)
      foot.position.y = 0.02
      g.add(foot)
      if (item.id % 2 === 0) {
        // 樹樁
        const h = 0.9 + (item.id % 3) * 0.2
        const stump = new THREE.Mesh(stumpGeo, stumpMat)
        stump.scale.set(w, h, d)
        stump.position.y = h / 2
        stump.castShadow = true
        g.add(stump)
        const top = new THREE.Mesh(stumpTopGeo, stumpTopMat)
        top.scale.set(w, 1, d)
        top.position.y = h + 0.02
        g.add(top)
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.4
          const rootMesh = new THREE.Mesh(rootGeo, stumpMat)
          rootMesh.position.set(Math.cos(a) * w * 0.48, 0.15, Math.sin(a) * d * 0.48)
          rootMesh.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1)
          g.add(rootMesh)
        }
      } else {
        // 岩石堆
        const big = new THREE.Mesh(rockGeo, item.id % 3 === 0 ? rockItemMat2 : rockItemMat)
        big.scale.set(w * 0.98, 1.3, d * 0.98)
        big.position.y = 0.55
        big.rotation.y = item.id * 0.7
        big.castShadow = true
        g.add(big)
        const small = new THREE.Mesh(rockGeo, rockItemMat2)
        small.scale.set(w * 0.45, 0.7, d * 0.45)
        small.position.set(w * 0.22, 1.05, -d * 0.1)
        g.add(small)
      }
    } else if (item.kind === 'mud') {
      const mud = new THREE.Mesh(mudGeo, mudMat)
      mud.scale.set(w, 1, d)
      mud.position.y = 0.03
      mud.receiveShadow = true
      g.add(mud)
      for (let k = 0; k < 4; k++) {
        const b = new THREE.Mesh(bubbleGeo, mudBubbleMat)
        b.position.set((((item.id * 7 + k * 3) % 10) / 10 - 0.5) * w * 0.6, 0.06, (k / 3 - 0.5) * d * 0.6)
        b.scale.set(1, 0.5, 1)
        g.add(b)
      }
    } else {
      const base = new THREE.Mesh(unitBox, boostBaseMat)
      base.scale.set(w, 0.05, d)
      base.position.y = 0.03
      g.add(base)
      for (let k = 0; k < 2; k++) {
        const ar = new THREE.Mesh(arrowGeo, boostMat)
        ar.scale.set(w * 0.8, 1, d * 0.45)
        ar.position.set(0, 0.06, (k - 0.5) * d * 0.45)
        g.add(ar)
      }
    }
    itemLayer.add(g)
    return g
  }

  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
  root.add(podium.group)

  // 鏡頭：巨石後上方、往前俯瞰整條山道（滾石只露出上緣）
  const camPos = new THREE.Vector3(0, 27, 18.5)
  const camLook = new THREE.Vector3(0, 0, -1.5)
  const introCamPos = new THREE.Vector3(13, 8, -14)
  const introCamLook = new THREE.Vector3(0, 3, 8)

  return {
    root,
    boulder,
    boulderSpin,
    itemLayer,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    createItem,
    scrollDecor(dz: number) {
      for (const o of scrollers) {
        o.position.z += dz
        if (o.position.z > SCROLL_NEAR) o.position.z -= SCROLL_SPAN
      }
    },
    updateAmbient() {},
  }
}
