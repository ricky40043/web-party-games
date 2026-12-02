import * as THREE from 'three'
import { three } from '@/sdk'
import { WALL, type Dir, type Maze } from './logic'

export const CELL = 2.0
export const WALL_H = 1.08
export const WALL_T = 0.36
export const FLOOR_Y = 0.16

export interface GardenCloud {
  mesh: THREE.Group
  speed: number
}

export interface ArrowMarker {
  mesh: THREE.Group
  mat: THREE.MeshStandardMaterial
  createdAt: number
  ttl: number
}

export interface ArrowRouteSceneRefs {
  root: THREE.Group
  mazeGroup: THREE.Group
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  boundsCenter: THREE.Vector3
  rebuildMaze(maze: Maze, animatePop?: boolean): void
  cellToWorld(maze: Maze, gx: number, gy: number): THREE.Vector3
  spawnStepArrow(maze: Maze, cell: number, dir: Dir, colorHex: string, now: number): void
  clearStepArrows(): void
  updateAmbient(dt: number, t: number): void
}

const DECOR_COLORS = [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]
const FLOWER_COLORS = [0xff4d6d, 0xfacc15, 0xf472b6, 0x38bdf8, 0xffffff]

function toonMat(color: number, roughness = 0.65, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

const DIR_ANGLE: Record<Dir, number> = {
  down: 0,
  right: Math.PI / 2,
  up: Math.PI,
  left: -Math.PI / 2,
}

/**
 * 建立 054 迷宮指路專屬 Low Poly 3D 晴朗樹籬花園迷宮場景。
 */
export function buildArrowRouteScene(initialMaze: Maze, random: () => number): ArrowRouteSceneRefs {
  const root = new THREE.Group()

  // ── 1. 晴朗草地與遠景丘陵 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), toonMat(0x65c466, 0.92))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.02
  grass.receiveShadow = true
  root.add(grass)

  // 中央暖綠花園草坪底座
  const lawn = new THREE.Mesh(new THREE.CylinderGeometry(28, 30, 0.06, 36), toonMat(0x86efac, 0.88))
  lawn.position.set(0, -0.01, 0)
  lawn.receiveShadow = true
  root.add(lawn)

  // 遠景低多邊形山丘
  const hillMat = toonMat(0x4ade80, 0.9)
  const hillConfigs: [number, number, number, number][] = [
    [-42, -34, 19, 8],
    [-14, -44, 24, 10],
    [22, -40, 21, 8.5],
    [46, -28, 17, 7],
    [-48, 8, 16, 6.5],
    [48, 10, 16, 6.5],
  ]
  for (const [hx, hz, hr, hh] of hillConfigs) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), hillMat)
    hill.scale.set(1.25, hh / hr, 0.9)
    hill.position.set(hx, -2.2, hz)
    hill.receiveShadow = true
    root.add(hill)
  }

  // ── 2. 白色花園圍籬（包圍最大迷宮外圍） ──
  const fenceGroup = buildGardenFence(16.6, 10.6)
  root.add(fenceGroup)

  // ── 3. 花園周邊樹木、氣球柱、彩色派對彩旗與花叢 ──
  const treeSpots: [number, number, number][] = [
    [-21, -15, 1.35],
    [-11, -17.5, 1.2],
    [0, -18.5, 1.4],
    [11, -17.5, 1.25],
    [21, -15, 1.35],
    [-22.5, -3, 1.2],
    [22.5, -3, 1.25],
    [-21, 9, 1.1],
    [21, 9, 1.15],
  ]
  for (const [tx, tz, ts] of treeSpots) {
    root.add(three.createTree(tx, tz, ts))
  }

  // 四角彩色氣球柱
  root.add(three.createBalloonPost(-17.8, -11.5, 0))
  root.add(three.createBalloonPost(17.8, -11.5, 2))
  root.add(three.createBalloonPost(-18.2, 10.5, 4))
  root.add(three.createBalloonPost(18.2, 10.5, 1))

  // 彩色派對彩旗（後方與兩側高柱間垂掛）
  const buntingFlags: { mesh: THREE.Mesh; phase: number }[] = []
  addBuntingLine(root, new THREE.Vector3(-17.8, 4.1, -11.5), new THREE.Vector3(0, 4.4, -13.2), 11, buntingFlags)
  addBuntingLine(root, new THREE.Vector3(0, 4.4, -13.2), new THREE.Vector3(17.8, 4.1, -11.5), 11, buntingFlags)
  addBuntingLine(root, new THREE.Vector3(-17.8, 4.1, -11.5), new THREE.Vector3(-18.2, 4.1, 10.5), 10, buntingFlags)
  addBuntingLine(root, new THREE.Vector3(17.8, 4.1, -11.5), new THREE.Vector3(18.2, 4.1, 10.5), 10, buntingFlags)

  // 中央後方彩旗柱
  const centerPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 4.6, 6), toonMat(0xffffff, 0.4))
  centerPost.position.set(0, 2.3, -13.2)
  centerPost.castShadow = true
  root.add(centerPost)

  // 草地花叢點綴
  const gardenFlowerGeo = new THREE.DodecahedronGeometry(0.24, 0)
  const gardenFlowerMats = FLOWER_COLORS.map((c) => toonMat(c, 0.5))
  for (let i = 0; i < 32; i++) {
    const angle = (i / 32) * Math.PI * 2 + random() * 0.18
    const rx = 18.8 + random() * 6
    const rz = 12.2 + random() * 4.5
    const fx = Math.cos(angle) * rx
    const fz = Math.sin(angle) * rz
    const flower = new THREE.Mesh(gardenFlowerGeo, gardenFlowerMats[i % gardenFlowerMats.length])
    flower.position.set(fx, 0.2, fz)
    root.add(flower)
  }

  // 天空飄浮白雲
  const clouds: GardenCloud[] = []
  const cloudMat = toonMat(0xffffff, 0.9)
  for (let i = 0; i < 9; i++) {
    const cg = new THREE.Group()
    const puffs = 3 + (i % 2)
    for (let k = 0; k < puffs; k++) {
      const r = k === 1 ? 1.9 : 1.3
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), cloudMat)
      puff.position.set((k - 1) * 1.5, k === 1 ? 0.35 : 0, (k % 2) * 0.4)
      puff.scale.set(1.2, 0.72, 0.9)
      cg.add(puff)
    }
    cg.position.set(-48 + i * 12, 16.5 + (i % 3) * 3.2, -26 - (i % 3) * 8)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.6 + (i % 4) * 0.22 })
  }

  // ── 4. 遠端 3D 頒獎台 ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 95))
  root.add(podium.group)

  // ── 5. 動態樹籬迷宮容器與共用幾何/材質（換關重建零記憶體洩漏） ──
  const mazeGroup = new THREE.Group()
  root.add(mazeGroup)

  const arrowGroup = new THREE.Group()
  root.add(arrowGroup)
  const activeArrows: ArrowMarker[] = []

  const shared = {
    plinthMat: toonMat(0xd6d3d1, 0.8),
    tileLightMat: toonMat(0xfef7e6, 0.78),
    tileDarkMat: toonMat(0xf5e9ce, 0.78),
    hedgeBodyMat: toonMat(0x15803d, 0.78),
    hedgeTopMat: toonMat(0x22c55e, 0.7),
    hedgeBaseMat: toonMat(0x78350f, 0.85),
    startTileMat: new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.35,
      roughness: 0.4,
      flatShading: true,
    }),
    startRingMat: new THREE.MeshStandardMaterial({
      color: 0x6ee7b7,
      emissive: 0x10b981,
      emissiveIntensity: 0.6,
      roughness: 0.3,
    }),
    goalTileMat: new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.4,
      roughness: 0.35,
      flatShading: true,
    }),
    goldMat: toonMat(0xfacc15, 0.25, 0.45),
    poleMat: toonMat(0xf8fafc, 0.35, 0.25),
    flagGoldMat: toonMat(0xf59e0b, 0.4),
    flagWhiteMat: toonMat(0xffffff, 0.4),
    flowerMats: gardenFlowerMats,

    tileGeo: new THREE.BoxGeometry(CELL - 0.08, 0.06, CELL - 0.08),
    hWallBodyGeo: new THREE.BoxGeometry(CELL + WALL_T * 0.75, WALL_H * 0.72, WALL_T),
    hWallTopGeo: new THREE.BoxGeometry(CELL + WALL_T * 0.85, WALL_H * 0.28, WALL_T * 1.1),
    vWallBodyGeo: new THREE.BoxGeometry(WALL_T, WALL_H * 0.72, CELL + WALL_T * 0.75),
    vWallTopGeo: new THREE.BoxGeometry(WALL_T * 1.1, WALL_H * 0.28, CELL + WALL_T * 0.85),
    cornerBushGeo: new THREE.DodecahedronGeometry(WALL_T * 0.68, 0),
    hedgeFlowerGeo: new THREE.DodecahedronGeometry(0.11, 0),
    startRingGeo: new THREE.TorusGeometry(CELL * 0.36, 0.06, 8, 24),
    goalRingOuterGeo: new THREE.TorusGeometry(CELL * 0.4, 0.065, 8, 24),
    goalRingInnerGeo: new THREE.TorusGeometry(CELL * 0.26, 0.045, 8, 20),
    arrowShaftGeo: new THREE.BoxGeometry(0.18, 0.04, 0.42),
    arrowHeadGeo: new THREE.ConeGeometry(0.24, 0.34, 4),
  }

  let startRingMesh: THREE.Mesh | null = null
  let goalRingOuter: THREE.Mesh | null = null
  let goalFlagPivot: THREE.Group | null = null
  let goalCrownGroup: THREE.Group | null = null
  let popProgress = 1

  const camPos = new THREE.Vector3()
  const camLook = new THREE.Vector3()
  const introCamPos = new THREE.Vector3()
  const introCamLook = new THREE.Vector3()
  const boundsCenter = new THREE.Vector3(0, FLOOR_Y, 0)

  function cellToWorld(maze: Maze, gx: number, gy: number): THREE.Vector3 {
    const x = (gx + 0.5 - maze.cols / 2) * CELL
    const z = (gy + 0.5 - maze.rows / 2) * CELL
    return new THREE.Vector3(x, FLOOR_Y, z)
  }

  function updateCameraTargets(maze: Maze) {
    const mw = maze.cols * CELL + 1.6
    const mh = maze.rows * CELL + 1.6

    const fovRad = THREE.MathUtils.degToRad(42)
    const aspect = 16 / 9
    const halfTanV = Math.tan(fovRad / 2)
    const halfTanH = halfTanV * aspect

    const pitch = THREE.MathUtils.degToRad(56)
    const distForW = (mw * 0.56) / halfTanH
    const distForH = (mh * 0.62 * Math.sin(pitch)) / halfTanV
    const dist = Math.max(15.5, distForW, distForH)

    camLook.set(0, FLOOR_Y, 0.65)
    camPos.set(0, camLook.y + Math.sin(pitch) * dist, camLook.z + Math.cos(pitch) * dist)

    introCamLook.set(0, FLOOR_Y + 0.3, -0.2)
    introCamPos.set(dist * 0.32, camPos.y + dist * 0.28, camPos.z + dist * 0.22)
  }

  function clearStepArrows() {
    while (activeArrows.length) {
      const a = activeArrows.pop()!
      arrowGroup.remove(a.mesh)
      a.mat.dispose()
    }
  }

  function spawnStepArrow(maze: Maze, cell: number, dir: Dir, colorHex: string, now: number) {
    const gx = cell % maze.cols
    const gy = Math.floor(cell / maze.cols)
    const pos = cellToWorld(maze, gx, gy)

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.85,
      roughness: 0.35,
    })

    const g = new THREE.Group()
    g.position.set(pos.x, FLOOR_Y + 0.045, pos.z)
    g.rotation.y = DIR_ANGLE[dir]

    const shaft = new THREE.Mesh(shared.arrowShaftGeo, mat)
    shaft.position.set(0, 0, -0.14)
    const head = new THREE.Mesh(shared.arrowHeadGeo, mat)
    head.rotation.x = Math.PI / 2
    head.rotation.y = Math.PI / 4
    head.position.set(0, 0, 0.22)
    g.add(shaft, head)

    arrowGroup.add(g)
    activeArrows.push({ mesh: g, mat, createdAt: now, ttl: 1.45 })

    // 數量上限保護（避免多人連按累積過多）
    if (activeArrows.length > 36) {
      const oldest = activeArrows.shift()!
      arrowGroup.remove(oldest.mesh)
      oldest.mat.dispose()
    }
  }

  function rebuildMaze(maze: Maze, animatePop = false) {
    // 清除舊迷宮子物件（共用 geometry/material 不釋放；非共用的平台底座釋放）
    while (mazeGroup.children.length > 0) {
      const child = mazeGroup.children[0]
      mazeGroup.remove(child)
      if ((child as THREE.Mesh).userData?.disposeGeo) {
        ;(child as THREE.Mesh).geometry.dispose()
      }
    }
    clearStepArrows()

    const mw = maze.cols * CELL
    const mh = maze.rows * CELL

    // 1. 迷宮厚實石板底座
    const plinthGeo = new THREE.BoxGeometry(mw + 1.0, FLOOR_Y, mh + 1.0)
    const plinth = new THREE.Mesh(plinthGeo, shared.plinthMat)
    plinth.userData.disposeGeo = true
    plinth.position.set(0, FLOOR_Y / 2, 0)
    plinth.receiveShadow = true
    plinth.castShadow = true
    mazeGroup.add(plinth)

    // 2. 棋盤格米白石板地板 + 起點格 + 終點格
    const startX = maze.start % maze.cols
    const startY = Math.floor(maze.start / maze.cols)
    const exitX = maze.exit % maze.cols
    const exitY = Math.floor(maze.exit / maze.cols)

    for (let y = 0; y < maze.rows; y++) {
      for (let x = 0; x < maze.cols; x++) {
        const pos = cellToWorld(maze, x, y)
        const isStart = x === startX && y === startY
        const isExit = x === exitX && y === exitY
        const mat = isStart
          ? shared.startTileMat
          : isExit
            ? shared.goalTileMat
            : (x + y) % 2 === 0
              ? shared.tileLightMat
              : shared.tileDarkMat
        const tile = new THREE.Mesh(shared.tileGeo, mat)
        tile.position.set(pos.x, FLOOR_Y - 0.025, pos.z)
        tile.receiveShadow = true
        mazeGroup.add(tile)
      }
    }

    // 3. 綠色起點光環
    const startPos = cellToWorld(maze, startX, startY)
    startRingMesh = new THREE.Mesh(shared.startRingGeo, shared.startRingMat)
    startRingMesh.rotation.x = Math.PI / 2
    startRingMesh.position.set(startPos.x, FLOOR_Y + 0.05, startPos.z)
    mazeGroup.add(startRingMesh)

    // 4. 金黃色終點光環 + 金黃旗幟 + 旋轉皇冠獎盃
    const exitPos = cellToWorld(maze, exitX, exitY)
    goalRingOuter = new THREE.Mesh(shared.goalRingOuterGeo, shared.goldMat)
    goalRingOuter.rotation.x = Math.PI / 2
    goalRingOuter.position.set(exitPos.x, FLOOR_Y + 0.06, exitPos.z)
    mazeGroup.add(goalRingOuter)

    const goalRingInner = new THREE.Mesh(shared.goalRingInnerGeo, shared.flagWhiteMat)
    goalRingInner.rotation.x = Math.PI / 2
    goalRingInner.position.set(exitPos.x, FLOOR_Y + 0.065, exitPos.z)
    mazeGroup.add(goalRingInner)

    // 終點金黃旗幟（插在終點格東北角）
    goalFlagPivot = new THREE.Group()
    goalFlagPivot.position.set(exitPos.x + CELL * 0.34, FLOOR_Y, exitPos.z - CELL * 0.34)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.85, 6), shared.poleMat)
    pole.userData.disposeGeo = true
    pole.position.y = 0.92
    pole.castShadow = true
    goalFlagPivot.add(pole)

    const flagGeo = new THREE.BoxGeometry(0.72, 0.44, 0.05)
    const flagMesh = new THREE.Mesh(flagGeo, shared.flagGoldMat)
    flagMesh.userData.disposeGeo = true
    flagMesh.position.set(0.38, 1.56, 0)
    flagMesh.castShadow = true
    goalFlagPivot.add(flagMesh)

    const stripeGeo = new THREE.BoxGeometry(0.74, 0.12, 0.06)
    const stripe = new THREE.Mesh(stripeGeo, shared.flagWhiteMat)
    stripe.userData.disposeGeo = true
    stripe.position.set(0.38, 1.56, 0)
    goalFlagPivot.add(stripe)
    mazeGroup.add(goalFlagPivot)

    // 終點漂浮旋轉金色皇冠
    goalCrownGroup = buildCrownMesh(shared.goldMat)
    goalCrownGroup.position.set(exitPos.x, FLOOR_Y + 1.45, exitPos.z)
    mazeGroup.add(goalCrownGroup)

    // 5. 深綠修剪樹籬立體牆壁 + 花朵點綴
    const toEdgeX = (gx: number) => (gx - maze.cols / 2) * CELL
    const toEdgeZ = (gy: number) => (gy - maze.rows / 2) * CELL
    const addHedgeH = (cx: number, cz: number, seed: number) => {
      const body = new THREE.Mesh(shared.hWallBodyGeo, shared.hedgeBodyMat)
      body.position.set(cx, FLOOR_Y + WALL_H * 0.36, cz)
      body.castShadow = true
      body.receiveShadow = true
      mazeGroup.add(body)

      const top = new THREE.Mesh(shared.hWallTopGeo, shared.hedgeTopMat)
      top.position.set(cx, FLOOR_Y + WALL_H * 0.86, cz)
      top.castShadow = true
      top.receiveShadow = true
      mazeGroup.add(top)

      if (seed % 3 === 0) {
        const fl = new THREE.Mesh(shared.hedgeFlowerGeo, shared.flowerMats[seed % shared.flowerMats.length])
        fl.position.set(cx + ((seed % 5) - 2) * 0.22, FLOOR_Y + WALL_H + 0.05, cz)
        mazeGroup.add(fl)
      }
    }

    const addHedgeV = (cx: number, cz: number, seed: number) => {
      const body = new THREE.Mesh(shared.vWallBodyGeo, shared.hedgeBodyMat)
      body.position.set(cx, FLOOR_Y + WALL_H * 0.36, cz)
      body.castShadow = true
      body.receiveShadow = true
      mazeGroup.add(body)

      const top = new THREE.Mesh(shared.vWallTopGeo, shared.hedgeTopMat)
      top.position.set(cx, FLOOR_Y + WALL_H * 0.86, cz)
      top.castShadow = true
      top.receiveShadow = true
      mazeGroup.add(top)

      if (seed % 3 === 1) {
        const fl = new THREE.Mesh(shared.hedgeFlowerGeo, shared.flowerMats[seed % shared.flowerMats.length])
        fl.position.set(cx, FLOOR_Y + WALL_H + 0.05, cz + ((seed % 5) - 2) * 0.22)
        mazeGroup.add(fl)
      }
    }

    for (let y = 0; y < maze.rows; y++) {
      for (let x = 0; x < maze.cols; x++) {
        const c = y * maze.cols + x
        const w = maze.walls[c]
        // 上牆（避免重複，畫每一格的 up；最底列畫 down）
        if (w & WALL.up) {
          addHedgeH(toEdgeX(x + 0.5), toEdgeZ(y), c * 7 + 1)
        }
        if (y === maze.rows - 1 && (w & WALL.down)) {
          addHedgeH(toEdgeX(x + 0.5), toEdgeZ(maze.rows), c * 7 + 2)
        }
        // 左牆（畫每一格的 left；最右欄畫 right）
        if (w & WALL.left) {
          addHedgeV(toEdgeX(x), toEdgeZ(y + 0.5), c * 7 + 3)
        }
        if (x === maze.cols - 1 && (w & WALL.right)) {
          addHedgeV(toEdgeX(maze.cols), toEdgeZ(y + 0.5), c * 7 + 4)
        }
      }
    }

    // 四個外角裝飾修剪圓灌木球
    const corners: [number, number][] = [
      [toEdgeX(0), toEdgeZ(0)],
      [toEdgeX(maze.cols), toEdgeZ(0)],
      [toEdgeX(0), toEdgeZ(maze.rows)],
      [toEdgeX(maze.cols), toEdgeZ(maze.rows)],
    ]
    for (const [cx, cz] of corners) {
      const bush = new THREE.Mesh(shared.cornerBushGeo, shared.hedgeTopMat)
      bush.position.set(cx, FLOOR_Y + WALL_H + 0.14, cz)
      bush.castShadow = true
      mazeGroup.add(bush)
    }

    popProgress = animatePop ? 0 : 1
    mazeGroup.scale.y = animatePop ? 0.05 : 1
    updateCameraTargets(maze)
  }

  rebuildMaze(initialMaze, false)

  return {
    root,
    mazeGroup,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    boundsCenter,
    rebuildMaze,
    cellToWorld,
    spawnStepArrow,
    clearStepArrows,
    updateAmbient(dt: number, t: number) {
      // 白雲緩慢飄移
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > 58) cl.mesh.position.x = -58
      }

      // 彩旗輕擺
      for (const f of buntingFlags) {
        f.mesh.rotation.x = Math.sin(t * 3.8 + f.phase) * 0.22
      }

      // 迷宮換關彈起過衝動畫
      if (popProgress < 1) {
        popProgress = Math.min(1, popProgress + dt * 3.2)
        const ease = 1 - Math.pow(1 - popProgress, 3)
        const overshoot = popProgress < 0.85 ? ease * 1.06 : 1.06 - ((popProgress - 0.85) / 0.15) * 0.06
        mazeGroup.scale.y = Math.max(0.05, overshoot)
      } else {
        mazeGroup.scale.y = 1
      }

      // 起點光環脈動
      if (startRingMesh) {
        const s = 1 + Math.sin(t * 4) * 0.07
        startRingMesh.scale.set(s, s, 1)
      }

      // 終點光環、旗幟、金色皇冠動畫
      if (goalRingOuter) {
        goalRingOuter.rotation.z = t * 1.4
        const s = 1 + Math.sin(t * 5.2) * 0.08
        goalRingOuter.scale.set(s, s, 1)
      }
      if (goalFlagPivot) {
        goalFlagPivot.rotation.y = Math.sin(t * 4.5) * 0.28
      }
      if (goalCrownGroup) {
        goalCrownGroup.rotation.y = t * 2.1
        goalCrownGroup.position.y = FLOOR_Y + 1.45 + Math.sin(t * 3.4) * 0.16
      }

      // 方向箭頭軌跡淡出與回收
      for (let i = activeArrows.length - 1; i >= 0; i--) {
        const a = activeArrows[i]
        const age = t - a.createdAt
        if (age >= a.ttl) {
          arrowGroup.remove(a.mesh)
          a.mat.dispose()
          activeArrows.splice(i, 1)
        } else {
          const remain = 1 - age / a.ttl
          a.mat.opacity = remain * 0.85
          const s = 0.78 + remain * 0.22
          a.mesh.scale.set(s, 1, s)
        }
      }
    },
  }
}

