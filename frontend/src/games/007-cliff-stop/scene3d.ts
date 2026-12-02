import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { CLIFF } from './logic'

export const WORLD_PER_M = 0.4
export const CLIFF_3D = CLIFF * WORLD_PER_M // 40 單位
export const LANE_W = 3.2
export const START_PAD = 7.5 // 起跑線後方的緩衝柏油長度

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

export interface KartRig {
  playerId: string
  laneZ: number
  root: THREE.Group
  bodyGroup: THREE.Group
  driverMount: THREE.Group
  wheels: THREE.Object3D[]
  exhaustPos: THREE.Vector3 // 相對於 bodyGroup 的排氣管口位置
  skidGroup: THREE.Group
  skidLeft: THREE.Mesh
  skidRight: THREE.Mesh
  goldRing: THREE.Mesh
  statusSprite: THREE.Sprite
  statusCanvas: HTMLCanvasElement
  statusTex: THREE.CanvasTexture
  lastBadgeKey: string
  wheelAngle: number
  setStatusBadge(text: string | null, accentColor?: string, isFail?: boolean): void
}

export interface CliffSceneRefs {
  root: THREE.Group
  trackWidth: number
  laneZ: number[]
  karts: Map<string, KartRig>
  chars: Map<string, three.PartyCharacter>
  flags: { mesh: THREE.Object3D; phase: number }[]
  clouds: { mesh: THREE.Object3D; speed: number }[]
  seaClouds: { mesh: THREE.Object3D; baseX: number; phase: number }[]
  seaMesh: THREE.Mesh
}

function toonMat(color: number, roughness = 0.65, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

/** 建立黃黑斜紋懸崖警示帶紋理 */
function createHazardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = '#facc15'
    g.fillRect(0, 0, 256, 256)
    g.fillStyle = '#111827'
    for (let i = -256; i < 512; i += 64) {
      g.beginPath()
      g.moveTo(i, 0)
      g.lineTo(i + 32, 0)
      g.lineTo(i - 224, 256)
      g.lineTo(i - 256, 256)
      g.closePath()
      g.fill()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 建立黑白格紋起跑線紋理 */
function createCheckerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')
  if (g) {
    const s = 32
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#1e293b'
        g.fillRect(x * s, y * s, s, s)
      }
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 建立距離標牌 CanvasTexture */
function createDistanceSign(label: string, bg: string, fg: string): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 192
  c.height = 96
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = bg
    g.beginPath()
    g.roundRect(6, 6, 180, 84, 18)
    g.fill()
    g.strokeStyle = '#ffffff'
    g.lineWidth = 6
    g.stroke()
    g.fillStyle = fg
    g.font = '900 44px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(label, 96, 50)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true })
  return new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.05), mat)
}

/** 建立 Low Poly 雲朵 */
function createCloud(scale = 1): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0xffffff, 0.92, 0)
  const puffs = [
    { x: 0, y: 0, z: 0, r: 1.5 },
    { x: -1.25, y: -0.2, z: 0.15, r: 1.15 },
    { x: 1.3, y: -0.15, z: -0.1, r: 1.2 },
    { x: 0.35, y: 0.55, z: 0.2, r: 1.05 },
  ]
  for (const pf of puffs) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(pf.r, 1), mat)
    m.position.set(pf.x, pf.y, pf.z)
    g.add(m)
  }
  g.scale.setScalar(scale)
  return g
}

/** 建立遠景紅褐峽谷平頂山（Mesa） */
function createMesa(x: number, y: number, z: number, rTop: number, rBot: number, h: number, color: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 7), toonMat(color, 0.88))
  base.position.y = h / 2
  g.add(base)
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(rTop * 0.94, rTop * 1.04, h * 0.16, 7), toonMat(0xd97706, 0.85))
  cap.position.y = h + h * 0.06
  g.add(cap)
  return g
}

/** 建立路邊警示三角錐 */
function createTrafficCone(x: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.62), toonMat(0xf97316, 0.5))
  base.position.y = 0.05
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 6), toonMat(0xf97316, 0.5))
  cone.position.y = 0.44
  cone.castShadow = true
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.16, 6), toonMat(0xffffff, 0.4))
  band.position.y = 0.48
  g.add(base, cone, band)
  return g
}

