import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { CUP_R, MAX_ANGLE, TRAY_R, type Cup, type Fallen, type Tray } from './logic'

export const TRAY_3D_R = 1.65
const TRAY_THICKNESS = 0.14
const TRAY_TOP_Y = TRAY_THICKNESS * 0.5 + 0.02
const CUP_COLORS = [0xff5ca8, 0x38bdf8, 0x3ddc84, 0xffc12e, 0xb47cff, 0xff8a3d, 0xff4d4d, 0x2ec4b6]
const LIQUID_COLORS = [0x6b3d14, 0xff6b9d, 0x22c55e, 0xf59e0b, 0x8b5cf6, 0x06b6d4]

function toonMat(color: number, roughness = 0.55, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

export interface CupMeshBundle {
  group: THREE.Group
  spawnAge: number
}

export interface FallenCupAnim {
  key: string
  group: THREE.Group
  x0: number
  y0: number
  z0: number
  vx: number
  vz: number
  rx: number
  rz: number
  at: number
  splashed: boolean
}

export interface PlayerStation {
  player: RosterPlayer
  index: number
  root: THREE.Group
  origin: THREE.Vector3
  baseHeight: number
  trayPivot: THREE.Group
  trayCenterWorld: THREE.Vector3
  ringMat: THREE.MeshStandardMaterial
  tiltArrow: THREE.Group
  cupLayer: THREE.Group
  cupMeshes: CupMeshBundle[]
  fallenAnims: Map<string, FallenCupAnim>
  lastCupCount: number
  hitTimer: number
  outApplied: boolean
}

interface FlagItem {
  mesh: THREE.Mesh
  phase: number
}

interface CloudItem {
  mesh: THREE.Group
  speed: number
}

interface WindRibbon {
  mesh: THREE.Mesh
  offset: THREE.Vector3
  phase: number
  speed: number
}

export interface CafeSceneRefs {
  root: THREE.Group
  stations: Map<string, PlayerStation>
  bounds: { width: number; depth: number; centerZ: number }
  podium: three.PodiumRig
  updateAmbient(dt: number, t: number, gust: { ax: number; ay: number; active: boolean }): void
  syncStation(
    id: string,
    tray: Tray,
    now: number,
    dt: number,
    particles: three.ParticleSystem,
  ): void
}

/** 建立立體 Low Poly 彩色飲料杯（杯身 + 透明穹頂蓋 + 液體 + 吸管） */
function createDrinkCupMesh(colorIdx: number): THREE.Group {
  const g = new THREE.Group()
  const r = CUP_R * TRAY_3D_R * 1.12
  const h = r * 2.45
  const cupColor = CUP_COLORS[colorIdx % CUP_COLORS.length]
  const liquidColor = LIQUID_COLORS[colorIdx % LIQUID_COLORS.length]

  // 杯身（下窄上寬）
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 1.0, r * 0.74, h, 10),
    toonMat(cupColor, 0.4, 0.08),
  )
  body.position.y = h * 0.5
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  // 白色隔熱杯套
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.94, r * 0.84, h * 0.36, 10),
    toonMat(0xffffff, 0.55, 0.02),
  )
  sleeve.position.y = h * 0.48
  g.add(sleeve)

  // 杯內液體
  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.05, 10),
    toonMat(liquidColor, 0.25, 0.1),
  )
  liquid.position.y = h - 0.02
  g.add(liquid)

  // 杯蓋外圈
  const lidRim = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 1.08, r * 1.06, 0.07, 10),
    toonMat(0xf8fafc, 0.35, 0.05),
  )
  lidRim.position.y = h + 0.03
  lidRim.castShadow = true
  g.add(lidRim)

  // 半圓杯蓋穹頂
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.92, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.2,
      metalness: 0.05,
      transparent: true,
      opacity: 0.55,
      flatShading: true,
    }),
  )
  dome.position.y = h + 0.05
  g.add(dome)

  // 彩色吸管
  const straw = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, h * 0.68, 6),
    toonMat(0xfef08a, 0.35, 0.05),
  )
  straw.position.set(r * 0.18, h + h * 0.24, 0)
  straw.rotation.z = -0.22
  straw.castShadow = true
  g.add(straw)

  return g
}