/** 建立白色花園圍籬 */
function buildGardenFence(halfW: number, halfD: number): THREE.Group {
  const g = new THREE.Group()
  const whiteMat = toonMat(0xf8fafc, 0.55)
  const postGeo = new THREE.BoxGeometry(0.24, 1.05, 0.24)
  const capGeo = new THREE.ConeGeometry(0.18, 0.22, 4)

  const addSide = (x1: number, z1: number, x2: number, z2: number, posts: number) => {
    const dx = x2 - x1
    const dz = z2 - z1
    const len = Math.hypot(dx, dz)
    const angle = Math.atan2(dx, dz)

    // 兩條橫木條
    for (const ry of [0.35, 0.76]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, len), whiteMat)
      rail.position.set((x1 + x2) / 2, ry, (z1 + z2) / 2)
      rail.rotation.y = angle
      rail.castShadow = true
      g.add(rail)
    }

    // 圍籬立柱
    for (let i = 0; i <= posts; i++) {
      const t = i / posts
      const px = x1 + dx * t
      const pz = z1 + dz * t
      const post = new THREE.Mesh(postGeo, whiteMat)
      post.position.set(px, 0.52, pz)
      post.castShadow = true
      g.add(post)

      const cap = new THREE.Mesh(capGeo, whiteMat)
      cap.position.set(px, 1.15, pz)
      cap.rotation.y = Math.PI / 4
      g.add(cap)
    }
  }

  addSide(-halfW, -halfD, halfW, -halfD, 14) // 北側
  addSide(-halfW, halfD, halfW, halfD, 14) // 南側
  addSide(-halfW, -halfD, -halfW, halfD, 9) // 西側
  addSide(halfW, -halfD, halfW, halfD, 9) // 東側
  return g
}

