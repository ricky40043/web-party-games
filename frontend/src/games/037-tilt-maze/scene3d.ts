import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { BALL_R, E, GOAL_R, HOLE_R, N, S, Wb, type Maze } from './logic'

export const CELL = 0.85
export const WALL_H = 0.46
export const WALL_T = 0.13
export const BOARD_Y = 1.25
export const MAX_TILT_RAD = 0.175 // 約 10 度

export interface MazeBoardRig {
  playerId: string
  root: THREE.Group
  boardPivot: THREE.Group
  /** 木框靠角色那一側的中點（在 boardPivot 座標） */
  grab: THREE.Vector3
  marbleGroup: THREE.Group
  marbleMesh: THREE.Mesh
  marbleShadow: THREE.Mesh
  flagPivot: THREE.Group
  goalRing: THREE.Mesh
  goalMat: THREE.MeshStandardMaterial
  charHome: THREE.Vector3
  centerWorld: THREE.Vector3
  tiltX: number
  tiltZ: number
}

export interface ParkCloud {
  mesh: THREE.Group
  speed: number
}

export interface TiltMazeSceneRefs {
  root: THREE.Group
  boards: Map<string, MazeBoardRig>
  clouds: ParkCloud[]
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  boundsCenter: THREE.Vector3
  updateAmbient(dt: number, t: number): void
}

function toonMat(color: number, roughness = 0.62, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

function layoutGrid(count: number): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 }
  if (count === 2) return { cols: 2, rows: 1 }
  if (count === 3) return { cols: 3, rows: 1 }
  if (count === 4) return { cols: 2, rows: 2 }
  if (count <= 6) return { cols: 3, rows: 2 }
  return { cols: 4, rows: 2 }
}

/**
 * 建立 037 傾斜迷宮專屬 Low Poly 3D 陽光公園場景與 1～8 座可傾斜立體木框迷宮台。
 */
