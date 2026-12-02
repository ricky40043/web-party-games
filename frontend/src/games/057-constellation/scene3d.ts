import * as THREE from 'three'
import type { RosterPlayer } from '@/sdk'
import { FIELD_ASPECT, STAR_COUNT, type Puzzle } from './logic'

/** 星盤實體尺寸（寬:深 = 0.75 = FIELD_ASPECT，與手機觸控板比例完全一致） */
export const BOARD_D = 11.2
export const BOARD_W = BOARD_D * FIELD_ASPECT // 8.4
export const BOARD_Y = 1.68
export const BOARD_PAD = 0.52

const MAX_SEGMENTS = 8
const UP_VEC = new THREE.Vector3(0, 1, 0)
const tmpDir = new THREE.Vector3()
const tmpMid = new THREE.Vector3()
const tmpQuat = new THREE.Quaternion()

function toonMat(color: number, roughness = 0.62, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

/** 將 logic.ts 的星空正規化座標 (0..1, 0..1) 精準對應至 3D 星盤表面座標 */
export function starToWorld(sx: number, sy: number, yOffset = 0, out = new THREE.Vector3()): THREE.Vector3 {
  const usableW = BOARD_W - BOARD_PAD * 2
  const usableD = BOARD_D - BOARD_PAD * 2
  const wx = (sx - 0.5) * usableW
  const wz = (sy - 0.5) * usableD
  return out.set(wx, BOARD_Y + 0.16 + yOffset, wz)
}

/** 建立柔和徑向光暈貼圖 */
function createGlowTexture(innerRgba: string, midRgba: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const g = canvas.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62)
    grad.addColorStop(0, innerRgba)
    grad.addColorStop(0.45, midRgba)
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 建立星盤表面深藍星圖與精細座標刻度貼圖 */
function createStarboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 1024
  const g = canvas.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(384, 512, 40, 384, 512, 620)
    grad.addColorStop(0, '#16255c')
    grad.addColorStop(0.55, '#0c1640')
    grad.addColorStop(1, '#060a24')
    g.fillStyle = grad
    g.fillRect(0, 0, 768, 1024)

    // 同心星象儀圓環與方位線
    g.strokeStyle = 'rgba(147, 197, 253, 0.16)'
    g.lineWidth = 2
    for (const r of [140, 260, 380, 480]) {
      g.beginPath()
      g.arc(384, 512, r, 0, Math.PI * 2)
      g.stroke()
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      g.beginPath()
      g.moveTo(384 + Math.cos(a) * 140, 512 + Math.sin(a) * 140)
      g.lineTo(384 + Math.cos(a) * 480, 512 + Math.sin(a) * 480)
      g.stroke()
    }

    // 淡星象網格（4x4 分區，方便玩家對照手機觸控板位置）
    g.strokeStyle = 'rgba(250, 204, 21, 0.12)'
    g.lineWidth = 2
    const padX = 48
    const padY = 48
    const uw = 768 - padX * 2
    const uh = 1024 - padY * 2
    for (let i = 0; i <= 4; i++) {
      const x = padX + (uw * i) / 4
      g.beginPath()
      g.moveTo(x, padY)
      g.lineTo(x, 1024 - padY)
      g.stroke()
      const y = padY + (uh * i) / 4
      g.beginPath()
      g.moveTo(padX, y)
      g.lineTo(768 - padX, y)
      g.stroke()
    }

    // 外框高對比金線與座標標記（A-D / 1-4）
    g.strokeStyle = 'rgba(250, 204, 21, 0.55)'
    g.lineWidth = 5
    g.strokeRect(18, 18, 732, 988)

    g.fillStyle = 'rgba(253, 224, 71, 0.72)'
    g.font = '800 22px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const cols = ['A', 'B', 'C', 'D']
    for (let i = 0; i < 4; i++) {
      const cx = padX + (uw * (i + 0.5)) / 4
      g.fillText(cols[i], cx, 32)
      g.fillText(cols[i], cx, 992)
    }
    for (let i = 0; i < 4; i++) {
      const cy = padY + (uh * (i + 0.5)) / 4
      g.fillText(`${i + 1}`, 32, cy)
      g.fillText(`${i + 1}`, 736, cy)
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** 建立立體圓頂天文台建築（含可旋轉望遠鏡） */
function createObservatory(x: number, y: number, z: number, scale = 1, facingY = 0): { group: THREE.Group; dome: THREE.Group } {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.scale.setScalar(scale)
  group.rotation.y = facingY

  // 石砌圓柱塔身
  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.65, 3.6, 12), toonMat(0x283666, 0.78))
  base.position.y = 1.8
  base.castShadow = true
  base.receiveShadow = true
  group.add(base)

  // 金色腰環
  const belt = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.14, 6, 16), toonMat(0xfbbf24, 0.35, 0.35))
  belt.rotation.x = Math.PI / 2
  belt.position.y = 3.55
  group.add(belt)

  // 溫暖發光窗戶
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  })
  for (let i = 0; i < 3; i++) {
    const a = -0.7 + i * 0.7
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.78, 0.18), winMat)
    win.position.set(Math.sin(a) * 2.42, 1.9, Math.cos(a) * 2.42)
    win.rotation.y = a
    group.add(win)
  }

  // 可旋轉天文台圓頂 + 望遠鏡筒
  const dome = new THREE.Group()
  dome.position.y = 3.6
  const domeShell = new THREE.Mesh(
    new THREE.SphereGeometry(2.35, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    toonMat(0x3b4d8a, 0.45, 0.28),
  )
  domeShell.castShadow = true
  dome.add(domeShell)

  // 觀測縫隙黑條
  const slit = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.2, 2.3), toonMat(0x0b1029, 0.9))
  slit.position.set(0, 1.15, 0.55)
  dome.add(slit)

  // 立體望遠鏡鏡筒（向天空斜指）
  const scopeGroup = new THREE.Group()
  scopeGroup.position.set(0, 1.35, 0.6)
  scopeGroup.rotation.x = -0.68
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 3.2, 10), toonMat(0xe2e8f0, 0.32, 0.45))
  tube.rotation.x = Math.PI / 2
  tube.position.z = 1.2
  scopeGroup.add(tube)

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 6, 12), toonMat(0xfacc15, 0.3, 0.4))
  rim.position.z = 2.8
  scopeGroup.add(rim)

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.27, 10),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc }),
  )
  lens.position.z = 2.82
  scopeGroup.add(lens)

  dome.add(scopeGroup)
  group.add(dome)

  return { group, dome }
}

