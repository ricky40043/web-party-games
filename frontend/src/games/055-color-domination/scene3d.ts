import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { cellLabel } from './logic'

export const BOARD_TOP_Y = 0.88

const DECOR_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.52, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

export interface Tile3D {
  cell: number
  row: number
  col: number
  group: THREE.Group
  basePos: THREE.Vector3
  bodyMat: THREE.MeshStandardMaterial
  topMat: THREE.MeshBasicMaterial
  topCanvas: HTMLCanvasElement
  topTex: THREE.CanvasTexture
  /** 動畫狀態 */
  animKind: 'none' | 'pop' | 'flip' | 'crack' | 'star'
  animStart: number
  animDelay: number
  /** 快取上次繪製狀態避免重複重繪 CanvasTexture */
  renderedOwner: string | null
  renderedCrack: boolean
}

export interface StarProp3D {
  group: THREE.Group
  starMesh: THREE.Group
  ringMesh: THREE.Mesh
  arcMesh: THREE.Mesh
  arcMat: THREE.MeshBasicMaterial
}

export interface Shockwave3D {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  startAt: number
  duration: number
  maxScale: number
}

export interface PlayerSlot3D {
  playerId: string
  basePos: THREE.Vector3
  facing: number
  haloGroup: THREE.Group
  haloRing: THREE.Mesh
  haloDiscMat: THREE.MeshBasicMaterial
}

export interface NeonArenaRefs {
  root: THREE.Group
  cols: number
  rows: number
  tileW: number
  tileD: number
  boardW: number
  boardD: number
  boardCenter: THREE.Vector3
  tiles: Tile3D[]
  starPool: StarProp3D[]
  playerSlots: Map<string, PlayerSlot3D>
  rimMat: THREE.MeshStandardMaterial
  floatCubes: { mesh: THREE.Mesh; baseY: number; phase: number; speed: number; rotSpeed: number }[]
  spotBeams: { group: THREE.Group; baseRotZ: number; phase: number }[]
  bulbs: { mat: THREE.MeshStandardMaterial; phase: number }[]
  syncTileVisual(cell: number, owner: RosterPlayer | undefined, crack: boolean): void
  triggerTileAnim(cell: number, kind: Tile3D['animKind'], now: number, delay?: number): void
  spawnShockwave(cell: number, colorHex: number, now: number, maxScale?: number): void
  updateEffects(dt: number, now: number, excited: boolean): void
}

/** 繪製單格方塊頂面紋理（高對比座標 / 玩家亮色 / 裂痕） */
function drawTileTopCanvas(
  canvas: HTMLCanvasElement,
  label: string,
  checker: boolean,
  owner: RosterPlayer | undefined,
  crack: boolean,
) {
  const g = canvas.getContext('2d')
  if (!g) return
  const S = canvas.width
  g.clearRect(0, 0, S, S)

  if (owner) {
    // 玩家佔領亮麗色塊 + 內部高光
    g.fillStyle = owner.hex
    g.fillRect(0, 0, S, S)

    const grad = g.createLinearGradient(0, 0, S, S)
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.34)')
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.04)')
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.2)')
    g.fillStyle = grad
    g.fillRect(0, 0, S, S)

    // 亮白邊框
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)'
    g.lineWidth = 10
    g.strokeRect(5, 5, S - 10, S - 10)

    // 半透明座標（方便玩家辨識位置）
    g.fillStyle = 'rgba(255, 255, 255, 0.62)'
    g.font = `900 ${Math.round(S * 0.3)}px system-ui, -apple-system, sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.shadowColor = 'rgba(0, 0, 0, 0.38)'
    g.shadowBlur = 6
    g.fillText(label, S / 2, S / 2 + 2)
    g.shadowBlur = 0
  } else {
    // 未佔領深紫藍霓虹棋盤格
    g.fillStyle = checker ? '#251e54' : '#31286b'
    g.fillRect(0, 0, S, S)

    // 霓虹細框
    g.strokeStyle = 'rgba(167, 139, 250, 0.45)'
    g.lineWidth = 6
    g.strokeRect(3, 3, S - 6, S - 6)

    // 清晰高對比座標字 A1..J8
    g.fillStyle = '#e2e8f0'
    g.font = `900 ${Math.round(S * 0.36)}px system-ui, -apple-system, sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.shadowColor = 'rgba(15, 23, 42, 0.6)'
    g.shadowBlur = 6
    g.fillText(label, S / 2, S / 2 + 2)
    g.shadowBlur = 0
  }

  // 裂痕圖樣（高對比深色裂縫 + 白色反光邊）
  if (crack) {
    const drawCrackPath = () => {
      g.beginPath()
      g.moveTo(S * 0.12, S * 0.16)
      g.lineTo(S * 0.42, S * 0.44)
      g.lineTo(S * 0.31, S * 0.62)
      g.lineTo(S * 0.86, S * 0.86)
      g.moveTo(S * 0.42, S * 0.44)
      g.lineTo(S * 0.82, S * 0.18)
      g.moveTo(S * 0.31, S * 0.62)
      g.lineTo(S * 0.16, S * 0.84)
    }

    g.save()
    g.lineJoin = 'round'
    g.lineCap = 'round'
    // 亮白外光
    g.strokeStyle = 'rgba(255, 255, 255, 0.92)'
    g.lineWidth = 14
    drawCrackPath()
    g.stroke()
    // 深黑內縫
    g.strokeStyle = '#0f172a'
    g.lineWidth = 7
    drawCrackPath()
    g.stroke()
    g.restore()
  }
}

