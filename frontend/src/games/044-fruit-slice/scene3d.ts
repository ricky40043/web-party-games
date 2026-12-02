import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

export const BOARD_W = 4.4
export const BOARD_H = 4.4
const BOARD_THICK = 0.34

export interface FruitStation {
  playerId: string
  root: THREE.Group
  boardGroup: THREE.Group
  boardCenter: THREE.Vector3
  basePos: THREE.Vector3
  flashMat: THREE.MeshBasicMaterial
  charPos: THREE.Vector3
}

export interface OrchardRefs {
  root: THREE.Group
  stations: Map<string, FruitStation>
  clouds: { mesh: THREE.Group; speed: number }[]
  palmTops: { group: THREE.Group; phase: number }[]
  balloons: { group: THREE.Group; baseY: number; phase: number }[]
  cameraCenter: THREE.Vector3
  cameraDist: number
}

function toonMat(color: number, roughness = 0.62, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

/** 依水果種類回傳專屬果汁顏色 */
export function fruitJuiceColor(kind: string): number {
  switch (kind) {
    case '🍎':
      return 0xff3b30
    case '🍉':
      return 0xff4d6d
    case '🍊':
      return 0xff9500
    case '🍍':
    case '🍋':
    case '🥭':
      return 0xffd60a
    case '🥝':
    case '🍐':
      return 0x4ade80
    case '🍑':
      return 0xff85a1
    case '🍇':
      return 0xa855f7
    default:
      return 0xffd60a
  }
}

/** 建立 Low Poly 椰子樹 */
function createPalmTree(x: number, z: number, scale = 1, lean = 0.14): { root: THREE.Group; top: THREE.Group } {
  const root = new THREE.Group()
  root.position.set(x, 0, z)
  root.scale.setScalar(scale)

  const trunkMat = toonMat(0x9a6332, 0.85)
  const segCount = 6
  let curY = 0
  let curX = 0
  for (let i = 0; i < segCount; i++) {
    const rBot = 0.42 - i * 0.04
    const rTop = 0.37 - i * 0.04
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1.05, 7), trunkMat)
    seg.position.set(curX, curY + 0.5, 0)
    seg.rotation.z = -lean * (i + 1) * 0.25
    seg.castShadow = true
    root.add(seg)
    curY += 0.92
    curX += lean * (i + 1) * 0.12
  }

  const top = new THREE.Group()
  top.position.set(curX, curY, 0)
  root.add(top)

  const leafMat1 = toonMat(0x16a34a, 0.68)
  const leafMat2 = toonMat(0x22c55e, 0.68)
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2
    const frond = new THREE.Group()
    frond.rotation.y = angle
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.12, 2.2), i % 2 ? leafMat1 : leafMat2)
    blade1.position.set(0, 0.25, 1.1)
    blade1.rotation.x = 0.28
    blade1.castShadow = true
    const blade2 = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.4, 4), i % 2 ? leafMat1 : leafMat2)
    blade2.position.set(0, -0.35, 2.55)
    blade2.rotation.x = 1.9
    blade2.castShadow = true
    frond.add(blade1, blade2)
    top.add(frond)
  }

  // 椰子果實
  const cocoMat = toonMat(0x5c3a21, 0.78)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    const coco = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), cocoMat)
    coco.position.set(Math.cos(a) * 0.36, -0.22, Math.sin(a) * 0.36)
    coco.castShadow = true
    top.add(coco)
  }

  return { root, top }
}

/** 建立飄浮白雲 */
function createCloud(x: number, y: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.scale.setScalar(scale)
  const mat = toonMat(0xffffff, 0.92)
  const puffs = [
    [0, 0, 0, 1.3],
    [-1.2, -0.2, 0.1, 0.95],
    [1.25, -0.15, -0.1, 1.0],
    [0.45, 0.45, 0.2, 0.85],
  ]
  for (const [px, py, pz, r] of puffs) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat)
    m.position.set(px, py, pz)
    g.add(m)
  }
  return g
}