/** 建立露天咖啡廳條紋遮陽傘 */
function createCafeUmbrella(x: number, z: number, stripeA: number, stripeB: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.4, 8), toonMat(0x78350f, 0.75))
  pole.position.y = 2.2
  pole.castShadow = true
  g.add(pole)

  const table = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.14, 12), toonMat(0xfffbeb, 0.5))
  table.position.y = 1.25
  table.castShadow = true
  table.receiveShadow = true
  g.add(table)

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.18, 10), toonMat(0x475569, 0.5))
  base.position.y = 0.09
  g.add(base)

  // 八片交替色傘面
  const segs = 8
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2
    const slice = new THREE.Mesh(
      new THREE.ConeGeometry(2.4, 0.95, 1, 1, true, a0, (Math.PI * 2) / segs),
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? stripeA : stripeB,
        roughness: 0.55,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
    )
    slice.position.y = 4.25
    slice.castShadow = true
    g.add(slice)
  }

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), toonMat(0xfacc15, 0.35, 0.2))
  finial.position.y = 4.78
  g.add(finial)

  return g
}

/** 建立一串派對彩旗 */
function createBuntingLine(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  count: number,
  flagsOut: FlagItem[],
): THREE.Group {
  const g = new THREE.Group()
  const palette = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

  // 繩線（簡單細圓柱分段）
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count
    const pos = new THREE.Vector3().lerpVectors(p1, p2, t)
    const sag = Math.sin(t * Math.PI) * 0.65
    pos.y -= sag

    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.58, 3),
      toonMat(palette[i % palette.length], 0.5),
    )
    flag.position.copy(pos)
    flag.position.y -= 0.28
    flag.rotation.x = Math.PI
    flag.castShadow = true
    g.add(flag)
    flagsOut.push({ mesh: flag, phase: i * 0.55 })
  }
  return g
}

/** 建立 Low Poly 白雲 */
function createCloud(scale = 1): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0xffffff, 0.9, 0)
  const puffs = [
    { x: 0, y: 0, z: 0, r: 1.5 },
    { x: 1.3, y: -0.2, z: 0.1, r: 1.15 },
    { x: -1.35, y: -0.25, z: -0.1, r: 1.1 },
    { x: 0.5, y: 0.55, z: -0.15, r: 1.0 },
  ]
  for (const p of puffs) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(p.r, 0), mat)
    m.position.set(p.x, p.y, p.z)
    g.add(m)
  }
  g.scale.setScalar(scale)
  return g
}

