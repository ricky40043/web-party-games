import * as THREE from 'three'
import { three } from '@/sdk'
import { ARENA_CX, ARENA_CY, ARENA_R, ARM_HALF_WIDTH, TOWER_R } from './logic'

/**
 * 2D 邏輯座標（1920×1080 畫布，像素）→ 3D 世界座標。
 * 畫布 +x → 世界 +X；畫布 +y（往下）→ 世界 +Z（朝向鏡頭）。
 * 俯視時左右、上下與旋轉方向（順／逆時針）都與 2D 版一致。
 */
export const WORLD_SCALE = 1 / 40
export const toWorldX = (x: number) => (x - ARENA_CX) * WORLD_SCALE
export const toWorldZ = (y: number) => (y - ARENA_CY) * WORLD_SCALE

export const ARENA_R_W = ARENA_R * WORLD_SCALE
export const TOWER_R_W = TOWER_R * WORLD_SCALE
/** 橫臂判定段：TOWER_R → ARENA_R - 8（與 logic.step 相同） */
export const ARM_START_W = TOWER_R * WORLD_SCALE
export const ARM_END_W = (ARENA_R - 8) * WORLD_SCALE
/** 橫臂高度（低臂：貼地掃過，必須跳躍越過） */
export const ARM_Y = 0.42
export const ARM_THICK = ARM_HALF_WIDTH * 2 * WORLD_SCALE
export const GHOST_COUNT = 4

export interface ArmRig {
  pivot: THREE.Group
  bodyMat: THREE.MeshStandardMaterial
  stripeMat: THREE.MeshStandardMaterial
  chevrons: THREE.Group
  chevronMat: THREE.MeshStandardMaterial
  ghosts: THREE.Mesh[]
  ghostMats: THREE.MeshBasicMaterial[]
  roller: THREE.Mesh
  /** 殘影中心到圓心的距離（殘影直接掛在場景根節點，依角度擺放） */
  ghostMid: number
}

export interface SpinDodgeSceneRefs {
  root: THREE.Group
  arms: [ArmRig, ArmRig]
  hubCap: THREE.Group
  hubCoreMat: THREE.MeshStandardMaterial
  rimMat: THREE.MeshStandardMaterial
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  updateAmbient(dt: number, t: number): void
}

function toonMat(color: number, roughness = 0.6, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function buildArm(
  colorMain: number,
  colorStripe: number,
  shared: { boltMat: THREE.Material; darkMat: THREE.Material },
): ArmRig {
  const pivot = new THREE.Group()
  const len = ARM_END_W - ARM_START_W + 0.1
  const midX = ARM_START_W - 0.05 + len / 2

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorMain,
    roughness: 0.42,
    metalness: 0.35,
    flatShading: true,
    emissive: colorMain,
    emissiveIntensity: 0.12,
    transparent: true,
    opacity: 1,
  })
  const stripeMat = new THREE.MeshStandardMaterial({
    color: colorStripe,
    roughness: 0.5,
    metalness: 0.2,
    flatShading: true,
    transparent: true,
    opacity: 1,
  })

  // 主橫樑（八角柱，躺平沿 +X）
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(ARM_THICK * 0.62, ARM_THICK * 0.62, len, 8), bodyMat)
  beam.rotation.z = Math.PI / 2
  beam.position.set(midX, ARM_Y, 0)
  beam.castShadow = true
  pivot.add(beam)

  // 警示斜紋套環
  const ringGeo = new THREE.CylinderGeometry(ARM_THICK * 0.68, ARM_THICK * 0.68, 0.32, 8)
  const segs = 9
  for (let i = 0; i < segs; i++) {
    const ring = new THREE.Mesh(ringGeo, stripeMat)
    ring.rotation.z = Math.PI / 2
    ring.position.set(ARM_START_W + 0.6 + (i / (segs - 1)) * (len - 1.4), ARM_Y, 0)
    pivot.add(ring)
  }

  // 頂部機械螺栓
  const boltGeo = new THREE.OctahedronGeometry(0.11, 0)
  for (let i = 0; i < 6; i++) {
    const bolt = new THREE.Mesh(boltGeo, shared.boltMat)
    bolt.position.set(ARM_START_W + 1.0 + i * (len - 2) / 5, ARM_Y + ARM_THICK * 0.62, 0)
    pivot.add(bolt)
  }

  // 末端滾輪
  const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.36, 10), shared.darkMat)
  roller.rotation.z = Math.PI / 2
  roller.position.set(ARM_END_W + 0.08, 0.5, 0)
  roller.castShadow = true
  pivot.add(roller)
  const hubcap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.4, 8), bodyMat)
  roller.add(hubcap)

  // 旋轉方向箭頭（貼地，位於橫臂前進側；index.ts 依 dir 切換 z 方向）
  const chevronMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: colorMain,
    emissiveIntensity: 0.7,
    transparent: true,
    opacity: 0.85,
    flatShading: true,
  })
  const chevrons = new THREE.Group()
  const chevGeo = new THREE.ConeGeometry(0.32, 0.6, 3)
  for (const d of [ARM_START_W + 3.2, ARM_START_W + 6.4]) {
    for (let k = 0; k < 2; k++) {
      const c = new THREE.Mesh(chevGeo, chevronMat)
      // 圓錐尖端朝 +Z（前進側）
      c.rotation.x = Math.PI / 2
      c.scale.set(1, 1, 0.35)
      c.position.set(d, 0.08, 1.0 + k * 0.62)
      chevrons.add(c)
    }
  }
  pivot.add(chevrons)

  // 風切殘影（平面扇片，越轉越快越明顯）
  const ghosts: THREE.Mesh[] = []
  const ghostMats: THREE.MeshBasicMaterial[] = []
  const ghostGeo = new THREE.BoxGeometry(len, ARM_THICK * 0.9, ARM_THICK * 1.3)
  for (let i = 0; i < GHOST_COUNT; i++) {
    const m = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xffffff : colorMain,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const g = new THREE.Mesh(ghostGeo, m)
    g.visible = false
    ghosts.push(g)
    ghostMats.push(m)
  }

  return { pivot, bodyMat, stripeMat, chevrons, chevronMat, ghosts, ghostMats, roller, ghostMid: midX }
}

