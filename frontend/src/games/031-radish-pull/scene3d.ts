import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { GREEN_HI, GREEN_LO, RADISHES } from './logic'

export interface PlotRefs {
  playerId: string
  index: number
  group: THREE.Group
  /** 動物站在菜圃左側的世界座標基準 */
  charBasePos: THREE.Vector3
  /** 蘿蔔中心（泥土表面）的世界座標 */
  radishWorldPos: THREE.Vector3
  /** 頭頂 HUD 提示投影用的世界座標 */
  popupWorldPos: THREE.Vector3
  /** 蘿蔔根群組（可做搖晃、拔出、彈出動畫） */
  radishRoot: THREE.Group
  radishNormalGroup: THREE.Group
  radishGoldenGroup: THREE.Group
  /** 拉繩（連接動物雙手與蘿蔔葉根） */
  ropeMesh: THREE.Mesh
  ropeMat: THREE.MeshStandardMaterial
  /** 3D 垂直張力計量柱 */
  meterFill: THREE.Mesh
  meterFillMat: THREE.MeshStandardMaterial
  meterPointer: THREE.Group
  meterPointerMat: THREE.MeshStandardMaterial
  meterGreenMat: THREE.MeshStandardMaterial
  /** 5 格收成槽標記 */
  slotPulled: THREE.Object3D[]
  slotBroken: THREE.Object3D[]
  /** 動態狀態（用於彈出/縮回過渡） */
  popInAnim: number
  recoilAnim: number
  isGolden: boolean
}

interface FlyingRadish {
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

export interface FarmSceneRefs {
  root: THREE.Group
  plots: Map<string, PlotRefs>
  windmillBlades: THREE.Group
  clouds: { mesh: THREE.Group; speed: number }[]
  balloons: { mesh: THREE.Group; phase: number; baseY: number }[]
  flyingRadishes: FlyingRadish[]
  /** 鏡頭基準參數（依人數動態適配） */
  cameraPreset: {
    introPos: THREE.Vector3
    introLook: THREE.Vector3
    playPos: THREE.Vector3
    playLook: THREE.Vector3
  }
  spawnFlyingRadish(worldPos: THREE.Vector3, golden: boolean, random: () => number): void
  update(dt: number, time: number): void
  disposeFlying(): void
}

const METER_HEIGHT = 2.6
const SOIL_TOP_Y = 0.44

function toonMat(color: number, roughness = 0.65, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

/** 建立一顆超可愛的 3D 立體大蘿蔔（普通白胖或閃亮黃金） */
function createRadishMesh(golden: boolean): THREE.Group {
  const g = new THREE.Group()

  const bodyMat = golden
    ? new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xd97706,
        emissiveIntensity: 0.25,
        roughness: 0.26,
        metalness: 0.55,
        flatShading: true,
      })
    : toonMat(0xfffbeb, 0.52, 0.04)

  const shoulderMat = golden ? toonMat(0xfde047, 0.3, 0.4) : toonMat(0xa7f3d0, 0.55)
  const leafDarkMat = toonMat(0x16a34a, 0.6)
  const leafBrightMat = toonMat(0x22c55e, 0.58)

  // 圓胖上身（泥土表面附近）
  const upper = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 1), bodyMat)
  upper.position.y = -0.18
  upper.scale.set(1.02, 0.92, 1.02)
  upper.castShadow = true
  g.add(upper)

  // 淡綠/金黃肩部
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.22, 9), shoulderMat)
  shoulder.position.y = 0.14
  shoulder.castShadow = true
  g.add(shoulder)

  // 圓錐下半身（平時埋在土裡，拔出時露出來超可愛！）
  const lower = new THREE.Mesh(new THREE.ConeGeometry(0.43, 0.95, 9), bodyMat)
  lower.rotation.x = Math.PI
  lower.position.y = -0.78
  lower.castShadow = true
  g.add(lower)

  // 可愛小鬚根
  const rootTip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 5), bodyMat)
  rootTip.rotation.x = Math.PI
  rootTip.position.y = -1.35
  g.add(rootTip)

  // 茂密翠綠葉片群（放射狀 6 片立體葉子）
  const leafGroup = new THREE.Group()
  leafGroup.position.y = 0.22
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25
    const pivot = new THREE.Group()
    pivot.rotation.y = a
    pivot.rotation.z = 0.38 + (i % 2) * 0.22

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.42, 5), leafDarkMat)
    stem.position.y = 0.2
    pivot.add(stem)

    const blade = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.24, 0),
      i % 2 === 0 ? leafBrightMat : leafDarkMat,
    )
    blade.position.y = 0.56
    blade.scale.set(0.65, 1.45, 0.42)
    blade.castShadow = true
    pivot.add(blade)

    leafGroup.add(pivot)
  }
  // 中央嫩葉心
  const centerLeaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.52, 5), leafBrightMat)
  centerLeaf.position.y = 0.34
  centerLeaf.castShadow = true
  leafGroup.add(centerLeaf)
  g.add(leafGroup)

  return g
}

