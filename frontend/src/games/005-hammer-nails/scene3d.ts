import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { NAIL_HEIGHT } from './logic'

export const NAILS_PER_BEAM = 5
export const NAIL_VISUAL_HEIGHT = 0.88

export interface NailVisual {
  root: THREE.Group
  lowerShaft: THREE.Mesh
  bendPivot: THREE.Group
  upperShaft: THREE.Mesh
  head: THREE.Mesh
  glowRing: THREE.Mesh
  shaftMat: THREE.MeshStandardMaterial
  headMat: THREE.MeshStandardMaterial
  glowMat: THREE.MeshBasicMaterial
  xOffset: number
}

export interface StationRig {
  playerId: string
  root: THREE.Group
  char: three.PartyCharacter
  beamCarrier: THREE.Group
  beamGroup: THREE.Group
  nails: NailVisual[]
  hammerPivot: THREE.Group
  crate: THREE.Mesh
  hammerHomeX: number
  /** 目前木樑已敲平幾根（0..NAILS_PER_BEAM-1） */
  beamIndex: number
  /** 當前釘子視覺剩餘高度（0..NAIL_HEIGHT） */
  visualRemaining: number
  /** 釘子折彎狀態（冷卻期間顯示折彎動畫） */
  bentActive: boolean
  bentAnim: number
  /** 木槌揮擊進度（0..1，>=1 表示待機） */
  swingAnim: number
  /** 木樑受擊下震位移 */
  beamBounce: number
  /** 木樑切換動畫（0 = 無，0..1 = 舊木樑滑出並換新） */
  swapAnim: number
  swapActive: boolean
  /** 完美金光倒數 */
  perfectFlash: number
  /** 釘子世界座標參考點（供粒子與 HUD 投影） */
  getActiveNailWorldPos(out: THREE.Vector3): THREE.Vector3
  getHudAnchorWorldPos(out: THREE.Vector3): THREE.Vector3
}

export interface WorkshopSceneRefs {
  root: THREE.Group
  stations: Map<string, StationRig>
  chars: Map<string, three.PartyCharacter>
  podium: three.PodiumRig
  clouds: { mesh: THREE.Group; speed: number }[]
  flags: { mesh: THREE.Mesh; phase: number }[]
  camIdealPos: THREE.Vector3
  camIdealLook: THREE.Vector3
  camIntroPos: THREE.Vector3
  camIntroLook: THREE.Vector3
  updateAmbient(dt: number, t: number): void
}

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xf97316, 0xc084fc]

function toonMat(color: number, roughness = 0.62, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

function buildHammer(playerHex: string): THREE.Group {
  const pivot = new THREE.Group()

  // 握把（向上延伸再連接槌頭，讓旋轉軸在手部附近）
  const handleMat = toonMat(0xc8873e, 0.72)
  const gripMat = toonMat(new THREE.Color(playerHex).getHex(), 0.5)
  const headWoodMat = toonMat(0x8d4e1f, 0.58)
  const bandMat = toonMat(0xfacc15, 0.32, 0.35)
  const faceMat = toonMat(0xe2e8f0, 0.35, 0.45)

  // 握把本體沿 +Y 方向（揮下時旋轉 X 讓槌頭朝前方 -Z/+Z 砸下）
  // 這裡設計：pivot 原點在手腕，沿 +Y 向上 0.95 到槌頭中心；向前（+Z）傾倒 +Math.PI/2 時槌頭砸向正下方
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 1.08, 7), handleMat)
  handle.position.set(0, 0.5, 0)
  handle.castShadow = true
  pivot.add(handle)

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.088, 0.3, 7), gripMat)
  grip.position.set(0, 0.14, 0)
  grip.castShadow = true
  pivot.add(grip)

  // 卡通大木槌頭（橫置，沿 Z 軸方向為敲擊面，這樣繞 X 軸前揮 90 度時，圓面正對釘頭！）
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.72, 10), headWoodMat)
  head.rotation.x = Math.PI / 2
  head.position.set(0, 1.05, 0)
  head.castShadow = true
  pivot.add(head)

  // 兩端金屬敲擊面與金色飾環
  for (const side of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.06, 10), faceMat)
    face.rotation.x = Math.PI / 2
    face.position.set(0, 1.05, side * 0.37)
    pivot.add(face)

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.295, 0.295, 0.08, 10), bandMat)
    band.rotation.x = Math.PI / 2
    band.position.set(0, 1.05, side * 0.24)
    pivot.add(band)
  }

  return pivot
}