/** 建立立體發光彎月 */
function createCrescentMoon(): THREE.Group {
  const g = new THREE.Group()
  const shape = new THREE.Shape()
  const r = 2.2
  shape.absarc(0, 0, r, -Math.PI * 0.65, Math.PI * 0.65, false)
  shape.absarc(0.9, 0.2, r * 0.82, Math.PI * 0.52, -Math.PI * 0.56, true)

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.45,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 2,
    curveSegments: 18,
  })
  geo.center()
  const mat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde047,
    emissiveIntensity: 0.78,
    roughness: 0.32,
    flatShading: true,
  })
  g.add(new THREE.Mesh(geo, mat))

  const haloTex = createGlowTexture('rgba(254, 240, 138, 0.58)', 'rgba(253, 224, 71, 0.16)')
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  halo.scale.set(10, 10, 1)
  halo.position.z = -0.35
  g.add(halo)
  return g
}

/** 建立夜色 Low Poly 針葉樹 */
function createNightPine(x: number, y: number, z: number, scale: number, tint = 0x162447): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.scale.setScalar(scale)
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.3, 6), toonMat(0x271e38, 0.9))
  trunk.position.y = 0.65
  g.add(trunk)
  const mat1 = toonMat(tint, 0.82)
  const mat2 = toonMat(tint + 0x061018, 0.78)
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2.2, 6), mat1)
  c1.position.y = 1.9
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.9, 6), mat2)
  c2.position.y = 3.05
  const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.5, 6), mat1)
  c3.position.y = 4.05
  g.add(c1, c2, c3)
  return g
}

export interface StarNode3D {
  group: THREE.Group
  coreMesh: THREE.Mesh
  coreMat: THREE.MeshStandardMaterial
  ringMesh: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  glowSprite: THREE.Sprite
  glowMat: THREE.SpriteMaterial
  phase: number
}

export interface PlayerBeamSet3D {
  segments: THREE.Mesh[]
  cursorGroup: THREE.Group
  cursorRing: THREE.Mesh
  cursorMat: THREE.MeshStandardMaterial
  cursorBeamMat: THREE.MeshBasicMaterial
}