/** 建立單一玩家的 3D 平衡托盤工位 */
function buildPlayerStation(
  player: RosterPlayer,
  index: number,
  origin: THREE.Vector3,
  baseHeight: number,
): PlayerStation {
  const root = new THREE.Group()
  root.position.set(origin.x, baseHeight, origin.z)

  const playerColor = new THREE.Color(player.hex).getHex()

  // 1. 角色站立的小木台（後排略高時可看到木質基座）
  if (baseHeight > 0.01) {
    const riser = new THREE.Mesh(
      new THREE.BoxGeometry(4.1, baseHeight, 4.4),
      toonMat(0xd97706, 0.72),
    )
    riser.position.set(0, -baseHeight / 2, -0.1)
    riser.receiveShadow = true
    riser.castShadow = true
    root.add(riser)
  }

  // 2. 托盤底座小圓柱 + 玩家色發光外環（位於角色前方 z = +1.45）
  const trayZ = 1.45
  const trayY = 1.35

  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.52, trayY - 0.16, 10),
    toonMat(0xfef3c7, 0.55),
  )
  stand.position.set(0, (trayY - 0.16) / 2, trayZ)
  stand.castShadow = true
  stand.receiveShadow = true
  root.add(stand)

  const ringMat = new THREE.MeshStandardMaterial({
    color: playerColor,
    emissive: playerColor,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.15,
    flatShading: true,
  })
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 8, 20), ringMat)
  baseRing.rotation.x = Math.PI / 2
  baseRing.position.set(0, 0.08, trayZ)
  root.add(baseRing)

  // 萬向球接頭
  const pivotBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 8),
    toonMat(0x94a3b8, 0.3, 0.65),
  )
  pivotBall.position.set(0, trayY - 0.12, trayZ)
  pivotBall.castShadow = true
  root.add(pivotBall)

  // 3. 可 3D 傾側的銀色金屬圓形托盤
  const trayPivot = new THREE.Group()
  trayPivot.position.set(0, trayY, trayZ)
  root.add(trayPivot)

  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.28,
    metalness: 0.55,
    flatShading: true,
  })
  const silverRimMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.25,
    metalness: 0.65,
    flatShading: true,
  })

  // 托盤本體
  const platter = new THREE.Mesh(
    new THREE.CylinderGeometry(TRAY_3D_R, TRAY_3D_R * 0.94, TRAY_THICKNESS, 28),
    silverMat,
  )
  platter.castShadow = true
  platter.receiveShadow = true
  trayPivot.add(platter)

  // 托盤立體上翹外框
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(TRAY_3D_R, 0.075, 8, 28),
    silverRimMat,
  )
  rim.rotation.x = Math.PI / 2
  rim.position.y = TRAY_THICKNESS * 0.52
  rim.castShadow = true
  trayPivot.add(rim)

  // 托盤玩家色裝飾細圈
  const accentRing = new THREE.Mesh(
    new THREE.TorusGeometry(TRAY_3D_R * 0.84, 0.032, 6, 28),
    ringMat,
  )
  accentRing.rotation.x = Math.PI / 2
  accentRing.position.y = TRAY_TOP_Y
  trayPivot.add(accentRing)

  // 托盤防滑同心紋
  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(TRAY_3D_R * 0.45, 0.02, 6, 24),
    toonMat(0xcbd5e1, 0.5, 0.25),
  )
  innerRing.rotation.x = Math.PI / 2
  innerRing.position.y = TRAY_TOP_Y
  trayPivot.add(innerRing)

  // 傾斜指示箭頭（放於托盤表面中央，往低處指）
  const tiltArrow = new THREE.Group()
  tiltArrow.position.y = TRAY_TOP_Y + 0.02
  const arrowShaft = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.03, 0.55),
    toonMat(0xff4d6d, 0.35),
  )
  arrowShaft.position.z = 0.28
  const arrowHead = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.34, 4),
    toonMat(0xff4d6d, 0.35),
  )
  arrowHead.rotation.x = Math.PI / 2
  arrowHead.position.z = 0.66
  tiltArrow.add(arrowShaft, arrowHead)
  tiltArrow.visible = false
  trayPivot.add(tiltArrow)

  // 托盤上的杯子容器
  const cupLayer = new THREE.Group()
  trayPivot.add(cupLayer)

  return {
    player,
    index,
    root,
    origin: origin.clone(),
    baseHeight,
    trayPivot,
    trayCenterWorld: new THREE.Vector3(origin.x, baseHeight + trayY, origin.z + trayZ),
    ringMat,
    tiltArrow,
    cupLayer,
    cupMeshes: [],
    fallenAnims: new Map(),
    lastCupCount: 0,
    hitTimer: 0,
    outApplied: false,
  }
}

