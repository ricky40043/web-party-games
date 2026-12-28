import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import type { Branch, Side } from './logic'

export const VISIBLE_SEGS = 7
const POOL_SEGS = VISIBLE_SEGS + 1
export const SEG_H = 1.24
export const TRUNK_R = 0.68
export const STUMP_H = 0.62
export const PLAYER_OFFSET_X = 1.68

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.65, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface SegmentSlot {
  group: THREE.Group
  trunkMesh: THREE.Mesh
  leftBranch: THREE.Group
  rightBranch: THREE.Group
}

export interface TreeTower {
  playerId: string
  playerIndex: number
  x: number
  root: THREE.Group
  trunkStack: THREE.Group
  slots: SegmentSlot[]
  ringMat: THREE.MeshStandardMaterial
  staminaFill: THREE.Mesh
  staminaMat: THREE.MeshStandardMaterial
  axePivot: THREE.Group
  stunStars: THREE.Group
  dropOffset: number
  shakeTimer: number
  swingTimer: number
  swingSide: Side
}

interface FlyingLog {
  mesh: THREE.Group
  vx: number
  vy: number
  vz: number
  rx: number
  ry: number
  rz: number
  life: number
  maxLife: number
}

interface CloudRef {
  mesh: THREE.Group
  speed: number
}

interface FlagRef {
  mesh: THREE.Mesh
  phase: number
}

export interface LumberSceneRefs {
  root: THREE.Group
  towers: Map<string, TreeTower>
  spacing: number
  totalSpan: number
  baseCamPos: THREE.Vector3
  baseCamLook: THREE.Vector3
  updateAmbient(dt: number, t: number): void
  spawnFlyingLog(x: number, side: Side, branch: Branch, parity: number): void
  updateFlyingLogs(dt: number): void
  dispose(): void
}

/** 建立一枝立體茂密綠葉樹枝（dir = -1 向左，+1 向右） */
function createBranchMesh(dir: -1 | 1): THREE.Group {
  const g = new THREE.Group()

  // 主木枝（略微上揚）
  const arm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.22, 1.55, 6),
    toonMat(0x7c4a1f, 0.85),
  )
  arm.rotation.z = dir * -1.35
  arm.position.set(dir * (TRUNK_R + 0.65), 0.08, 0)
  arm.castShadow = true
  arm.receiveShadow = true
  g.add(arm)

  // 茂密立體綠葉團（多顆 Low Poly 幾何交錯，高辨識度）
  const leafDark = toonMat(0x15803d, 0.72)
  const leafMid = toonMat(0x22c55e, 0.68)
  const leafBright = toonMat(0x4ade80, 0.65)

  const puffs: [number, number, number, number, THREE.Material][] = [
    [TRUNK_R + 1.15, 0.28, 0.0, 0.56, leafDark],
    [TRUNK_R + 1.58, 0.34, 0.16, 0.46, leafMid],
    [TRUNK_R + 1.48, 0.24, -0.22, 0.42, leafMid],
    [TRUNK_R + 0.88, 0.36, 0.18, 0.36, leafBright],
    [TRUNK_R + 1.78, 0.46, 0.0, 0.32, leafBright],
  ]
  for (const [px, py, pz, r, mat] of puffs) {
    const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat)
    leaf.position.set(dir * px, py, pz)
    leaf.castShadow = true
    leaf.receiveShadow = true
    g.add(leaf)
  }
  // 往後斜，樹葉在角色身後，不擋住人和斧頭；左右位置不變
  g.rotation.y = dir * 0.42

  return g
}

/** 建立一支 3D 卡通伐木斧頭 */
function createCartoonAxe(): THREE.Group {
  const pivot = new THREE.Group()

  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.065, 1.05, 6),
    toonMat(0xa16207, 0.78),
  )
  handle.position.set(0, 0.42, 0)
  handle.castShadow = true
  pivot.add(handle)

  // 握把紅帶
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.072, 0.24, 6),
    toonMat(0xef4444, 0.55),
  )
  grip.position.set(0, 0.08, 0)
  pivot.add(grip)

  // 銀亮金屬斧頭刃（雙層做出銳利楔形感）
  const metalMat = toonMat(0xe2e8f0, 0.28, 0.45)
  const edgeMat = toonMat(0xffffff, 0.18, 0.55)

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.44), metalMat)
  head.position.set(0, 0.84, 0.14)
  head.castShadow = true
  pivot.add(head)

  const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.1, 0.36, 4), edgeMat)
  blade.rotation.x = Math.PI / 2
  blade.rotation.z = Math.PI / 4
  blade.scale.set(0.55, 1.0, 1.15)
  blade.position.set(0, 0.84, 0.36)
  blade.castShadow = true
  pivot.add(blade)

  return pivot
}

