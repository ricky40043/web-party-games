import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { HOLES, type MoleKind } from './logic'

export const BOARD_TOP_Y = 1.15
export const HOLE_SPACING_X = 2.95
export const HOLE_SPACING_Z = 2.65

const DECOR_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.58, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface HoleRig {
  index: number
  position: THREE.Vector3
  moleRoot: THREE.Group
  normalMesh: THREE.Group
  goldMesh: THREE.Group
  bombMesh: THREE.Group
  bombSpark: THREE.Mesh
  starsGroup: THREE.Group
  squashTimer: number
  lastMoleId: number | null
}

export interface ActiveMallet {
  group: THREE.Group
  pivot: THREE.Group
  ring: THREE.Mesh
  age: number
  duration: number
}

export interface WhackSceneRefs {
  root: THREE.Group
  holes: HoleRig[]
  chars: Map<string, three.PartyCharacter>
  charHomeFacing: Map<string, number>
  charAnimTimer: Map<string, number>
  malletsGroup: THREE.Group
  activeMallets: ActiveMallet[]
  podium: three.PodiumRig
  spawnMallet(holeIdx: number, hex: string, fromPos: THREE.Vector3): void
  triggerHoleSquash(holeIdx: number, isBomb: boolean): void
  updateAmbient(dt: number, t: number): void
  updateMallets(dt: number): void
}

/** 計算 1～8 位玩家圍繞機台左、後、右三側的站位（絕不遮擋前方九宮格） */
function computePlayerSpots(count: number): THREE.Vector3[] {
  switch (count) {
    case 1:
      return [new THREE.Vector3(0, 0, -5.8)]
    case 2:
      return [new THREE.Vector3(-6.7, 0, 0.2), new THREE.Vector3(6.7, 0, 0.2)]
    case 3:
      return [
        new THREE.Vector3(-6.7, 0, 0.5),
        new THREE.Vector3(0, 0, -5.8),
        new THREE.Vector3(6.7, 0, 0.5),
      ]
    case 4:
      return [
        new THREE.Vector3(-6.7, 0, 1.7),
        new THREE.Vector3(-6.7, 0, -1.7),
        new THREE.Vector3(6.7, 0, -1.7),
        new THREE.Vector3(6.7, 0, 1.7),
      ]
    case 5:
      return [
        new THREE.Vector3(-6.8, 0, 1.7),
        new THREE.Vector3(-6.8, 0, -1.7),
        new THREE.Vector3(0, 0, -5.8),
        new THREE.Vector3(6.8, 0, -1.7),
        new THREE.Vector3(6.8, 0, 1.7),
      ]
    case 6:
      return [
        new THREE.Vector3(-6.8, 0, 1.7),
        new THREE.Vector3(-6.8, 0, -1.7),
        new THREE.Vector3(-2.6, 0, -5.8),
        new THREE.Vector3(2.6, 0, -5.8),
        new THREE.Vector3(6.8, 0, -1.7),
        new THREE.Vector3(6.8, 0, 1.7),
      ]
    case 7:
      return [
        new THREE.Vector3(-6.9, 0, 1.8),
        new THREE.Vector3(-6.9, 0, -1.5),
        new THREE.Vector3(-3.6, 0, -5.6),
        new THREE.Vector3(0, 0, -6.0),
        new THREE.Vector3(3.6, 0, -5.6),
        new THREE.Vector3(6.9, 0, -1.5),
        new THREE.Vector3(6.9, 0, 1.8),
      ]
    default:
      return [
        new THREE.Vector3(-7.0, 0, 1.8),
        new THREE.Vector3(-7.0, 0, -1.5),
        new THREE.Vector3(-4.4, 0, -5.4),
        new THREE.Vector3(-1.5, 0, -6.0),
        new THREE.Vector3(1.5, 0, -6.0),
        new THREE.Vector3(4.4, 0, -5.4),
        new THREE.Vector3(7.0, 0, -1.5),
        new THREE.Vector3(7.0, 0, 1.8),
      ].slice(0, Math.max(1, count))
  }
}