/** 建立 3D 垂直張力計量柱（明確標示綠色完美拉力區間與發光指針） */
function createTensionMeter() {
  const group = new THREE.Group()

  // 底座與頂帽
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.38), toonMat(0x1e293b, 0.5))
  base.position.y = 0.08
  base.castShadow = true
  group.add(base)

  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.34), toonMat(0x1e293b, 0.5))
  cap.position.y = METER_HEIGHT + 0.19
  cap.castShadow = true
  group.add(cap)

  // 深色背景柱身
  const bg = new THREE.Mesh(new THREE.BoxGeometry(0.32, METER_HEIGHT, 0.16), toonMat(0x0f172a, 0.7))
  bg.position.set(0, METER_HEIGHT / 2 + 0.12, -0.02)
  bg.castShadow = true
  group.add(bg)

  // 白色左右邊框條（提高對比度）
  const borderMat = toonMat(0xf8fafc, 0.35)
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, METER_HEIGHT + 0.04, 0.2), borderMat)
    rail.position.set(side * 0.19, METER_HEIGHT / 2 + 0.12, 0)
    group.add(rail)
  }

  // 綠色完美拉力區間（GREEN_LO ~ GREEN_HI）
  const greenH = ((GREEN_HI - GREEN_LO) / 100) * METER_HEIGHT
  const greenCenterY = 0.12 + ((GREEN_LO + GREEN_HI) / 200) * METER_HEIGHT
  const meterGreenMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.55,
    roughness: 0.3,
    flatShading: true,
  })
  const greenZone = new THREE.Mesh(new THREE.BoxGeometry(0.38, greenH, 0.19), meterGreenMat)
  greenZone.position.set(0, greenCenterY, 0.02)
  group.add(greenZone)

  // 綠區左右鮮明標記小三角翼（遠看也能精準鎖定綠區！）
  const markerMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  })
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 4), markerMat)
    wing.rotation.z = side * (Math.PI / 2)
    wing.position.set(side * 0.3, greenCenterY, 0.06)
    group.add(wing)
  }

  // 頂端紅色危險斷繩區（GREEN_HI ~ 100）
  const redH = ((100 - GREEN_HI) / 100) * METER_HEIGHT
  const redCenterY = 0.12 + ((100 + GREEN_HI) / 200) * METER_HEIGHT
  const redZone = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, redH, 0.15),
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    }),
  )
  redZone.position.set(0, redCenterY, 0.0)
  group.add(redZone)

  // 動態上升的張力填充柱（以底部為基準縮放）
  const fillGeo = new THREE.BoxGeometry(0.24, METER_HEIGHT, 0.14)
  fillGeo.translate(0, METER_HEIGHT / 2, 0)
  const meterFillMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  })
  const meterFill = new THREE.Mesh(fillGeo, meterFillMat)
  meterFill.position.set(0, 0.12, 0.09)
  meterFill.scale.set(1, 0.001, 1)
  group.add(meterFill)

  // 發光橫向指針（隨張力上下移動）
  const meterPointer = new THREE.Group()
  meterPointer.position.set(0, 0.12, 0.15)
  const meterPointerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 0.85,
    roughness: 0.15,
  })
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.09, 0.12), meterPointerMat)
  meterPointer.add(bar)
  const tipL = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 4), meterPointerMat)
  tipL.rotation.z = -Math.PI / 2
  tipL.position.x = -0.34
  meterPointer.add(tipL)
  const tipR = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 4), meterPointerMat)
  tipR.rotation.z = Math.PI / 2
  tipR.position.x = 0.34
  meterPointer.add(tipR)
  group.add(meterPointer)

  return { group, meterFill, meterFillMat, meterPointer, meterPointerMat, meterGreenMat }
}