export interface PlayerAltarSlot3D {
  playerId: string
  pos: THREE.Vector3
  facing: number
  haloRing: THREE.Mesh
  haloMat: THREE.MeshStandardMaterial
  discMat: THREE.MeshBasicMaterial
}

export interface ObservatorySceneRefs {
  root: THREE.Group
  starNodes: StarNode3D[]
  revealBeams: THREE.Mesh[]
  playerBeams: Map<string, PlayerBeamSet3D>
  playerSlots: Map<string, PlayerAltarSlot3D>
  boardRimMat: THREE.MeshStandardMaterial
  altarRings: THREE.Mesh[]
  observatoryDomes: THREE.Group[]
  moonGroup: THREE.Group
  bgStars: { mesh: THREE.Mesh; baseScale: number; phase: number; speed: number }[]
  dustMotes: { mesh: THREE.Mesh; origin: THREE.Vector3; phase: number; speed: number }[]
  holoCanvas: HTMLCanvasElement
  holoCtx: CanvasRenderingContext2D | null
  holoTex: THREE.CanvasTexture
  syncPuzzle(puzzle: Puzzle): void
  updateBeamSegment(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void
  updateAmbient(dt: number, t: number, excited: boolean): void
}

/** 將單位高度的圓柱體精準連接空間兩點 a -> b */
export function alignBeamMesh(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  tmpDir.subVectors(b, a)
  const len = tmpDir.length()
  if (len < 0.001) {
    mesh.visible = false
    return
  }
  tmpMid.addVectors(a, b).multiplyScalar(0.5)
  tmpDir.normalize()
  tmpQuat.setFromUnitVectors(UP_VEC, tmpDir)
  mesh.position.copy(tmpMid)
  mesh.quaternion.copy(tmpQuat)
  mesh.scale.set(1, len, 1)
  mesh.visible = true
}

/** 建立完整的深藍星空天文台與圓形星座祭壇 3D 場景 */
export function buildObservatoryScene(
  players: RosterPlayer[],
  random: () => number,
): ObservatorySceneRefs {
  const root = new THREE.Group()

  // ── 1. 夜空月光與星盤祭壇重點照明 ──
  const boardLight = new THREE.PointLight(0x93c5fd, 2.2, 34)
  boardLight.position.set(0, 10.5, 2)
  root.add(boardLight)

  const altarGlowLight = new THREE.PointLight(0xfde68a, 1.5, 26)
  altarGlowLight.position.set(0, 4.2, 6.5)
  root.add(altarGlowLight)

  // ── 2. 遠景彎月與漫天 3D 閃爍繁星 ──
  const moonGroup = createCrescentMoon()
  moonGroup.position.set(19, 17.5, -24)
  moonGroup.rotation.z = 0.24
  root.add(moonGroup)

  const bgStars: { mesh: THREE.Mesh; baseScale: number; phase: number; speed: number }[] = []
  const bgStarGeo = new THREE.OctahedronGeometry(0.16, 0)
  const bgPalette = [0xffffff, 0xe0f2fe, 0xfef3c7, 0xc7d2fe, 0xfde68a, 0x93c5fd]
  for (let i = 0; i < 150; i++) {
    const color = bgPalette[Math.floor(random() * bgPalette.length)]
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.45 + random() * 0.5,
    })
    const mesh = new THREE.Mesh(bgStarGeo, mat)
    const angle = random() * Math.PI * 2
    const rad = 24 + random() * 44
    const x = Math.cos(angle) * rad
    const z = Math.sin(angle) * rad - 8
    const y = 4.5 + random() * 26
    const baseScale = 0.45 + random() * 1.15
    mesh.position.set(x, y, z)
    mesh.scale.setScalar(baseScale)
    root.add(mesh)
    bgStars.push({
      mesh,
      baseScale,
      phase: random() * Math.PI * 2,
      speed: 1.5 + random() * 2.8,
    })
  }

  // ── 3. 夜色大地、遠景剪影山丘與針葉樹 ──
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(64, 68, 1.2, 36), toonMat(0x0c1330, 0.92))
  ground.position.y = -0.6
  ground.receiveShadow = true
  root.add(ground)

  const hillConfigs = [
    { x: -24, y: -2.2, z: -22, sx: 16, sy: 7.2, sz: 9, c: 0x0f163b },
    { x: -6, y: -2.6, z: -26, sx: 18, sy: 6.4, sz: 9, c: 0x0b102f },
    { x: 16, y: -2.0, z: -23, sx: 16, sy: 7.5, sz: 9, c: 0x101842 },
    { x: -28, y: -2.2, z: -4, sx: 12, sy: 5.2, sz: 12, c: 0x121b46 },
    { x: 26, y: -2.2, z: -5, sx: 13, sy: 5.5, sz: 12, c: 0x121b46 },
  ]
  for (const h of hillConfigs) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), toonMat(h.c, 0.9))
    hill.position.set(h.x, h.y, h.z)
    hill.scale.set(h.sx, h.sy, h.sz)
    root.add(hill)
  }

  // 兩座圓頂天文台建築（左右後方呼應）
  const obsLeft = createObservatory(-16.5, 0.2, -13.5, 1.35, 0.45)
  const obsRight = createObservatory(16.2, 0.2, -13.0, 1.25, -0.52)
  root.add(obsLeft.group, obsRight.group)
  const observatoryDomes = [obsLeft.dome, obsRight.dome]

  // 遠方夜色松樹剪影
  const pineCoords: [number, number, number, number][] = [
    [-13.2, 0, -16.5, 1.4],
    [-19.5, 0, -8.2, 1.35],
    [-16.5, 0, 2.5, 1.2],
    [13.5, 0, -16.8, 1.35],
    [19.2, 0, -7.5, 1.45],
    [16.8, 0, 2.8, 1.15],
  ]
  for (const [px, py, pz, sc] of pineCoords) {
    root.add(createNightPine(px, py, pz, sc, 0x162447))
  }

  // ── 4. 中央發光圓形星座祭壇石台 ──
  const altarTier1 = new THREE.Mesh(new THREE.CylinderGeometry(13.8, 14.8, 0.55, 36), toonMat(0x1b2654, 0.72))
  altarTier1.position.y = 0.275
  altarTier1.receiveShadow = true
  root.add(altarTier1)

  const altarTier2 = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 12.2, 0.24, 32), toonMat(0x23316b, 0.65))
  altarTier2.position.y = 0.67
  altarTier2.receiveShadow = true
  root.add(altarTier2)

  // 祭壇外圍旋轉雙星象金環
  const ringMatGold = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.42,
    roughness: 0.3,
    metalness: 0.4,
  })
  const ringMatBlue = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.55,
    roughness: 0.25,
  })
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(13.4, 0.14, 8, 48), ringMatGold)
  outerRing.rotation.x = Math.PI / 2
  outerRing.position.y = 0.58
  root.add(outerRing)

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(11.4, 0.09, 6, 40), ringMatBlue)
  innerRing.rotation.x = Math.PI / 2
  innerRing.position.y = 0.82
  root.add(innerRing)
  const altarRings = [outerRing, innerRing]

  // 祭壇外圍六座發光星象石柱
  const goldMat = toonMat(0xfbbf24, 0.32, 0.35)
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * 0.82 + (i / 5) * Math.PI * 1.64
    // 避開正前方鏡頭視線
    if (Math.cos(a) > 0.65) continue
    const px = Math.sin(a) * 12.8
    const pz = Math.cos(a) * 12.8
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 2.8, 6), toonMat(0x31407a, 0.6))
    pillar.position.set(px, 1.95, pz)
    pillar.castShadow = true
    root.add(pillar)

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.38, 0.22, 6), goldMat)
    cap.position.set(px, 3.4, pz)
    root.add(cap)

    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.36, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: i % 2 === 0 ? 0xfacc15 : 0x38bdf8,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      }),
    )
    orb.position.set(px, 4.15, pz)
    root.add(orb)
  }

  // ── 5. 祭壇中央 3D 立體星盤（精準對應 FIELD_ASPECT = 0.75）──
  const ped = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.7, BOARD_Y - 0.65, BOARD_D + 0.7), toonMat(0x1e2b5e, 0.6))
  ped.position.y = 0.65 + (BOARD_Y - 0.65) / 2
  ped.castShadow = true
  ped.receiveShadow = true
  root.add(ped)

  const boardTex = createStarboardTexture()
  const boardTop = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_W, BOARD_D),
    new THREE.MeshBasicMaterial({ map: boardTex }),
  )
  boardTop.rotation.x = -Math.PI / 2
  boardTop.position.y = BOARD_Y + 0.015
  root.add(boardTop)

  // 星盤四周立體發光金框（失誤可短暫閃紅、完成閃金）
  const boardRimMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xfacc15,
    emissiveIntensity: 0.38,
    roughness: 0.3,
    metalness: 0.3,
  })
  const rimT = 0.22
  const rimH = 0.16
  const rimN = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + rimT * 2, rimH, rimT), boardRimMat)
  rimN.position.set(0, BOARD_Y + 0.04, -BOARD_D / 2 - rimT / 2)
  const rimS = rimN.clone()
  rimS.position.z = BOARD_D / 2 + rimT / 2
  const rimW = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, BOARD_D + rimT * 2), boardRimMat)
  rimW.position.set(-BOARD_W / 2 - rimT / 2, BOARD_Y + 0.04, 0)
  const rimE = rimW.clone()
  rimE.position.x = BOARD_W / 2 + rimT / 2
  root.add(rimN, rimS, rimW, rimE)

  // 四角星象寶石
  for (const [cx, cz] of [
    [-BOARD_W / 2 - rimT / 2, -BOARD_D / 2 - rimT / 2],
    [BOARD_W / 2 + rimT / 2, -BOARD_D / 2 - rimT / 2],
    [-BOARD_W / 2 - rimT / 2, BOARD_D / 2 + rimT / 2],
    [BOARD_W / 2 + rimT / 2, BOARD_D / 2 + rimT / 2],
  ]) {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), goldMat)
    gem.position.set(cx, BOARD_Y + 0.18, cz)
    root.add(gem)
  }

  // ── 6. 星盤後方全息星光投影碑（同步呈現目標星座輪廓）──
  const holoCanvas = document.createElement('canvas')
  holoCanvas.width = 512
  holoCanvas.height = 512
  const holoCtx = holoCanvas.getContext('2d')
  const holoTex = new THREE.CanvasTexture(holoCanvas)
  holoTex.colorSpace = THREE.SRGBColorSpace
  const holoGroup = new THREE.Group()
  holoGroup.position.set(0, 4.9, -BOARD_D / 2 - 4.2)
  const holoFrame = new THREE.Mesh(new THREE.BoxGeometry(5.2, 5.2, 0.25), toonMat(0x172554, 0.5))
  holoFrame.position.z = -0.16
  holoGroup.add(holoFrame)
  const holoBorder = new THREE.Mesh(new THREE.BoxGeometry(5.45, 5.45, 0.16), ringMatGold)
  holoBorder.position.z = -0.22
  holoGroup.add(holoBorder)
  const holoScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 4.8),
    new THREE.MeshBasicMaterial({ map: holoTex }),
  )
  holoGroup.add(holoScreen)
  root.add(holoGroup)

  // ── 7. 建立 16 顆 3D 發光多面體星辰球 ──
  const starNodes: StarNode3D[] = []
  const starGeo = new THREE.OctahedronGeometry(0.26, 0)
  const starRingGeo = new THREE.RingGeometry(0.32, 0.42, 16)
  const starGlowTex = createGlowTexture('rgba(255, 252, 215, 0.95)', 'rgba(250, 204, 21, 0.35)')

  for (let i = 0; i < STAR_COUNT; i++) {
    const group = new THREE.Group()
    group.visible = false

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfef08a,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.25,
      flatShading: true,
    })
    const coreMesh = new THREE.Mesh(starGeo, coreMat)
    coreMesh.position.y = 0.14
    group.add(coreMesh)

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    })
    const ringMesh = new THREE.Mesh(starRingGeo, ringMat)
    ringMesh.rotation.x = -Math.PI / 2
    ringMesh.position.y = -0.1
    group.add(ringMesh)

    const glowMat = new THREE.SpriteMaterial({
      map: starGlowTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const glowSprite = new THREE.Sprite(glowMat)
    glowSprite.position.y = 0.14
    glowSprite.scale.setScalar(1.35)
    group.add(glowSprite)

    root.add(group)
    starNodes.push({
      group,
      coreMesh,
      coreMat,
      ringMesh,
      ringMat,
      glowSprite,
      glowMat,
      phase: random() * Math.PI * 2,
    })
  }

  // ── 8. 答案揭曉金色立體星座光束池 ──
  const revealBeams: THREE.Mesh[] = []
  const revealGeo = new THREE.CylinderGeometry(0.085, 0.085, 1, 8)
  const revealMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfacc15,
    emissiveIntensity: 1.25,
    roughness: 0.15,
    transparent: true,
    opacity: 0.92,
  })
  for (let i = 0; i < MAX_SEGMENTS; i++) {
    const m = new THREE.Mesh(revealGeo, revealMat)
    m.visible = false
    root.add(m)
    revealBeams.push(m)
  }

  // ── 9. 每位玩家的 3D 發光星座光束池 + 3D 星光游標 ──
  const playerBeams = new Map<string, PlayerBeamSet3D>()
  const segGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 8)
  const cursorRingGeo = new THREE.TorusGeometry(0.46, 0.055, 8, 24)
  const cursorDotGeo = new THREE.SphereGeometry(0.11, 8, 6)
  const cursorBeamGeo = new THREE.CylinderGeometry(0.03, 0.16, 1.4, 8, 1, true)

  players.forEach((p) => {
    const col = new THREE.Color(p.hex)
    const beamMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.05,
      roughness: 0.2,
    })
    const segments: THREE.Mesh[] = []
    for (let k = 0; k < MAX_SEGMENTS; k++) {
      const m = new THREE.Mesh(segGeo, beamMat)
      m.visible = false
      root.add(m)
      segments.push(m)
    }

    const cursorGroup = new THREE.Group()
    cursorGroup.visible = false
    const cursorMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.0,
      roughness: 0.2,
      transparent: true,
      opacity: 0.95,
    })
    const cursorRing = new THREE.Mesh(cursorRingGeo, cursorMat)
    cursorRing.rotation.x = Math.PI / 2
    cursorGroup.add(cursorRing)

    const dot = new THREE.Mesh(cursorDotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }))
    cursorGroup.add(dot)

    const cursorBeamMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const vBeam = new THREE.Mesh(cursorBeamGeo, cursorBeamMat)
    vBeam.position.y = 0.72
    cursorGroup.add(vBeam)

    root.add(cursorGroup)
    playerBeams.set(p.id, { segments, cursorGroup, cursorRing, cursorMat, cursorBeamMat })
  })

  // ── 10. 1～8 隻動物圍繞祭壇觀星站位（左、後、右三側，絕不遮前景視角）──
  const playerSlots = new Map<string, PlayerAltarSlot3D>()
  const slotCoords = computeAltarSlots(players.length)
  players.forEach((p, i) => {
    const pos = slotCoords[i]
    const facing = Math.atan2(-pos.x, -pos.z)
    const col = new THREE.Color(p.hex)

    const haloMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    })
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.08, 8, 24), haloMat)
    haloRing.rotation.x = Math.PI / 2
    haloRing.position.set(pos.x, pos.y + 0.06, pos.z)
    root.add(haloRing)

    const discMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
    })
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.86, 20), discMat)
    disc.rotation.x = -Math.PI / 2
    disc.position.set(pos.x, pos.y + 0.04, pos.z)
    root.add(disc)

    playerSlots.set(p.id, { playerId: p.id, pos, facing, haloRing, haloMat, discMat })
  })

  // ── 11. 漂浮星塵微粒 ──
  const dustMotes: { mesh: THREE.Mesh; origin: THREE.Vector3; phase: number; speed: number }[] = []
  const moteGeo = new THREE.OctahedronGeometry(0.08, 0)
  for (let i = 0; i < 24; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfef08a : 0x7dd3fc })
    const mesh = new THREE.Mesh(moteGeo, mat)
    const a = random() * Math.PI * 2
    const rad = 5.5 + random() * 9.5
    const ox = Math.cos(a) * rad
    const oz = Math.sin(a) * rad
    const oy = 1.6 + random() * 4.5
    mesh.position.set(ox, oy, oz)
    root.add(mesh)
    dustMotes.push({
      mesh,
      origin: new THREE.Vector3(ox, oy, oz),
      phase: random() * Math.PI * 2,
      speed: 0.8 + random() * 1.1,
    })
  }

  return {
    root,
    starNodes,
    revealBeams,
    playerBeams,
    playerSlots,
    boardRimMat,
    altarRings,
    observatoryDomes,
    moonGroup,
    bgStars,
    dustMotes,
    holoCanvas,
    holoCtx,
    holoTex,
    syncPuzzle(puzzle: Puzzle) {
      const p = new THREE.Vector3()
      for (let i = 0; i < starNodes.length; i++) {
        const node = starNodes[i]
        const s = puzzle.stars[i]
        if (!s) {
          node.group.visible = false
          continue
        }
        starToWorld(s.x, s.y, 0, p)
        node.group.position.copy(p)
        node.group.visible = true
      }
      // 重繪全息星象碑目標輪廓
      drawHoloConstellation(holoCtx, puzzle)
      holoTex.needsUpdate = true
    },
    updateBeamSegment: alignBeamMesh,
    updateAmbient(dt, t, excited) {
      const rate = excited ? 2.2 : 1.0
      outerRing.rotation.z += dt * 0.12 * rate
      innerRing.rotation.z -= dt * 0.2 * rate
      observatoryDomes[0].rotation.y = Math.sin(t * 0.28) * 0.35
      observatoryDomes[1].rotation.y = Math.cos(t * 0.24) * 0.35

      moonGroup.position.y = 17.5 + Math.sin(t * 0.6) * 0.28
      moonGroup.rotation.z = 0.24 + Math.sin(t * 0.4) * 0.04

      for (const s of bgStars) {
        const tw = 0.65 + 0.42 * Math.sin(t * s.speed + s.phase)
        s.mesh.scale.setScalar(s.baseScale * tw)
        ;(s.mesh.material as THREE.MeshBasicMaterial).opacity =
          0.3 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase))
      }

      for (const m of dustMotes) {
        m.mesh.position.x = m.origin.x + Math.sin(t * m.speed + m.phase) * 0.55
        m.mesh.position.y = m.origin.y + Math.cos(t * m.speed * 1.2 + m.phase) * 0.4
        m.mesh.rotation.y += dt * 1.6
      }
    },
  }
}

