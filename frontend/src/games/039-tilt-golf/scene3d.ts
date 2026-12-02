import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { BALL_R, CH, CUP_R, CW, HOLES, type Course } from './logic'

/** 每個邏輯單位對應的 3D 世界尺寸 */
export const BOARD_SCALE = 0.64
export const BOARD_W = CW * BOARD_SCALE // 10.24
export const BOARD_D = CH * BOARD_SCALE // 5.76
export const BOARD_Y = 1.25
export const BALL_R3 = BALL_R * BOARD_SCALE
export const CUP_R3 = CUP_R * BOARD_SCALE

export interface HoleVisual {
  group: THREE.Group
  flagPivot: THREE.Group
  cupLocal: THREE.Vector3
  slopeArrows: { mesh: THREE.Mesh; baseX: number; baseZ: number; dirX: number; dirZ: number; phase: number }[]
}

export interface BoardRefs {
  playerId: string
  root: THREE.Group
  tiltPivot: THREE.Group
  worldCenter: THREE.Vector3
  charAnchor: THREE.Vector3
  charFacing: number
  ballGroup: THREE.Group
  ballMesh: THREE.Mesh
  ballShadow: THREE.Mesh
  holes: HoleVisual[]
  activeHole: number
  curTiltX: number
  curTiltZ: number
  sinkAnim: number
}

export interface CloudRef {
  mesh: THREE.Group
  speed: number
  wrapX: number
}

export interface GolfClubRefs {
  root: THREE.Group
  boards: Map<string, BoardRefs>
  clouds: CloudRef[]
  gridW: number
  gridD: number
  gridCenterZ: number
  cols: number
  rows: number
}

function toonMat(color: number, roughness = 0.62, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

/** 計算 1～8 人最適合的網格欄數與列數 */
export function gridLayout(count: number): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 }
  if (count === 2) return { cols: 2, rows: 1 }
  if (count <= 4) return { cols: 2, rows: 2 }
  if (count <= 6) return { cols: 3, rows: 2 }
  return { cols: 4, rows: 2 }
}

/** 邏輯 (x, y) 轉為球場內部本地 (lx, lz) */
export function logicToLocal(x: number, y: number): { lx: number; lz: number } {
  return {
    lx: (x - CW / 2) * BOARD_SCALE,
    lz: (y - CH / 2) * BOARD_SCALE,
  }
}

/**
 * 建立陽光高爾夫俱樂部 3D 場景與 1～8 座立體迷你高爾夫球場。
 */