/** 建立木紋切果板材質 */
function createWoodBoardTexture(playerHex: string, name: string, num: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const g = canvas.getContext('2d')
  if (g) {
    const grad = g.createLinearGradient(0, 0, 0, 512)
    grad.addColorStop(0, '#9c6230')
    grad.addColorStop(0.5, '#7c4a21')
    grad.addColorStop(1, '#5a3214')
    g.fillStyle = grad
    g.fillRect(0, 0, 512, 512)

    // 木板接縫與細膩木紋
    g.strokeStyle = 'rgba(42, 20, 6, 0.32)'
    g.lineWidth = 4
    for (let i = 1; i < 6; i++) {
      const y = (512 * i) / 6
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(512, y)
      g.stroke()
    }
    g.strokeStyle = 'rgba(255, 224, 178, 0.08)'
    g.lineWidth = 3
    for (let i = 0; i < 14; i++) {
      const y = i * 38 + 14
      g.beginPath()
      g.moveTo(0, y)
      g.bezierCurveTo(170, y + 8, 340, y - 8, 512, y + 4)
      g.stroke()
    }

    // 淡色靶心光環提示切果區
    g.strokeStyle = 'rgba(255, 245, 210, 0.14)'
    g.lineWidth = 5
    g.beginPath()
    g.arc(256, 256, 178, 0, Math.PI * 2)
    g.stroke()

    // 頂部微弱玩家色光條
    g.fillStyle = playerHex
    g.globalAlpha = 0.25
    g.fillRect(0, 0, 512, 22)
    g.globalAlpha = 1

    // 右上角小小編號徽章
    g.fillStyle = 'rgba(15, 23, 42, 0.45)'
    g.beginPath()
    g.roundRect(18, 16, 176, 44, 22)
    g.fill()
    g.fillStyle = playerHex
    g.beginPath()
    g.arc(40, 38, 15, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#0f172a'
    g.font = '900 20px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(`${num}`, 40, 39)
    g.fillStyle = '#fff8dc'
    g.font = '800 22px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
    g.textAlign = 'left'
    g.fillText(name.slice(0, 5), 62, 39)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 建立陽光熱帶果園 3D 舞台與 1～8 人木質切果台 */
export function buildOrchardStage(players: RosterPlayer[], random: () => number): OrchardRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)

  // ── 1. 陽光熱帶草地與砂灘外圍 ──
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(64, 68, 1.2, 36), toonMat(0x4ade80, 0.85))
  grass.position.set(0, -0.6, 0)
  grass.receiveShadow = true
  root.add(grass)

  // 中央暖木派對地板區
  const deckW = n <= 4 ? Math.max(12, n * 6.2 + 5) : Math.ceil(n / 2) * 6.0 + 6
  const deckD = n <= 4 ? 10 : 14
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.36, deckD), toonMat(0xd99b52, 0.78))
  deck.position.set(0, 0.18, n <= 4 ? 0.5 : -1.2)
  deck.receiveShadow = true
  root.add(deck)

  const deckRim = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.5, 0.24, deckD + 0.5), toonMat(0x92400e, 0.82))
  deckRim.position.set(0, 0.12, n <= 4 ? 0.5 : -1.2)
  deckRim.receiveShadow = true
  root.add(deckRim)

  // 草地小花點綴
  const flowerColors = [0xff4d6d, 0xffd23f, 0xfef08a, 0xf472b6, 0xffffff]
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + random() * 0.2
    const r = Math.max(deckW * 0.58, 11) + random() * 14
    const fl = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.24 + random() * 0.14, 0),
      toonMat(flowerColors[i % flowerColors.length], 0.5),
    )
    fl.position.set(Math.cos(a) * r, 0.14, Math.sin(a) * r - 4)
    root.add(fl)
  }

  // ── 2. 1～8 人木質切果台（1～4 人單排；5～8 人階梯式雙排） ──
  const stations = new Map<string, FruitStation>()
  const rows = n <= 4 ? 1 : 2
  const colsTop = rows === 1 ? n : Math.ceil(n / 2)
  const colsBot = rows === 1 ? 0 : n - colsTop
  const spacingX = rows === 1 ? 5.65 : 5.45
  const boardLift = 1.65 // 切果板底緣距其基準面的高度，給下方動物空間

  const rowLift = 5.45
  const rowBackZ = -4.2

  players.forEach((p, i) => {
    let row = 0
    let col = i
    let countInRow = colsTop
    if (rows === 2) {
      if (i < colsTop) {
        row = 1 // 後排（上方）
        col = i
        countInRow = colsTop
      } else {
        row = 0 // 前排（下方）
        col = i - colsTop
        countInRow = colsBot
      }
    }

    const x = (col - (countInRow - 1) / 2) * spacingX
    const baseY = row === 1 ? rowLift : 0.36
    const baseZ = row === 1 ? rowBackZ : 0.4

    const stationRoot = new THREE.Group()
    stationRoot.position.set(x, baseY, baseZ)
    root.add(stationRoot)

    // 後排加建木質階梯看台
    if (row === 1) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(5.1, rowLift, 3.4), toonMat(0x8c5628, 0.85))
      stand.position.set(0, -rowLift / 2, 0.4)
      stand.castShadow = true
      stand.receiveShadow = true
      stationRoot.add(stand)
    }

    // 木台支柱（兩根木腳）
    const legMat = toonMat(0x6b3f1d, 0.85)
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, boardLift + 0.5, 7), legMat)
      post.position.set(side * (BOARD_W * 0.38), (boardLift + 0.5) / 2, -0.1)
      post.castShadow = true
      stationRoot.add(post)
    }

    // 玩家專屬彩色立體切果板（可獨立震動）
    const boardGroup = new THREE.Group()
    const centerY = boardLift + BOARD_H / 2
    boardGroup.position.set(0, centerY, 0)
    stationRoot.add(boardGroup)

    const pColor = new THREE.Color(p.hex).getHex()
    const frameMat = toonMat(pColor, 0.42, 0.08)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.42, BOARD_H + 0.42, BOARD_THICK), frameMat)
    frame.castShadow = true
    frame.receiveShadow = true
    boardGroup.add(frame)

    const woodTex = createWoodBoardTexture(p.hex, p.name, i + 1)
    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_W, BOARD_H),
      new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72, metalness: 0.04 }),
    )
    boardFace.position.z = BOARD_THICK / 2 + 0.015
    boardFace.receiveShadow = true
    boardGroup.add(boardFace)

    // 炸彈爆炸閃紅覆蓋層
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xff2d2d,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const flashPlane = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W + 0.1, BOARD_H + 0.1), flashMat)
    flashPlane.position.z = BOARD_THICK / 2 + 0.04
    boardGroup.add(flashPlane)

    // 切果台下方小木托盤裝飾
    const tray = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.2, 0.24, 0.9), toonMat(0xb45309, 0.75))
    tray.position.set(0, boardLift - 0.12, 0.28)
    tray.castShadow = true
    stationRoot.add(tray)

    // 計算世界座標中心與動物站位
    const boardCenter = new THREE.Vector3(x, baseY + centerY, baseZ)
    // 動物站在切果台正前方偏左下，面朝鏡頭略斜，揮砍超明顯且不擋正中央水果
    const charPos = new THREE.Vector3(x - BOARD_W * 0.28, baseY, baseZ + 1.25)

    stations.set(p.id, {
      playerId: p.id,
      root: stationRoot,
      boardGroup,
      boardCenter,
      basePos: new THREE.Vector3(x, baseY, baseZ),
      flashMat,
      charPos,
    })
  })

  // ── 3. 熱帶果園周圍裝飾：椰子樹、圓樹、氣球柱與飄浮白雲 ──
  const palmTops: { group: THREE.Group; phase: number }[] = []
  const sideSpan = Math.max(8, deckW * 0.5 + 3.2)
  const palmCoords: [number, number, number, number][] = [
    [-sideSpan - 2.2, -5.5, 1.25, -0.16],
    [sideSpan + 2.2, -5.5, 1.3, 0.16],
    [-sideSpan - 5.2, -12.5, 1.5, 0.12],
    [sideSpan + 5.2, -12.5, 1.45, -0.14],
    [-sideSpan * 0.45, -14.5, 1.35, -0.1],
    [sideSpan * 0.45, -14.5, 1.4, 0.12],
  ]
  palmCoords.forEach(([px, pz, sc, lean], idx) => {
    const palm = createPalmTree(px, pz, sc, lean)
    root.add(palm.root)
    palmTops.push({ group: palm.top, phase: idx * 1.1 })
  })

  // Low Poly 圓樹群
  const treeCoords: [number, number, number][] = [
    [-sideSpan - 4.0, -1.5, 1.15],
    [sideSpan + 4.0, -1.5, 1.1],
    [-sideSpan - 0.8, -10.5, 1.25],
    [sideSpan + 0.8, -10.5, 1.2],
    [0, -16.0, 1.4],
  ]
  for (const [tx, tz, sc] of treeCoords) {
    root.add(three.createTree(tx, tz, sc))
  }

  // 彩色派對氣球柱
  const balloons: { group: THREE.Group; baseY: number; phase: number }[] = []
  const balCoords: [number, number, number][] = [
    [-sideSpan + 0.4, -2.0, 0],
    [sideSpan - 0.4, -2.0, 3],
    [-sideSpan - 1.5, -8.5, 2],
    [sideSpan + 1.5, -8.5, 5],
  ]
  balCoords.forEach(([bx, bz, offset], idx) => {
    const b = three.createBalloonPost(bx, bz, offset)
    root.add(b)
    balloons.push({ group: b, baseY: 0, phase: idx * 1.3 })
  })

  // 飄浮白雲
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  for (let i = 0; i < 8; i++) {
    const cx = -36 + i * 11 + random() * 4
    const cy = 15 + random() * 7
    const cz = -20 - random() * 16
    const cl = createCloud(cx, cy, cz, 1.1 + random() * 0.7)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.45 + random() * 0.55 })
  }

  // ── 4. 計算 1～8 人動態滿版鏡頭中心與距離 ──
  const maxCols = colsTop
  const totalW = (maxCols - 1) * spacingX + BOARD_W + 1.6
  const minY = 0.2
  const maxY = (rows === 2 ? rowLift : 0.36) + boardLift + BOARD_H + 0.8
  const totalH = maxY - minY
  const centerY = (minY + maxY) * 0.5 - 0.1
  const centerZ = rows === 2 ? -1.8 : 0.4

  // fov = 42 deg → tan(21°) ≈ 0.3839，16:9 水平半角 ≈ 0.6824
  const distH = (totalH * 0.59) / 0.3839
  const distW = (totalW * 0.55) / 0.6824
  const cameraDist = Math.max(distH, distW, 10.2)

  return {
    root,
    stations,
    clouds,
    palmTops,
    balloons,
    cameraCenter: new THREE.Vector3(0, centerY, centerZ),
    cameraDist,
  }
}