/** 在兩點之間掛上一串彩色派對三角旗 */
function addBuntingLine(
  root: THREE.Group,
  from: THREE.Vector3,
  to: THREE.Vector3,
  count: number,
  outFlags: { mesh: THREE.Mesh; phase: number }[],
) {
  const flagGeo = new THREE.ConeGeometry(0.28, 0.52, 3)
  const dir = new THREE.Vector3().subVectors(to, from)
  const yaw = Math.atan2(dir.x, dir.z)

  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1)
    const pos = new THREE.Vector3().lerpVectors(from, to, t)
    const sag = Math.sin(t * Math.PI) * 0.85
    pos.y -= sag

    const flag = new THREE.Mesh(flagGeo, toonMat(DECOR_COLORS[i % DECOR_COLORS.length], 0.45))
    flag.position.copy(pos)
    flag.rotation.z = Math.PI
    flag.rotation.y = yaw + Math.PI / 2
    root.add(flag)
    outFlags.push({ mesh: flag, phase: i * 0.55 })
  }
}

/** 建立終點旋轉金色皇冠 */
function buildCrownMesh(goldMat: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.22, 8), goldMat)
  base.castShadow = true
  g.add(base)

  const spikeGeo = new THREE.ConeGeometry(0.11, 0.28, 4)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const spike = new THREE.Mesh(spikeGeo, goldMat)
    spike.position.set(Math.cos(a) * 0.28, 0.22, Math.sin(a) * 0.28)
    g.add(spike)
  }

  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), toonMat(0xef4444, 0.25, 0.3))
  gem.position.set(0, 0.14, 0.32)
  g.add(gem)
  return g
}