/** 建立陽光草地九宮格打地鼠遊樂園 3D 場景 */
export function buildWhackMoleScene(players: RosterPlayer[], random: () => number): WhackSceneRefs {
  const root = new THREE.Group()
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  const flags: { mesh: THREE.Mesh; phase: number }[] = []
  const bulbs: { mat: THREE.MeshStandardMaterial; phase: number }[] = []

  // ── 1. 嘉年華陽光大草地 ──
  const outerGrass = new THREE.Mesh(new THREE.CylinderGeometry(48, 50, 0.8, 36), toonMat(0x4ade80, 0.88))
  outerGrass.position.y = -0.42
  outerGrass.receiveShadow = true
  root.add(outerGrass)

  const midGrass = new THREE.Mesh(new THREE.CylinderGeometry(18.5, 19.2, 0.14, 32), toonMat(0x65d46e, 0.85))
  midGrass.position.y = -0.05
  midGrass.receiveShadow = true
  root.add(midGrass)

  const innerPlaza = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 12.0, 0.16, 32), toonMat(0x86efac, 0.82))
  innerPlaza.position.y = -0.02
  innerPlaza.receiveShadow = true
  root.add(innerPlaza)

  // 草地野花點綴
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2 + random() * 0.2
    const r = 12.6 + random() * 9.5
    const fx = Math.cos(angle) * r
    const fz = Math.sin(angle) * r
    const flower = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.18 + random() * 0.08, 0),
      toonMat(DECOR_COLORS[i % DECOR_COLORS.length], 0.45),
    )
    flower.position.set(fx, 0.14, fz)
    root.add(flower)
  }

  // ── 2. 彩色木圍欄（繞著草地外圈，前方留開闊入口不擋鏡頭）──
  const fenceRadius = 15.2
  const fenceCount = 26
  for (let i = 0; i < fenceCount; i++) {
    const a = (i / fenceCount) * Math.PI * 2
    // 前方視野區留空（z > 10.5 且 |x| < 11）
    const fx = Math.sin(a) * fenceRadius
    const fz = Math.cos(a) * fenceRadius
    if (fz > 9.5 && Math.abs(fx) < 11) continue

    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 1.35, 0.24),
      toonMat(i % 2 === 0 ? 0xfef3c7 : DECOR_COLORS[i % DECOR_COLORS.length], 0.65),
    )
    post.position.set(fx, 0.67, fz)
    post.rotation.y = a
    post.castShadow = true
    post.receiveShadow = true
    root.add(post)

    // 橫木條連接
    const rail = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.18, 0.12), toonMat(0xfffbeb, 0.7))
    rail.position.set(fx, 0.82, fz)
    rail.rotation.y = a
    root.add(rail)
  }

  // ── 3. Low Poly 樹木、氣球柱與派對彩旗 ──
  const treeCoords: [number, number, number][] = [
    [-16.5, -10.5, 1.25],
    [-19.0, -2.0, 1.1],
    [-15.5, 6.5, 1.05],
    [16.5, -10.5, 1.2],
    [19.0, -2.0, 1.15],
    [15.5, 6.5, 1.0],
    [-9.5, -16.5, 1.35],
    [0.5, -18.5, 1.4],
    [10.2, -16.2, 1.3],
  ]
  for (const [tx, tz, sc] of treeCoords) {
    root.add(three.createTree(tx, tz, sc))
  }

  root.add(three.createBalloonPost(-10.8, -8.5, 0))
  root.add(three.createBalloonPost(10.8, -8.5, 3))
  root.add(three.createBalloonPost(-11.2, 4.2, 2))
  root.add(three.createBalloonPost(11.2, 4.2, 5))

  // 後方派對彩旗串
  const bannerPosts = [-10.8, 10.8]
  for (const px of bannerPosts) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 6), toonMat(0x92400e, 0.75))
    pole.position.set(px, 3.1, -9.2)
    pole.castShadow = true
    root.add(pole)
  }
  const flagCount = 15
  for (let i = 0; i < flagCount; i++) {
    const t = (i + 0.5) / flagCount
    const x = THREE.MathUtils.lerp(-10.5, 10.5, t)
    const sag = Math.sin(t * Math.PI) * 1.1
    const y = 5.8 - sag
    const tri = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 0.85, 3),
      toonMat(DECOR_COLORS[i % DECOR_COLORS.length], 0.45),
    )
    tri.position.set(x, y, -9.2)
    tri.rotation.x = Math.PI
    tri.castShadow = true
    root.add(tri)
    flags.push({ mesh: tri, phase: i * 0.55 })
  }

  // 漂浮低多邊形雲朵
  for (let i = 0; i < 6; i++) {
    const cl = new THREE.Group()
    const cMat = toonMat(0xffffff, 0.9)
    const p1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.8, 0), cMat)
    const p2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 0), cMat)
    p2.position.set(1.5, -0.2, 0.2)
    const p3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), cMat)
    p3.position.set(-1.4, -0.25, -0.1)
    cl.add(p1, p2, p3)
    cl.position.set(-28 + i * 11, 14 + (i % 3) * 2.4, -24 - (i % 2) * 8)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.45 + (i % 3) * 0.22 })
  }

  // ── 4. 中央巨型 3D 木框草地打地鼠機台 ──
  const boardGroup = new THREE.Group()
  root.add(boardGroup)

  const boardW = 10.4
  const boardD = 9.4

  // 底座木箱
  const woodDarkMat = toonMat(0x78350f, 0.72)
  const woodMidMat = toonMat(0xb45309, 0.65)
  const woodTrimMat = toonMat(0xf59e0b, 0.45, 0.12)

  const baseBox = new THREE.Mesh(new THREE.BoxGeometry(boardW, BOARD_TOP_Y, boardD), woodMidMat)
  baseBox.position.y = BOARD_TOP_Y / 2
  baseBox.castShadow = true
  baseBox.receiveShadow = true
  boardGroup.add(baseBox)

  // 四邊立體木框與轉角圓柱
  const railH = 0.36
  const railThick = 0.52
  const frontBackGeo = new THREE.BoxGeometry(boardW + 0.5, railH, railThick)
  const leftRightGeo = new THREE.BoxGeometry(railThick, railH, boardD + 0.5)
  for (const sz of [-1, 1]) {
    const r = new THREE.Mesh(frontBackGeo, woodDarkMat)
    r.position.set(0, BOARD_TOP_Y + railH / 2 - 0.05, sz * (boardD / 2))
    r.castShadow = true
    r.receiveShadow = true
    boardGroup.add(r)
  }
  for (const sx of [-1, 1]) {
    const r = new THREE.Mesh(leftRightGeo, woodDarkMat)
    r.position.set(sx * (boardW / 2), BOARD_TOP_Y + railH / 2 - 0.05, 0)
    r.castShadow = true
    r.receiveShadow = true
    boardGroup.add(r)
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, BOARD_TOP_Y + 0.48, 8), woodTrimMat)
      corner.position.set(sx * (boardW / 2 + 0.08), (BOARD_TOP_Y + 0.48) / 2, sz * (boardD / 2 + 0.08))
      corner.castShadow = true
      boardGroup.add(corner)
    }
  }

  // 台面棋盤格草皮（3×3 分區一目了然）
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const isEven = (row + col) % 2 === 0
      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(HOLE_SPACING_X - 0.06, 0.08, HOLE_SPACING_Z - 0.06),
        toonMat(isEven ? 0x4ade80 : 0x22c55e, 0.78),
      )
      tile.position.set((col - 1) * HOLE_SPACING_X, BOARD_TOP_Y + 0.01, (row - 1) * HOLE_SPACING_Z)
      tile.receiveShadow = true
      boardGroup.add(tile)
    }
  }

  // 機台前方嘉年華招牌
  const signMesh = createBoardSign()
  signMesh.position.set(0, 0.62, boardD / 2 + 0.28)
  boardGroup.add(signMesh)

  // 機台木框四周派對小燈泡
  const bulbPositions: [number, number][] = []
  for (let i = 0; i < 7; i++) {
    const x = THREE.MathUtils.lerp(-boardW / 2 + 0.6, boardW / 2 - 0.6, i / 6)
    bulbPositions.push([x, -boardD / 2])
    bulbPositions.push([x, boardD / 2])
  }
  bulbPositions.forEach(([bx, bz], idx) => {
    const col = DECOR_COLORS[idx % DECOR_COLORS.length]
    const bMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    })
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 6), bMat)
    bulb.position.set(bx, BOARD_TOP_Y + 0.36, bz)
    boardGroup.add(bulb)
    bulbs.push({ mat: bMat, phase: idx * 0.5 })
  })

  // ── 5. 3×3 九個立體泥土圈地洞 + 編號牌 + Low Poly 地鼠角色 ──
  const holes: HoleRig[] = []
  const dirtMat = toonMat(0x7c4a21, 0.9)
  const holeDarkMat = new THREE.MeshBasicMaterial({ color: 0x1e1107 })

  for (let k = 0; k < HOLES; k++) {
    const col = k % 3
    const row = Math.floor(k / 3)
    const hx = (col - 1) * HOLE_SPACING_X
    const hz = (row - 1) * HOLE_SPACING_Z
    const pos = new THREE.Vector3(hx, BOARD_TOP_Y, hz)

    const holeGroup = new THREE.Group()
    holeGroup.position.copy(pos)
    boardGroup.add(holeGroup)

    // 深黑地洞開口
    const pit = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.08, 16), holeDarkMat)
    pit.position.y = 0.04
    holeGroup.add(pit)

    // 立體泥土圈
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.2, 7, 16), dirtMat)
    rim.rotation.x = Math.PI / 2
    rim.position.y = 0.1
    rim.castShadow = true
    rim.receiveShadow = true
    holeGroup.add(rim)

    // 幾塊可愛小泥土塊點綴
    for (let c = 0; c < 4; c++) {
      const ca = c * (Math.PI / 2) + 0.4 + k * 0.3
      const clod = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), dirtMat)
      clod.position.set(Math.cos(ca) * 1.06, 0.1, Math.sin(ca) * 1.06)
      clod.scale.set(1.2, 0.65, 1.0)
      holeGroup.add(clod)
    }

    // 超大清晰 1～9 編號牌（位於洞口左前方，略微仰角朝向鏡頭）
    const numSign = createHoleNumberBadge(k + 1)
    numSign.position.set(-0.92, 0.34, 0.88)
    numSign.rotation.x = -0.42
    holeGroup.add(numSign)

    // 地鼠容器（上下冒出與壓扁變形）
    const moleRoot = new THREE.Group()
    moleRoot.position.y = -1.1
    moleRoot.visible = false
    holeGroup.add(moleRoot)

    const normalMesh = buildMoleModel('normal')
    const goldMesh = buildMoleModel('gold')
    const { group: bombMesh, spark: bombSpark } = buildBombModel()
    goldMesh.visible = false
    bombMesh.visible = false
    moleRoot.add(normalMesh, goldMesh, bombMesh)

    // 敲中時頭頂冒出的旋轉金星
    const starsGroup = buildHitStars()
    starsGroup.position.y = 1.65
    starsGroup.visible = false
    holeGroup.add(starsGroup)

    holes.push({
      index: k,
      position: pos,
      moleRoot,
      normalMesh,
      goldMesh,
      bombMesh,
      bombSpark,
      starsGroup,
      squashTimer: 0,
      lastMoleId: null,
    })
  }

  // ── 6. 1～8 隻 PartyCharacter 動物選手（圍繞左、後、右三側）──
  const chars = new Map<string, three.PartyCharacter>()
  const charHomeFacing = new Map<string, number>()
  const charAnimTimer = new Map<string, number>()
  const spots = computePlayerSpots(players.length)

  players.forEach((p, i) => {
    const spot = spots[i] ?? new THREE.Vector3(0, 0, -6)
    const ch = new three.PartyCharacter(p, i)
    ch.root.position.copy(spot)
    // 面向中央機台 (0, 0, 0)
    const homeFacing = Math.atan2(-spot.x, -spot.z)
    ch.setFacing(homeFacing)
    ch.setAnimation('idle', 1)
    root.add(ch.root)
    const mallet = createHandMallet(p.hex)
    ch.root.add(mallet)
    ch.hold(mallet, { turn: three.HOLD_UPRIGHT, both: true })
    chars.set(p.id, ch)
    charHomeFacing.set(p.id, homeFacing)
    charAnimTimer.set(p.id, 0)

    // 腳下玩家色圓形站墊
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 0.14, 16),
      toonMat(new THREE.Color(p.hex).getHex(), 0.45),
    )
    pad.position.set(spot.x, 0.07, spot.z)
    pad.receiveShadow = true
    root.add(pad)
  })

  // ── 7. 3D 卡通充氣大槌容器 ──
  const malletsGroup = new THREE.Group()
  root.add(malletsGroup)
  const activeMallets: ActiveMallet[] = []

  // ── 8. 共用 3D 頒獎台（置於偏遠處 z = 80）──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  function spawnMallet(holeIdx: number, hex: string, fromPos: THREE.Vector3) {
    const hole = holes[holeIdx]
    if (!hole) return
    const { group, pivot, ring } = createMalletMesh(hex)
    group.position.set(hole.position.x, BOARD_TOP_Y + 0.12, hole.position.z)
    // 讓大槌從玩家站位方向揮向洞口
    const dirAngle = Math.atan2(fromPos.x - hole.position.x, fromPos.z - hole.position.z)
    group.rotation.y = dirAngle
    malletsGroup.add(group)
    activeMallets.push({ group, pivot, ring, age: 0, duration: 0.28 })
  }

  function triggerHoleSquash(holeIdx: number, isBomb: boolean) {
    const hole = holes[holeIdx]
    if (!hole) return
    hole.squashTimer = isBomb ? 0.35 : 0.28
  }

  function updateAmbient(dt: number, t: number) {
    for (const cl of clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > 34) cl.mesh.position.x = -34
    }
    for (const f of flags) {
      f.mesh.rotation.z = Math.sin(t * 4.2 + f.phase) * 0.24
    }
    for (const b of bulbs) {
      b.mat.emissiveIntensity = 0.45 + 0.45 * Math.sin(t * 5.2 + b.phase)
    }
    // 炸彈引信火花跳動 + 敲中金星旋轉
    for (const h of holes) {
      const pulse = 0.8 + 0.45 * Math.sin(t * 28 + h.index * 2)
      h.bombSpark.scale.setScalar(pulse)
      h.bombSpark.rotation.y += dt * 10
      if (h.squashTimer > 0) {
        h.squashTimer = Math.max(0, h.squashTimer - dt)
        h.starsGroup.visible = h.squashTimer > 0.02
        h.starsGroup.rotation.y += dt * 9
        h.starsGroup.position.y = 1.55 + (0.28 - h.squashTimer) * 1.4
      } else {
        h.starsGroup.visible = false
      }
    }
  }

  function updateMallets(dt: number) {
    for (let i = activeMallets.length - 1; i >= 0; i--) {
      const m = activeMallets[i]
      m.age += dt
      if (m.age >= m.duration) {
        malletsGroup.remove(m.group)
        disposeGroup(m.group)
        activeMallets.splice(i, 1)
        continue
      }
      const p = m.age / m.duration
      // 0..0.32：從高舉 (-1.15 rad) 猛砸到水平 (0.12 rad)
      // 0.32..1：微幅反彈並縮小消失
      if (p < 0.32) {
        const k = p / 0.32
        const ease = k * k
        m.pivot.rotation.x = THREE.MathUtils.lerp(-1.15, 0.14, ease)
        m.ring.visible = false
      } else {
        const k = (p - 0.32) / 0.68
        m.pivot.rotation.x = THREE.MathUtils.lerp(0.14, -0.35, Math.min(1, k * 1.4))
        m.ring.visible = true
        const rs = 0.6 + k * 1.55
        m.ring.scale.set(rs, rs, 1)
        ;(m.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - k) * 0.85)
        if (k > 0.55) {
          const fade = Math.max(0.01, (1 - k) / 0.45)
          m.pivot.scale.setScalar(fade)
        }
      }
    }
  }

  return {
    root,
    holes,
    chars,
    charHomeFacing,
    charAnimTimer,
    malletsGroup,
    activeMallets,
    podium,
    spawnMallet,
    triggerHoleSquash,
    updateAmbient,
    updateMallets,
  }
}