export function buildGolfClub(
  players: RosterPlayer[],
  courses: Course[],
  random: () => number,
): GolfClubRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const { cols, rows } = gridLayout(n)

  // 球場間距（留出角色站立與邊框傾斜空間）
  const gapX = BOARD_W + 2.8
  const gapZ = BOARD_D + 3.6
  const gridW = (cols - 1) * gapX + BOARD_W + 2.4
  const gridD = (rows - 1) * gapZ + BOARD_D + 2.6
  const gridCenterZ = 0

  // ── 1. 陽光高爾夫俱樂部翠綠大草坪 ──
  const lawnMat = toonMat(0x52b755, 0.85, 0.02)
  const lawn = new THREE.Mesh(new THREE.CylinderGeometry(135, 140, 1.2, 36), lawnMat)
  lawn.position.set(0, -0.6, 20)
  lawn.receiveShadow = true
  root.add(lawn)

  // 淺綠果嶺修剪條紋裝飾
  const stripeMat = toonMat(0x63c765, 0.85, 0.02)
  for (let i = -8; i <= 8; i += 2) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 160), stripeMat)
    strip.rotation.x = -Math.PI / 2
    strip.position.set(i * 6.5, 0.01, 20)
    strip.receiveShadow = true
    root.add(strip)
  }

  // 球場區暖米色碎石／木棧道廣場地墊
  const plazaW = gridW + 7.5
  const plazaD = gridD + 6.5
  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(plazaW, 0.14, plazaD),
    toonMat(0xd9f99d, 0.8, 0.02),
  )
  plaza.position.set(0, 0.05, gridCenterZ)
  plaza.receiveShadow = true
  root.add(plaza)

  // 白色俱樂部木柵欄（圍繞球場後方與左右兩側）
  buildClubFence(root, plazaW + 1.2, plazaD + 1.2, gridCenterZ)

  // ── 2. 遠景 Low Poly 丘陵、樹木、氣球柱與蓬鬆白雲 ──
  const hillMat1 = toonMat(0x43a047, 0.82)
  const hillMat2 = toonMat(0x2e7d32, 0.82)
  const hills = [
    { x: -38, z: -32, r: 16, sy: 0.45, mat: hillMat1 },
    { x: -12, z: -38, r: 20, sy: 0.52, mat: hillMat2 },
    { x: 22, z: -35, r: 18, sy: 0.48, mat: hillMat1 },
    { x: 46, z: -26, r: 15, sy: 0.44, mat: hillMat2 },
    { x: -46, z: 6, r: 14, sy: 0.38, mat: hillMat1 },
    { x: 48, z: 10, r: 15, sy: 0.4, mat: hillMat1 },
  ]
  for (const h of hills) {
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(h.r, 1), h.mat)
    mesh.scale.set(1.3, h.sy, 0.9)
    mesh.position.set(h.x, -1.5, h.z)
    mesh.receiveShadow = true
    root.add(mesh)
  }

  // 周邊 Low Poly 樹木（避開球場與鏡頭前方視野）
  const treeRingX = plazaW / 2 + 5.2
  const treeBackZ = -plazaD / 2 - 4.8
  for (let i = -3; i <= 3; i++) {
    const tx = i * (plazaW / 5 + 2.8) + (random() - 0.5) * 2.2
    const tz = treeBackZ - random() * 6
    root.add(three.createTree(tx, tz, 1.05 + random() * 0.55))
  }
  for (const side of [-1, 1]) {
    for (let j = -1; j <= 1; j++) {
      const tx = side * (treeRingX + random() * 5.5)
      const tz = j * (plazaD * 0.42) + (random() - 0.5) * 2
      root.add(three.createTree(tx, tz, 0.95 + random() * 0.5))
    }
  }

  // 派對氣球柱（左右後方）
  root.add(three.createBalloonPost(-plazaW / 2 - 1.4, -plazaD / 2 - 1.2, 0))
  root.add(three.createBalloonPost(plazaW / 2 + 1.4, -plazaD / 2 - 1.2, 3))

  // 天空白雲群
  const clouds: CloudRef[] = []
  const cloudMat = toonMat(0xffffff, 0.9, 0)
  const wrapX = Math.max(55, plazaW + 25)
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group()
    const puffs = [
      { x: 0, y: 0, z: 0, r: 2.1 },
      { x: -1.8, y: -0.25, z: 0.2, r: 1.55 },
      { x: 1.9, y: -0.2, z: -0.15, r: 1.65 },
      { x: 0.4, y: 0.6, z: 0.2, r: 1.4 },
    ]
    for (const pf of puffs) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(pf.r, 1), cloudMat)
      m.position.set(pf.x, pf.y, pf.z)
      m.scale.set(1.15, 0.72, 0.9)
      cg.add(m)
    }
    cg.position.set(
      (random() - 0.5) * wrapX * 1.8,
      19 + random() * 10,
      -26 - random() * 24,
    )
    const sc = 0.8 + random() * 0.65
    cg.scale.setScalar(sc)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.7 + random() * 0.9, wrapX })
  }

  // ── 3. 建立每位玩家的立體迷你高爾夫球場 ──
  const boards = new Map<string, BoardRefs>()
  const woodMat = toonMat(0x9a5b25, 0.72, 0.04)
  const woodDarkMat = toonMat(0x6b3e17, 0.78, 0.04)
  const turfBaseMat = toonMat(0x3cb351, 0.75, 0.02)
  const turfStripeMat = toonMat(0x4ac95e, 0.75, 0.02)
  const sandMat = toonMat(0xfde047, 0.85, 0.02)
  const arrowMat = toonMat(0xd97706, 0.45, 0.1)
  const blockMat = toonMat(0xc97b36, 0.68, 0.05)
  const blockTopMat = toonMat(0xe59c52, 0.62, 0.05)
  const cupDarkMat = toonMat(0x0f2915, 0.9, 0)
  const cupRimMat = toonMat(0xf8fafc, 0.35, 0.1)
  const poleMat = toonMat(0xf8fafc, 0.35, 0.2)
  const flagMat = toonMat(0xef4444, 0.45, 0.05)
  const teeMat = toonMat(0xffffff, 0.5, 0.05)

  // 共用幾何
  const arrowGeo = createArrowGeo()

  players.forEach((pl, idx) => {
    const row = Math.floor(idx / cols)
    // 最後一列若不足 cols，自動置中排齊！
    const itemsInRow = row === rows - 1 ? n - row * cols : cols
    const col = idx % cols
    const cx = (col - (itemsInRow - 1) / 2) * gapX
    const cz = gridCenterZ + (row - (rows - 1) / 2) * gapZ

    const bRoot = new THREE.Group()
    bRoot.position.set(cx, 0, cz)
    root.add(bRoot)

    // 底座木支撐柱（讓球場懸空可傾斜）
    const standBase = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.75, 0.32, 10), woodDarkMat)
    standBase.position.y = 0.16
    standBase.castShadow = true
    standBase.receiveShadow = true
    bRoot.add(standBase)

    const standPost = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, BOARD_Y - 0.35, 8), woodMat)
    standPost.position.y = (BOARD_Y - 0.35) / 2 + 0.2
    standPost.castShadow = true
    bRoot.add(standPost)

    // 球座下方軟陰影圓盤
    const tiltPivot = new THREE.Group()
    tiltPivot.position.set(0, BOARD_Y, 0)
    bRoot.add(tiltPivot)

    const pColor = new THREE.Color(pl.hex)
    const accentMat = toonMat(pColor.getHex(), 0.42, 0.08)

    // 球場底板（木底盒）
    const baseBox = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_W + 0.64, 0.36, BOARD_D + 0.64),
      woodDarkMat,
    )
    baseBox.position.y = -0.2
    baseBox.castShadow = true
    baseBox.receiveShadow = true
    tiltPivot.add(baseBox)

    // 玩家專屬色外框飾條
    const trimBox = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_W + 0.74, 0.14, BOARD_D + 0.74),
      accentMat,
    )
    trimBox.position.y = -0.32
    tiltPivot.add(trimBox)

    // 翠綠果嶺平面
    const turf = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W, 0.08, BOARD_D), turfBaseMat)
    turf.position.y = -0.04
    turf.receiveShadow = true
    tiltPivot.add(turf)

    // 果嶺深淺草紋條
    const stripeCount = 8
    const sw = BOARD_W / stripeCount
    for (let s = 0; s < stripeCount; s += 2) {
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(sw, BOARD_D - 0.02), turfStripeMat)
      sm.rotation.x = -Math.PI / 2
      sm.position.set(-BOARD_W / 2 + (s + 0.5) * sw, 0.006, 0)
      sm.receiveShadow = true
      tiltPivot.add(sm)
    }

    // 四邊立體木質邊框（稍微高於草地，擋住球）
    const wallH = 0.44
    const wallT = 0.34
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + wallT * 2, wallH, wallT), woodMat)
    northWall.position.set(0, wallH / 2 - 0.04, -BOARD_D / 2 - wallT / 2)
    northWall.castShadow = true
    northWall.receiveShadow = true

    const southWall = northWall.clone()
    southWall.position.z = BOARD_D / 2 + wallT / 2

    const westWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, BOARD_D), woodMat)
    westWall.position.set(-BOARD_W / 2 - wallT / 2, wallH / 2 - 0.04, 0)
    westWall.castShadow = true
    westWall.receiveShadow = true

    const eastWall = westWall.clone()
    eastWall.position.x = BOARD_W / 2 + wallT / 2

    tiltPivot.add(northWall, southWall, westWall, eastWall)

    // 四角落玩家主題色木樁角柱
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, wallH + 0.14, 0.42), accentMat)
        cap.position.set(sx * (BOARD_W / 2 + wallT / 2), (wallH + 0.14) / 2 - 0.04, sz * (BOARD_D / 2 + wallT / 2))
        cap.castShadow = true
        tiltPivot.add(cap)
      }
    }

    // ── 預先建立 3 洞的立體地形（切洞直接切換 visible）──
    const holeVisuals: HoleVisual[] = []
    for (let h = 0; h < HOLES; h++) {
      const course = courses[h] ?? courses[0]
      const hGroup = new THREE.Group()
      hGroup.visible = h === 0
      tiltPivot.add(hGroup)

      // 黃色沙坑／坡道加速區
      const slopeArrows: HoleVisual['slopeArrows'] = []
      for (const sl of course.slopes) {
        const sw3 = sl.w * BOARD_SCALE
        const sh3 = sl.h * BOARD_SCALE
        const center = logicToLocal(sl.x + sl.w / 2, sl.y + sl.h / 2)

        const pad = new THREE.Mesh(new THREE.BoxGeometry(sw3, 0.03, sh3), sandMat)
        pad.position.set(center.lx, 0.015, center.lz)
        pad.receiveShadow = true
        hGroup.add(pad)

        // 坡道推球方向立體箭頭
        const mag = Math.hypot(sl.ax, sl.ay) || 1
        const dirX = sl.ax / mag
        const dirZ = sl.ay / mag
        const rotY = -Math.atan2(dirZ, dirX)
        const step = 1.35 * BOARD_SCALE
        for (let ox = -sw3 / 2 + step * 0.55; ox <= sw3 / 2 - step * 0.4; ox += step) {
          for (let oz = -sh3 / 2 + step * 0.55; oz <= sh3 / 2 - step * 0.4; oz += step) {
            const am = new THREE.Mesh(arrowGeo, arrowMat)
            am.position.set(center.lx + ox, 0.045, center.lz + oz)
            am.rotation.y = rotY
            hGroup.add(am)
            slopeArrows.push({
              mesh: am,
              baseX: center.lx + ox,
              baseZ: center.lz + oz,
              dirX,
              dirZ,
              phase: (ox + oz) * 0.7,
            })
          }
        }
      }

      // 立體木箱障礙牆
      for (const b of course.blocks) {
        const bw3 = b.w * BOARD_SCALE
        const bh3 = b.h * BOARD_SCALE
        const bPos = logicToLocal(b.x + b.w / 2, b.y + b.h / 2)
        const boxH = 0.52

        const body = new THREE.Mesh(new THREE.BoxGeometry(bw3, boxH, bh3), blockMat)
        body.position.set(bPos.lx, boxH / 2, bPos.lz)
        body.castShadow = true
        body.receiveShadow = true
        hGroup.add(body)

        const lid = new THREE.Mesh(new THREE.BoxGeometry(bw3 + 0.04, 0.08, bh3 + 0.04), blockTopMat)
        lid.position.set(bPos.lx, boxH + 0.04, bPos.lz)
        lid.castShadow = true
        hGroup.add(lid)
      }

      // 開球發球墊
      const startPos = logicToLocal(course.start.x, course.start.y)
      const tee = new THREE.Mesh(new THREE.CylinderGeometry(BALL_R3 * 1.45, BALL_R3 * 1.55, 0.03, 14), teeMat)
      tee.position.set(startPos.lx, 0.018, startPos.lz)
      hGroup.add(tee)

      // 果嶺球洞 + 白色洞圈 + 飄揚紅旗
      const cupPos = logicToLocal(course.cup.x, course.cup.y)
      const cupHole = new THREE.Mesh(new THREE.CylinderGeometry(CUP_R3, CUP_R3, 0.05, 16), cupDarkMat)
      cupHole.position.set(cupPos.lx, 0.015, cupPos.lz)
      hGroup.add(cupHole)

      const cupRim = new THREE.Mesh(new THREE.TorusGeometry(CUP_R3 * 1.04, 0.035, 6, 18), cupRimMat)
      cupRim.rotation.x = Math.PI / 2
      cupRim.position.set(cupPos.lx, 0.035, cupPos.lz)
      hGroup.add(cupRim)

      const poleH = 1.65
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, poleH, 6), poleMat)
      pole.position.set(cupPos.lx, poleH / 2 + 0.02, cupPos.lz)
      pole.castShadow = true
      hGroup.add(pole)

      const flagPivot = new THREE.Group()
      flagPivot.position.set(cupPos.lx, poleH - 0.18, cupPos.lz)
      const flagShape = new THREE.Shape()
      flagShape.moveTo(0, 0.22)
      flagShape.lineTo(0.75, 0.02)
      flagShape.lineTo(0, -0.2)
      flagShape.closePath()
      const flagMesh = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), flagMat)
      flagMesh.castShadow = true
      flagPivot.add(flagMesh)
      // 背面也看得到
      const flagBack = flagMesh.clone()
      flagBack.rotation.y = Math.PI
      flagPivot.add(flagBack)
      hGroup.add(flagPivot)

      holeVisuals.push({
        group: hGroup,
        flagPivot,
        cupLocal: new THREE.Vector3(cupPos.lx, 0.1, cupPos.lz),
        slopeArrows,
      })
    }

    // ── 立體白色高爾夫球 + 玩家色環 + 底部陰影 ──
    const ballGroup = new THREE.Group()
    const ballMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(BALL_R3, 2),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.08 }),
    )
    ballMesh.castShadow = true
    ballGroup.add(ballMesh)

    // 玩家主題色赤道環（讓滾動旋轉肉眼超明顯！）
    const ballBand = new THREE.Mesh(new THREE.TorusGeometry(BALL_R3 * 0.96, 0.026, 6, 16), accentMat)
    ballMesh.add(ballBand)

    const ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_R3 * 1.15, 12),
      new THREE.MeshBasicMaterial({ color: 0x0b2912, transparent: true, opacity: 0.35 }),
    )
    ballShadow.rotation.x = -Math.PI / 2
    ballShadow.position.y = 0.03
    tiltPivot.add(ballShadow)

    const start0 = logicToLocal(courses[0].start.x, courses[0].start.y)
    ballGroup.position.set(start0.lx, BALL_R3 + 0.02, start0.lz)
    ballShadow.position.set(start0.lx, 0.03, start0.lz)
    tiltPivot.add(ballGroup)

    // 場邊動物角色站位（站在每座球場左後方，不擋任何果嶺與球洞）
    const charAnchor = new THREE.Vector3(cx - BOARD_W / 2 - 1.05, 0, cz - BOARD_D / 2 + 0.9)
    const charFacing = Math.PI * 0.35 // 斜面向自己的球場與鏡頭

    boards.set(pl.id, {
      playerId: pl.id,
      root: bRoot,
      tiltPivot,
      worldCenter: new THREE.Vector3(cx, BOARD_Y, cz),
      charAnchor,
      charFacing,
      ballGroup,
      ballMesh,
      ballShadow,
      holes: holeVisuals,
      activeHole: 0,
      curTiltX: 0,
      curTiltZ: 0,
      sinkAnim: 0,
    })
  })

  return {
    root,
    boards,
    clouds,
    gridW,
    gridD,
    gridCenterZ,
    cols,
    rows,
  }
}