/** 建立棋盤邊緣座標條紋理（1..cols 或 A..rows） */
function createAxisStripTexture(labels: string[], horizontal: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = horizontal ? 1024 : 128
  canvas.height = horizontal ? 128 : 1024
  const g = canvas.getContext('2d')
  if (g) {
    g.fillStyle = '#151038'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.strokeStyle = 'rgba(250, 204, 21, 0.55)'
    g.lineWidth = 6
    g.strokeRect(3, 3, canvas.width - 6, canvas.height - 6)

    g.fillStyle = '#fde047'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const n = labels.length
    const fontSize = horizontal ? Math.min(72, Math.floor(820 / n)) : Math.min(72, Math.floor(820 / n))
    g.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`
    labels.forEach((lbl, i) => {
      if (horizontal) {
        const x = ((i + 0.5) / n) * canvas.width
        g.fillText(lbl, x, canvas.height / 2 + 2)
      } else {
        const y = ((i + 0.5) / n) * canvas.height
        g.fillText(lbl, canvas.width / 2, y + 2)
      }
    })
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** 建立單顆懸浮 3D 黃金星星道具 */
function createStarProp(tileSize: number): StarProp3D {
  const group = new THREE.Group()
  group.visible = false

  const starMesh = new THREE.Group()
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.9,
    roughness: 0.2,
    metalness: 0.35,
    flatShading: true,
  })
  const r = tileSize * 0.34
  // 交叉雙八面體組成閃亮立體八角星
  const oct1 = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), goldMat)
  oct1.scale.set(1, 1.3, 1)
  oct1.castShadow = true
  const oct2 = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), goldMat)
  oct2.rotation.set(Math.PI / 4, Math.PI / 4, Math.PI / 4)
  oct2.scale.set(1.15, 0.72, 1.15)
  starMesh.add(oct1, oct2)
  starMesh.position.y = 0.85
  group.add(starMesh)

  // 懸浮外圍光環
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfacc15,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  })
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(tileSize * 0.44, 0.055, 8, 24), ringMat)
  ringMesh.rotation.x = Math.PI / 2
  ringMesh.position.y = 0.14
  group.add(ringMesh)

  // 貼地發光圓盤
  const arcMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
  })
  const arcMesh = new THREE.Mesh(new THREE.CircleGeometry(tileSize * 0.48, 20), arcMat)
  arcMesh.rotation.x = -Math.PI / 2
  arcMesh.position.y = 0.08
  group.add(arcMesh)

  return { group, starMesh, ringMesh, arcMesh, arcMat }
}

/** 建立 3D 霓虹派對競技場 + 巨型發光棋盤 + 玩家站位與周圍派對裝飾 */
export function buildNeonArena(
  players: RosterPlayer[],
  cols: number,
  rows: number,
  random: () => number,
): NeonArenaRefs {
  const root = new THREE.Group()
  const boardCenter = new THREE.Vector3(0, BOARD_TOP_Y, 0.3)

  // 依棋盤格數動態計算單格大小，確保 6×8 與 8×10 都在鏡頭中飽滿清晰
  const gap = cols >= 8 ? 0.11 : 0.14
  const maxBoardW = cols >= 8 ? 11.8 : 10.6
  const maxBoardD = rows >= 10 ? 13.6 : 12.6
  const tileSize = Math.min((maxBoardW - (cols - 1) * gap) / cols, (maxBoardD - (rows - 1) * gap) / rows)
  const tileW = tileSize
  const tileD = tileSize
  const tileH = 0.34
  const boardW = cols * tileW + (cols - 1) * gap
  const boardD = rows * tileD + (rows - 1) * gap

  // ── 1. 霓虹派對競技場圓形舞台地板 ──
  const outerFloor = new THREE.Mesh(new THREE.CylinderGeometry(24, 26, 0.9, 36), toonMat(0x161238, 0.68))
  outerFloor.position.set(0, -0.45, 0)
  outerFloor.receiveShadow = true
  root.add(outerFloor)

  const midFloor = new THREE.Mesh(new THREE.CylinderGeometry(16.2, 16.6, 0.14, 32), toonMat(0x211952, 0.58))
  midFloor.position.set(0, 0.07, 0.2)
  midFloor.receiveShadow = true
  root.add(midFloor)

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(16.4, 0.18, 8, 48),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    }),
  )
  outerRing.rotation.x = Math.PI / 2
  outerRing.position.set(0, 0.16, 0.2)
  root.add(outerRing)

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(12.2, 0.12, 8, 40),
    new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xf472b6,
      emissiveIntensity: 0.6,
      roughness: 0.3,
    }),
  )
  innerRing.rotation.x = Math.PI / 2
  innerRing.position.set(0, 0.15, 0.2)
  root.add(innerRing)

  // ── 2. 巨型棋盤立體台座 + 霓虹發光邊框 + 座標導引條 ──
  const stripW = 0.62
  const framePad = 0.72
  const baseW = boardW + stripW + framePad * 2
  const baseD = boardD + stripW + framePad * 2
  // 棋盤略向 +X, +Z 偏移半個座標條寬度，讓整體置中
  const gridOriginX = boardCenter.x + stripW * 0.35
  const gridOriginZ = boardCenter.z + stripW * 0.35

  const pedestal = new THREE.Mesh(
    new THREE.BoxGeometry(baseW, BOARD_TOP_Y - 0.1, baseD),
    toonMat(0x1b1544, 0.55, 0.15),
  )
  pedestal.position.set(boardCenter.x, (BOARD_TOP_Y - 0.1) / 2, boardCenter.z)
  pedestal.castShadow = true
  pedestal.receiveShadow = true
  root.add(pedestal)

  // 霓虹發光外框（會隨搶地/星星爆裂變色閃爍）
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  })
  const rimH = 0.14
  const rimT = 0.14
  const rimY = BOARD_TOP_Y - 0.04
  const rimN = new THREE.Mesh(new THREE.BoxGeometry(baseW + 0.16, rimH, rimT), rimMat)
  rimN.position.set(boardCenter.x, rimY, boardCenter.z - baseD / 2)
  const rimS = rimN.clone()
  rimS.position.z = boardCenter.z + baseD / 2
  const rimW = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, baseD + 0.16), rimMat)
  rimW.position.set(boardCenter.x - baseW / 2, rimY, boardCenter.z)
  const rimE = rimW.clone()
  rimE.position.x = boardCenter.x + baseW / 2
  root.add(rimN, rimS, rimW, rimE)

  // 頂部欄號條 (1..cols) 與左側列號條 (A..rows)
  const colLabels = Array.from({ length: cols }, (_, c) => `${c + 1}`)
  const rowLabels = Array.from({ length: rows }, (_, r) => String.fromCharCode(65 + r))
  const colStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(boardW, stripW * 0.85),
    new THREE.MeshBasicMaterial({ map: createAxisStripTexture(colLabels, true) }),
  )
  colStrip.rotation.x = -Math.PI / 2
  colStrip.position.set(gridOriginX, BOARD_TOP_Y - 0.02, gridOriginZ - boardD / 2 - stripW * 0.56)
  root.add(colStrip)

  const rowStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(stripW * 0.85, boardD),
    new THREE.MeshBasicMaterial({ map: createAxisStripTexture(rowLabels, false) }),
  )
  rowStrip.rotation.x = -Math.PI / 2
  rowStrip.position.set(gridOriginX - boardW / 2 - stripW * 0.56, BOARD_TOP_Y - 0.02, gridOriginZ)
  root.add(rowStrip)

  // 棋盤上方主照明點光，確保色塊鮮豔明亮
  const boardLight = new THREE.PointLight(0xfffbeb, 1.35, 32, 1.1)
  boardLight.position.set(boardCenter.x, BOARD_TOP_Y + 9.5, boardCenter.z + 1.5)
  root.add(boardLight)

  // ── 3. 建立每格 3D 立體發光方塊（rows × cols）──
  const tiles: Tile3D[] = []
  const startX = gridOriginX - boardW / 2 + tileW / 2
  const startZ = gridOriginZ - boardD / 2 + tileD / 2
  const tileGeo = new THREE.BoxGeometry(tileW, tileH, tileD)
  const topFaceGeo = new THREE.PlaneGeometry(tileW * 0.96, tileD * 0.96)

  for (let cell = 0; cell < rows * cols; cell++) {
    const r = Math.floor(cell / cols)
    const c = cell % cols
    const x = startX + c * (tileW + gap)
    const z = startZ + r * (tileD + gap)
    const basePos = new THREE.Vector3(x, BOARD_TOP_Y + tileH / 2 - 0.06, z)

    const group = new THREE.Group()
    group.position.copy(basePos)

    const isChecker = (r + c) % 2 === 1
    const bodyMat = new THREE.MeshStandardMaterial({
      color: isChecker ? 0x31286b : 0x3d3285,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.42,
      metalness: 0.12,
      flatShading: true,
    })
    const body = new THREE.Mesh(tileGeo, bodyMat)
    body.castShadow = true
    body.receiveShadow = true
    group.add(body)

    const topCanvas = document.createElement('canvas')
    topCanvas.width = 128
    topCanvas.height = 128
    drawTileTopCanvas(topCanvas, cellLabel(cell, cols), isChecker, undefined, false)
    const topTex = new THREE.CanvasTexture(topCanvas)
    topTex.colorSpace = THREE.SRGBColorSpace
    topTex.anisotropy = 4
    const topMat = new THREE.MeshBasicMaterial({ map: topTex })
    const topFace = new THREE.Mesh(topFaceGeo, topMat)
    topFace.rotation.x = -Math.PI / 2
    topFace.position.y = tileH / 2 + 0.004
    group.add(topFace)

    root.add(group)
    tiles.push({
      cell,
      row: r,
      col: c,
      group,
      basePos,
      bodyMat,
      topMat,
      topCanvas,
      topTex,
      animKind: 'none',
      animStart: -10,
      animDelay: 0,
      renderedOwner: null,
      renderedCrack: false,
    })
  }

  // ── 4. 懸浮 3D 黃金星星物件池（最多同時 4 顆）──
  const starPool: StarProp3D[] = []
  for (let i = 0; i < 4; i++) {
    const sp = createStarProp(tileSize)
    root.add(sp.group)
    starPool.push(sp)
  }

  // ── 5. 星星爆裂 3D 擴散衝擊環容器 ──
  const shockwaves: Shockwave3D[] = []
  const shockGeo = new THREE.RingGeometry(0.65, 1.0, 28)

  // ── 6. 玩家 1～8 人圍繞棋盤站位 + 領先者金色光環 ──
  const playerSlots = new Map<string, PlayerSlot3D>()
  const slotPositions = computeArenaSlots(players.length, baseW, baseD, boardCenter)
  players.forEach((p, i) => {
    const pos = slotPositions[i]
    const dx = boardCenter.x - pos.x
    const dz = boardCenter.z - pos.z
    const facing = Math.atan2(dx, dz)

    const haloGroup = new THREE.Group()
    haloGroup.position.set(pos.x, 0.17, pos.z)
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.1, 8, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xfacc15,
        emissiveIntensity: 0.95,
        roughness: 0.2,
      }),
    )
    haloRing.rotation.x = Math.PI / 2
    haloGroup.add(haloRing)

    const haloDiscMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
    })
    const haloDisc = new THREE.Mesh(new THREE.CircleGeometry(0.92, 20), haloDiscMat)
    haloDisc.rotation.x = -Math.PI / 2
    haloGroup.add(haloDisc)

    haloGroup.visible = false
    root.add(haloGroup)

    playerSlots.set(p.id, {
      playerId: p.id,
      basePos: pos,
      facing,
      haloGroup,
      haloRing,
      haloDiscMat,
    })
  })

  // ── 7. 競技場周圍派對裝飾（氣球柱、聚光燈柱、漂浮方塊、燈串）──
  root.add(three.createBalloonPost(-12.5, -8.5, 0))
  root.add(three.createBalloonPost(12.5, -8.5, 3))
  root.add(three.createBalloonPost(-14.2, 4.2, 1))
  root.add(three.createBalloonPost(14.2, 4.2, 4))

  // 4 座霓虹聚光燈柱 + 立體光束
  const spotBeams: { group: THREE.Group; baseRotZ: number; phase: number }[] = []
  const spotConfigs = [
    [-10.8, -10.5, 0x38bdf8, -0.35],
    [10.8, -10.5, 0xf472b6, 0.35],
    [-14.6, -2.2, 0x4ade80, -0.42],
    [14.6, -2.2, 0xfacc15, 0.42],
  ] as const
  spotConfigs.forEach(([sx, sz, col, rotZ], idx) => {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 6.2, 8), toonMat(0x2e236c, 0.5))
    tower.position.set(sx, 3.1, sz)
    tower.castShadow = true
    root.add(tower)

    const lampHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.45, 0.6, 8),
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      }),
    )
    lampHead.position.set(sx, 6.3, sz)
    root.add(lampHead)

    const beamPivot = new THREE.Group()
    beamPivot.position.set(sx, 6.2, sz)
    const beamMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.11,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.2, 10.5, 10, 1, true), beamMat)
    beam.position.y = -5.2
    beamPivot.add(beam)
    beamPivot.rotation.z = rotZ
    root.add(beamPivot)
    spotBeams.push({ group: beamPivot, baseRotZ: rotZ, phase: idx * 1.6 })
  })

  // 後方弧形派對彩燈串
  const bulbs: { mat: THREE.MeshStandardMaterial; phase: number }[] = []
  for (let i = 0; i < 15; i++) {
    const u = i / 14
    const angle = Math.PI + (u - 0.5) * Math.PI * 0.82
    const rad = 15.8
    const bx = Math.sin(angle) * rad
    const bz = Math.cos(angle) * rad
    const by = 6.8 - Math.sin(u * Math.PI) * 1.5
    const col = DECOR_COLORS[i % DECOR_COLORS.length]
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.8,
      roughness: 0.2,
    })
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), mat)
    bulb.position.set(bx, by, bz)
    root.add(bulb)
    bulbs.push({ mat, phase: i * 0.5 })
  }

  // 空中漂浮彩色 Low Poly 方塊（呼應色塊佔地主題）
  const floatCubes: { mesh: THREE.Mesh; baseY: number; phase: number; speed: number; rotSpeed: number }[] = []
  const cubeGeo = new THREE.BoxGeometry(0.75, 0.75, 0.75)
  for (let i = 0; i < 22; i++) {
    const a = random() * Math.PI * 2
    const rad = 13.5 + random() * 11
    const fx = Math.cos(a) * rad
    const fz = Math.sin(a) * rad
    if (fz > 9 && Math.abs(fx) < 11) continue // 避開鏡頭前方視線
    const fy = 4.0 + random() * 7.5
    const col = DECOR_COLORS[i % DECOR_COLORS.length]
    const mesh = new THREE.Mesh(
      cubeGeo,
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.35,
        roughness: 0.35,
        flatShading: true,
      }),
    )
    const sc = 0.6 + random() * 0.85
    mesh.scale.setScalar(sc)
    mesh.position.set(fx, fy, fz)
    mesh.rotation.set(random() * 3, random() * 3, random() * 3)
    root.add(mesh)
    floatCubes.push({
      mesh,
      baseY: fy,
      phase: random() * Math.PI * 2,
      speed: 1.0 + random() * 1.2,
      rotSpeed: 0.5 + random() * 0.9,
    })
  }

  return {
    root,
    cols,
    rows,
    tileW,
    tileD,
    boardW,
    boardD,
    boardCenter,
    tiles,
    starPool,
    playerSlots,
    rimMat,
    floatCubes,
    spotBeams,
    bulbs,

    syncTileVisual(cell, owner, crack) {
      const tile = tiles[cell]
      if (!tile) return
      const ownerId = owner?.id ?? null
      if (tile.renderedOwner === ownerId && tile.renderedCrack === crack) return
      tile.renderedOwner = ownerId
      tile.renderedCrack = crack

      const isChecker = (tile.row + tile.col) % 2 === 1
      drawTileTopCanvas(tile.topCanvas, cellLabel(cell, cols), isChecker, owner, crack)
      tile.topTex.needsUpdate = true

      if (owner) {
        tile.bodyMat.color.set(owner.hex)
        tile.bodyMat.emissive.set(owner.hex)
        tile.bodyMat.emissiveIntensity = crack ? 0.14 : 0.32
      } else {
        tile.bodyMat.color.setHex(isChecker ? 0x31286b : 0x3d3285)
        tile.bodyMat.emissive.setHex(0x000000)
        tile.bodyMat.emissiveIntensity = 0
      }
    },

    triggerTileAnim(cell, kind, now, delay = 0) {
      const tile = tiles[cell]
      if (!tile) return
      tile.animKind = kind
      tile.animStart = now + delay
      tile.animDelay = delay
    },

    spawnShockwave(cell, colorHex, now, maxScale = 4.8) {
      const tile = tiles[cell]
      if (!tile) return
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(shockGeo, mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(tile.basePos.x, BOARD_TOP_Y + 0.28, tile.basePos.z)
      mesh.scale.setScalar(0.5)
      root.add(mesh)
      shockwaves.push({ mesh, mat, startAt: now, duration: 0.65, maxScale })
    },

    updateEffects(dt, now, excited) {
      const rate = excited ? 2.2 : 1.0

      // 1. 漂浮方塊
      for (const fc of floatCubes) {
        fc.mesh.position.y = fc.baseY + Math.sin(now * fc.speed + fc.phase) * 0.42
        fc.mesh.rotation.x += dt * fc.rotSpeed * 0.7
        fc.mesh.rotation.y += dt * fc.rotSpeed
      }

      // 2. 聚光燈柱擺動
      for (const sb of spotBeams) {
        sb.group.rotation.z = sb.baseRotZ + Math.sin(now * 1.4 * rate + sb.phase) * 0.16
        sb.group.rotation.x = Math.cos(now * 1.1 * rate + sb.phase) * 0.12
      }

      // 3. 派對燈串閃爍
      for (const b of bulbs) {
        b.mat.emissiveIntensity = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(now * 4.5 * rate + b.phase))
      }

      // 4. 方塊彈跳 / 翻轉 / 裂痕震動動畫
      for (const tile of tiles) {
        if (tile.animKind === 'none') {
          // 裂痕格微幅抖動警示
          if (tile.renderedCrack) {
            tile.group.position.set(
              tile.basePos.x + Math.sin(now * 26 + tile.cell) * 0.02,
              tile.basePos.y,
              tile.basePos.z,
            )
            tile.group.rotation.set(0, 0, Math.sin(now * 18 + tile.cell) * 0.03)
          } else {
            tile.group.position.copy(tile.basePos)
            tile.group.rotation.set(0, 0, 0)
            tile.group.scale.set(1, 1, 1)
          }
          continue
        }

        const age = now - tile.animStart
        if (age < 0) continue

        if (tile.animKind === 'pop') {
          const dur = 0.32
          if (age >= dur) {
            tile.animKind = 'none'
            tile.group.position.copy(tile.basePos)
            tile.group.scale.set(1, 1, 1)
            tile.group.rotation.set(0, 0, 0)
          } else {
            const p = age / dur
            const lift = Math.sin(p * Math.PI) * 0.58
            const sc = 1 + Math.sin(p * Math.PI) * 0.16
            tile.group.position.set(tile.basePos.x, tile.basePos.y + lift, tile.basePos.z)
            tile.group.scale.set(sc, 1 + Math.sin(p * Math.PI) * 0.35, sc)
            tile.group.rotation.set(0, 0, 0)
          }
        } else if (tile.animKind === 'flip' || tile.animKind === 'star') {
          const dur = tile.animKind === 'star' ? 0.52 : 0.4
          if (age >= dur) {
            tile.animKind = 'none'
            tile.group.position.copy(tile.basePos)
            tile.group.scale.set(1, 1, 1)
            tile.group.rotation.set(0, 0, 0)
          } else {
            const p = age / dur
            const ease = p * p * (3 - 2 * p)
            const lift = Math.sin(p * Math.PI) * (tile.animKind === 'star' ? 1.15 : 0.85)
            const sc = 1 + Math.sin(p * Math.PI) * 0.2
            tile.group.position.set(tile.basePos.x, tile.basePos.y + lift, tile.basePos.z)
            tile.group.rotation.set(ease * Math.PI * 2, 0, 0)
            tile.group.scale.set(sc, 1, sc)
          }
        } else if (tile.animKind === 'crack') {
          const dur = 0.28
          if (age >= dur) {
            tile.animKind = 'none'
            tile.group.position.copy(tile.basePos)
            tile.group.scale.set(1, 1, 1)
            tile.group.rotation.set(0, 0, 0)
          } else {
            const p = age / dur
            const shake = Math.sin(p * Math.PI * 5) * (1 - p) * 0.11
            const squash = 1 - Math.sin(p * Math.PI) * 0.28
            tile.group.position.set(tile.basePos.x + shake, tile.basePos.y - (1 - squash) * 0.12, tile.basePos.z)
            tile.group.scale.set(1 + (1 - squash) * 0.15, squash, 1 + (1 - squash) * 0.15)
          }
        }
      }

      // 5. 更新星星爆裂 3D 衝擊環
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i]
        const p = (now - sw.startAt) / sw.duration
        if (p >= 1) {
          root.remove(sw.mesh)
          sw.mat.dispose()
          shockwaves.splice(i, 1)
          continue
        }
        const ease = 1 - Math.pow(1 - p, 2)
        sw.mesh.scale.setScalar(0.5 + ease * sw.maxScale)
        sw.mat.opacity = (1 - p) * 0.88
      }
    },
  }
}

/** 依玩家數（1～8 人）均勻圍繞棋盤左、後、右三側站立 */
function computeArenaSlots(n: number, baseW: number, baseD: number, center: THREE.Vector3): THREE.Vector3[] {
  const halfW = baseW / 2 + 1.55
  const backZ = center.z - baseD / 2 - 1.55
  const out: THREE.Vector3[] = []

  if (n <= 1) {
    out.push(new THREE.Vector3(center.x, 0.14, backZ))
    return out
  }
  if (n === 2) {
    out.push(new THREE.Vector3(center.x - halfW, 0.14, center.z - 0.6))
    out.push(new THREE.Vector3(center.x + halfW, 0.14, center.z - 0.6))
    return out
  }

  // 3～8 人：沿著棋盤左、後、右ㄇ字弧線均勻分佈，絕不遮擋前方視角
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1)
    const angle = -Math.PI * 0.64 + u * Math.PI * 1.28
    const rx = halfW + 0.45
    const rz = baseD / 2 + 1.65
    const x = center.x + Math.sin(angle) * rx
    const z = center.z - Math.cos(angle) * rz
    out.push(new THREE.Vector3(x, 0.14, z))
  }
  return out
}