/** 建立紅屋頂穀倉 */
function createBarn(x: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = 0.26

  const wallMat = toonMat(0xdc2626, 0.7)
  const trimMat = toonMat(0xf8fafc, 0.5)
  const roofMat = toonMat(0x991b1b, 0.65)
  const hayMat = toonMat(0xfacc15, 0.85)

  // 主建築牆身
  const body = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.4, 5.4), wallMat)
  body.position.y = 2.2
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  // 雙坡人字屋頂（使用三角柱造型）
  const roofShape = new THREE.Shape()
  roofShape.moveTo(-3.9, 0)
  roofShape.lineTo(0, 2.7)
  roofShape.lineTo(3.9, 0)
  roofShape.closePath()
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 6.1, bevelEnabled: false })
  roofGeo.translate(0, 0, -3.05)
  const roof = new THREE.Mesh(roofGeo, roofMat)
  roof.position.y = 4.35
  roof.castShadow = true
  g.add(roof)

  // 穀倉白色大門框與 X 字木條
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.7, 0.14), trimMat)
  doorFrame.position.set(0, 1.35, 2.72)
  g.add(doorFrame)
  const doorInner = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.38, 0.18), toonMat(0xb91c1c, 0.72))
  doorInner.position.set(0, 1.35, 2.74)
  g.add(doorInner)

  for (const dir of [-1, 1]) {
    const diag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.9, 0.22), trimMat)
    diag.position.set(0, 1.35, 2.78)
    diag.rotation.z = dir * 0.72
    g.add(diag)
  }

  // 閣樓白色小圓窗
  const winFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.18, 12), trimMat)
  winFrame.rotation.x = Math.PI / 2
  winFrame.position.set(0, 5.15, 2.75)
  g.add(winFrame)
  const winGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.22, 12), toonMat(0x1e293b, 0.25))
  winGlass.rotation.x = Math.PI / 2
  winGlass.position.set(0, 5.15, 2.76)
  g.add(winGlass)

  // 門旁稻草捲
  for (let i = 0; i < 2; i++) {
    const hay = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.1, 10), hayMat)
    hay.rotation.z = Math.PI / 2
    hay.position.set(4.1 + i * 0.7, 0.62, 1.8 - i * 1.1)
    hay.castShadow = true
    g.add(hay)
  }

  return g
}

/** 建立木造風車（含可旋轉風車葉片） */
function createWindmill(x: number, z: number): { group: THREE.Group; blades: THREE.Group } {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = -0.32

  const stoneMat = toonMat(0x94a3b8, 0.85)
  const woodMat = toonMat(0xb45309, 0.75)
  const roofMat = toonMat(0xdc2626, 0.6)
  const sailMat = toonMat(0xfef9c3, 0.55)

  // 石頭底座
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.1, 1.8, 8), stoneMat)
  base.position.y = 0.9
  base.castShadow = true
  base.receiveShadow = true
  g.add(base)

  // 木造錐形塔身
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.72, 5.8, 8), woodMat)
  tower.position.y = 4.6
  tower.castShadow = true
  g.add(tower)

  // 圓錐紅屋頂
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.1, 8), roofMat)
  roof.position.y = 8.45
  roof.castShadow = true
  g.add(roof)

  // 風車轉軸與四片葉片
  const blades = new THREE.Group()
  blades.position.set(0, 6.75, 1.28)
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.5, 8), toonMat(0x451a03, 0.6))
  hub.rotation.x = Math.PI / 2
  blades.add(hub)

  for (let i = 0; i < 4; i++) {
    const armGroup = new THREE.Group()
    armGroup.rotation.z = (i * Math.PI) / 2

    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.8, 0.12), toonMat(0x78350f, 0.75))
    spar.position.y = 1.9
    spar.castShadow = true
    armGroup.add(spar)

    const sail = new THREE.Mesh(new THREE.BoxGeometry(0.86, 2.85, 0.06), sailMat)
    sail.position.set(0.45, 2.2, 0.05)
    sail.castShadow = true
    armGroup.add(sail)

    blades.add(armGroup)
  }
  g.add(blades)

  return { group: g, blades }
}