export function buildTiltMazeScene(
  players: RosterPlayer[],
  maze: Maze,
  random: () => number,
): TiltMazeSceneRefs {
  const root = new THREE.Group()

  // ── 1. 明亮陽光草地公園地面與遠景山丘 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), toonMat(0x65c466, 0.92))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.02
  grass.receiveShadow = true
  root.add(grass)

  // 公園中央溫暖米色圓形廣場地磚
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(28, 29, 0.08, 32), toonMat(0xd9f99d, 0.88))
  plaza.position.set(0, -0.02, 0)
  plaza.receiveShadow = true
  root.add(plaza)

  // 柔和遠景丘陵
  const hillMat = toonMat(0x4ade80, 0.9)
  const hillConfigs = [
    [-38, -32, 18, 7],
    [-12, -40, 22, 9],
    [22, -38, 20, 8],
    [42, -26, 16, 6.5],
    [-46, 4, 15, 6],
    [46, 6, 15, 6],
  ]
  for (const [hx, hz, hr, hh] of hillConfigs) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), hillMat)
    hill.scale.set(1.2, hh / hr, 0.9)
    hill.position.set(hx, -2, hz)
    hill.receiveShadow = true
    root.add(hill)
  }

  // ── 2. 動態排布 1～8 座 3D 木框迷宮台 ──
  const n = Math.max(1, players.length)
  const { cols: gridCols, rows: gridRows } = layoutGrid(n)
  const spacingX = 9.0
  const spacingZ = 8.8
  const boards = new Map<string, MazeBoardRig>()

  // 共用材質（節省 draw state 與記憶體）
  const woodBoardMat = toonMat(0xf3d29b, 0.72)
  const woodFrameMat = toonMat(0xb87333, 0.65)
  const woodWallMat = toonMat(0x7c3f12, 0.68)
  const woodPedestalMat = toonMat(0x9a5b25, 0.75)
  const holeInnerMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.95 })
  const holeRimMat = toonMat(0x451a03, 0.8)
  const startMat = toonMat(0x38bdf8, 0.5)
  const poleMat = toonMat(0xf8fafc, 0.4, 0.2)
  const flagRedMat = toonMat(0xef4444, 0.45)
  const flagWhiteMat = toonMat(0xffffff, 0.45)

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity

  players.forEach((pl, i) => {
    const row = Math.floor(i / gridCols)
    const rowStart = row * gridCols
    const countInRow = Math.min(gridCols, n - rowStart)
    const col = i - rowStart

    const cx = (col - (countInRow - 1) / 2) * spacingX
    const cz = (row - (gridRows - 1) / 2) * spacingZ

    const rig = buildSingleMazeBoard(pl, maze, cx, cz, {
      woodBoardMat,
      woodFrameMat,
      woodWallMat,
      woodPedestalMat,
      holeInnerMat,
      holeRimMat,
      startMat,
      poleMat,
      flagRedMat,
      flagWhiteMat,
    })
    root.add(rig.root)
    boards.set(pl.id, rig)

    minX = Math.min(minX, cx - 4.1)
    maxX = Math.max(maxX, cx + 4.1)
    minZ = Math.min(minZ, cz - 4.3)
    maxZ = Math.max(maxZ, cz + 3.2)
  })

  if (!Number.isFinite(minX)) {
    minX = -4
    maxX = 4
    minZ = -4
    maxZ = 3
  }

  // ── 3. 公園裝飾（樹木、氣球柱、花朵、白雲） ──
  const decorRadiusX = Math.max(13, (maxX - minX) / 2 + 6.5)
  const decorRadiusZ = Math.max(11, (maxZ - minZ) / 2 + 5.5)

  // 後方與兩側環繞樹木
  const treeSpots: [number, number, number][] = [
    [-decorRadiusX - 2, -decorRadiusZ - 2, 1.3],
    [-decorRadiusX * 0.5, -decorRadiusZ - 4.5, 1.15],
    [0, -decorRadiusZ - 5.2, 1.35],
    [decorRadiusX * 0.5, -decorRadiusZ - 4.5, 1.2],
    [decorRadiusX + 2, -decorRadiusZ - 2, 1.3],
    [-decorRadiusX - 4.2, -2, 1.15],
    [decorRadiusX + 4.2, -2, 1.2],
    [-decorRadiusX - 3.5, decorRadiusZ * 0.6, 1.05],
    [decorRadiusX + 3.5, decorRadiusZ * 0.6, 1.1],
  ]
  for (const [tx, tz, ts] of treeSpots) {
    root.add(three.createTree(tx, tz, ts))
  }

  // 彩色氣球柱點綴派對感
  root.add(three.createBalloonPost(-decorRadiusX - 0.5, -decorRadiusZ + 1.2, 0))
  root.add(three.createBalloonPost(decorRadiusX + 0.5, -decorRadiusZ + 1.2, 2))
  root.add(three.createBalloonPost(-decorRadiusX - 1.5, decorRadiusZ * 0.3, 4))
  root.add(three.createBalloonPost(decorRadiusX + 1.5, decorRadiusZ * 0.3, 1))

  // 公園小花叢
  const flowerColors = [0xff4d6d, 0xfacc15, 0xf472b6, 0x38bdf8, 0xffffff]
  const flowerGeo = new THREE.DodecahedronGeometry(0.2, 0)
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2 + random() * 0.2
    const rx = decorRadiusX + 1.5 + random() * 5
    const rz = decorRadiusZ + 1.0 + random() * 4
    const fx = Math.cos(angle) * rx
    const fz = Math.sin(angle) * rz
    const flower = new THREE.Mesh(flowerGeo, toonMat(flowerColors[i % flowerColors.length], 0.5))
    flower.position.set(fx, 0.16, fz)
    root.add(flower)
  }

  // 天空飄浮 Low Poly 白雲
  const clouds: ParkCloud[] = []
  const cloudMat = toonMat(0xffffff, 0.9)
  for (let i = 0; i < 9; i++) {
    const cg = new THREE.Group()
    const puffs = 3 + (i % 2)
    for (let k = 0; k < puffs; k++) {
      const r = k === 1 ? 1.8 : 1.25
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), cloudMat)
      puff.position.set((k - 1) * 1.45, k === 1 ? 0.35 : 0, (k % 2) * 0.4)
      puff.scale.set(1.2, 0.72, 0.9)
      cg.add(puff)
    }
    cg.position.set(-45 + i * 11.5, 16 + (i % 3) * 3.2, -26 - (i % 3) * 8)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.65 + (i % 4) * 0.25 })
  }

  // ── 4. 遠端 3D 頒獎台（賽後切換鏡頭用） ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
  root.add(podium.group)

  // ── 5. 依人數動態計算最佳俯瞰相機位置（絕無大片空白、2～8 人都清晰） ──
  const spanW = maxX - minX
  const spanD = maxZ - minZ
  const centerX = (minX + maxX) * 0.5
  const centerZ = (minZ + maxZ) * 0.5
  const boundsCenter = new THREE.Vector3(centerX, BOARD_Y, centerZ)

  // 依據 FOV 42° 與 16:9 視角反推所需距離，同時底部留一點空隙給 HUD 排名條
  const fovRad = THREE.MathUtils.degToRad(42)
  const aspect = 16 / 9
  const halfTanV = Math.tan(fovRad / 2)
  const halfTanH = halfTanV * aspect

  // 俯角約 54°（看清迷宮內部、牆高與後方站立動物）
  const pitch = THREE.MathUtils.degToRad(54)
  const distForW = (spanW * 0.56) / halfTanH
  const distForD = ((spanD * 0.58) * Math.sin(pitch)) / halfTanV
  const dist = Math.max(10.5, distForW, distForD) * (n === 1 ? 1.05 : 1.04)

  const camLook = new THREE.Vector3(centerX, BOARD_Y * 0.55, centerZ + 0.55)
  const camPos = new THREE.Vector3(
    centerX,
    camLook.y + Math.sin(pitch) * dist,
    camLook.z + Math.cos(pitch) * dist,
  )

  // 開場運鏡起點（稍微偏高偏斜）
  const introCamPos = new THREE.Vector3(
    centerX + dist * 0.28,
    camPos.y + dist * 0.34,
    camPos.z + dist * 0.24,
  )
  const introCamLook = new THREE.Vector3(centerX, BOARD_Y * 0.7, centerZ - 0.3)

  return {
    root,
    boards,
    clouds,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    boundsCenter,
    updateAmbient(dt: number, t: number) {
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > 55) cl.mesh.position.x = -55
      }
      boards.forEach((b, idxStr) => {
        const phase = idxStr.charCodeAt(0) * 0.7
        b.flagPivot.rotation.y = Math.sin(t * 4.2 + phase) * 0.28
      })
    },
  }
}

