import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { cellLabel, COLS, ROWS, TILES } from './logic'

export interface TileBlock {
  group: THREE.Group
  faceMesh: THREE.Mesh
  faceMat: THREE.MeshBasicMaterial
  glowMat: THREE.MeshStandardMaterial
  labelMesh: THREE.Mesh
  curAngle: number
  targetAngle: number
  curLift: number
  snapFlash: number
}

export interface PlayerStation {
  playerId: string
  playerHex: number
  root: THREE.Group
  boardGroup: THREE.Group
  frameMat: THREE.MeshStandardMaterial
  ringMat: THREE.MeshStandardMaterial
  tiles: TileBlock[]
  badgeSprite: THREE.Sprite
  badgeCanvas: HTMLCanvasElement
  badgeTex: THREE.CanvasTexture
  lastBadgeText: string
  character: three.PartyCharacter
  worldBoardCenter: THREE.Vector3
  swingUntil: number
  wasSolved: boolean
}

export interface WorkshopSceneRefs {
  root: THREE.Group
  stations: Map<string, PlayerStation>
  chars: Map<string, three.PartyCharacter>
  clouds: { mesh: THREE.Object3D; speed: number }[]
  balloons: { group: THREE.Group; baseY: number; phase: number }[]
  camBasePos: THREE.Vector3
  camBaseLook: THREE.Vector3
  spanX: number
  spanZ: number
  dispose(): void
}

const WOOD_LIGHT = 0xe6b88a
const WOOD_MID = 0xc68b59
const WOOD_DARK = 0x5c3a21
const SLOT_DARK = 0x2b190d
const DECOR_BLOCK_COLORS = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x9b5de5, 0xff924c]

function toonMat(color: number, roughness = 0.6, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

function createLabelPlane(text: string): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 96
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    g.clearRect(0, 0, 96, 64)
    g.fillStyle = 'rgba(15, 23, 42, 0.85)'
    g.strokeStyle = '#fde047'
    g.lineWidth = 4
    g.beginPath()
    g.roundRect(4, 4, 88, 56, 14)
    g.fill()
    g.stroke()
    g.fillStyle = '#ffffff'
    g.font = '900 34px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, 48, 34)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true })
  return new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.31), mat)
}

function createStatusBadge(): {
  sprite: THREE.Sprite
  canvas: HTMLCanvasElement
  tex: THREE.CanvasTexture
} {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 96
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(2.35, 0.72, 1)
  sprite.visible = false
  return { sprite, canvas, tex }
}

export function updateStationBadge(
  st: PlayerStation,
  text: string | null,
  bgColor = 'rgba(15, 23, 42, 0.88)',
  borderColor = '#facc15',
  textColor = '#fde047',
) {
  if (!text) {
    st.badgeSprite.visible = false
    st.lastBadgeText = ''
    return
  }
  st.badgeSprite.visible = true
  if (st.lastBadgeText === text) return
  st.lastBadgeText = text
  const g = st.badgeCanvas.getContext('2d')
  if (!g) return
  g.clearRect(0, 0, 320, 96)
  g.fillStyle = bgColor
  g.strokeStyle = borderColor
  g.lineWidth = 7
  g.beginPath()
  g.roundRect(8, 8, 304, 80, 40)
  g.fill()
  g.stroke()
  g.fillStyle = textColor
  g.font = '900 36px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 160, 50)
  st.badgeTex.needsUpdate = true
}

function createCloud(x: number, y: number, z: number, scale: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.scale.setScalar(scale)
  const mat = toonMat(0xffffff, 0.9, 0)
  const parts: [number, number, number, number][] = [
    [0, 0, 0, 1.35],
    [-1.15, -0.15, 0.15, 0.95],
    [1.15, -0.1, -0.1, 1.05],
    [0.3, 0.45, 0.2, 0.85],
  ]
  for (const [px, py, pz, r] of parts) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat)
    m.position.set(px, py, pz)
    g.add(m)
  }
  return g
}