/** 建立可愛 Low Poly 3D 地鼠（普通棕地鼠 / 戴皇冠黃金高分地鼠） */
function buildMoleModel(kind: Exclude<MoleKind, 'bomb'>): THREE.Group {
  const g = new THREE.Group()
  const isGold = kind === 'gold'
  const furMat = isGold
    ? new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xb45309,
        emissiveIntensity: 0.32,
        roughness: 0.28,
        metalness: 0.42,
        flatShading: true,
      })
    : toonMat(0x9a5b32, 0.68)
  const bellyMat = toonMat(isGold ? 0xfef9c3 : 0xfde68a, 0.62)
  const noseMat = toonMat(isGold ? 0xf97316 : 0xf472b6, 0.4)
  const eyeMat = toonMat(0x111827, 0.15)
  const shineMat = toonMat(0xffffff, 0.1)
  const toothMat = toonMat(0xffffff, 0.25)

  // 圓滾滾身體
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, 1.05, 10), furMat)
  body.position.y = 0.52
  body.castShadow = true
  g.add(body)

  // 圓頂頭
  const dome = new THREE.Mesh(new THREE.DodecahedronGeometry(0.56, 1), furMat)
  dome.position.y = 1.02
  dome.scale.set(1.0, 0.92, 1.0)
  dome.castShadow = true
  g.add(dome)

  // 淺色肚皮
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), bellyMat)
  belly.position.set(0, 0.48, 0.28)
  belly.scale.set(0.95, 1.05, 0.65)
  g.add(belly)

  // 兩顆圓圓小耳
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 6), furMat)
    ear.position.set(side * 0.42, 1.36, -0.02)
    g.add(ear)
  }

  // 眼睛 + 高光 + 腮紅
  const cheekMat = toonMat(0xfda4af, 0.55)
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), eyeMat)
    eye.position.set(side * 0.21, 1.1, 0.46)
    g.add(eye)

    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 4), shineMat)
    shine.position.set(side * 0.21 + 0.03, 1.14, 0.53)
    g.add(shine)

    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), cheekMat)
    cheek.position.set(side * 0.34, 0.95, 0.42)
    cheek.scale.set(1.1, 0.7, 0.4)
    g.add(cheek)
  }

  // 鼻頭 + 兩顆可愛門牙
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), bellyMat)
  snout.position.set(0, 0.95, 0.49)
  snout.scale.set(1.2, 0.85, 0.85)
  g.add(snout)

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.09, 7, 5), noseMat)
  nose.position.set(0, 1.01, 0.6)
  g.add(nose)

  for (const side of [-1, 1]) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.05), toothMat)
    tooth.position.set(side * 0.055, 0.84, 0.58)
    g.add(tooth)
  }

  // 小前爪
  for (const side of [-1, 1]) {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), furMat)
    paw.position.set(side * 0.44, 0.48, 0.38)
    paw.scale.set(0.9, 0.7, 1.15)
    g.add(paw)
  }

  // 黃金地鼠專屬閃亮皇冠
  if (isGold) {
    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.65,
      flatShading: true,
    })
    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.22, 8), crownMat)
    crownBase.position.y = 1.56
    g.add(crownBase)

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 4), crownMat)
      tip.position.set(Math.cos(a) * 0.25, 1.76, Math.sin(a) * 0.25)
      g.add(tip)
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), toonMat(0xef4444, 0.2, 0.3))
    gem.position.set(0, 1.58, 0.32)
    g.add(gem)
  }

  return g
}