/** 建立立體 3D 水果或炸彈物件（含未切開與切開兩半的子結構） */
export interface FruitVisual {
  root: THREE.Group
  whole: THREE.Group
  leftHalf: THREE.Group
  rightHalf: THREE.Group
  bombCoreMat?: THREE.MeshStandardMaterial
  isBomb: boolean
}

export function createFruitVisual(kind: string, isBomb: boolean): FruitVisual {
  const root = new THREE.Group()
  const whole = new THREE.Group()
  const leftHalf = new THREE.Group()
  const rightHalf = new THREE.Group()
  leftHalf.visible = false
  rightHalf.visible = false
  root.add(whole, leftHalf, rightHalf)

  let bombCoreMat: THREE.MeshStandardMaterial | undefined

  if (isBomb) {
    // 霧黑圓炸彈 + 金屬環 + 彎曲引信 + 閃爍紅橘火球
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), toonMat(0x1f2937, 0.38, 0.45))
    body.castShadow = true
    whole.add(body)

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.14, 8), toonMat(0x64748b, 0.3, 0.6))
    collar.position.y = 0.38
    whole.add(collar)

    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 6), toonMat(0xd6b370, 0.8))
    fuse.position.set(0.06, 0.52, 0)
    fuse.rotation.z = -0.45
    whole.add(fuse)

    bombCoreMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff2d2d,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      flatShading: true,
    })
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), bombCoreMat)
    spark.position.set(0.14, 0.62, 0)
    whole.add(spark)

    // 炸彈警示紅環
    const dangerRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 6, 16), bombCoreMat)
    dangerRing.rotation.x = Math.PI / 2
    whole.add(dangerRing)

    // 爆炸瞬間的擴張火球（借用 leftHalf）
    const blast = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.55, 1),
      new THREE.MeshBasicMaterial({ color: 0xff5500, transparent: true, opacity: 0.92 }),
    )
    leftHalf.add(blast)

    return { root, whole, leftHalf, rightHalf, bombCoreMat, isBomb: true }
  }

  // ── 各式 Low Poly 3D 熱帶水果 ──
  const stemMat = toonMat(0x78350f, 0.85)
  const leafMat = toonMat(0x22c55e, 0.6)
  let rindColor = 0xff3b30
  let fleshColor = 0xfef3c7

  if (kind === '🍉') {
    rindColor = 0x15803d
    fleshColor = 0xff4d6d
    const melon = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 1), toonMat(rindColor, 0.55))
    melon.scale.set(1.18, 0.94, 0.94)
    melon.castShadow = true
    whole.add(melon)
    // 深綠條紋環
    const stripeMat = toonMat(0x14532d, 0.6)
    for (const ang of [-0.45, 0, 0.45]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.04, 5, 12), stripeMat)
      band.rotation.y = Math.PI / 2 + ang
      band.scale.set(0.95, 0.95, 1.15)
      whole.add(band)
    }
  } else if (kind === '🍎') {
    rindColor = 0xef4444
    fleshColor = 0xfef9c3
    const apple = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), toonMat(rindColor, 0.35))
    apple.scale.set(1.06, 0.96, 1.06)
    apple.castShadow = true
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.22, 6), stemMat)
    stem.position.y = 0.36
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.12), leafMat)
    leaf.position.set(0.13, 0.4, 0)
    leaf.rotation.z = 0.35
    whole.add(apple, stem, leaf)
  } else if (kind === '🍊') {
    rindColor = 0xf97316
    fleshColor = 0xffedd5
    const orange = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), toonMat(rindColor, 0.48))
    orange.scale.set(1.05, 0.9, 1.05)
    orange.castShadow = true
    const topLeaf = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.18, 5), leafMat)
    topLeaf.position.set(0.08, 0.36, 0)
    topLeaf.rotation.z = -0.5
    whole.add(orange, topLeaf)
  } else if (kind === '🍍' || kind === '🍋' || kind === '🥭') {
    // 金色星果 / 熱帶鳳梨（耀眼金黃色！）
    rindColor = 0xfacc15
    fleshColor = 0xfef08a
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.28,
      roughness: 0.32,
      metalness: 0.15,
      flatShading: true,
    })
    const starBody = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 1), goldMat)
    starBody.scale.set(0.95, 1.15, 0.95)
    starBody.castShadow = true
    whole.add(starBody)
    for (let k = 0; k < 4; k++) {
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 4), leafMat)
      const a = (k / 4) * Math.PI * 2
      crown.position.set(Math.cos(a) * 0.1, 0.48, Math.sin(a) * 0.1)
      crown.rotation.z = -Math.cos(a) * 0.4
      crown.rotation.x = Math.sin(a) * 0.4
      whole.add(crown)
    }
  } else if (kind === '🍇') {
    rindColor = 0x9333ea
    fleshColor = 0xe9d5ff
    const grapeMat = toonMat(rindColor, 0.35)
    const offsets = [
      [0, 0.18, 0],
      [-0.18, 0.04, 0.1],
      [0.18, 0.04, 0.1],
      [0, -0.02, -0.15],
      [-0.1, -0.18, 0.05],
      [0.1, -0.18, 0.05],
      [0, -0.32, 0],
    ]
    for (const [ox, oy, oz] of offsets) {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), grapeMat)
      b.position.set(ox, oy, oz)
      b.castShadow = true
      whole.add(b)
    }
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.18), leafMat)
    leaf.position.set(0.1, 0.36, 0)
    whole.add(leaf)
  } else if (kind === '🍑') {
    rindColor = 0xfb7185
    fleshColor = 0xffe4e6
    const peach = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), toonMat(rindColor, 0.45))
    peach.scale.set(1.04, 1.0, 0.96)
    peach.castShadow = true
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.12), leafMat)
    leaf.position.set(0.12, 0.36, 0)
    leaf.rotation.z = 0.4
    whole.add(peach, leaf)
  } else {
    // 🥝 / 🍐 翠綠熱帶果
    rindColor = 0x4ade80
    fleshColor = 0xd9f99d
    const kiwi = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35, 1), toonMat(rindColor, 0.55))
    kiwi.scale.set(0.92, 1.12, 0.92)
    kiwi.castShadow = true
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.18, 6), stemMat)
    stem.position.y = 0.38
    whole.add(kiwi, stem)
  }

  // ── 切開後的左/右兩半（外皮半球 + 內側鮮豔果肉圓盤）──
  const buildHalf = (target: THREE.Group, side: -1 | 1) => {
    const rind = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 8, 6, 0, Math.PI),
      toonMat(rindColor, 0.45),
    )
    rind.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2
    const flesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.34, 10),
      toonMat(fleshColor, 0.5),
    )
    flesh.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2
    target.add(rind, flesh)
  }
  buildHalf(leftHalf, -1)
  buildHalf(rightHalf, 1)

  return { root, whole, leftHalf, rightHalf, isBomb: false }
}

/** 建立 3D 發光刀光線段（白亮核心 + 玩家專屬色光暈） */
export function createBladeSegment(
  a: THREE.Vector3,
  b: THREE.Vector3,
  playerHex: string,
): { group: THREE.Group; coreMat: THREE.MeshBasicMaterial; glowMat: THREE.MeshBasicMaterial } {
  const group = new THREE.Group()
  const diff = new THREE.Vector3().subVectors(b, a)
  const len = Math.max(0.08, diff.length())
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
  const angle = Math.atan2(diff.y, diff.x)

  group.position.copy(mid)
  group.rotation.z = angle

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  })
  const glowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(playerHex),
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  })

  const core = new THREE.Mesh(new THREE.BoxGeometry(len, 0.11, 0.06), coreMat)
  const glow = new THREE.Mesh(new THREE.BoxGeometry(len + 0.12, 0.24, 0.04), glowMat)
  glow.position.z = -0.02
  group.add(glow, core)

  return { group, coreMat, glowMat }
}