function buildNail(xOffset: number): NailVisual {
  const root = new THREE.Group()
  root.position.set(xOffset, 0, 0)

  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.68,
    flatShading: true,
  })
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.75,
    flatShading: true,
  })

  // 下半段釘身（固定垂直插入木頭）
  const halfH = NAIL_VISUAL_HEIGHT * 0.5
  const lowerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, halfH, 8), shaftMat)
  lowerShaft.position.y = halfH * 0.5
  lowerShaft.castShadow = true
  root.add(lowerShaft)

  // 上半段樞軸（敲彎時從這裡歪斜折彎！）
  const bendPivot = new THREE.Group()
  bendPivot.position.y = halfH
  root.add(bendPivot)

  const upperShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, halfH, 8), shaftMat)
  upperShaft.position.y = halfH * 0.5
  upperShaft.castShadow = true
  bendPivot.add(upperShaft)

  // 閃亮大釘頭
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.155, 0.075, 10), headMat)
  head.position.y = halfH + 0.032
  head.castShadow = true
  bendPivot.add(head)

  // 釘頭上方閃亮圓環（標示當前目標釘子 / 完美閃耀）
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  })
  const glowRing = new THREE.Mesh(new THREE.RingGeometry(0.19, 0.25, 16), glowMat)
  glowRing.rotation.x = -Math.PI / 2
  glowRing.position.y = halfH + 0.08
  glowRing.visible = false
  bendPivot.add(glowRing)

  return {
    root,
    lowerShaft,
    bendPivot,
    upperShaft,
    head,
    glowRing,
    shaftMat,
    headMat,
    glowMat,
    xOffset,
  }
}