/** 建立冒火花的黑色炸彈鼠 */
function buildBombModel(): { group: THREE.Group; spark: THREE.Mesh } {
  const g = new THREE.Group()
  const bombMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.32,
    metalness: 0.35,
    flatShading: true,
  })
  const dangerMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    flatShading: true,
  })

  // 黑色圓球本體
  const sphere = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 1), bombMat)
  sphere.position.y = 0.72
  sphere.castShadow = true
  g.add(sphere)

  // 紅色危險警示腰帶
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.075, 6, 14), dangerMat)
  band.rotation.x = Math.PI / 2
  band.position.y = 0.68
  g.add(band)

  // 壞笑紅眼 + 倒八字眉
  const eyeWhite = toonMat(0xffffff, 0.2)
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095, 7, 5), dangerMat)
    eye.position.set(side * 0.21, 0.85, 0.52)
    g.add(eye)
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.06), eyeWhite)
    brow.position.set(side * 0.22, 0.98, 0.52)
    brow.rotation.z = side * -0.35
    g.add(brow)
  }

  // 引信帽 + 彎曲引信
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.2, 8), toonMat(0x64748b, 0.35, 0.5))
  cap.position.y = 1.34
  g.add(cap)

  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.42, 6), toonMat(0xd6b383, 0.8))
  fuse.position.set(0.08, 1.56, 0)
  fuse.rotation.z = -0.35
  g.add(fuse)

  // 燃燒火花
  const spark = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.2, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf97316,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    }),
  )
  spark.position.set(0.18, 1.78, 0)
  g.add(spark)

  return { group: g, spark }
}