/** 建立可旋轉的立體車輪（帶輪框與十字輻條，轉動清晰可見） */
function createWheel(radius = 0.36, width = 0.24): THREE.Group {
  const g = new THREE.Group()
  const tireMat = toonMat(0x1e293b, 0.82, 0.05)
  const rimMat = toonMat(0xe2e8f0, 0.35, 0.3)
  const spokeMat = toonMat(0x64748b, 0.4, 0.2)

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 12), tireMat)
  tire.rotation.x = Math.PI / 2
  tire.castShadow = true
  g.add(tire)

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width + 0.03, 10), rimMat)
  rim.rotation.x = Math.PI / 2
  g.add(rim)

  // 十字輻條讓輪胎旋轉在遠處也清晰可見
  const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.95, 0.07, width + 0.05), spokeMat)
  const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, radius * 0.95, width + 0.05), spokeMat)
  g.add(spoke1, spoke2)
  return g
}

/**
 * 建立可愛 Low Poly 3D 卡丁車。
 * 注意座標系：root.position.x 對應「車頭前端」，車身往 -X 延伸約 2.35 單位，
 * 因此當 root.position.x === CLIFF_3D 時，車頭剛好懸在懸崖邊緣！
 */
function createKartRig(p: RosterPlayer, index: number, laneZ: number): { kart: KartRig; char: three.PartyCharacter } {
  const root = new THREE.Group()
  root.position.set(0, 0, laneZ)

  const bodyGroup = new THREE.Group()
  root.add(bodyGroup)

  const mainColor = new THREE.Color(p.hex).getHex()
  const bodyMat = toonMat(mainColor, 0.42, 0.14)
  const whiteMat = toonMat(0xffffff, 0.38, 0.08)
  const darkMat = toonMat(0x1e293b, 0.72, 0.12)
  const metalMat = toonMat(0x94a3b8, 0.32, 0.55)
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.75,
    roughness: 0.25,
  })

  // 底盤（x: -2.25 ~ -0.15）
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.26, 1.32), darkMat)
  chassis.position.set(-1.2, 0.38, 0)
  chassis.castShadow = true
  chassis.receiveShadow = true
  bodyGroup.add(chassis)

  // 流線型車身主體（玩家專屬色）
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.38, 1.28), bodyMat)
  mainBody.position.set(-1.35, 0.62, 0)
  mainBody.castShadow = true
  mainBody.receiveShadow = true
  bodyGroup.add(mainBody)

  // 前鼻翼（車頭前端 x = -0.05）
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.28, 0.96), bodyMat)
  nose.position.set(-0.38, 0.52, 0)
  nose.rotation.z = -0.14
  nose.castShadow = true
  bodyGroup.add(nose)

  // 白色賽車中央條紋
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 0.28), whiteMat)
  stripe.position.set(-1.12, 0.82, 0)
  bodyGroup.add(stripe)

  // 前防撞保桿
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 1.24), whiteMat)
  bumper.position.set(-0.08, 0.38, 0)
  bumper.castShadow = true
  bodyGroup.add(bumper)

  // 兩側側裙防撞條
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.26, 0.22), bodyMat)
    pod.position.set(-1.2, 0.44, side * 0.72)
    pod.castShadow = true
    bodyGroup.add(pod)

    // 車頭燈
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 8), lampMat)
    lamp.rotation.z = Math.PI / 2
    lamp.position.set(-0.05, 0.56, side * 0.34)
    bodyGroup.add(lamp)
  }

  // 駕駛座靠背與尾翼（Spoiler）
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.84), darkMat)
  seatBack.position.set(-1.82, 0.98, 0)
  seatBack.rotation.z = 0.2
  seatBack.castShadow = true
  bodyGroup.add(seatBack)

  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.08), darkMat)
    strut.position.set(-2.12, 1.02, side * 0.45)
    bodyGroup.add(strut)
  }
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 1.48), bodyMat)
  spoiler.position.set(-2.18, 1.28, 0)
  spoiler.rotation.z = 0.14
  spoiler.castShadow = true
  bodyGroup.add(spoiler)

  // 方向盤
  const wheelPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.48, 6), darkMat)
  wheelPost.position.set(-0.78, 0.92, 0)
  wheelPost.rotation.z = 0.48
  bodyGroup.add(wheelPost)

  const steering = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 6, 12), darkMat)
  steering.position.set(-0.88, 1.12, 0)
  steering.rotation.y = Math.PI / 2
  steering.rotation.x = 0.35
  bodyGroup.add(steering)

  // 後置雙排氣管
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.45, 7), metalMat)
    pipe.rotation.z = Math.PI / 2 - 0.18
    pipe.position.set(-2.34, 0.58, side * 0.28)
    bodyGroup.add(pipe)
  }

  // 四顆旋轉輪胎
  const wheelOffsets: [number, number, number][] = [
    [-0.48, 0.36, 0.78],
    [-0.48, 0.36, -0.78],
    [-1.88, 0.4, 0.82],
    [-1.88, 0.4, -0.82],
  ]
  const wheels: THREE.Object3D[] = []
  wheelOffsets.forEach(([wx, wy, wz], idx) => {
    const w = createWheel(idx >= 2 ? 0.4 : 0.34, idx >= 2 ? 0.28 : 0.22)
    w.position.set(wx, wy, wz)
    bodyGroup.add(w)
    wheels.push(w)
  })

  // 駕駛座掛載點：放入玩家專屬 PartyCharacter
  const driverMount = new THREE.Group()
  driverMount.position.set(-1.32, 0.52, 0)
  bodyGroup.add(driverMount)

  const char = new three.PartyCharacter(p, index)
  char.root.scale.setScalar(0.76)
  char.setFacing(Math.PI / 2) // 面向 +X 賽道前方
  char.setAnimation('idle', 1)
  driverMount.add(char.root)

  // 雙輪煞車焦黑胎痕（獨立於 root，貼在柏油路面上）
  const skidGroup = new THREE.Group()
  skidGroup.visible = false
  const skidMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  })
  const skidGeo = new THREE.PlaneGeometry(1, 0.22)
  const skidLeft = new THREE.Mesh(skidGeo, skidMat)
  skidLeft.rotation.x = -Math.PI / 2
  skidLeft.position.set(0, 0.03, laneZ - 0.78)
  const skidRight = new THREE.Mesh(skidGeo, skidMat)
  skidRight.rotation.x = -Math.PI / 2
  skidRight.position.set(0, 0.03, laneZ + 0.78)
  skidGroup.add(skidLeft, skidRight)

  // 極限急停金色光圈（預設隱藏）
  const goldRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.55, 0.11, 8, 28),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xfacc15,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  )
  goldRing.rotation.x = Math.PI / 2
  goldRing.position.set(-1.1, 0.14, 0)
  goldRing.visible = false
  root.add(goldRing)

  // 3D 浮空狀態標籤（停住距離 / 出局！）
  const statusCanvas = document.createElement('canvas')
  statusCanvas.width = 320
  statusCanvas.height = 92
  const statusTex = new THREE.CanvasTexture(statusCanvas)
  statusTex.colorSpace = THREE.SRGBColorSpace
  const statusMat = new THREE.SpriteMaterial({ map: statusTex, transparent: true, depthTest: false })
  const statusSprite = new THREE.Sprite(statusMat)
  statusSprite.scale.set(4.2, 1.2, 1)
  statusSprite.position.set(-1.1, 3.55, laneZ)
  statusSprite.visible = false

  const kart: KartRig = {
    playerId: p.id,
    laneZ,
    root,
    bodyGroup,
    driverMount,
    wheels,
    exhaustPos: new THREE.Vector3(-2.55, 0.6, 0),
    skidGroup,
    skidLeft,
    skidRight,
    goldRing,
    statusSprite,
    statusCanvas,
    statusTex,
    lastBadgeKey: '',
    wheelAngle: 0,
    setStatusBadge(text, accentColor = '#facc15', isFail = false) {
      if (!text) {
        statusSprite.visible = false
        kart.lastBadgeKey = ''
        return
      }
      const key = `${text}|${accentColor}|${isFail ? 1 : 0}`
      if (key === kart.lastBadgeKey) {
        statusSprite.visible = true
        return
      }
      kart.lastBadgeKey = key
      statusSprite.visible = true
      const g = statusCanvas.getContext('2d')
      if (!g) return
      g.clearRect(0, 0, 320, 92)
      g.fillStyle = isFail ? 'rgba(153, 27, 27, 0.92)' : 'rgba(15, 23, 42, 0.88)'
      g.strokeStyle = isFail ? '#fca5a5' : accentColor
      g.lineWidth = 6
      g.beginPath()
      g.roundRect(10, 10, 300, 72, 26)
      g.fill()
      g.stroke()
      g.fillStyle = isFail ? '#ffffff' : accentColor
      g.font = '900 34px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, 160, 47)
      statusTex.needsUpdate = true
    },
  }

  return { kart, char }
}