function buildStation(player: RosterPlayer, index: number, x: number, y: number, z: number): StationRig {
  const root = new THREE.Group()
  root.position.set(x, y, z)

  const playerColor = new THREE.Color(player.hex).getHex()

  // 若在後排有墊高底座，加一塊原木台階
  if (y > 0.05) {
    const riser = new THREE.Mesh(new THREE.BoxGeometry(3.15, y, 2.55), toonMat(0x9a6b3e, 0.82))
    riser.position.set(0, -y / 2, -0.35)
    riser.receiveShadow = true
    riser.castShadow = true
    root.add(riser)
  }

  // ── 3D 動物角色站在工作台後方，面向 +Z（正面朝向觀眾與工作台）──
  const char = new three.PartyCharacter(player, index)
  char.root.position.set(0, 0, -0.95)
  char.setFacing(0) // +Z 正面
  char.setAnimation('idle', 1)
  root.add(char.root)
  // 矮個子墊木箱才搆得到釘子，臉也不會被工作台擋住
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1, 0.6), toonMat(0x9a6b3e, 0.8))
  crate.position.z = -0.95
  crate.visible = false
  crate.castShadow = true
  root.add(crate)

  // ── 厚實木工工作台支架（位於角色前方 z = +0.28）──
  const benchZ = 0.28
  const legMat = toonMat(0x7c4a21, 0.78)
  const trimMat = toonMat(playerColor, 0.45)

  for (const side of [-1, 1]) {
    const legA = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.88, 0.2), legMat)
    legA.position.set(side * 1.1, 0.42, benchZ - 0.22)
    legA.rotation.x = 0.14
    legA.castShadow = true
    legA.receiveShadow = true
    root.add(legA)

    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.88, 0.2), legMat)
    legB.position.set(side * 1.1, 0.42, benchZ + 0.22)
    legB.rotation.x = -0.14
    legB.castShadow = true
    legB.receiveShadow = true
    root.add(legB)
  }

  // 玩家代表色正面橫條（一眼認出誰的工作台）
  const frontBar = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.22, 0.14), trimMat)
  frontBar.position.set(0, 0.45, benchZ + 0.34)
  frontBar.castShadow = true
  root.add(frontBar)

  // ── 木工長樑承載層（可滑出換新 + 受擊微震）──
  const beamCarrier = new THREE.Group()
  beamCarrier.position.set(0, 0.86, benchZ)
  root.add(beamCarrier)

  const beamGroup = new THREE.Group()
  beamCarrier.add(beamGroup)

  const beamW = 2.68
  const beamH = 0.44
  const beamD = 0.72
  const beamMesh = new THREE.Mesh(new THREE.BoxGeometry(beamW, beamH, beamD), toonMat(0xd49556, 0.72))
  beamMesh.position.y = beamH / 2
  beamMesh.castShadow = true
  beamMesh.receiveShadow = true
  beamGroup.add(beamMesh)

  // 木樑前側深色木紋飾條
  const grainMat = toonMat(0xa4622b, 0.82)
  for (let k = 0; k < 2; k++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(beamW - 0.12, 0.045, 0.03), grainMat)
    strip.position.set(0, 0.14 + k * 0.16, beamD / 2 + 0.01)
    beamGroup.add(strip)
  }

  // 兩側年輪切面
  const endCapMat = toonMat(0xe7b980, 0.76)
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.04, beamH - 0.06, beamD - 0.06), endCapMat)
    cap.position.set(side * (beamW / 2 + 0.01), beamH / 2, 0)
    beamGroup.add(cap)
  }

  // 5 根立體銀色大釘子插在木樑頂面
  const nails: NailVisual[] = []
  const nailSpacing = 0.48
  const startNailX = -((NAILS_PER_BEAM - 1) * nailSpacing) / 2
  for (let k = 0; k < NAILS_PER_BEAM; k++) {
    const nx = startNailX + k * nailSpacing
    const nail = buildNail(nx)
    nail.root.position.set(nx, beamH, 0)
    beamGroup.add(nail.root)
    nails.push(nail)
  }

  // ── 卡通大木槌（對準釘子上方，揮擊時猛砸釘頭）──
  const hammerPivot = buildHammer(player.hex)
  const hammerHomeX = startNailX
  hammerPivot.position.set(hammerHomeX, beamH + 0.86 + 0.42, benchZ - 0.65)
  hammerPivot.rotation.set(-0.35, 0, 0)
  root.add(hammerPivot)

  const rig: StationRig = {
    playerId: player.id,
    root,
    char,
    beamCarrier,
    beamGroup,
    nails,
    hammerPivot,
    crate,
    hammerHomeX,
    beamIndex: 0,
    visualRemaining: NAIL_HEIGHT,
    bentActive: false,
    bentAnim: 0,
    swingAnim: 1,
    beamBounce: 0,
    swapAnim: 0,
    swapActive: false,
    perfectFlash: 0,
    getActiveNailWorldPos(out: THREE.Vector3) {
      const n = nails[Math.min(rig.beamIndex, nails.length - 1)]
      n.head.getWorldPosition(out)
      return out
    },
    getHudAnchorWorldPos(out: THREE.Vector3) {
      const n = nails[Math.min(rig.beamIndex, nails.length - 1)]
      out.set(n.xOffset, beamH + 0.86 + NAIL_VISUAL_HEIGHT + 0.35, benchZ)
      root.localToWorld(out)
      return out
    },
  }

  resetBeamNails(rig)
  return rig
}