/** 建立頭頂暈眩金星環 */
function createStunStars(): THREE.Group {
  const g = new THREE.Group()
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.75,
    roughness: 0.25,
    flatShading: true,
  })
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), starMat)
    star.position.set(Math.cos(a) * 0.58, 0, Math.sin(a) * 0.58)
    g.add(star)
  }
  g.visible = false
  return g
}

/** 建立錐形 Low Poly 松樹 */
function createPineTree(x: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.scale.setScalar(scale)

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 1.6, 6), toonMat(0x78350f, 0.88))
  trunk.position.y = 0.8
  trunk.castShadow = true
  g.add(trunk)

  const colors = [0x15803d, 0x16a34a, 0x22c55e]
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(1.55 - i * 0.34, 2.1 - i * 0.2, 7),
      toonMat(colors[i], 0.76),
    )
    cone.position.y = 2.1 + i * 1.15
    cone.castShadow = true
    g.add(cone)
  }
  return g
}

/** 建立 Low Poly 白雲 */
function createCloud(scale = 1): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0xffffff, 0.9)
  const parts: [number, number, number, number][] = [
    [0, 0, 0, 1.3],
    [-1.1, -0.2, 0.1, 0.95],
    [1.15, -0.15, -0.1, 1.0],
    [0.35, 0.45, 0.15, 0.85],
  ]
  for (const [x, y, z, r] of parts) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat)
    m.position.set(x, y, z)
    g.add(m)
  }
  g.scale.setScalar(scale)
  return g
}

/** 建立伐木場裝飾木頭堆 */
function createLogPile(x: number, z: number, rotY = 0): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotY
  const mat = toonMat(0x9a5b2c, 0.85)
  const offsets: [number, number][] = [
    [-0.36, 0.24],
    [0.36, 0.24],
    [0, 0.72],
  ]
  for (const [ox, oy] of offsets) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.8, 7), mat)
    log.rotation.z = Math.PI / 2
    log.position.set(0, oy, ox)
    log.castShadow = true
    log.receiveShadow = true
    g.add(log)
  }
  return g
}

/**
 * 建立 013 伐木衝刺的「3D 陽光森林伐木嘉年華」場景。
 * 動態適配 1～8 人，確保所有樹幹塔與左右樹枝滿版清晰。
 */