/** 建立一段白色農莊木圍欄 */
function createFenceSegment(len: number): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0xf8fafc, 0.5)
  const postCount = Math.max(2, Math.round(len / 2.2) + 1)
  for (let i = 0; i < postCount; i++) {
    const px = -len / 2 + (i / (postCount - 1)) * len
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.18), mat)
    post.position.set(px, 0.57, 0)
    post.castShadow = true
    g.add(post)
  }
  for (const ry of [0.38, 0.84]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.13, 0.09), mat)
    rail.position.set(0, ry, 0)
    rail.castShadow = true
    g.add(rail)
  }
  return g
}

/** 建立蓬鬆 Low Poly 白雲 */
function createCloud(scale = 1): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0xffffff, 0.9)
  const puffs = [
    { x: 0, y: 0, z: 0, r: 1.45 },
    { x: -1.2, y: -0.2, z: 0.1, r: 1.05 },
    { x: 1.25, y: -0.15, z: -0.1, r: 1.12 },
    { x: 0.3, y: 0.5, z: 0.2, r: 0.95 },
  ]
  for (const p of puffs) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(p.r, 1), mat)
    m.position.set(p.x, p.y, p.z)
    g.add(m)
  }
  g.scale.setScalar(scale)
  return g
}

/** 建立 3D 陽光開心農場菜園場景 */
export function buildFarmScene(players: RosterPlayer[], count = RADISHES): FarmSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const twoRows = n > 4

  // ── 1. 大片翠綠草地與遠方柔和山坡 ──
  const grass = new THREE.Mesh(new THREE.CircleGeometry(95, 36), toonMat(0x4ade80, 0.88))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.02
  grass.receiveShadow = true
  root.add(grass)

  // 中景暖綠田園大草坪（圍繞菜園）
  const lawn = new THREE.Mesh(new THREE.CylinderGeometry(24, 25, 0.16, 28), toonMat(0x65d654, 0.85))
  lawn.position.set(0, -0.08, -1.5)
  lawn.receiveShadow = true
  root.add(lawn)

  // 翠綠山坡（圓潤 Low Poly 丘陵）
  const hillConfigs = [
    { x: -24, z: -26, rx: 14, ry: 5.5, rz: 10, color: 0x22c55e },
    { x: -4, z: -32, rx: 18, ry: 7.2, rz: 12, color: 0x16a34a },
    { x: 20, z: -28, rx: 16, ry: 6.4, rz: 11, color: 0x22c55e },
    { x: -32, z: -10, rx: 12, ry: 4.2, rz: 12, color: 0x4ade80 },
    { x: 32, z: -12, rx: 13, ry: 4.6, rz: 12, color: 0x4ade80 },
  ]
  for (const h of hillConfigs) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 2), toonMat(h.color, 0.88))
    hill.position.set(h.x, -0.8, h.z)
    hill.scale.set(h.rx, h.ry, h.rz)
    hill.receiveShadow = true
    root.add(hill)
  }

  // ── 2. 紅屋頂穀倉與木造風車 ──
  root.add(createBarn(-11.8, -14.2))
  const windmill = createWindmill(12.2, -13.6)
  root.add(windmill.group)

  // ── 3. 白色農莊圍欄（圍繞菜園後方與兩側） ──
  const fenceBackZ = twoRows ? -6.6 : -4.8
  const fenceBack = createFenceSegment(24)
  fenceBack.position.set(0, 0, fenceBackZ)
  root.add(fenceBack)

  const fenceLeft = createFenceSegment(12)
  fenceLeft.rotation.y = Math.PI / 2
  fenceLeft.position.set(-12.2, 0, fenceBackZ + 6)
  root.add(fenceLeft)

  const fenceRight = createFenceSegment(12)
  fenceRight.rotation.y = Math.PI / 2
  fenceRight.position.set(12.2, 0, fenceBackZ + 6)
  root.add(fenceRight)

  // ── 4. Low Poly 樹木與派對氣球柱 ──
  const treeCoords: [number, number, number][] = [
    [-16.5, -8.5, 1.25],
    [-14.5, -1.5, 1.05],
    [16.2, -8.2, 1.2],
    [14.8, -1.0, 1.05],
    [-5.5, -16.5, 1.35],
    [5.8, -17.2, 1.3],
  ]
  for (const [tx, tz, ts] of treeCoords) {
    root.add(three.createTree(tx, tz, ts))
  }

  const balloons: { mesh: THREE.Group; phase: number; baseY: number }[] = []
  const balloonCoords: [number, number, number][] = [
    [-11.2, fenceBackZ + 0.6, 0],
    [11.2, fenceBackZ + 0.6, 3],
    [-11.6, 4.4, 2],
    [11.6, 4.4, 5],
  ]
  balloonCoords.forEach(([bx, bz, offset], idx) => {
    const bp = three.createBalloonPost(bx, bz, offset)
    root.add(bp)
    balloons.push({ mesh: bp, phase: idx * 1.4, baseY: 0 })
  })

  // ── 5. 飄浮白雲 ──
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  const cloudConfigs = [
    { x: -24, y: 15.5, z: -26, s: 1.5, speed: 0.65 },
    { x: -6, y: 17.5, z: -32, s: 1.8, speed: 0.48 },
    { x: 14, y: 16.0, z: -28, s: 1.4, speed: 0.72 },
    { x: 28, y: 14.8, z: -22, s: 1.25, speed: 0.55 },
  ]
  for (const c of cloudConfigs) {
    const cm = createCloud(c.s)
    cm.position.set(c.x, c.y, c.z)
    root.add(cm)
    clouds.push({ mesh: cm, speed: c.speed })
  }

  // ── 6. 若為雙排（5～8人），建立後排階梯式木質泥土高台 ──
  const backRowY = 1.35
  const backRowZ = -2.2
  const frontRowZ = twoRows ? 2.9 : 0.8
  if (twoRows) {
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(20.6, backRowY, 4.1), toonMat(0x78350f, 0.82))
    terrace.position.set(0, backRowY / 2, backRowZ)
    terrace.castShadow = true
    terrace.receiveShadow = true
    root.add(terrace)

    const terraceTop = new THREE.Mesh(new THREE.BoxGeometry(21.0, 0.16, 4.4), toonMat(0x52b74a, 0.82))
    terraceTop.position.set(0, backRowY - 0.04, backRowZ)
    terraceTop.receiveShadow = true
    root.add(terraceTop)
  }

  // ── 7. 依人數配置 1～8 塊專屬菜圃 ──
  const plots = new Map<string, PlotRefs>()
  const frontCount = twoRows ? Math.ceil(n / 2) : n
  const backCount = twoRows ? n - frontCount : 0

  const woodMat = toonMat(0xb45309, 0.78)
  const soilMat = toonMat(0x5c361a, 0.92)
  const soilMoundMat = toonMat(0x4a2912, 0.95)
  const ropeBaseColor = 0xf5deb3

  players.forEach((p, idx) => {
    const isBack = twoRows && idx >= frontCount
    const rowCount = isBack ? backCount : frontCount
    const col = isBack ? idx - frontCount : idx
    const spacingX = rowCount <= 1 ? 0 : rowCount === 2 ? 5.2 : rowCount === 3 ? 4.75 : 4.5
    const x = (col - (rowCount - 1) / 2) * spacingX
    const y = isBack ? backRowY : 0
    const z = isBack ? backRowZ : frontRowZ

    const group = new THREE.Group()
    group.position.set(x, y, z)
    root.add(group)

    // 玩家專屬色角柱與邊條
    const playerColorHex = new THREE.Color(p.hex).getHex()
    const accentMat = toonMat(playerColorHex, 0.45)

    // 木框菜圃外圍
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.36, 2.75), woodMat)
    frame.position.y = 0.18
    frame.castShadow = true
    frame.receiveShadow = true
    group.add(frame)

    // 玩家專屬色彩底邊飾條（正前方清楚辨識）
    const frontStripe = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.14, 0.12), accentMat)
    frontStripe.position.set(0, 0.18, 1.38)
    group.add(frontStripe)

    // 肥沃深褐泥土床
    const soil = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.18, 2.42), soilMat)
    soil.position.y = 0.35
    soil.receiveShadow = true
    group.add(soil)

    // 蘿蔔腳下的隆起土堆（讓半埋感更立體！）
    const radishLocalX = 0.22
    const radishLocalZ = 0.04
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.85, 0.22, 10), soilMoundMat)
    mound.position.set(radishLocalX, SOIL_TOP_Y + 0.04, radishLocalZ)
    mound.receiveShadow = true
    group.add(mound)

    // 四個角落可愛小木樁
    for (const sx of [-1.85, 1.85]) {
      for (const sz of [-1.3, 1.3]) {
        const peg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 0.22), accentMat)
        peg.position.set(sx, 0.28, sz)
        peg.castShadow = true
        group.add(peg)
      }
    }

    // 中央半埋的 3D 大蘿蔔（普通白胖與黃金兩種切換）
    const radishRoot = new THREE.Group()
    radishRoot.position.set(radishLocalX, SOIL_TOP_Y + 0.12, radishLocalZ)
    const radishNormalGroup = createRadishMesh(false)
    const radishGoldenGroup = createRadishMesh(true)
    radishGoldenGroup.visible = false
    radishRoot.add(radishNormalGroup, radishGoldenGroup)
    group.add(radishRoot)

    // 3D 拉繩（單位高度圓柱，會依動物手部與蘿蔔葉即時拉伸旋轉）
    const ropeMat = new THREE.MeshStandardMaterial({
      color: ropeBaseColor,
      roughness: 0.72,
      flatShading: true,
    })
    const ropeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 6), ropeMat)
    ropeMesh.castShadow = true
    group.add(ropeMesh)

    // 3D 垂直張力計量柱（位於菜圃右側）
    const meter = createTensionMeter()
    meter.group.position.set(1.52, SOIL_TOP_Y - 0.04, -0.1)
    meter.group.rotation.y = -0.14
    group.add(meter.group)

    // 5 格收成槽（排在菜圃正前方，一眼看出拔了幾根／斷了幾根）
    const slotPulled: THREE.Object3D[] = []
    const slotBroken: THREE.Object3D[] = []
    for (let k = 0; k < count; k++) {
      const sx = -1.12 + k * 0.56
      const sz = 1.24
      // 底座凹槽點
      const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.08, 8), toonMat(0x3f230e, 0.9))
      dot.position.set(sx, SOIL_TOP_Y + 0.02, sz)
      group.add(dot)

      // 拔起標記：迷你可愛白蘿蔔
      const mini = new THREE.Group()
      mini.position.set(sx, SOIL_TOP_Y + 0.24, sz)
      const miniBody = new THREE.Mesh(
        new THREE.ConeGeometry(0.13, 0.34, 7),
        toonMat(k === count - 1 ? 0xfacc15 : 0xfffbeb, 0.45),
      )
      miniBody.rotation.x = Math.PI
      const miniLeaf = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 5), toonMat(0x22c55e, 0.55))
      miniLeaf.position.y = 0.22
      mini.add(miniBody, miniLeaf)
      mini.visible = false
      group.add(mini)
      slotPulled.push(mini)

      // 斷繩標記：紅色小叉叉
      const cross = new THREE.Group()
      cross.position.set(sx, SOIL_TOP_Y + 0.22, sz)
      const xMat = toonMat(0xef4444, 0.4)
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.08), xMat)
      b1.rotation.z = Math.PI / 4
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.08), xMat)
      b2.rotation.z = -Math.PI / 4
      cross.add(b1, b2)
      cross.visible = false
      group.add(cross)
      slotBroken.push(cross)
    }

    const charBasePos = new THREE.Vector3(x - 1.05, y + SOIL_TOP_Y - 0.02, z + 0.14)
    const radishWorldPos = new THREE.Vector3(x + radishLocalX, y + SOIL_TOP_Y + 0.3, z + radishLocalZ)
    const popupWorldPos = new THREE.Vector3(x + 0.2, y + SOIL_TOP_Y + 3.6, z) // 高過名牌

    plots.set(p.id, {
      playerId: p.id,
      index: idx,
      group,
      charBasePos,
      radishWorldPos,
      popupWorldPos,
      radishRoot,
      radishNormalGroup,
      radishGoldenGroup,
      ropeMesh,
      ropeMat,
      meterFill: meter.meterFill,
      meterFillMat: meter.meterFillMat,
      meterPointer: meter.meterPointer,
      meterPointerMat: meter.meterPointerMat,
      meterGreenMat: meter.meterGreenMat,
      slotPulled,
      slotBroken,
      popInAnim: 1,
      recoilAnim: 0,
      isGolden: false,
    })
  })

  // ── 8. 動態計算 1～8 人最佳鏡頭（滿版不留大片空白） ──
  const cameraPreset = computeFarmCamera(n, twoRows)

  const flyingRadishes: FlyingRadish[] = []

  const spawnFlyingRadish = (worldPos: THREE.Vector3, golden: boolean, random: () => number) => {
    const mesh = createRadishMesh(golden)
    mesh.position.copy(worldPos)
    mesh.scale.setScalar(1.15)
    root.add(mesh)
    flyingRadishes.push({
      mesh,
      vx: (random() - 0.5) * 3.6,
      vy: 11.2 + random() * 2.5,
      vz: -1.8 + random() * 2.4,
      rx: 6 + random() * 6,
      ry: 7 + random() * 6,
      rz: (random() - 0.5) * 8,
      life: 0,
      maxLife: 1.55,
    })
  }

  const disposeObject = (obj: THREE.Object3D) => {
    obj.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose())
        else m.material.dispose()
      }
    })
  }

  return {
    root,
    plots,
    windmillBlades: windmill.blades,
    clouds,
    balloons,
    flyingRadishes,
    cameraPreset,
    spawnFlyingRadish,
    update(dt: number, time: number) {
      // 風車緩緩轉動
      windmill.blades.rotation.z -= dt * 0.65

      // 白雲緩慢飄過天空
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > 40) cl.mesh.position.x = -40
      }

      // 氣球柱微幅搖曳
      for (const b of balloons) {
        b.mesh.rotation.z = Math.sin(time * 2.2 + b.phase) * 0.04
      }

      // 飛天蘿蔔拋物線與高速旋轉
      for (let i = flyingRadishes.length - 1; i >= 0; i--) {
        const f = flyingRadishes[i]
        f.life += dt
        if (f.life >= f.maxLife) {
          root.remove(f.mesh)
          disposeObject(f.mesh)
          flyingRadishes.splice(i, 1)
          continue
        }
        f.vy -= 14.5 * dt
        f.mesh.position.x += f.vx * dt
        f.mesh.position.y += f.vy * dt
        f.mesh.position.z += f.vz * dt
        f.mesh.rotation.x += f.rx * dt
        f.mesh.rotation.y += f.ry * dt
        f.mesh.rotation.z += f.rz * dt
        const ratio = f.life / f.maxLife
        if (ratio > 0.72) {
          const s = Math.max(0.01, 1.15 * ((1 - ratio) / 0.28))
          f.mesh.scale.setScalar(s)
        }
      }
    },
    disposeFlying() {
      for (const f of flyingRadishes) {
        root.remove(f.mesh)
        disposeObject(f.mesh)
      }
      flyingRadishes.length = 0
    },
  }
}