/** 建立完整的 3D 峽谷懸崖衝刺賽道 */
export function buildCliffScene(players: RosterPlayer[], random: () => number): CliffSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const trackWidth = n * LANE_W
  const halfW = trackWidth / 2
  const laneZ = players.map((_, i) => (i - (n - 1) / 2) * LANE_W)

  const roadLen = CLIFF_3D + START_PAD
  const roadCenterX = (CLIFF_3D - START_PAD) / 2

  // ── 1. 峽谷高原底座與層次紅褐岩壁 ──
  const canyonWidth = trackWidth + 28
  const plateauH = 32
  const plateau = new THREE.Mesh(
    new THREE.BoxGeometry(roadLen + 22, plateauH, canyonWidth),
    toonMat(0x9a3412, 0.88),
  )
  plateau.position.set(roadCenterX - 11, -plateauH / 2 - 0.12, 0)
  plateau.receiveShadow = true
  root.add(plateau)

  // 兩側峽谷紅土草皮肩帶
  const shoulderMat = toonMat(0xc2410c, 0.84)
  const grassStripMat = toonMat(0x65a30d, 0.82)
  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(new THREE.BoxGeometry(roadLen + 20, 0.24, 13.5), shoulderMat)
    sh.position.set(roadCenterX - 10, -0.1, side * (halfW + 7.2))
    sh.receiveShadow = true
    root.add(sh)

    const gr = new THREE.Mesh(new THREE.BoxGeometry(roadLen + 8, 0.12, 2.2), grassStripMat)
    gr.position.set(roadCenterX - 4, 0.02, side * (halfW + 1.5))
    gr.receiveShadow = true
    root.add(gr)
  }

  // 懸崖斷口立體稜角岩塊（x ≈ CLIFF_3D，往下延伸至深淵）
  const cliffColors = [0xb45309, 0x9a3412, 0x7c2d12, 0xd97706]
  const rockCount = Math.max(14, Math.ceil(canyonWidth / 2.2))
  for (let i = 0; i < rockCount; i++) {
    const rz = -canyonWidth / 2 + (i / (rockCount - 1)) * canyonWidth
    for (let tier = 0; tier < 3; tier++) {
      const rw = 2.6 + random() * 2.2
      const rh = 7 + random() * 6
      const rd = 2.6 + random() * 2.4
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1, 0),
        toonMat(cliffColors[(i + tier) % cliffColors.length], 0.9),
      )
      rock.scale.set(rw * 0.6, rh * 0.55, rd * 0.6)
      rock.position.set(
        CLIFF_3D - 0.8 + (random() - 0.5) * 1.1 - tier * 0.45,
        -3.2 - tier * 8.2 + (random() - 0.5) * 2.2,
        rz + (random() - 0.5) * 1.2,
      )
      rock.rotation.set(random() * 0.4, random() * 0.6, random() * 0.3)
      root.add(rock)
    }
  }

  // ── 2. 臨崖柏油跑道 + 紅白路緣石 + 黃黑懸崖警示帶 ──
  const asphalt = new THREE.Mesh(
    new THREE.BoxGeometry(roadLen, 0.24, trackWidth),
    toonMat(0x334155, 0.85, 0.04),
  )
  asphalt.position.set(roadCenterX, -0.1, 0)
  asphalt.receiveShadow = true
  root.add(asphalt)

  // 車道分隔白虛線
  const dashMat = toonMat(0xf8fafc, 0.6)
  for (let i = 1; i < n; i++) {
    const z = -halfW + i * LANE_W
    for (let x = 2; x < CLIFF_3D - 2.2; x += 3.2) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.03, 0.14), dashMat)
      dash.position.set(x, 0.025, z)
      root.add(dash)
    }
  }

  // 兩側紅白相間路緣石（Curbs）
  const curbRed = toonMat(0xef4444, 0.55)
  const curbWhite = toonMat(0xffffff, 0.5)
  const segLen = 2.0
  const segCount = Math.floor(roadLen / segLen)
  for (const side of [-1, 1]) {
    const cz = side * (halfW + 0.36)
    for (let k = 0; k < segCount; k++) {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(segLen, 0.22, 0.68),
        k % 2 === 0 ? curbRed : curbWhite,
      )
      curb.position.set(-START_PAD + k * segLen + segLen / 2, 0.06, cz)
      curb.receiveShadow = true
      root.add(curb)
    }
  }

  // 黑白格紋起跑線（x = 0）
  const checkerTex = createCheckerTexture()
  checkerTex.repeat.set(1, Math.max(2, Math.round(trackWidth / 1.4)))
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, trackWidth),
    new THREE.MeshBasicMaterial({ map: checkerTex }),
  )
  startLine.rotation.x = -Math.PI / 2
  startLine.position.set(0, 0.035, 0)
  root.add(startLine)

  // 崖邊黃黑斜紋警示帶（x = CLIFF_3D - 0.85 ~ CLIFF_3D）
  const hazardTex = createHazardTexture()
  hazardTex.repeat.set(1, Math.max(3, Math.round(trackWidth / 1.8)))
  const hazardStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, trackWidth + 0.8),
    new THREE.MeshBasicMaterial({ map: hazardTex }),
  )
  hazardStrip.rotation.x = -Math.PI / 2
  hazardStrip.position.set(CLIFF_3D - 0.85, 0.04, 0)
  root.add(hazardStrip)

  // 崖邊立體紅白警示條（正對深淵斷口邊緣）
  const cliffEdgeBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.32, trackWidth + 0.8),
    toonMat(0xfacc15, 0.4),
  )
  cliffEdgeBar.position.set(CLIFF_3D - 0.06, 0.05, 0)
  root.add(cliffEdgeBar)

  // 距離刻度線與側面立牌（20m, 40m, 60m, 80m, 90m, 100m）
  const marks = [20, 40, 60, 80, 90]
  for (const m of marks) {
    const mx = m * WORLD_PER_M
    const isClose = m >= 80
    const line = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.03, trackWidth),
      toonMat(isClose ? 0xfbbf24 : 0x94a3b8, 0.5),
    )
    line.position.set(mx, 0.025, 0)
    root.add(line)

    // 跑道上側立牌（遠離鏡頭側，確保清楚不擋車）
    const signZ = -halfW - 1.9
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6), toonMat(0x475569, 0.6))
    pole.position.set(mx, 1.1, signZ)
    root.add(pole)

    const sign = createDistanceSign(`${m}m`, isClose ? '#dc2626' : '#0f172a', '#ffffff')
    sign.position.set(mx, 2.25, signZ)
    root.add(sign)
  }

  // 100m 崖邊大警示牌 + 三角錐
  for (const side of [-1, 1]) {
    root.add(createTrafficCone(CLIFF_3D - 0.8, side * (halfW + 1.1)))
    root.add(createTrafficCone(CLIFF_3D - 2.6, side * (halfW + 1.1)))
  }
  const cliffPole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.8, 6), toonMat(0x1e293b, 0.6))
  cliffPole.position.set(CLIFF_3D - 0.3, 1.4, -halfW - 2.0)
  root.add(cliffPole)
  const cliffSign = createDistanceSign('⚠️ 100m', '#b91c1c', '#fef08a')
  cliffSign.scale.setScalar(1.25)
  cliffSign.position.set(CLIFF_3D - 0.3, 2.9, -halfW - 2.0)
  root.add(cliffSign)

  // ── 3. 派對彩旗、氣球柱與樹木裝飾 ──
  const flags: { mesh: THREE.Object3D; phase: number }[] = []
  const flagPositions = [
    { x: -1.5, z: -halfW - 2.3 },
    { x: 10, z: -halfW - 2.8 },
    { x: 22, z: -halfW - 2.8 },
    { x: 34, z: -halfW - 2.8 },
    { x: CLIFF_3D - 0.4, z: halfW + 2.2 },
    { x: -1.5, z: halfW + 2.3 },
  ]
  flagPositions.forEach((fp, i) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.4, 6), toonMat(0xf8fafc, 0.45))
    pole.position.set(fp.x, 2.2, fp.z)
    pole.castShadow = true
    root.add(pole)

    const pennant = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.65, 3),
      toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.45),
    )
    pennant.rotation.z = -Math.PI / 2
    pennant.position.set(fp.x + 0.8, 3.85, fp.z)
    root.add(pennant)
    flags.push({ mesh: pennant, phase: i * 1.1 })
  })

  // 起跑處兩側氣球柱
  root.add(three.createBalloonPost(-4.5, -halfW - 3.6, 0))
  root.add(three.createBalloonPost(-4.5, halfW + 3.6, 3))

  // 兩側峽谷樹點綴
  const treeSpots = [
    { x: -8, z: -halfW - 6.5, s: 1.2 },
    { x: 6, z: -halfW - 7.5, s: 1.1 },
    { x: 20, z: -halfW - 8.2, s: 1.25 },
    { x: 31, z: -halfW - 6.8, s: 1.0 },
    { x: -9, z: halfW + 6.8, s: 1.15 },
    { x: 14, z: halfW + 8.5, s: 1.05 },
  ]
  for (const ts of treeSpots) {
    root.add(three.createTree(ts.x, ts.z, ts.s))
  }

  // ── 4. 深淵大海、雲海與遠方峽谷平頂山 ──
  const seaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 340, 12, 12),
    toonMat(0x0284c7, 0.35, 0.18),
  )
  seaMesh.rotation.x = -Math.PI / 2
  seaMesh.position.set(CLIFF_3D + 55, -31, 0)
  root.add(seaMesh)

  // 深谷漂浮雲海（x > CLIFF_3D + 4）
  const seaClouds: { mesh: THREE.Object3D; baseX: number; phase: number }[] = []
  for (let i = 0; i < 16; i++) {
    const sc = createCloud(2.4 + random() * 2.4)
    const bx = CLIFF_3D + 12 + random() * 75
    const bz = (random() - 0.5) * 110
    sc.position.set(bx, -22 - random() * 5, bz)
    sc.scale.y *= 0.45
    root.add(sc)
    seaClouds.push({ mesh: sc, baseX: bx, phase: random() * Math.PI * 2 })
  }

  // 遠方峽谷平頂山（Mesa）
  const mesas: [number, number, number, number, number, number, number][] = [
    [CLIFF_3D + 55, -31, -48, 12, 18, 34, 0xb45309],
    [CLIFF_3D + 72, -31, -18, 15, 22, 42, 0x9a3412],
    [CLIFF_3D + 62, -31, 36, 13, 20, 36, 0xc2410c],
    [12, -31, -56, 14, 22, 40, 0xb45309],
    [-22, -31, -44, 11, 17, 35, 0x9a3412],
  ]
  for (const [mx, my, mz, rt, rb, mh, mc] of mesas) {
    root.add(createMesa(mx, my, mz, rt, rb, mh, mc))
  }

  // 天空白雲
  const clouds: { mesh: THREE.Object3D; speed: number }[] = []
  for (let i = 0; i < 12; i++) {
    const cl = createCloud(1.5 + random() * 1.4)
    cl.position.set(-25 + random() * 125, 22 + random() * 14, -48 + random() * 70)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.9 + random() * 1.2 })
  }

  // ── 5. 每位玩家的 3D 卡丁車與動物駕駛員 ──
  const karts = new Map<string, KartRig>()
  const chars = new Map<string, three.PartyCharacter>()
  players.forEach((p, i) => {
    const { kart, char } = createKartRig(p, i, laneZ[i] ?? 0)
    root.add(kart.root)
    root.add(kart.skidGroup)
    root.add(kart.statusSprite)
    karts.set(p.id, kart)
    chars.set(p.id, char)
  })

  return {
    root,
    trackWidth,
    laneZ,
    karts,
    chars,
    flags,
    clouds,
    seaClouds,
    seaMesh,
  }
}