/** 繪製後方 3D 全息星象碑上的目標星座輪廓 */
function drawHoloConstellation(g: CanvasRenderingContext2D | null, pz: Puzzle) {
  if (!g) return
  g.clearRect(0, 0, 512, 512)
  const grad = g.createRadialGradient(256, 256, 20, 256, 256, 260)
  grad.addColorStop(0, '#1e3a8a')
  grad.addColorStop(1, '#0b1132')
  g.fillStyle = grad
  g.fillRect(0, 0, 512, 512)

  g.strokeStyle = 'rgba(250, 204, 21, 0.35)'
  g.lineWidth = 4
  g.strokeRect(12, 12, 488, 488)

  g.fillStyle = '#fde047'
  g.font = '800 34px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(`${pz.shape.emoji} ${pz.shape.name}`, 256, 52)

  const pts = pz.shape.points
  const s = 310
  const ox = 256 - s / 2
  const oy = 112
  const at = (i: number) => [ox + pts[i][0] * s, oy + pts[i][1] * s] as const

  g.save()
  g.setLineDash([12, 10])
  g.strokeStyle = 'rgba(255, 232, 145, 0.9)'
  g.lineWidth = 6
  g.beginPath()
  pts.forEach((_, i) => (i ? g.lineTo(...at(i)) : g.moveTo(...at(i))))
  g.stroke()
  g.restore()

  pts.forEach((_, i) => {
    const [px, py] = at(i)
    g.beginPath()
    g.arc(px, py, i === 0 ? 18 : 13, 0, Math.PI * 2)
    g.fillStyle = i === 0 ? '#4ade80' : '#fef9c3'
    g.fill()
    g.fillStyle = i === 0 ? '#86efac' : '#fde047'
    g.font = '900 26px system-ui, sans-serif'
    g.fillText(`${i + 1}`, px + 24, py - 18)
  })
}

/** 依玩家數（1～8 人）安排在星盤左、後、右三側祭壇站位 */
function computeAltarSlots(n: number): THREE.Vector3[] {
  const y = 0.79
  const rx = BOARD_W / 2 + 2.35
  const rz = BOARD_D / 2 + 1.85
  const out: THREE.Vector3[] = []

  if (n <= 1) {
    out.push(new THREE.Vector3(0, y, -rz))
    return out
  }
  if (n === 2) {
    out.push(new THREE.Vector3(-rx, y, -0.8))
    out.push(new THREE.Vector3(rx, y, -0.8))
    return out
  }

  // 3～8 人沿左、後、右弧線均勻分佈
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1)
    const angle = -Math.PI * 0.64 + u * Math.PI * 1.28
    const x = Math.sin(angle) * (rx + 0.45)
    const z = -Math.cos(angle) * (rz + 0.25)
    out.push(new THREE.Vector3(x, y, z))
  }
  return out
}