/** 更新菜圃的 3D 拉繩兩端位置（局部座標） */
const _vA = new THREE.Vector3()
const _vB = new THREE.Vector3()
const _dir = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)

export function updatePlotRope(
  plot: PlotRefs,
  handLocalX: number,
  handLocalY: number,
  handLocalZ: number,
  radishLocalX: number,
  radishLocalY: number,
  radishLocalZ: number,
  tension: number,
  visible: boolean,
) {
  plot.ropeMesh.visible = visible
  if (!visible) return

  _vA.set(handLocalX, handLocalY, handLocalZ)
  _vB.set(radishLocalX, radishLocalY, radishLocalZ)
  _dir.subVectors(_vB, _vA)
  const len = Math.max(0.05, _dir.length())

  plot.ropeMesh.position.addVectors(_vA, _vB).multiplyScalar(0.5)
  plot.ropeMesh.scale.set(1, len, 1)
  plot.ropeMesh.quaternion.setFromUnitVectors(_up, _dir.normalize())

  // 張力越高繩子越紅並微發光
  if (tension > GREEN_HI) {
    plot.ropeMat.color.setHex(0xff5252)
    plot.ropeMat.emissive.setHex(0x991b1b)
    plot.ropeMat.emissiveIntensity = 0.55
  } else if (tension >= GREEN_LO) {
    plot.ropeMat.color.setHex(0x86efac)
    plot.ropeMat.emissive.setHex(0x16a34a)
    plot.ropeMat.emissiveIntensity = 0.35
  } else {
    plot.ropeMat.color.setHex(0xf5deb3)
    plot.ropeMat.emissive.setHex(0x000000)
    plot.ropeMat.emissiveIntensity = 0
  }
}