function createToyBlockDecor(x: number, y: number, z: number, color: number, kind: number): THREE.Mesh {
  let geo: THREE.BufferGeometry
  if (kind === 0) geo = new THREE.BoxGeometry(0.5, 0.5, 0.5)
  else if (kind === 1) geo = new THREE.CylinderGeometry(0.24, 0.24, 0.6, 8)
  else geo = new THREE.ConeGeometry(0.32, 0.56, 4)
  const mesh = new THREE.Mesh(geo, toonMat(color, 0.42))
  mesh.position.set(x, y + 0.25, z)
  mesh.rotation.y = kind * 0.8 + x * 0.3
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/**
 * 建立明亮木工積木工坊 3D 場景與 1～8 位玩家的專屬 3D 對位轉盤。
 */
export function buildWorkshopScene(
  players: RosterPlayer[],
  random: () => number,
): WorkshopSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const isTwoRows = n > 4
  const cols = isTwoRows ? Math.ceil(n / 2) : n
  const rows = isTwoRows ? 2 : 1

  const spacingX = cols <= 2 ? 4.4 : cols === 3 ? 4.1 : 3.85
  const spacingZ = isTwoRows ? 5.9 : 4.9
  const spanX = Math.max(4.6, (cols - 1) * spacingX + 4.2)
  const spanZ = rows === 2 ? spacingZ + 4.8 : 5.4

  // ── 1. 草地與溫馨木工工坊地板 ──
  const grass = new THREE.Mesh(
    new THREE.CylinderGeometry(48, 50, 1.0, 32),
    toonMat(0x74c69d, 0.88),
  )
  grass.position.set(0, -0.55, 0)
  grass.receiveShadow = true
  root.add(grass)

  const deckW = spanX + 7.5
  const deckD = spanZ + 8.5
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(deckW, 0.34, deckD),
    toonMat(0xf4d3a1, 0.78),
  )
  deck.position.set(0, -0.17, 0.2)
  deck.receiveShadow = true
  root.add(deck)

  const deckBorder = new THREE.Mesh(
    new THREE.BoxGeometry(deckW + 0.45, 0.24, deckD + 0.45),
    toonMat(WOOD_MID, 0.72),
  )
  deckBorder.position.set(0, -0.22, 0.2)
  deckBorder.receiveShadow = true
  root.add(deckBorder)

  // 木地板條紋裝飾
  const plankCount = Math.floor(deckD / 1.4)
  for (let i = 0; i < plankCount; i++) {
    const pz = -deckD / 2 + 0.7 + i * 1.4 + 0.2
    const seam = new THREE.Mesh(
      new THREE.BoxGeometry(deckW - 0.2, 0.02, 0.04),
      toonMat(0xd9a773, 0.85),
    )
    seam.position.set(0, 0.005, pz)
    root.add(seam)
  }

  // ── 2. 每一排的木工工作長桌（後排抬高形成階梯，完全不遮擋）──
  const rowElevations = rows === 2 ? [1.75, 0] : [0]
  const rowZPositions = rows === 2 ? [-spacingZ * 0.52, spacingZ * 0.52] : [0.3]

  for (let r = 0; r < rows; r++) {
    const elev = rowElevations[r]
    const rz = rowZPositions[r]
    const tableW = spanX + 1.8
    const tableD = 3.2
    const tableY = 1.08 + elev

    // 若是後排，底下加木質階梯踏台讓動物站高
    if (elev > 0) {
      const riser = new THREE.Mesh(
        new THREE.BoxGeometry(tableW + 1.0, elev, 4.6),
        toonMat(0xdeb887, 0.75),
      )
      riser.position.set(0, elev / 2, rz - 0.55)
      riser.receiveShadow = true
      riser.castShadow = true
      root.add(riser)
    }

    // 木桌桌面
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(tableW, 0.24, tableD),
      toonMat(WOOD_LIGHT, 0.62),
    )
    top.position.set(0, tableY, rz + 0.55)
    top.castShadow = true
    top.receiveShadow = true
    root.add(top)

    // 桌緣深色木條
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(tableW - 0.25, 0.22, tableD - 0.25),
      toonMat(WOOD_MID, 0.7),
    )
    apron.position.set(0, tableY - 0.2, rz + 0.55)
    apron.castShadow = true
    root.add(apron)

    // 粗壯木桌腳
    const legH = 1.0 + elev
    const legXs = [-tableW / 2 + 0.55, tableW / 2 - 0.55]
    if (tableW > 11) legXs.push(0)
    for (const lx of legXs) {
      for (const lz of [rz + 0.55 - tableD / 2 + 0.35, rz + 0.55 + tableD / 2 - 0.35]) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, legH, 0.28),
          toonMat(WOOD_DARK, 0.75),
        )
        leg.position.set(lx, legH / 2, lz)
        leg.castShadow = true
        leg.receiveShadow = true
        root.add(leg)
      }
    }

    // 桌面兩側小積木裝飾
    root.add(createToyBlockDecor(-tableW / 2 + 0.55, tableY + 0.12, rz + 1.35, DECOR_BLOCK_COLORS[(r * 3) % 6], 0))
    root.add(createToyBlockDecor(-tableW / 2 + 1.05, tableY + 0.12, rz + 1.55, DECOR_BLOCK_COLORS[(r * 3 + 1) % 6], 2))
    root.add(createToyBlockDecor(tableW / 2 - 0.55, tableY + 0.12, rz + 1.35, DECOR_BLOCK_COLORS[(r * 3 + 2) % 6], 1))
  }

  // ── 3. 建立每位玩家的 3D 對位轉盤 + 後方站立的 PartyCharacter ──
  const stations = new Map<string, PlayerStation>()
  const chars = new Map<string, three.PartyCharacter>()

  players.forEach((p, i) => {
    const r = isTwoRows ? (i < cols ? 0 : 1) : 0
    const rowCount = isTwoRows ? (r === 0 ? cols : n - cols) : n
    const colIdx = isTwoRows ? (r === 0 ? i : i - cols) : i
    const x = (colIdx - (rowCount - 1) / 2) * spacingX
    const elev = rowElevations[r]
    const rz = rowZPositions[r]
    const tableTopY = 1.2 + elev

    const stRoot = new THREE.Group()
    stRoot.position.set(x, 0, rz)
    root.add(stRoot)

    // 動物角色站在工作桌後方，面向 +Z 鏡頭與自己的對位轉盤
    const ch = new three.PartyCharacter(p, i)
    ch.root.position.set(x, elev, rz - 1.55)
    ch.setFacing(0)
    ch.setAnimation('idle', 1)
    ch.zoomLabel(0.84)
    // 將 3D 名牌抬高到自己拼圖板上緣上方空隙中，避開 A1/A2 格號且不遮後排 B1/B2
    ch.liftLabel(isTwoRows ? (r === 0 ? 1.48 : 1.38) : 1.35)
    root.add(ch.root)
    chars.set(p.id, ch)

    // 3D 對位轉盤群組（放在木桌上，朝向鏡頭前傾約 36° 方便清晰閱讀 2×2 圖案）
    const boardGroup = new THREE.Group()
    boardGroup.position.set(0, tableTopY + 1.15, 0.58)
    boardGroup.rotation.x = -0.64 // 微微仰角面向高處相機
    stRoot.add(boardGroup)

    // 傾斜木架支撐座
    const stand = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 0.35, 1.35),
      toonMat(WOOD_DARK, 0.72),
    )
    stand.position.set(0, tableTopY + 0.17, 0.42)
    stand.castShadow = true
    stand.receiveShadow = true
    stRoot.add(stand)

    const pHex = new THREE.Color(p.hex).getHex()
    const frameMat = new THREE.MeshStandardMaterial({
      color: pHex,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.42,
      metalness: 0.1,
      flatShading: true,
    })

    // 玩家專屬色立體外框底座
    const outerBoard = new THREE.Mesh(new THREE.BoxGeometry(2.86, 2.86, 0.24), frameMat)
    outerBoard.position.z = -0.14
    outerBoard.castShadow = true
    outerBoard.receiveShadow = true
    boardGroup.add(outerBoard)

    // 四邊凸起圍欄，形成深陷的立體缺口凹槽
    const rimT = 0.16
    const rimH = 0.26
    const rimSpecs: [number, number, number, number][] = [
      [0, 1.36, 2.88, rimT],
      [0, -1.36, 2.88, rimT],
      [-1.36, 0, rimT, 2.58],
      [1.36, 0, rimT, 2.58],
    ]
    for (const [rx, ry, rw, rh] of rimSpecs) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rimH), frameMat)
      rim.position.set(rx, ry, 0.08)
      rim.castShadow = true
      boardGroup.add(rim)
    }

    // 底部深色立體凹槽背景板
    const slotBack = new THREE.Mesh(
      new THREE.BoxGeometry(2.56, 2.56, 0.06),
      toonMat(SLOT_DARK, 0.88),
    )
    slotBack.position.z = -0.02
    slotBack.receiveShadow = true
    boardGroup.add(slotBack)

    // 凹槽十字分隔導軌 + 4 個深色缺口目標框
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.07, 0.12), toonMat(0x3f2715, 0.78))
    crossH.position.z = 0.03
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.54, 0.12), toonMat(0x3f2715, 0.78))
    crossV.position.z = 0.03
    boardGroup.add(crossH, crossV)

    // 完成發光外環（外圍立體金條）
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xfacc15,
      emissiveIntensity: 0.15,
      roughness: 0.28,
      metalness: 0.35,
    })
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.1, 0.12), ringMat)
    topBar.position.set(0, 1.48, 0.16)
    boardGroup.add(topBar)

    // 4 塊可旋轉的立體 3D 形狀積木（對應 A1, A2, B1, B2）
    const tiles: TileBlock[] = []
    const tileSize = 1.15
    const tileDepth = 0.24
    const offset = 0.64

    for (let cell = 0; cell < TILES; cell++) {
      const col = cell % COLS
      const row = Math.floor(cell / ROWS)
      const lx = (col === 0 ? -1 : 1) * offset
      const ly = (row === 0 ? 1 : -1) * offset

      // 凹槽底部淡金對位缺口指示（上方缺口小箭頭，提示正確方向）
      const notch = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.08, 0.05),
        toonMat(0x6b4a2b, 0.65),
      )
      notch.position.set(lx, ly + 0.52, 0.01)
      boardGroup.add(notch)

      // 固定在凹槽左上角的座標小牌（A1/A2/B1/B2，不隨積木旋轉）
      const labelMesh = createLabelPlane(cellLabel(cell))
      labelMesh.position.set(lx - 0.36, ly + 0.42, 0.44)
      boardGroup.add(labelMesh)

      // 立體積木本體群組（懸浮在凹槽上方，嵌入時 Z 降至凹槽齊平）
      const tileGroup = new THREE.Group()
      tileGroup.position.set(lx, ly, 0.24)
      boardGroup.add(tileGroup)

      const glowMat = new THREE.MeshStandardMaterial({
        color: pHex,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.4,
        metalness: 0.12,
        flatShading: true,
      })

      // 積木厚實木塊主體（玩家專屬色包邊）
      const blockBody = new THREE.Mesh(
        new THREE.BoxGeometry(tileSize, tileSize, tileDepth),
        glowMat,
      )
      blockBody.castShadow = true
      blockBody.receiveShadow = true
      tileGroup.add(blockBody)

      // 積木頂面白色木框內襯
      const innerRim = new THREE.Mesh(
        new THREE.BoxGeometry(tileSize - 0.06, tileSize - 0.06, 0.02),
        toonMat(0xffffff, 0.5),
      )
      innerRim.position.z = tileDepth / 2 + 0.004
      tileGroup.add(innerRim)

      // 積木正面圖案貼圖平面
      const faceMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
      const faceMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(tileSize - 0.1, tileSize - 0.1),
        faceMat,
      )
      faceMesh.position.z = tileDepth / 2 + 0.018
      tileGroup.add(faceMesh)

      tiles.push({
        group: tileGroup,
        faceMesh,
        faceMat,
        glowMat,
        labelMesh,
        curAngle: 0,
        targetAngle: 0,
        curLift: 0.22,
        snapFlash: 0,
      })
    }

    // 轉盤上方的完成名次 / 狀態漂浮徽章
    const badge = createStatusBadge()
    badge.sprite.position.set(0, tableTopY + 2.55, 0.85)
    stRoot.add(badge.sprite)

    const worldBoardCenter = new THREE.Vector3(x, tableTopY + 1.25, rz + 0.65)
    stations.set(p.id, {
      playerId: p.id,
      playerHex: pHex,
      root: stRoot,
      boardGroup,
      frameMat,
      ringMat,
      tiles,
      badgeSprite: badge.sprite,
      badgeCanvas: badge.canvas,
      badgeTex: badge.tex,
      lastBadgeText: '',
      character: ch,
      worldBoardCenter,
      swingUntil: -1,
      wasSolved: false,
    })
  })

  // ── 4. 派對工坊四周裝飾：氣球柱、Low Poly 樹木、彩旗、飄浮白雲 ──
  const balloons: { group: THREE.Group; baseY: number; phase: number }[] = []
  const sideX = spanX / 2 + 2.9
  const postPositions: [number, number, number][] = [
    [-sideX, -spanZ / 2 - 1.4, 0],
    [sideX, -spanZ / 2 - 1.4, 3],
    [-sideX - 0.8, spanZ / 2 + 0.8, 2],
    [sideX + 0.8, spanZ / 2 + 0.8, 5],
  ]
  for (const [bx, bz, cOff] of postPositions) {
    const post = three.createBalloonPost(bx, bz, cOff)
    root.add(post)
    balloons.push({ group: post, baseY: 0, phase: bx * 0.5 + bz * 0.3 })
  }

  // Low Poly 樹木圍繞工坊背景與兩側
  const treeSpots: [number, number, number][] = [
    [-sideX - 4.2, -spanZ / 2 - 4.8, 1.35],
    [-sideX - 6.8, -1.5, 1.15],
    [-sideX - 5.2, spanZ / 2 + 3.2, 1.05],
    [sideX + 4.2, -spanZ / 2 - 4.8, 1.3],
    [sideX + 6.8, -1.2, 1.2],
    [sideX + 5.2, spanZ / 2 + 3.2, 1.05],
    [-spanX * 0.35, -spanZ / 2 - 6.5, 1.45],
    [spanX * 0.35, -spanZ / 2 - 6.5, 1.4],
    [0, -spanZ / 2 - 7.8, 1.6],
  ]
  for (const [tx, tz, sc] of treeSpots) {
    root.add(three.createTree(tx, tz, sc))
  }

  // 上方派對三角彩旗串
  const bannerZ = -spanZ / 2 - 1.4
  const flagCount = 11
  for (let i = 0; i < flagCount; i++) {
    const t = i / (flagCount - 1)
    const fx = THREE.MathUtils.lerp(-sideX + 0.5, sideX - 0.5, t)
    const sag = Math.sin(t * Math.PI) * 0.9
    const fy = 4.6 - sag
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.58, 3),
      toonMat(DECOR_BLOCK_COLORS[i % DECOR_BLOCK_COLORS.length], 0.45),
    )
    flag.rotation.z = Math.PI
    flag.position.set(fx, fy, bannerZ)
    root.add(flag)
  }

  // 天空白雲
  const clouds: { mesh: THREE.Object3D; speed: number }[] = []
  for (let i = 0; i < 6; i++) {
    const cx = -32 + i * 13 + (random() - 0.5) * 4
    const cy = 11 + random() * 4.5
    const cz = -18 - random() * 14
    const cl = createCloud(cx, cy, cz, 0.85 + random() * 0.55)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.45 + random() * 0.55 })
  }

  // ── 5. 依人數動態計算最佳滿版相機位置（無大片空白）──
  let camY: number
  let camZ: number
  let lookY: number
  let lookZ: number

  if (!isTwoRows) {
    // 1～4 人單排
    const dist = n === 1 ? 6.2 : n === 2 ? 8.2 : n === 3 ? 10.2 : 12.2
    camY = dist * 0.64 + 1.8
    camZ = dist * 0.88 + 1.2
    lookY = 1.95
    lookZ = 0.05
  } else {
    // 5～8 人雙排階梯
    const dist = cols <= 3 ? 12.6 : 14.8
    camY = dist * 0.72 + 2.7
    camZ = dist * 0.96 + 2.6
    lookY = 2.45
    lookZ = -0.15
  }

  const camBasePos = new THREE.Vector3(0, camY, camZ)
  const camBaseLook = new THREE.Vector3(0, lookY, lookZ)

  return {
    root,
    stations,
    chars,
    clouds,
    balloons,
    camBasePos,
    camBaseLook,
    spanX,
    spanZ,
    dispose() {
      stations.forEach((st) => {
        st.badgeTex.dispose()
      })
    },
  }
}