export function buildLumberScene(
  players: RosterPlayer[],
  random: () => number,
): LumberSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const spacing = n <= 4 ? 5.3 : n <= 6 ? 4.9 : 4.55
  const totalSpan = (n - 1) * spacing

  // ── 1. 廣闊翠綠草地與伐木嘉年華木屑廣場 ──
  const grass = new THREE.Mesh(
    new THREE.CylinderGeometry(95, 95, 1.2, 32),
    toonMat(0x52b755, 0.88),
  )
  grass.position.y = -0.6
  grass.receiveShadow = true
  root.add(grass)

  // 中央橢圓泥土/木屑廣場平台（依人數自動拉寬）
  const arenaHalfW = Math.max(8, totalSpan * 0.5 + 5.8)
  const arenaGeo = new THREE.CylinderGeometry(1, 1.04, 0.16, 28)
  arenaGeo.scale(arenaHalfW, 1, 6.2)
  const arena = new THREE.Mesh(arenaGeo, toonMat(0xd9b382, 0.92))
  arena.position.set(0, 0.04, 0.2)
  arena.receiveShadow = true
  root.add(arena)

  // 廣場草皮邊框飾環
  const rimGeo = new THREE.CylinderGeometry(1, 1.02, 0.08, 28)
  rimGeo.scale(arenaHalfW + 0.55, 1, 6.75)
  const rim = new THREE.Mesh(rimGeo, toonMat(0x86efac, 0.85))
  rim.position.set(0, 0.0, 0.2)
  rim.receiveShadow = true
  root.add(rim)

  // ── 2. 遠方群山 ──
  const mountainMat = toonMat(0x2f855a, 0.88)
  const mountainLight = toonMat(0x38a169, 0.85)
  const snowMat = toonMat(0xf1f5f9, 0.8)
  for (let i = 0; i < 14; i++) {
    const angle = -Math.PI * 0.92 + (i / 13) * Math.PI * 0.84
    const dist = 54 + (i % 3) * 10
    const h = 16 + (i % 4) * 5.5
    const r = 13 + (i % 3) * 3.5
    const mt = new THREE.Group()
    mt.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist - 6)
    const body = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), i % 2 ? mountainMat : mountainLight)
    body.position.y = h / 2 - 0.5
    mt.add(body)
    if (h > 21) {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.34, h * 0.32, 6), snowMat)
      cap.position.y = h * 0.84 - 0.5
      mt.add(cap)
    }
    root.add(mt)
  }

  // ── 3. 背景松林與圓樹 ──
  const forestEdgeX = arenaHalfW + 4.5
  for (let i = 0; i < 24; i++) {
    const t = i / 23
    const x = -forestEdgeX - 10 + t * (forestEdgeX * 2 + 20)
    const z = -9.5 - (i % 3) * 4.5 - random() * 3.5
    const sc = 0.95 + (i % 4) * 0.22
    root.add(i % 2 === 0 ? createPineTree(x, z, sc) : three.createTree(x, z, sc))
  }
  // 左右兩側前景點綴樹與原木堆
  for (const side of [-1, 1]) {
    root.add(createPineTree(side * (arenaHalfW + 3.2), -2.5, 1.25))
    root.add(three.createTree(side * (arenaHalfW + 5.2), 2.2, 1.1))
    root.add(createLogPile(side * (arenaHalfW + 1.2), 3.6, side * 0.35))
  }

  // ── 4. 木樁圍欄、氣球柱與派對彩旗 ──
  const fenceHalfW = arenaHalfW + 0.8
  const fenceZ = -5.6
  const postCount = Math.max(7, Math.round(fenceHalfW * 0.55))
  const fenceMat = toonMat(0x92400e, 0.85)
  for (let i = 0; i < postCount; i++) {
    const x = -fenceHalfW + (i / (postCount - 1)) * fenceHalfW * 2
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 1.45, 6), fenceMat)
    post.position.set(x, 0.72, fenceZ)
    post.castShadow = true
    root.add(post)
  }
  for (const ry of [0.52, 1.08]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(fenceHalfW * 2, 0.14, 0.12), toonMat(0xb45309, 0.82))
    rail.position.set(0, ry, fenceZ)
    rail.castShadow = true
    root.add(rail)
  }

  // 左右氣球柱
  root.add(three.createBalloonPost(-arenaHalfW - 0.6, -4.6, 0))
  root.add(three.createBalloonPost(arenaHalfW + 0.6, -4.6, 3))
  root.add(three.createBalloonPost(-arenaHalfW - 1.4, 2.8, 2))
  root.add(three.createBalloonPost(arenaHalfW + 1.4, 2.8, 5))

  // 派對彩旗高桿與三角旗串
  const flags: FlagRef[] = []
  const bannerSpan = Math.min(42, arenaHalfW * 1.95)
  const poleY = 8.8
  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, poleY, 6), toonMat(0x78350f, 0.8))
    pole.position.set(side * (bannerSpan / 2), poleY / 2, -5.2)
    pole.castShadow = true
    root.add(pole)
  }
  const flagCount = Math.max(14, Math.round(bannerSpan * 0.85))
  for (let i = 0; i < flagCount; i++) {
    const t = (i + 0.5) / flagCount
    const fx = -bannerSpan / 2 + t * bannerSpan
    const sag = Math.sin(t * Math.PI) * 1.15
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.72, 3),
      toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.45),
    )
    flag.rotation.x = Math.PI
    flag.position.set(fx, poleY - 0.45 - sag, -5.1)
    root.add(flag)
    flags.push({ mesh: flag, phase: i * 0.55 })
  }

  // ── 5. 飄動白雲 ──
  const clouds: CloudRef[] = []
  for (let i = 0; i < 8; i++) {
    const cl = createCloud(1.4 + (i % 3) * 0.55)
    cl.position.set(-48 + i * 14, 17 + (i % 3) * 3.2, -26 - (i % 2) * 14)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.65 + (i % 3) * 0.25 })
  }

  // ── 6. 每位玩家的 3D 樹幹塔、體力條、斧頭與暈眩金星 ──
  const towers = new Map<string, TreeTower>()
  const trunkGeo = new THREE.CylinderGeometry(TRUNK_R, TRUNK_R * 1.03, SEG_H - 0.05, 10)
  const cutRingGeo = new THREE.CylinderGeometry(TRUNK_R * 0.86, TRUNK_R * 0.86, 0.04, 10)
  const barkMatA = toonMat(0x9c5f2e, 0.84)
  const barkMatB = toonMat(0xb57238, 0.84)
  const woodTopMat = toonMat(0xf3d5a5, 0.82)

  players.forEach((p, i) => {
    const x = n === 1 ? 0 : -totalSpan / 2 + i * spacing
    const towerRoot = new THREE.Group()
    towerRoot.position.set(x, 0, 0)
    root.add(towerRoot)

    // 玩家代表色地面競技圈
    const ringMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(p.hex),
      emissive: new THREE.Color(p.hex),
      emissiveIntensity: 0.2,
      roughness: 0.4,
      flatShading: true,
    })
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.11, 7, 20), ringMat)
    baseRing.rotation.x = Math.PI / 2
    baseRing.position.y = 0.14
    towerRoot.add(baseRing)

    // 厚實樹樁底座
    const stump = new THREE.Mesh(
      new THREE.CylinderGeometry(TRUNK_R * 1.06, TRUNK_R * 1.32, STUMP_H, 10),
      toonMat(0x7c461f, 0.88),
    )
    stump.position.y = STUMP_H / 2 + 0.08
    stump.castShadow = true
    stump.receiveShadow = true
    towerRoot.add(stump)

    const stumpTop = new THREE.Mesh(
      new THREE.CylinderGeometry(TRUNK_R * 0.94, TRUNK_R * 0.94, 0.04, 10),
      woodTopMat,
    )
    stumpTop.position.y = STUMP_H + 0.09
    towerRoot.add(stumpTop)

    // 樹樁前方立體 3D 體力條
    const barBg = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 0.26), toonMat(0x0f172a, 0.5))
    barBg.position.set(0, 0.24, 1.48)
    barBg.rotation.x = -0.35
    towerRoot.add(barBg)

    const staminaMat = new THREE.MeshStandardMaterial({
      color: 0x3ddc84,
      emissive: 0x22c55e,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    })
    const staminaFill = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.16, 0.18), staminaMat)
    staminaFill.position.set(0, 0.27, 1.54)
    staminaFill.rotation.x = -0.35
    towerRoot.add(staminaFill)

    // 樹幹塔堆疊（POOL_SEGS 節，支援平滑落下補位）
    const trunkStack = new THREE.Group()
    trunkStack.position.y = STUMP_H + 0.1
    towerRoot.add(trunkStack)

    const slots: SegmentSlot[] = []
    for (let k = 0; k < POOL_SEGS; k++) {
      const slotGroup = new THREE.Group()
      slotGroup.position.y = k * SEG_H + SEG_H / 2

      const trunkMesh = new THREE.Mesh(trunkGeo, k % 2 === 0 ? barkMatA : barkMatB)
      trunkMesh.castShadow = true
      trunkMesh.receiveShadow = true
      slotGroup.add(trunkMesh)

      const cap = new THREE.Mesh(cutRingGeo, woodTopMat)
      cap.position.y = (SEG_H - 0.05) / 2
      slotGroup.add(cap)

      const leftBranch = createBranchMesh(-1)
      leftBranch.visible = false
      slotGroup.add(leftBranch)

      const rightBranch = createBranchMesh(1)
      rightBranch.visible = false
      slotGroup.add(rightBranch)

      trunkStack.add(slotGroup)
      slots.push({ group: slotGroup, trunkMesh, leftBranch, rightBranch })
    }

    // 玩家專用 3D 卡通斧頭與暈眩金星（跟隨角色位置）
    const axePivot = createCartoonAxe()
    root.add(axePivot)

    const stunStars = createStunStars()
    root.add(stunStars)

    towers.set(p.id, {
      playerId: p.id,
      playerIndex: i,
      x,
      root: towerRoot,
      trunkStack,
      slots,
      ringMat,
      staminaFill,
      staminaMat,
      axePivot,
      stunStars,
      dropOffset: 0,
      shakeTimer: 0,
      swingTimer: 0,
      swingSide: 'L',
    })
  })

  // ── 7. 計算 1～8 人動態最佳正面鏡頭位置 ──
  // fov = 42°, 16:9 -> tan(21°)=0.3839, halfTanX=0.6825
  const halfW = totalSpan * 0.5 + 3.4
  const distForWidth = halfW / 0.66
  const camZ = Math.max(15.4, distForWidth + 0.9)
  const camY = 5.1 + (camZ - 15.4) * 0.14
  const baseCamPos = new THREE.Vector3(0, camY, camZ)
  const baseCamLook = new THREE.Vector3(0, 4.15, 0)

  // ── 8. 飛旋樹幹切片池 ──
  const flyingLogs: FlyingLog[] = []

  function spawnFlyingLog(x: number, side: Side, branch: Branch, parity: number) {
    const g = new THREE.Group()
    const body = new THREE.Mesh(trunkGeo, parity % 2 === 0 ? barkMatA : barkMatB)
    body.castShadow = true
    g.add(body)
    const cap = new THREE.Mesh(cutRingGeo, woodTopMat)
    cap.position.y = (SEG_H - 0.05) / 2
    g.add(cap)
    if (branch) {
      g.add(createBranchMesh(branch === 'L' ? -1 : 1))
    }

    const dir = side === 'L' ? 1 : -1
    g.position.set(x, STUMP_H + SEG_H * 0.55, 0.1)
    root.add(g)

    flyingLogs.push({
      mesh: g,
      vx: dir * (7.5 + random() * 2.5),
      vy: 4.2 + random() * 1.8,
      vz: 2.2 + random() * 1.6,
      rx: (random() - 0.5) * 8,
      ry: dir * (6 + random() * 5),
      rz: -dir * (10 + random() * 4),
      life: 0,
      maxLife: 0.58,
    })
  }

  function updateFlyingLogs(dt: number) {
    for (let i = flyingLogs.length - 1; i >= 0; i--) {
      const f = flyingLogs[i]
      f.life += dt
      if (f.life >= f.maxLife) {
        root.remove(f.mesh)
        flyingLogs.splice(i, 1)
        continue
      }
      f.vy -= 22 * dt
      f.mesh.position.x += f.vx * dt
      f.mesh.position.y = Math.max(0.3, f.mesh.position.y + f.vy * dt)
      f.mesh.position.z += f.vz * dt
      f.mesh.rotation.x += f.rx * dt
      f.mesh.rotation.y += f.ry * dt
      f.mesh.rotation.z += f.rz * dt
      const t = f.life / f.maxLife
      const sc = t > 0.65 ? Math.max(0.01, (1 - t) / 0.35) : 1
      f.mesh.scale.setScalar(sc)
    }
  }

  function updateAmbient(dt: number, t: number) {
    for (const fl of flags) {
      fl.mesh.rotation.z = Math.sin(t * 4.8 + fl.phase) * 0.24
    }
    for (const cl of clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > 62) cl.mesh.position.x = -62
    }
  }

  function dispose() {
    for (const f of flyingLogs) {
      root.remove(f.mesh)
    }
    flyingLogs.length = 0
  }

  return {
    root,
    towers,
    spacing,
    totalSpan,
    baseCamPos,
    baseCamLook,
    updateAmbient,
    spawnFlyingLog,
    updateFlyingLogs,
    dispose,
  }
}