/** 敲中地鼠時頭頂冒出的金星群組 */
function buildHitStars(): THREE.Group {
  const g = new THREE.Group()
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  })
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), starMat)
    star.position.set(Math.cos(a) * 0.58, 0, Math.sin(a) * 0.58)
    g.add(star)
  }
  return g
}

/** 建立玩家專屬色 3D 卡通充氣大槌 */
/** 選手雙手握著的大槌：握把底在原點、槌頭在上，顏色和洞口上方那支相同 */
function createHandMallet(hex: string): THREE.Group {
  const g = new THREE.Group()
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.1, 8), toonMat(0xd97706, 0.65))
  handle.position.y = 0.4
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.56, 14), toonMat(new THREE.Color(hex).getHex(), 0.35, 0.1))
  head.rotation.x = Math.PI / 2
  head.position.y = 0.98
  g.add(handle, head)
  for (const z of [-0.27, 0.27]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.07, 14), toonMat(0xfef08a, 0.35, 0.12))
    cap.rotation.x = Math.PI / 2
    cap.position.set(0, 0.98, z)
    g.add(cap)
  }
  g.traverse((o) => { o.castShadow = true })
  return g
}

function createMalletMesh(hex: string): { group: THREE.Group; pivot: THREE.Group; ring: THREE.Mesh } {
  const group = new THREE.Group()
  const pivot = new THREE.Group()
  // 樞軸設在洞口後方偏玩家側，讓大槌由上往下砸進洞口中心
  pivot.position.set(0, 0.85, 1.45)
  group.add(pivot)

  const colorHex = new THREE.Color(hex).getHex()
  const headMat = toonMat(colorHex, 0.35, 0.1)
  const capMat = toonMat(0xfef08a, 0.35, 0.12)
  const handleMat = toonMat(0xd97706, 0.65)

  // 木柄（往 -Z 延伸到洞口上方）
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.55, 8), handleMat)
  handle.rotation.x = Math.PI / 2
  handle.position.set(0, 0, -0.75)
  handle.castShadow = true
  pivot.add(handle)

  // 充氣大槌頭（位於洞口正上方）
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.12, 12), headMat)
  head.position.set(0, 0, -1.45)
  head.castShadow = true
  pivot.add(head)

  // 上下兩側黃色軟墊環
  for (const sy of [-0.54, 0.54]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 12), capMat)
    cap.position.set(0, sy, -1.45)
    pivot.add(cap)
  }

  // 砸下瞬間的衝擊波光環
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.92, 18),
    new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.08
  ring.visible = false
  group.add(ring)

  return { group, pivot, ring }
}

/** 建立超大清晰 1～9 編號牌 */
function createHoleNumberBadge(num: number): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 160
  c.height = 160
  const g = c.getContext('2d')
  if (g) {
    g.clearRect(0, 0, 160, 160)
    // 圓角白底木框牌
    g.fillStyle = '#fffbeb'
    g.strokeStyle = '#78350f'
    g.lineWidth = 14
    g.beginPath()
    g.roundRect(14, 14, 132, 132, 32)
    g.fill()
    g.stroke()

    g.fillStyle = '#1e293b'
    g.font = '900 94px system-ui, "Noto Sans TC", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(String(num), 80, 86)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.84),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
  )
  return mesh
}

/** 建立機台前方可愛木牌招牌 */
function createBoardSign(): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = '#fef3c7'
    g.strokeStyle = '#92400e'
    g.lineWidth = 14
    g.beginPath()
    g.roundRect(10, 10, 492, 108, 28)
    g.fill()
    g.stroke()

    g.fillStyle = '#78350f'
    g.font = '900 54px "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('🐹 打地鼠派對 🔨', 256, 66)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshBasicMaterial({ map: tex }))
}

function disposeGroup(group: THREE.Object3D) {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const mat = mesh.material
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
    else if (mat) mat.dispose()
  })
}