/** 重置整根木樑上的 5 根釘子（全部立起，第一根標亮） */
export function resetBeamNails(rig: StationRig) {
  rig.beamIndex = 0
  rig.visualRemaining = NAIL_HEIGHT
  rig.bentActive = false
  rig.bentAnim = 0
  rig.nails.forEach((n, idx) => {
    n.bendPivot.rotation.set(0, 0, 0)
    n.shaftMat.color.setHex(0xcbd5e1)
    n.shaftMat.emissive.setHex(0x000000)
    n.headMat.color.setHex(0xe2e8f0)
    n.headMat.emissive.setHex(0x000000)
    n.headMat.emissiveIntensity = 0
    if (idx === 0) {
      setNailExposure(n, 1)
      n.glowRing.visible = true
      n.glowMat.color.setHex(0xfacc15)
    } else {
      // 尚未輪到的釘子先預插在木頭上（略低一點以突顯當前目標釘子）
      setNailExposure(n, 0.72)
      n.glowRing.visible = false
    }
  })
}

/** 設定單根釘子露出比例（0 = 釘平，1 = 100% 露出） */
export function setNailExposure(nail: NailVisual, ratio: number) {
  const clamped = Math.max(0, Math.min(1, ratio))
  // 釘子插入木樑的深度：ratio = 1 時 y = 0（全露），ratio = 0 時 y = -NAIL_VISUAL_HEIGHT（只剩釘頭平貼木面）
  nail.root.position.y = 0.44 - (1 - clamped) * NAIL_VISUAL_HEIGHT
}

/** 建立一排彩色三角旗 */
function buildBunting(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  count: number,
  flagsOut: { mesh: THREE.Mesh; phase: number }[],
): THREE.Group {
  const g = new THREE.Group()
  // 兩端木柱
  const poleMat = toonMat(0x78350f, 0.85)
  for (const p of [p1, p2]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, p.y + 0.3, 6), poleMat)
    pole.position.set(p.x, (p.y + 0.3) / 2, p.z)
    pole.castShadow = true
    g.add(pole)
  }

  // 繩索與彩旗
  const flagGeo = new THREE.ConeGeometry(0.28, 0.56, 3)
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count
    const pos = new THREE.Vector3().lerpVectors(p1, p2, t)
    const sag = Math.sin(t * Math.PI) * 0.65
    pos.y -= sag

    const flag = new THREE.Mesh(flagGeo, toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.45))
    flag.position.copy(pos)
    flag.rotation.z = Math.PI // 尖端朝下
    flag.castShadow = true
    g.add(flag)
    flagsOut.push({ mesh: flag, phase: i * 0.55 })
  }
  return g
}

/** 建立可愛 Low Poly 原木堆與木桶裝飾 */
function buildWoodProps(root: THREE.Group, random: () => number) {
  const logMat = toonMat(0x9a5b25, 0.82)
  const logEndMat = toonMat(0xfde68a, 0.78)
  const sawdustMat = toonMat(0xfbbf24, 0.9)

  // 左右原木堆
  const stackPositions = [
    [-11.5, -5.8, 0.3],
    [11.5, -5.8, -0.35],
    [-13.0, 2.2, 0.8],
    [13.0, 2.2, -0.8],
  ]
  for (const [sx, sz, rotY] of stackPositions) {
    const stack = new THREE.Group()
    stack.position.set(sx, 0, sz)
    stack.rotation.y = rotY
    const coords = [
      [-0.45, 0.28],
      [0.45, 0.28],
      [0, 0.76],
    ]
    for (const [lx, ly] of coords) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.4, 7), logMat)
      log.rotation.x = Math.PI / 2
      log.position.set(lx, ly, 0)
      log.castShadow = true
      log.receiveShadow = true
      stack.add(log)

      for (const side of [-1, 1]) {
        const end = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 7), logEndMat)
        end.rotation.x = Math.PI / 2
        end.position.set(lx, ly, side * 1.2)
        stack.add(end)
      }
    }
    root.add(stack)
  }

  // 散落木屑塊裝飾（廣場周圍）
  const chipGeo = new THREE.BoxGeometry(0.18, 0.04, 0.11)
  for (let i = 0; i < 42; i++) {
    const angle = random() * Math.PI * 2
    const radius = 6.2 + random() * 8.5
    const chip = new THREE.Mesh(chipGeo, sawdustMat)
    chip.position.set(Math.cos(angle) * radius, 0.04, Math.sin(angle) * radius * 0.72)
    chip.rotation.y = random() * Math.PI
    root.add(chip)
  }
}