/** 建立立體扁平箭頭幾何（尖端朝 +X） */
function createArrowGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(0.28, 0)
  shape.lineTo(-0.08, 0.22)
  shape.lineTo(-0.02, 0.08)
  shape.lineTo(-0.26, 0.08)
  shape.lineTo(-0.26, -0.08)
  shape.lineTo(-0.02, -0.08)
  shape.lineTo(-0.08, -0.22)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false })
  geo.rotateX(-Math.PI / 2)
  return geo
}

/** 建立圍繞球場廣場的白色俱樂部木柵欄 */
function buildClubFence(root: THREE.Group, w: number, d: number, centerZ: number) {
  const fenceMat = toonMat(0xf8fafc, 0.55, 0.02)
  const postGeo = new THREE.BoxGeometry(0.22, 1.05, 0.22)
  const hw = w / 2
  const hd = d / 2
  const backZ = centerZ - hd
  const step = 3.2

  // 後方長柵欄
  const countX = Math.max(2, Math.round(w / step))
  for (let i = 0; i <= countX; i++) {
    const x = -hw + (i / countX) * w
    const post = new THREE.Mesh(postGeo, fenceMat)
    post.position.set(x, 0.52, backZ)
    post.castShadow = true
    root.add(post)
  }
  for (const ry of [0.35, 0.78]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.1), fenceMat)
    rail.position.set(0, ry, backZ)
    root.add(rail)
  }

  // 左右兩側柵欄
  const countZ = Math.max(2, Math.round(d / step))
  for (const side of [-1, 1]) {
    for (let j = 1; j <= countZ; j++) {
      const z = backZ + (j / countZ) * d
      const post = new THREE.Mesh(postGeo, fenceMat)
      post.position.set(side * hw, 0.52, z)
      post.castShadow = true
      root.add(post)
    }
    for (const ry of [0.35, 0.78]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, d), fenceMat)
      rail.position.set(side * hw, ry, centerZ)
      root.add(rail)
    }
  }
}