/** 建立完整的 3D 派對露天咖啡廳舞台（動態適配 1～8 人） */
export function buildCafeScene(players: RosterPlayer[], random: () => number): CafeSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)

  // ── 1. 計算 1～8 人最佳排列 ──
  const twoRows = n > 4
  const cols = twoRows ? Math.ceil(n / 2) : n
  const spacingX = 4.6
  const rowZFront = twoRows ? 2.8 : 0.4
  const rowZBack = -2.8

  const stageW = Math.max(12, cols * spacingX + 4.5)
  const stageD = twoRows ? 11.5 : 7.5

  // ── 2. 廣闊鮮綠草地 ──
  const grass = new THREE.Mesh(
    new THREE.CylinderGeometry(85, 85, 0.6, 36),
    toonMat(0x4ade80, 0.85, 0),
  )
  grass.position.y = -0.35
  grass.receiveShadow = true
  root.add(grass)

  // ── 3. 暖木露天咖啡廳主甲板 + 雙色地磚棋盤邊框 ──
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(stageW + 3.2, 0.44, stageD + 3.2),
    toonMat(0xfef3c7, 0.72, 0.02),
  )
  deck.position.set(0, -0.22, twoRows ? 0.2 : 0.4)
  deck.receiveShadow = true
  root.add(deck)

  const deckBorder = new THREE.Mesh(
    new THREE.BoxGeometry(stageW + 3.8, 0.28, stageD + 3.8),
    toonMat(0xd97706, 0.68, 0.04),
  )
  deckBorder.position.set(0, -0.26, twoRows ? 0.2 : 0.4)
  deckBorder.receiveShadow = true
  root.add(deckBorder)

  // 咖啡廳可愛條紋地毯裝飾
  const tileCount = Math.max(6, Math.floor(stageW / 2.2))
  for (let i = 0; i < tileCount; i++) {
    const x = -stageW / 2 + (i + 0.5) * (stageW / tileCount)
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(stageW / tileCount - 0.12, 0.03, stageD + 1.8),
      toonMat(i % 2 === 0 ? 0xfde68a : 0xfffbeb, 0.8, 0),
    )
    strip.position.set(x, 0.015, twoRows ? 0.2 : 0.4)
    strip.receiveShadow = true
    root.add(strip)
  }

  // ── 4. 咖啡廳背景木棚屋吧台（位於舞台後方） ──
  const backZ = (twoRows ? rowZBack : 0.4) - 4.4
  const cafeBar = new THREE.Group()
  cafeBar.position.set(0, 0, backZ)

  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(Math.min(18, stageW * 0.78), 1.6, 1.4),
    toonMat(0xb45309, 0.7),
  )
  counter.position.y = 0.8
  counter.castShadow = true
  counter.receiveShadow = true
  cafeBar.add(counter)

  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(Math.min(18.6, stageW * 0.82), 0.18, 1.7),
    toonMat(0xfffbeb, 0.45),
  )
  counterTop.position.y = 1.68
  counterTop.castShadow = true
  cafeBar.add(counterTop)

  // 吧台紅白遮陽棚
  const awningW = Math.min(18.4, stageW * 0.8)
  const stripes = 10
  for (let i = 0; i < stripes; i++) {
    const sx = -awningW / 2 + (i + 0.5) * (awningW / stripes)
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(awningW / stripes, 0.16, 2.2),
      toonMat(i % 2 === 0 ? 0xff4d6d : 0xffffff, 0.5),
    )
    panel.position.set(sx, 4.35, 0.3)
    panel.rotation.x = 0.32
    panel.castShadow = true
    cafeBar.add(panel)
  }
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.5, 8), toonMat(0x78350f, 0.75))
    post.position.set(side * (awningW / 2 - 0.3), 2.25, -0.45)
    post.castShadow = true
    cafeBar.add(post)
  }
  root.add(cafeBar)

  // ── 5. 兩側遮陽傘、氣球柱、彩旗、樹木、白雲 ──
  const flags: FlagItem[] = []
  const sideX = stageW / 2 + 3.2
  root.add(createCafeUmbrella(-sideX - 1.5, backZ + 2.4, 0xff4d6d, 0xffffff))
  root.add(createCafeUmbrella(sideX + 1.5, backZ + 2.4, 0x38bdf8, 0xffffff))
  root.add(createCafeUmbrella(-sideX - 2.6, 3.2, 0xfacc15, 0xffffff))
  root.add(createCafeUmbrella(sideX + 2.6, 3.2, 0x4ade80, 0xffffff))

  // 氣球柱
  root.add(three.createBalloonPost(-sideX + 0.4, backZ + 0.5, 0))
  root.add(three.createBalloonPost(sideX - 0.4, backZ + 0.5, 3))
  root.add(three.createBalloonPost(-sideX + 0.2, 4.5, 1))
  root.add(three.createBalloonPost(sideX - 0.2, 4.5, 4))

  // 高掛派對彩旗
  root.add(
    createBuntingLine(
      new THREE.Vector3(-sideX + 0.4, 4.3, backZ + 0.5),
      new THREE.Vector3(sideX - 0.4, 4.3, backZ + 0.5),
      16,
      flags,
    ),
  )

  // 背景樹林
  const treeSpots = [
    [-sideX - 5.5, backZ - 3.5, 1.3],
    [-sideX - 2.0, backZ - 6.5, 1.15],
    [0, backZ - 7.5, 1.4],
    [sideX + 2.0, backZ - 6.5, 1.2],
    [sideX + 5.5, backZ - 3.5, 1.35],
    [-sideX - 7.0, 2.5, 1.1],
    [sideX + 7.0, 2.5, 1.15],
  ]
  for (const [tx, tz, sc] of treeSpots) {
    root.add(three.createTree(tx, tz, sc))
  }

  // 天空白雲
  const clouds: CloudItem[] = []
  for (let i = 0; i < 6; i++) {
    const cl = createCloud(0.9 + random() * 0.7)
    cl.position.set(-28 + i * 11, 12 + random() * 4, -18 - random() * 14)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.65 + random() * 0.6 })
  }

  // ── 6. 3D 陣風風帶特效 ──
  const windGroup = new THREE.Group()
  windGroup.visible = false
  root.add(windGroup)
  const windRibbons: WindRibbon[] = []
  const windMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  })
  for (let i = 0; i < 14; i++) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.14), windMat)
    const offset = new THREE.Vector3(
      (random() - 0.5) * stageW,
      1.6 + random() * 2.8,
      (random() - 0.5) * stageD,
    )
    mesh.position.copy(offset)
    windGroup.add(mesh)
    windRibbons.push({ mesh, offset, phase: random() * Math.PI * 2, speed: 12 + random() * 6 })
  }

  // ── 7. 建立 1～8 位玩家的平衡托盤工位 ──
  const stations = new Map<string, PlayerStation>()
  players.forEach((p, i) => {
    let row = 0
    let col = i
    let rowCols = n
    if (twoRows) {
      const backCount = Math.floor(n / 2)
      const frontCount = n - backCount
      if (i < frontCount) {
        row = 0
        col = i
        rowCols = frontCount
      } else {
        row = 1
        col = i - frontCount
        rowCols = backCount
      }
    }
    const x = (col - (rowCols - 1) / 2) * spacingX
    const z = row === 0 ? rowZFront : rowZBack
    const baseHeight = row === 1 ? 0.55 : 0
    const st = buildPlayerStation(p, i, new THREE.Vector3(x, 0, z), baseHeight)
    root.add(st.root)
    stations.set(p.id, st)
  })

  // ── 8. 共用 3D 頒獎台（置於遠方獨立區域） ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  return {
    root,
    stations,
    bounds: { width: stageW, depth: stageD, centerZ: twoRows ? 0.3 : 1.0 },
    podium,
    updateAmbient(dt, t, gust) {
      const flagAmp = gust.active ? 0.65 : 0.18
      const flagFreq = gust.active ? 12 : 3.8
      for (const f of flags) {
        f.mesh.rotation.z = Math.sin(t * flagFreq + f.phase) * flagAmp
      }
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > 36) cl.mesh.position.x = -36
      }

      // 3D 陣風流線
      windGroup.visible = gust.active
      if (gust.active) {
        const len = Math.hypot(gust.ax, gust.ay) || 1
        const dx = gust.ax / len
        const dz = gust.ay / len
        const yaw = Math.atan2(-dz, dx)
        for (const r of windRibbons) {
          r.offset.x += dx * r.speed * dt
          r.offset.z += dz * r.speed * dt
          const halfW = stageW * 0.65
          const halfD = stageD * 0.65
          if (r.offset.x > halfW) r.offset.x = -halfW
          if (r.offset.x < -halfW) r.offset.x = halfW
          if (r.offset.z > halfD) r.offset.z = -halfD
          if (r.offset.z < -halfD) r.offset.z = halfD
          r.mesh.position.set(
            r.offset.x,
            r.offset.y + Math.sin(t * 7 + r.phase) * 0.18,
            r.offset.z,
          )
          r.mesh.rotation.y = yaw
        }
      }
    },

    syncStation(id, tray, now, dt, particles) {
      const st = stations.get(id)
      if (!st) return

      // 1. 托盤 3D 傾側（誇張係數 1.35 讓 3D 視覺更立體直覺）
      const visualTiltScale = 1.35
      if (tray.outAt !== null) {
        // 出局後托盤無力垂下（遠側下沉，不會翻起來擋住後面的人），燈環轉灰
        st.trayPivot.rotation.z = THREE.MathUtils.lerp(st.trayPivot.rotation.z, 0.35, Math.min(1, dt * 4))
        st.trayPivot.rotation.x = THREE.MathUtils.lerp(st.trayPivot.rotation.x, -0.2, Math.min(1, dt * 4))
        st.tiltArrow.visible = false
        if (!st.outApplied) {
          st.outApplied = true
          st.ringMat.color.setHex(0x64748b)
          st.ringMat.emissive.setHex(0x1e293b)
          st.ringMat.emissiveIntensity = 0.1
        }
      } else {
        // angX > 0 → +X 變低 (rotation.z < 0); angY > 0 → -Z 變低 (rotation.x < 0)
        st.trayPivot.rotation.z = -tray.angX * visualTiltScale
        st.trayPivot.rotation.x = -tray.angY * visualTiltScale

        // 傾斜指示箭頭
        const sx = Math.sin(tray.angX) / Math.sin(MAX_ANGLE)
        const sy = Math.sin(tray.angY) / Math.sin(MAX_ANGLE)
        const mag = Math.hypot(sx, sy)
        if (mag > 0.1) {
          st.tiltArrow.visible = true
          // 低處方向向量：(sx, -sy) 對應 3D (x = sx, z = -sy)
          st.tiltArrow.rotation.y = Math.atan2(sx, -sy)
          st.tiltArrow.scale.set(1, 1, 0.55 + Math.min(1, mag) * 0.75)
        } else {
          st.tiltArrow.visible = false
        }
      }

      // 2. 同步托盤上的立體飲料杯
      while (st.cupMeshes.length < tray.cups.length) {
        const idx = st.cupMeshes.length
        const mesh = createDrinkCupMesh(idx + st.index)
        st.cupLayer.add(mesh)
        st.cupMeshes.push({ group: mesh, spawnAge: 0 })
      }
      while (st.cupMeshes.length > tray.cups.length) {
        const removed = st.cupMeshes.pop()!
        st.cupLayer.remove(removed.group)
      }

      tray.cups.forEach((c: Cup, k: number) => {
        const bundle = st.cupMeshes[k]
        bundle.spawnAge = Math.min(1, bundle.spawnAge + dt * 3.8)
        const dropPop = Math.max(0, 1 - bundle.spawnAge)
        const bounceY = dropPop * dropPop * 1.4
        const scale = 0.7 + 0.3 * Math.min(1, bundle.spawnAge * 1.5)
        bundle.group.position.set(
          (c.x / TRAY_R) * TRAY_3D_R,
          TRAY_TOP_Y + bounceY,
          (c.y / TRAY_R) * TRAY_3D_R,
        )
        bundle.group.scale.setScalar(scale)
      })

      // 3. 掉落中的 3D 杯子翻滾墜落動畫 + 落地水花粒子
      tray.fallen.forEach((f: Fallen, k: number) => {
        const key = `${f.at.toFixed(4)}_${k}`
        const age = now - f.at
        if (age > 1.25) {
          const old = st.fallenAnims.get(key)
          if (old) {
            root.remove(old.group)
            st.fallenAnims.delete(key)
          }
          return
        }
        let anim = st.fallenAnims.get(key)
        if (!anim) {
          const group = createDrinkCupMesh(k + st.index + 2)
          const x0 = st.trayCenterWorld.x + (f.x / TRAY_R) * TRAY_3D_R
          const y0 = st.trayCenterWorld.y + TRAY_TOP_Y
          const z0 = st.trayCenterWorld.z + (f.y / TRAY_R) * TRAY_3D_R
          group.position.set(x0, y0, z0)
          root.add(group)
          anim = {
            key,
            group,
            x0,
            y0,
            z0,
            vx: f.vx * TRAY_3D_R * 1.1,
            vz: f.vy * TRAY_3D_R * 1.1,
            rx: (f.vy >= 0 ? 1 : -1) * 7.5,
            rz: (f.vx >= 0 ? -1 : 1) * 7.5,
            at: f.at,
            splashed: false,
          }
          st.fallenAnims.set(key, anim)
        }
        const t = Math.max(0, age)
        const px = anim.x0 + anim.vx * t
        const pz = anim.z0 + anim.vz * t
        const py = Math.max(st.baseHeight + 0.08, anim.y0 - 4.8 * t * t)
        anim.group.position.set(px, py, pz)
        anim.group.rotation.x = anim.rx * t
        anim.group.rotation.z = anim.rz * t

        // 落地瞬間噴出水花粒子！
        if (!anim.splashed && py <= st.baseHeight + 0.14) {
          anim.splashed = true
          particles.spawnSparks(px, st.baseHeight + 0.25, pz, 0x38bdf8, 10)
          particles.spawnDust(px, st.baseHeight + 0.12, pz, 4)
        }
        const fade = t > 0.75 ? Math.max(0.01, 1 - (t - 0.75) / 0.5) : 1
        anim.group.scale.setScalar(fade)
      })
    },
  }
}