/** 建立飄浮雲朵 */
function buildClouds(root: THREE.Group, random: () => number) {
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  const cloudMat = toonMat(0xffffff, 0.92)
  for (let i = 0; i < 7; i++) {
    const cg = new THREE.Group()
    const puffs = [
      [0, 0, 0, 1.5],
      [-1.2, -0.2, 0.2, 1.05],
      [1.25, -0.15, -0.1, 1.15],
    ]
    for (const [px, py, pz, r] of puffs) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), cloudMat)
      m.position.set(px, py, pz)
      cg.add(m)
    }
    cg.position.set(-28 + i * 10 + (random() - 0.5) * 3, 14 + random() * 5, -24 - random() * 14)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.45 + random() * 0.55 })
  }
  return clouds
}

/**
 * 建立完整的 3D 陽光木工坊場景（支援 1～8 人單排/雙排動態排布 + 共用 PodiumRig）。
 */
export function buildWorkshopScene(players: RosterPlayer[], random: () => number): WorkshopSceneRefs {
  const root = new THREE.Group()
  const flags: { mesh: THREE.Mesh; phase: number }[] = []

  // ── 廣大草地基底 ──
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(88, 92, 0.8, 36), toonMat(0x5bbf59, 0.88))
  grass.position.set(0, -0.42, 0)
  grass.receiveShadow = true
  root.add(grass)

  // ── 戶外木工派對廣場鋪面（暖沙木色圓形大廣場）──
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 16.2, 0.22, 32), toonMat(0xf5deb3, 0.82))
  plaza.position.set(0, -0.09, 0.2)
  plaza.receiveShadow = true
  root.add(plaza)

  const plazaRim = new THREE.Mesh(new THREE.TorusGeometry(15.6, 0.24, 8, 40), toonMat(0xb45309, 0.72))
  plazaRim.rotation.x = Math.PI / 2
  plazaRim.position.set(0, 0.04, 0.2)
  root.add(plazaRim)

  // ── 背景木工坊招牌門樓 ──
  const archZ = -7.6
  const pillarMat = toonMat(0x7c3f14, 0.78)
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.4, 0.55), pillarMat)
    pillar.position.set(side * 6.8, 2.7, archZ)
    pillar.castShadow = true
    root.add(pillar)
  }
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.65, 0.72), toonMat(0x9a4d19, 0.7))
  topBeam.position.set(0, 5.3, archZ)
  topBeam.castShadow = true
  root.add(topBeam)

  // 招牌立體大木槌雕飾
  const signHammer = buildHammer('#facc15')
  signHammer.scale.setScalar(1.35)
  signHammer.position.set(0, 5.5, archZ + 0.45)
  signHammer.rotation.set(0, 0, -0.55)
  root.add(signHammer)

  // ── 彩色三角旗 ──
  root.add(buildBunting(new THREE.Vector3(-12.5, 4.8, -5.5), new THREE.Vector3(-6.8, 5.2, archZ), 8, flags))
  root.add(buildBunting(new THREE.Vector3(6.8, 5.2, archZ), new THREE.Vector3(12.5, 4.8, -5.5), 8, flags))
  root.add(buildBunting(new THREE.Vector3(-6.8, 5.2, archZ), new THREE.Vector3(6.8, 5.2, archZ), 14, flags))

  // ── 氣球柱與 Low Poly 樹木 ──
  root.add(three.createBalloonPost(-8.6, -6.2, 0))
  root.add(three.createBalloonPost(8.6, -6.2, 3))
  root.add(three.createBalloonPost(-12.2, 2.4, 1))
  root.add(three.createBalloonPost(12.2, 2.4, 4))

  const treeCoords: [number, number, number][] = [
    [-15.5, -10.5, 1.35],
    [-10.2, -13.5, 1.15],
    [-3.5, -15.0, 1.4],
    [4.2, -14.8, 1.25],
    [10.8, -13.0, 1.2],
    [16.0, -10.0, 1.35],
    [-18.5, -2.5, 1.25],
    [18.5, -2.5, 1.3],
    [-17.2, 6.5, 1.1],
    [17.2, 6.5, 1.15],
  ]
  for (const [tx, tz, sc] of treeCoords) {
    root.add(three.createTree(tx, tz, sc))
  }

  // ── 原木堆與木屑裝飾 ──
  buildWoodProps(root, random)

  // ── 飄浮白雲 ──
  const clouds = buildClouds(root, random)

  // ── 依人數配置 1～8 座工作台（1～4 單排、5～8 雙排）──
  const stations = new Map<string, StationRig>()
  const chars = new Map<string, three.PartyCharacter>()
  const n = players.length
  const twoRows = n > 4
  const frontCount = twoRows ? Math.ceil(n / 2) : n
  const backCount = twoRows ? n - frontCount : 0
  const spacingX = twoRows ? 3.55 : n <= 2 ? 3.6 : 3.35

  players.forEach((p, idx) => {
    let x = 0
    let y = 0
    let z = 0
    if (!twoRows) {
      x = (idx - (n - 1) / 2) * spacingX
      y = 0
      z = 0.2
    } else if (idx < frontCount) {
      x = (idx - (frontCount - 1) / 2) * spacingX
      y = 0
      z = 2.5
    } else {
      const bi = idx - frontCount
      x = (bi - (backCount - 1) / 2) * spacingX
      y = 0.72 // 後排墊高，視線完全不被前排擋住
      z = -2.2
    }
    const rig = buildStation(p, idx, x, y, z)
    root.add(rig.root)
    stations.set(p.id, rig)
    chars.set(p.id, rig.char)
  })

  // ── 依人數計算滿版最佳鏡頭位置 ──
  const maxCols = Math.max(frontCount, backCount)
  const spanX = (maxCols - 1) * spacingX + 3.2
  let camIdealPos: THREE.Vector3
  let camIdealLook: THREE.Vector3
  if (!twoRows) {
    const dist = Math.max(7.2, spanX * 0.74 + 2.2)
    camIdealPos = new THREE.Vector3(0, 4.3 + Math.max(0, n - 2) * 0.45, dist)
    camIdealLook = new THREE.Vector3(0, 1.35, -0.25)
  } else {
    const dist = Math.max(12.2, spanX * 0.72 + 4.4)
    camIdealPos = new THREE.Vector3(0, 7.2, dist)
    camIdealLook = new THREE.Vector3(0, 1.3, 0.25)
  }

  const camIntroPos = camIdealPos.clone().add(new THREE.Vector3(-4.5, 4.2, 5.5))
  const camIntroLook = camIdealLook.clone().add(new THREE.Vector3(0, 0.4, -1.2))

  // ── 共用 3D 頒獎台（置於遠處 z = 80，比賽結束切換鏡頭）──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  return {
    root,
    stations,
    chars,
    podium,
    clouds,
    flags,
    camIdealPos,
    camIdealLook,
    camIntroPos,
    camIntroLook,
    updateAmbient(dt, t) {
      for (const f of flags) {
        f.mesh.rotation.x = Math.sin(t * 4.2 + f.phase) * 0.22
      }
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt
        if (c.mesh.position.x > 42) c.mesh.position.x = -42
      }
    },
  }
}