/**
 * 064 旋轉臂閃避：陽光草原上的圓形機械擂台，中央塔座帶動兩根低多邊形旋轉臂。
 */
export function buildSpinDodgeScene(random: () => number): SpinDodgeSceneRefs {
  const root = new THREE.Group()

  // ── 草地與遠景 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), toonMat(0x7ccf6a, 0.95))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.62
  grass.receiveShadow = true
  root.add(grass)

  const hillMat = toonMat(0x4ade80, 0.9)
  for (const [hx, hz, hr, hh] of [
    [-40, -36, 18, 7],
    [-12, -44, 22, 9],
    [22, -40, 20, 8],
    [44, -28, 16, 6],
    [-50, 6, 15, 6],
    [50, 8, 15, 6],
  ]) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), hillMat)
    hill.scale.set(1.2, hh / hr, 0.9)
    hill.position.set(hx, -2.5, hz)
    root.add(hill)
  }

  // ── 圓形擂台 ──
  const base = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R_W + 0.7, ARENA_R_W + 1.1, 0.6, 36), toonMat(0x64748b, 0.7))
  base.position.y = -0.32
  base.receiveShadow = true
  root.add(base)

  // 地板：交錯色塊扇形（16 片）
  const floorA = toonMat(0xfde68a, 0.75)
  const floorB = toonMat(0xfcd34d, 0.75)
  const sectors = 16
  for (let i = 0; i < sectors; i++) {
    const geo = new THREE.CylinderGeometry(ARENA_R_W, ARENA_R_W, 0.08, 4, 1, false, (i / sectors) * Math.PI * 2, (Math.PI * 2) / sectors)
    const m = new THREE.Mesh(geo, i % 2 === 0 ? floorA : floorB)
    m.position.y = -0.04
    m.receiveShadow = true
    root.add(m)
  }

  // 同心刻度環
  const ringLineMat = toonMat(0xf59e0b, 0.6)
  for (const r of [160, 260, 360]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * WORLD_SCALE, 0.05, 4, 48), ringLineMat)
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.01
    root.add(ring)
  }

  // 發光外框（雙臂啟動時變色）
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    flatShading: true,
  })
  const rim = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R_W + 0.2, 0.22, 6, 48), rimMat)
  rim.rotation.x = Math.PI / 2
  rim.position.y = 0.05
  root.add(rim)

  // 外圍彩色護欄樁
  const postColors = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]
  const postGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.7, 6)
  const postMats = postColors.map((c) => toonMat(c, 0.45))
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const post = new THREE.Mesh(postGeo, postMats[i % postMats.length])
    post.position.set(Math.cos(a) * (ARENA_R_W + 0.75), 0.2, Math.sin(a) * (ARENA_R_W + 0.75))
    root.add(post)
  }

  // ── 中央機械塔座 ──
  const towerMat = toonMat(0x475569, 0.45, 0.4)
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(TOWER_R_W * 0.92, TOWER_R_W, 1.1, 12), towerMat)
  tower.position.y = 0.55
  tower.castShadow = true
  root.add(tower)
  const towerRing = new THREE.Mesh(new THREE.TorusGeometry(TOWER_R_W, 0.12, 6, 24), toonMat(0x22d3ee, 0.35, 0.3))
  towerRing.rotation.x = Math.PI / 2
  towerRing.position.y = 0.12
  root.add(towerRing)

  const hubCap = new THREE.Group()
  hubCap.position.y = 1.1
  root.add(hubCap)
  const hubCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffc12e,
    emissive: 0xffc12e,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.3,
    flatShading: true,
  })
  const gear = new THREE.Mesh(new THREE.CylinderGeometry(TOWER_R_W * 0.66, TOWER_R_W * 0.66, 0.36, 10), hubCoreMat)
  gear.position.y = 0.18
  gear.castShadow = true
  hubCap.add(gear)
  const toothGeo = new THREE.BoxGeometry(0.3, 0.3, 0.3)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const tooth = new THREE.Mesh(toothGeo, hubCoreMat)
    tooth.position.set(Math.cos(a) * TOWER_R_W * 0.72, 0.18, Math.sin(a) * TOWER_R_W * 0.72)
    tooth.rotation.y = -a
    hubCap.add(tooth)
  }
  const dome = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), toonMat(0xffffff, 0.3, 0.2))
  dome.position.y = 0.55
  hubCap.add(dome)

  // ── 兩根旋轉臂 ──
  const shared = { boltMat: toonMat(0xe2e8f0, 0.3, 0.5), darkMat: toonMat(0x334155, 0.5, 0.3) }
  const arm1 = buildArm(0xffb020, 0x1f2937, shared)
  const arm2 = buildArm(0xff4d94, 0xffffff, shared)
  for (const a of [arm1, arm2]) {
    root.add(a.pivot)
    for (const gh of a.ghosts) root.add(gh)
  }

  // ── 裝飾：樹、氣球、白雲 ──
  for (const [tx, tz, ts] of [
    [-19, -12, 1.3],
    [-21, 2, 1.15],
    [-17, 11, 1.1],
    [19, -12, 1.25],
    [21, 2, 1.2],
    [17, 11, 1.05],
    [-8, -19, 1.2],
    [8, -19, 1.3],
  ]) {
    const t = three.createTree(tx, tz, ts)
    t.position.y = -0.6
    root.add(t)
  }
  for (const [bx, bz, off] of [
    [-15, -9, 0],
    [15, -9, 2],
  ]) {
    const b = three.createBalloonPost(bx, bz, off)
    b.position.y = -0.6
    root.add(b)
  }

  const clouds: { mesh: THREE.Group; speed: number }[] = []
  const cloudMat = toonMat(0xffffff, 0.9)
  const puffGeo = new THREE.DodecahedronGeometry(1.4, 1)
  for (let i = 0; i < 7; i++) {
    const cg = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat)
      puff.position.set((k - 1) * 1.6, k === 1 ? 0.4 : 0, 0)
      puff.scale.set(1.2, 0.7, 0.9)
      cg.add(puff)
    }
    cg.position.set(-45 + i * 14 + random() * 4, 16 + (i % 3) * 3, -30 - (i % 3) * 7)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.6 + (i % 4) * 0.25 })
  }

  // ── 頒獎台 ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
  root.add(podium.group)

  // ── 相機：前上方俯瞰，整個擂台入鏡（底部留排名列空間） ──
  const camLook = new THREE.Vector3(0, 0, 2.2)
  const camPos = new THREE.Vector3(0, 26, 20)
  const introCamPos = new THREE.Vector3(14, 12, 20)
  const introCamLook = new THREE.Vector3(0, 1, 0)

  return {
    root,
    arms: [arm1, arm2],
    hubCap,
    hubCoreMat,
    rimMat,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    updateAmbient(dt: number) {
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt
        if (c.mesh.position.x > 55) c.mesh.position.x = -55
      }
    },
  }
}