interface BoardSharedMats {
  woodBoardMat: THREE.MeshStandardMaterial
  woodFrameMat: THREE.MeshStandardMaterial
  woodWallMat: THREE.MeshStandardMaterial
  woodPedestalMat: THREE.MeshStandardMaterial
  holeInnerMat: THREE.MeshStandardMaterial
  holeRimMat: THREE.MeshStandardMaterial
  startMat: THREE.MeshStandardMaterial
  poleMat: THREE.MeshStandardMaterial
  flagRedMat: THREE.MeshStandardMaterial
  flagWhiteMat: THREE.MeshStandardMaterial
}

function buildSingleMazeBoard(
  player: RosterPlayer,
  maze: Maze,
  cx: number,
  cz: number,
  mats: BoardSharedMats,
): MazeBoardRig {
  const root = new THREE.Group()
  root.position.set(cx, 0, cz)

  const mw = maze.cols * CELL
  const mh = maze.rows * CELL
  const playerColor = new THREE.Color(player.hex).getHex()
  const accentMat = toonMat(playerColor, 0.42, 0.08)

  // ── 底座與支撐球關節（看起來像遊樂園裡的立體迷宮遊戲桌） ──
  const basePad = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 0.22, 16), mats.woodPedestalMat)
  basePad.position.y = 0.11
  basePad.receiveShadow = true
  basePad.castShadow = true
  root.add(basePad)

  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.1, 6, 20), accentMat)
  baseRing.rotation.x = Math.PI / 2
  baseRing.position.y = 0.22
  root.add(baseRing)

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, BOARD_Y - 0.35, 10), mats.woodPedestalMat)
  stem.position.y = (BOARD_Y - 0.35) / 2 + 0.2
  stem.castShadow = true
  root.add(stem)

  const joint = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), accentMat)
  joint.position.y = BOARD_Y - 0.22
  root.add(joint)

  // 玩家站立專屬圓墊（位於迷宮後方 -Z 側）
  const charLocalZ = -mh / 2 - 0.82
  const matSpot = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.96, 0.1, 14), accentMat)
  matSpot.position.set(0, 0.05, charLocalZ)
  matSpot.receiveShadow = true
  root.add(matSpot)

  // ── 可傾斜迷宮台本體（boardPivot） ──
  const boardPivot = new THREE.Group()
  boardPivot.position.set(0, BOARD_Y, 0)
  root.add(boardPivot)

  // 木頭底板（頂面在 y = 0）
  const boardThickness = 0.24
  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(mw + 0.12, boardThickness, mh + 0.12), mats.woodBoardMat)
  floorMesh.position.y = -boardThickness / 2
  floorMesh.receiveShadow = true
  floorMesh.castShadow = true
  boardPivot.add(floorMesh)

  // 四周厚實木框 + 玩家專屬色頂條
  const frameW = 0.32
  const frameH = WALL_H + 0.22
  const framePieces: [number, number, number, number][] = [
    [0, -mh / 2 - frameW / 2, mw + frameW * 2, frameW], // 北框
    [0, mh / 2 + frameW / 2, mw + frameW * 2, frameW], // 南框
    [-mw / 2 - frameW / 2, 0, frameW, mh], // 西框
    [mw / 2 + frameW / 2, 0, frameW, mh], // 東框
  ]
  for (const [fx, fz, fw, fd] of framePieces) {
    const fMesh = new THREE.Mesh(new THREE.BoxGeometry(fw, frameH, fd), mats.woodFrameMat)
    fMesh.position.set(fx, frameH / 2 - boardThickness, fz)
    fMesh.castShadow = true
    fMesh.receiveShadow = true
    boardPivot.add(fMesh)

    const trim = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.02, 0.08, fd + 0.02), accentMat)
    trim.position.set(fx, frameH - boardThickness + 0.04, fz)
    boardPivot.add(trim)
  }

  // 座標轉換輔助：迷宮邏輯座標 (gx, gy) → boardPivot 局部座標 (x, z)
  const toLocalX = (gx: number) => (gx - maze.cols / 2) * CELL
  const toLocalZ = (gy: number) => (gy - maze.rows / 2) * CELL

  // 起點藍色格標記
  const startTile = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.84, 0.02, CELL * 0.84), mats.startMat)
  startTile.position.set(toLocalX(maze.start.x + 0.5), 0.01, toLocalZ(maze.start.y + 0.5))
  startTile.receiveShadow = true
  boardPivot.add(startTile)

  // 終點翠綠格與發光圓環 + 紅白終點旗幟
  const goalX = toLocalX(maze.goal.x + 0.5)
  const goalZ = toLocalZ(maze.goal.y + 0.5)
  const goalMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.35,
    roughness: 0.4,
    flatShading: true,
  })
  const goalTile = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.88, 0.025, CELL * 0.88), goalMat)
  goalTile.position.set(goalX, 0.012, goalZ)
  goalTile.receiveShadow = true
  boardPivot.add(goalTile)

  const goalRing = new THREE.Mesh(
    new THREE.TorusGeometry(GOAL_R * CELL * 0.95, 0.045, 6, 16),
    toonMat(0xfacc15, 0.3, 0.2),
  )
  goalRing.rotation.x = Math.PI / 2
  goalRing.position.set(goalX, 0.05, goalZ)
  boardPivot.add(goalRing)

  // 紅白終點小旗幟（插在終點格東南角，不擋住彈珠滾入終點）
  const flagPivot = new THREE.Group()
  flagPivot.position.set(goalX + CELL * 0.28, 0, goalZ - CELL * 0.28)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 1.05, 6), mats.poleMat)
  pole.position.y = 0.52
  pole.castShadow = true
  flagPivot.add(pole)

  // 紅白雙格旗面
  const f1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.035), mats.flagRedMat)
  f1.position.set(0.14, 0.94, 0)
  const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.035), mats.flagWhiteMat)
  f2.position.set(0.36, 0.94, 0)
  const f3 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.035), mats.flagWhiteMat)
  f3.position.set(0.14, 0.78, 0)
  const f4 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.035), mats.flagRedMat)
  f4.position.set(0.36, 0.78, 0)
  flagPivot.add(f1, f2, f3, f4)
  boardPivot.add(flagPivot)

  // ── 黑色深洞陷阱 ──
  const holeRadius = HOLE_R * CELL * 1.05
  const holeGeo = new THREE.CylinderGeometry(holeRadius, holeRadius * 0.85, 0.06, 14)
  const holeRimGeo = new THREE.TorusGeometry(holeRadius * 1.02, 0.035, 6, 16)
  for (const h of maze.holes) {
    const hx = toLocalX(h.x)
    const hz = toLocalZ(h.y)
    const holeMesh = new THREE.Mesh(holeGeo, mats.holeInnerMat)
    holeMesh.position.set(hx, 0.005, hz)
    boardPivot.add(holeMesh)

    const rim = new THREE.Mesh(holeRimGeo, mats.holeRimMat)
    rim.rotation.x = Math.PI / 2
    rim.position.set(hx, 0.032, hz)
    boardPivot.add(rim)
  }

  // ── 立體木頭迷宮牆（真實高度，避免重疊只畫每格 N / W，加上最南 S 與最東 E） ──
  const hWallGeo = new THREE.BoxGeometry(CELL + WALL_T * 0.7, WALL_H, WALL_T)
  const vWallGeo = new THREE.BoxGeometry(WALL_T, WALL_H, CELL + WALL_T * 0.7)
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const w = maze.walls[y * maze.cols + x]
      if (w & N && y > 0) {
        const wall = new THREE.Mesh(hWallGeo, mats.woodWallMat)
        wall.position.set(toLocalX(x + 0.5), WALL_H / 2, toLocalZ(y))
        wall.castShadow = true
        wall.receiveShadow = true
        boardPivot.add(wall)
      }
      if (w & Wb && x > 0) {
        const wall = new THREE.Mesh(vWallGeo, mats.woodWallMat)
        wall.position.set(toLocalX(x), WALL_H / 2, toLocalZ(y + 0.5))
        wall.castShadow = true
        wall.receiveShadow = true
        boardPivot.add(wall)
      }
      // 保留最外圈牆（若迷宮內縮或邊緣需要）
      if (y === 0 && (w & N)) {
        const wall = new THREE.Mesh(hWallGeo, mats.woodWallMat)
        wall.position.set(toLocalX(x + 0.5), WALL_H / 2, toLocalZ(0))
        boardPivot.add(wall)
      }
      if (x === 0 && (w & Wb)) {
        const wall = new THREE.Mesh(vWallGeo, mats.woodWallMat)
        wall.position.set(toLocalX(0), WALL_H / 2, toLocalZ(y + 0.5))
        boardPivot.add(wall)
      }
      if (y === maze.rows - 1 && (w & S)) {
        const wall = new THREE.Mesh(hWallGeo, mats.woodWallMat)
        wall.position.set(toLocalX(x + 0.5), WALL_H / 2, toLocalZ(maze.rows))
        boardPivot.add(wall)
      }
      if (x === maze.cols - 1 && (w & E)) {
        const wall = new THREE.Mesh(vWallGeo, mats.woodWallMat)
        wall.position.set(toLocalX(maze.cols), WALL_H / 2, toLocalZ(y + 0.5))
        boardPivot.add(wall)
      }
    }
  }

  // ── 玩家專屬色發光 3D 滾動彈珠 ──
  const ballR = BALL_R * CELL * 1.12
  const marbleGroup = new THREE.Group()
  marbleGroup.position.set(toLocalX(maze.start.x + 0.5), ballR, toLocalZ(maze.start.y + 0.5))

  const marbleMat = new THREE.MeshStandardMaterial({
    color: playerColor,
    emissive: playerColor,
    emissiveIntensity: 0.38,
    roughness: 0.22,
    metalness: 0.28,
  })
  const marbleMesh = new THREE.Mesh(new THREE.SphereGeometry(ballR, 14, 12), marbleMat)
  marbleMesh.castShadow = true
  // 白色光澤赤道條紋讓滾動肉眼可見
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(ballR * 0.96, ballR * 0.14, 6, 16),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.2 }),
  )
  marbleMesh.add(band)
  marbleGroup.add(marbleMesh)
  boardPivot.add(marbleGroup)

  // 彈珠底部接觸陰影圓片
  const marbleShadow = new THREE.Mesh(
    new THREE.CircleGeometry(ballR * 1.05, 12),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
  )
  marbleShadow.rotation.x = -Math.PI / 2
  marbleShadow.position.set(toLocalX(maze.start.x + 0.5), 0.018, toLocalZ(maze.start.y + 0.5))
  boardPivot.add(marbleShadow)

  return {
    playerId: player.id,
    root,
    boardPivot,
    marbleGroup,
    marbleMesh,
    marbleShadow,
    flagPivot,
    goalRing,
    goalMat,
    grab: new THREE.Vector3(0, frameH - boardThickness + 0.1, -mh / 2 - frameW * 0.8),
    charHome: new THREE.Vector3(cx, 0.1, cz + charLocalZ),
    centerWorld: new THREE.Vector3(cx, BOARD_Y, cz),
    tiltX: 0,
    tiltZ: 0,
  }
}