/** 更新 3D 垂直張力計量柱與發光指針 */
export function updatePlotMeter(plot: PlotRefs, tension: number, holding: boolean, time: number) {
  const ratio = holding ? Math.max(0.001, Math.min(1, tension / 100)) : 0.001
  plot.meterFill.scale.set(1, ratio, 1)
  plot.meterFill.visible = holding

  const pointerY = 0.12 + (holding ? Math.min(1, tension / 100) : 0) * METER_HEIGHT
  plot.meterPointer.position.y = pointerY

  const inGreen = holding && tension >= GREEN_LO && tension <= GREEN_HI
  const overGreen = holding && tension > GREEN_HI

  if (overGreen) {
    plot.meterFillMat.color.setHex(0xff4d4d)
    plot.meterFillMat.emissive.setHex(0xdc2626)
    plot.meterFillMat.emissiveIntensity = 0.85
    plot.meterPointerMat.color.setHex(0xffc0c0)
    plot.meterPointerMat.emissive.setHex(0xff2a2a)
    plot.meterPointerMat.emissiveIntensity = 1.0
    plot.meterPointer.scale.setScalar(1.08 + Math.sin(time * 28) * 0.08)
  } else if (inGreen) {
    plot.meterFillMat.color.setHex(0x4ade80)
    plot.meterFillMat.emissive.setHex(0x22c55e)
    plot.meterFillMat.emissiveIntensity = 0.9
    plot.meterPointerMat.color.setHex(0xffffff)
    plot.meterPointerMat.emissive.setHex(0x4ade80)
    plot.meterPointerMat.emissiveIntensity = 1.15
    plot.meterPointer.scale.setScalar(1.16 + Math.sin(time * 16) * 0.08)
  } else if (holding) {
    plot.meterFillMat.color.setHex(0xfbbf24)
    plot.meterFillMat.emissive.setHex(0xd97706)
    plot.meterFillMat.emissiveIntensity = 0.55
    plot.meterPointerMat.color.setHex(0xffffff)
    plot.meterPointerMat.emissive.setHex(0xfde047)
    plot.meterPointerMat.emissiveIntensity = 0.75
    plot.meterPointer.scale.setScalar(1.0)
  } else {
    plot.meterPointerMat.color.setHex(0xe2e8f0)
    plot.meterPointerMat.emissive.setHex(0x94a3b8)
    plot.meterPointerMat.emissiveIntensity = 0.3
    plot.meterPointer.scale.setScalar(0.92)
  }

  // 綠區微微脈動吸引目光
  plot.meterGreenMat.emissiveIntensity = inGreen ? 0.95 : 0.45 + Math.sin(time * 4) * 0.12
}

function computeFarmCamera(n: number, twoRows: boolean) {
  if (!twoRows) {
    // 1～4 人單排
    const zDist = n === 1 ? 8.2 : n === 2 ? 10.6 : n === 3 ? 13.4 : 15.8
    const yHeight = n <= 2 ? 4.4 : 5.4
    return {
      introPos: new THREE.Vector3(-4.5, yHeight + 5.8, zDist + 7.5),
      introLook: new THREE.Vector3(0, 1.8, -2.5),
      playPos: new THREE.Vector3(0, yHeight, zDist),
      playLook: new THREE.Vector3(0, 1.55, 0.2),
    }
  }
  // 5～8 人雙排階梯式
  const maxCols = Math.ceil(n / 2)
  const zDist = maxCols <= 3 ? 15.6 : 18.0
  const yHeight = maxCols <= 3 ? 7.2 : 8.1
  return {
    introPos: new THREE.Vector3(-5.5, yHeight + 5.5, zDist + 7.0),
    introLook: new THREE.Vector3(0, 2.2, -2.5),
    playPos: new THREE.Vector3(0, yHeight, zDist),
    playLook: new THREE.Vector3(0, 1.8, 0.1),
  }
}
