import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { pinOn, type Pins } from '@/animations/core/limb-pin'

export const COURSE_LEN = 64
export const LANE_WIDTH = 2.8

export interface BoatRig {
  root: THREE.Group
  hullGroup: THREE.Group
  seatAnchor: THREE.Group
  leftOarPivot: THREE.Group
  rightOarPivot: THREE.Group
  goldAuraMat: THREE.MeshStandardMaterial
  goldAuraMesh: THREE.Mesh
  wakeLeft: THREE.Mesh
  wakeRight: THREE.Mesh
  wakeMat: THREE.MeshBasicMaterial
  laneZ: number
  phase: number
}

interface BuoyRef {
  mesh: THREE.Mesh
  baseY: number
  phase: number
}

interface WaveRibbonRef {
  mesh: THREE.Mesh
  baseX: number
  speed: number
  phase: number
}

interface SpectatorRef {
  mesh: THREE.Mesh
  baseY: number
  phase: number
}

interface FlagRef {
  mesh: THREE.Mesh
  phase: number
}

interface CloudRef {
  mesh: THREE.Group
  speed: number
}

interface SplashDrop {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  baseScale: number
}

export interface RowingSceneRefs {
  root: THREE.Group
  laneZ: number[]
  waterWidth: number
  boats: Map<string, BoatRig>
  podium: three.PodiumRig
  ribbonLeft: THREE.Mesh
  ribbonRight: THREE.Mesh
  ribbonBroken: boolean
  spawnSplash(x: number, y: number, z: number, count: number, spread?: number, upward?: number): void
  updateAmbient(dt: number, t: number, excited: boolean): void
  dispose(): void
}

const DECOR_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function createDistanceSign(label: string): THREE.Group {
  const g = new THREE.Group()
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.0, 6), toonMat(0xf8fafc, 0.45))
  post.position.y = 1.0
  post.castShadow = true
  g.add(post)

  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#0f172a'
    ctx.strokeStyle = '#38bdf8'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.roundRect(8, 8, 240, 112, 24)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.font = '900 58px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 128, 66)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.85, 0.12),
    [
      toonMat(0x0f172a),
      toonMat(0x0f172a),
      toonMat(0x0f172a),
      toonMat(0x0f172a),
      new THREE.MeshBasicMaterial({ map: tex }),
      new THREE.MeshBasicMaterial({ map: tex }),
    ],
  )
  board.position.y = 2.05
  board.castShadow = true
  g.add(board)
  return g
}

function createFinishBanner(width: number): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#ef4444'
    ctx.fillRect(0, 0, 512, 128)
    // 棋盤格左右邊
    ctx.fillStyle = '#ffffff'
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 3; col++) {
        if ((r + col) % 2 === 0) {
          ctx.fillRect(col * 32, r * 32, 32, 32)
          ctx.fillRect(512 - (col + 1) * 32, r * 32, 32, 32)
        }
      }
    }
    ctx.fillStyle = '#ffffff'
    ctx.font = '900 66px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('FINISH 🏁', 256, 68)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 1.45, width),
    [
      new THREE.MeshBasicMaterial({ map: tex }),
      new THREE.MeshBasicMaterial({ map: tex }),
      toonMat(0xdc2626),
      toonMat(0xdc2626),
      toonMat(0xdc2626),
      toonMat(0xdc2626),
    ],
  )
  banner.castShadow = true
  return banner
}

function createCloud(random: () => number): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0xffffff, 0.9)
  const puffs = [
    { x: 0, y: 0, z: 0, r: 1.5 },
    { x: 1.3, y: -0.25, z: 0.25, r: 1.15 },
    { x: -1.35, y: -0.2, z: -0.15, r: 1.2 },
    { x: 0.35, y: 0.55, z: -0.2, r: 1.0 },
  ]
  for (const p of puffs) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(p.r, 1), mat)
    m.position.set(p.x, p.y, p.z)
    m.scale.set(1.15, 0.72, 0.95)
    g.add(m)
  }
  const s = 0.85 + random() * 0.75
  g.scale.setScalar(s)
  return g
}

function createBoat(player: RosterPlayer, laneZ: number, idx: number): BoatRig {
  const root = new THREE.Group()
  root.position.set(0, 0, laneZ)

  const hullGroup = new THREE.Group()
  root.add(hullGroup)

  const boatColor = new THREE.Color(player.hex).getHex()
  const hullMat = toonMat(boatColor, 0.38, 0.1)
  const trimMat = toonMat(0xffffff, 0.35, 0.08)
  const woodMat = toonMat(0xb45309, 0.75)
  const darkWoodMat = toonMat(0x78350f, 0.8)
  const goldMat = toonMat(0xfacc15, 0.3, 0.35)

  // 中段船身
  const midHull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.44, 1.05), hullMat)
  midHull.position.set(0, 0.2, 0)
  midHull.castShadow = true
  midHull.receiveShadow = true
  hullGroup.add(midHull)

  // 船頭尖椎（朝向 +X）
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.35, 4), hullMat)
  bow.rotation.z = -Math.PI / 2
  bow.rotation.x = Math.PI / 4
  bow.scale.set(0.46, 1, 0.78)
  bow.position.set(1.72, 0.22, 0)
  bow.castShadow = true
  hullGroup.add(bow)

  // 船尾微尖（朝向 -X）
  const stern = new THREE.Mesh(new THREE.ConeGeometry(0.64, 0.95, 4), hullMat)
  stern.rotation.z = Math.PI / 2
  stern.rotation.x = Math.PI / 4
  stern.scale.set(0.46, 1, 0.76)
  stern.position.set(-1.52, 0.22, 0)
  stern.castShadow = true
  hullGroup.add(stern)

  // 船頭金色飾尖
  const bowTip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), goldMat)
  bowTip.position.set(2.38, 0.25, 0)
  hullGroup.add(bowTip)

  // 白色船緣飾條（左右）
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.1, 0.1), trimMat)
    rail.position.set(0, 0.44, side * 0.54)
    rail.castShadow = true
    hullGroup.add(rail)
  }

  // 內部船艙底板與木椅
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.82), darkWoodMat)
  cockpit.position.set(0, 0.36, 0)
  hullGroup.add(cockpit)

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.86), woodMat)
  seat.position.set(-0.08, 0.44, 0)
  hullGroup.add(seat)

  // 角色座位錨點（讓 PartyCharacter 坐在船艙裡）
  const seatAnchor = new THREE.Group()
  seatAnchor.position.set(-0.08, 0.1, 0)
  hullGroup.add(seatAnchor)

  // 左右 3D 木槳（含槳架支點）
  const buildOar = (side: -1 | 1) => {
    const pivot = new THREE.Group()
    pivot.position.set(OAR_X, 0.56, side * 0.56)

    // 槳架鎖扣
    const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 6), goldMat)
    pivot.add(lock)

    // 木桿（向船外側延伸並微向下入水）
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.05, 6), woodMat)
    shaft.rotation.x = Math.PI / 2
    shaft.position.set(0, 0, side * 0.78)
    shaft.castShadow = true
    pivot.add(shaft)

    // 槳葉（玩家專屬色 + 白色條紋）
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.72), hullMat)
    blade.position.set(0, 0, side * 1.85)
    blade.rotation.z = 0.25
    blade.castShadow = true
    pivot.add(blade)

    const bladeStripe = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, 0.16), trimMat)
    bladeStripe.position.set(0, 0, side * 1.72)
    bladeStripe.rotation.z = 0.25
    pivot.add(bladeStripe)

    // 預設微向下傾斜入水
    pivot.rotation.x = side * -0.34
    hullGroup.add(pivot)
    return pivot
  }

  const leftOarPivot = buildOar(-1)
  const rightOarPivot = buildOar(1)

  // 船周金光加速環（節奏連擊時亮起）
  const goldAuraMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.4,
    transparent: true,
    opacity: 0,
    roughness: 0.2,
  })
  const goldAuraMesh = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.1, 8, 28), goldAuraMat)
  goldAuraMesh.rotation.x = Math.PI / 2
  goldAuraMesh.scale.set(1.45, 0.65, 1)
  goldAuraMesh.position.set(0.15, 0.14, 0)
  hullGroup.add(goldAuraMesh)

  // 船尾 V 型浪花尾跡
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const wakeGeo = new THREE.PlaneGeometry(2.6, 0.34)
  const wakeLeft = new THREE.Mesh(wakeGeo, wakeMat)
  wakeLeft.rotation.x = -Math.PI / 2
  wakeLeft.rotation.z = 0.24
  wakeLeft.position.set(-2.5, 0.05, -0.58)
  root.add(wakeLeft)

  const wakeRight = new THREE.Mesh(wakeGeo, wakeMat)
  wakeRight.rotation.x = -Math.PI / 2
  wakeRight.rotation.z = -0.24
  wakeRight.position.set(-2.5, 0.05, 0.58)
  root.add(wakeRight)

  return {
    root,
    hullGroup,
    seatAnchor,
    leftOarPivot,
    rightOarPivot,
    goldAuraMat,
    goldAuraMesh,
    wakeLeft,
    wakeRight,
    wakeMat,
    laneZ,
    phase: idx * 1.17,
  }
}

/** Oars sit a forearm in front of the rower, so both hands reach the handles. */
const OAR_X = 0.3
/** Both hands on the inner ends of the oars, wherever the stroke has them. */
export function holdOars(rower: { pin(pins: Pins | null): void }, rig: Pick<BoatRig, 'seatAnchor' | 'leftOarPivot' | 'rightOarPivot'>) {
  const hand = (pivot: THREE.Group, side: number) => pinOn(pivot, { x: 0, y: 0.03, z: -side * 0.16 }, { fingers: { x: 1, y: -0.2, z: 0 }, palm: { x: 0, y: -1, z: 0 } })
  rower.pin({ hips: pinOn(rig.seatAnchor, { x: 0, y: 0.48, z: 0 }).at, leftHand: hand(rig.leftOarPivot, -1), rightHand: hand(rig.rightOarPivot, 1) })
}

export function buildRowingScene(players: RosterPlayer[], random: () => number): RowingSceneRefs {
  const root = new THREE.Group()
  const count = Math.max(1, players.length)
  const waterWidth = Math.max(8.8, count * LANE_WIDTH + 2.4)
  const halfWater = waterWidth / 2

  // 每條水道的 Z 座標（對稱置中）
  const laneZ: number[] = []
  for (let i = 0; i < count; i++) {
    laneZ.push((i - (count - 1) / 2) * LANE_WIDTH)
  }

  // ── 1. 湛藍湖面與水底層 ──
  const lakeLen = COURSE_LEN + 110
  const lakeGeo = new THREE.PlaneGeometry(lakeLen, waterWidth + 14)
  const lakeMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.22,
    metalness: 0.12,
    flatShading: true,
  })
  const lake = new THREE.Mesh(lakeGeo, lakeMat)
  lake.rotation.x = -Math.PI / 2
  lake.position.set(COURSE_LEN / 2 + 8, 0, 0)
  lake.receiveShadow = true
  root.add(lake)

  // 水道深淺交替光帶（讓每條水道更清楚好讀）
  for (let i = 0; i < count; i++) {
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(COURSE_LEN + 16, LANE_WIDTH - 0.18),
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x38bdf8 : 0x0284c7,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      }),
    )
    strip.rotation.x = -Math.PI / 2
    strip.position.set(COURSE_LEN / 2, 0.015, laneZ[i])
    root.add(strip)
  }

  // 動態白色波紋光條（漂浮於水面）
  const waveRibbons: WaveRibbonRef[] = []
  const waveMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  })
  const waveGeo = new THREE.PlaneGeometry(2.4, 0.12)
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(waveGeo, waveMat)
    m.rotation.x = -Math.PI / 2
    const x = -12 + random() * (COURSE_LEN + 26)
    const z = (random() - 0.5) * (waterWidth - 1.2)
    m.position.set(x, 0.03, z)
    root.add(m)
    waveRibbons.push({ mesh: m, baseX: x, speed: 0.8 + random() * 0.9, phase: random() * Math.PI * 2 })
  }

  // ── 2. 浮標繩索分隔水道 ──
  const buoys: BuoyRef[] = []
  const ropeMat = toonMat(0xf8fafc, 0.7)
  const buoyRedMat = toonMat(0xef4444, 0.4)
  const buoyYellowMat = toonMat(0xfacc15, 0.4)
  const buoyWhiteMat = toonMat(0xffffff, 0.4)
  const buoyGeo = new THREE.DodecahedronGeometry(0.19, 0)

  for (let i = 0; i <= count; i++) {
    const z = -((count * LANE_WIDTH) / 2) + i * LANE_WIDTH
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, COURSE_LEN + 8, 5), ropeMat)
    rope.rotation.z = Math.PI / 2
    rope.position.set(COURSE_LEN / 2 + 1, 0.06, z)
    root.add(rope)

    const isOuter = i === 0 || i === count
    for (let x = -2; x <= COURSE_LEN + 4; x += 4) {
      const mat = isOuter
        ? (Math.floor(x / 4) % 2 === 0 ? buoyRedMat : buoyWhiteMat)
        : (Math.floor(x / 4) % 2 === 0 ? buoyYellowMat : buoyWhiteMat)
      const b = new THREE.Mesh(buoyGeo, mat)
      b.position.set(x, 0.1, z)
      b.castShadow = true
      root.add(b)
      buoys.push({ mesh: b, baseY: 0.1, phase: x * 0.45 + i * 0.9 })
    }
  }

  // ── 3. 起點浮台與距離標示 ──
  const dockMat = toonMat(0xb45309, 0.8)
  const dockPlank = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, waterWidth + 3.6), dockMat)
  dockPlank.position.set(-2.6, 0.24, 0)
  dockPlank.castShadow = true
  dockPlank.receiveShadow = true
  root.add(dockPlank)

  // 起點線（白色浮標線）
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, count * LANE_WIDTH),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
  )
  startLine.rotation.x = -Math.PI / 2
  startLine.position.set(0, 0.035, 0)
  root.add(startLine)

  // 50m / 100m / 150m 距離標牌（置於遠岸與近岸水邊）
  for (const m of [50, 100, 150]) {
    const x = (m / 200) * COURSE_LEN
    const signFar = createDistanceSign(`${m}m`)
    signFar.position.set(x, 0, -halfWater - 0.8)
    root.add(signFar)

    // 水面淡淡距離線
    const markLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, count * LANE_WIDTH),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }),
    )
    markLine.rotation.x = -Math.PI / 2
    markLine.position.set(x, 0.028, 0)
    root.add(markLine)
  }

  // ── 4. 終點拱門與衝線彩帶 ──
  const archSpan = count * LANE_WIDTH + 2.4
  const archH = 5.4
  const pillarMat = toonMat(0xef4444, 0.4)
  const pillarStripeMat = toonMat(0xffffff, 0.4)
  for (const side of [-1, 1]) {
    const z = side * (archSpan / 2)
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, archH, 8), pillarMat)
    pillar.position.set(COURSE_LEN, archH / 2, z)
    pillar.castShadow = true
    root.add(pillar)

    for (let k = 0; k < 3; k++) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.45, 8), pillarStripeMat)
      ring.position.set(COURSE_LEN, 1.1 + k * 1.4, z)
      root.add(ring)
    }

    // 終點兩側氣球柱
    root.add(three.createBalloonPost(COURSE_LEN + 1.4, z + side * 1.8, side > 0 ? 0 : 3))
  }

  const finishBanner = createFinishBanner(archSpan + 0.8)
  finishBanner.position.set(COURSE_LEN, archH + 0.35, 0)
  root.add(finishBanner)

  // 水面終點棋盤格線
  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, count * LANE_WIDTH),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 }),
  )
  finishLine.rotation.x = -Math.PI / 2
  finishLine.position.set(COURSE_LEN, 0.04, 0)
  root.add(finishLine)

  // 可斷裂衝線彩帶（左右兩半）
  const ribbonHalf = archSpan / 2
  const ribbonMat = toonMat(0xf43f5e, 0.35)
  const ribbonLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, ribbonHalf), ribbonMat)
  ribbonLeft.position.set(COURSE_LEN, 1.45, -ribbonHalf / 2)
  ribbonLeft.castShadow = true
  root.add(ribbonLeft)

  const ribbonRight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, ribbonHalf), ribbonMat)
  ribbonRight.position.set(COURSE_LEN, 1.45, ribbonHalf / 2)
  ribbonRight.castShadow = true
  root.add(ribbonRight)

  // ── 5. 兩岸青翠草地、Low Poly 山丘、樹木、觀眾席與旗幟 ──
  const grassMat = toonMat(0x4ade80, 0.82)
  const bankDarkMat = toonMat(0x22c55e, 0.85)
  const bankDepth = 38

  for (const side of [-1, 1]) {
    const bankZ = side * (halfWater + bankDepth / 2 + 1.2)
    const bank = new THREE.Mesh(new THREE.BoxGeometry(lakeLen, 1.6, bankDepth), grassMat)
    bank.position.set(COURSE_LEN / 2 + 8, 0.25, bankZ)
    bank.receiveShadow = true
    root.add(bank)

    // 湖岸斜邊草堤
    const edge = new THREE.Mesh(new THREE.BoxGeometry(lakeLen, 0.75, 2.6), bankDarkMat)
    edge.position.set(COURSE_LEN / 2 + 8, 0.28, side * (halfWater + 1.4))
    edge.receiveShadow = true
    root.add(edge)
  }

  // 遠岸青翠 Low Poly 山丘群（-Z 側，視覺主背景！）
  const hillColors = [0x22c55e, 0x16a34a, 0x15803d, 0x4ade80]
  for (let i = 0; i < 16; i++) {
    const r = 6.5 + random() * 9.5
    const h = 5.5 + random() * 9.5
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(r, h, 6),
      toonMat(hillColors[i % hillColors.length], 0.88),
    )
    const x = -22 + i * 7.6 + (random() - 0.5) * 3
    const z = -halfWater - 14 - random() * 16
    hill.position.set(x, h / 2 - 0.2, z)
    hill.rotation.y = random() * Math.PI
    root.add(hill)
  }

  // 遠岸木造觀眾席（2 座）+ 歡呼 Low Poly 觀眾
  const spectators: SpectatorRef[] = []
  const standWoodMat = toonMat(0xd97706, 0.75)
  const standTrimMat = toonMat(0xfef3c7, 0.6)
  const specGeo = new THREE.BoxGeometry(0.55, 0.82, 0.55)

  for (const standX of [COURSE_LEN * 0.32, COURSE_LEN * 0.78]) {
    const standZ = -halfWater - 5.6
    for (let row = 0; row < 3; row++) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.55, 1.4), row % 2 === 0 ? standWoodMat : standTrimMat)
      bench.position.set(standX, 1.15 + row * 0.72, standZ - row * 1.25)
      bench.castShadow = true
      bench.receiveShadow = true
      root.add(bench)

      for (let k = 0; k < 11; k++) {
        if (random() < 0.2) continue
        const col = DECOR_COLORS[Math.floor(random() * DECOR_COLORS.length)]
        const sp = new THREE.Mesh(specGeo, toonMat(col, 0.55))
        const sx = standX - 5.6 + k * 1.12 + (random() - 0.5) * 0.2
        const sy = 1.85 + row * 0.72
        sp.position.set(sx, sy, standZ - row * 1.25)
        sp.castShadow = true
        root.add(sp)
        spectators.push({ mesh: sp, baseY: sy, phase: random() * Math.PI * 2 })
      }
    }
  }

  // 兩岸 Low Poly 樹木（使用共用 createTree）
  for (let x = -14; x <= COURSE_LEN + 22; x += 6.2) {
    // 遠岸避開觀眾席正前方
    const nearStand1 = Math.abs(x - COURSE_LEN * 0.32) < 8
    const nearStand2 = Math.abs(x - COURSE_LEN * 0.78) < 8
    const farZ = -halfWater - (nearStand1 || nearStand2 ? 10.8 : 4.2 + random() * 6.5)
    const treeFar = three.createTree(x + (random() - 0.5) * 2.2, farZ, 0.95 + random() * 0.55)
    treeFar.position.y = 0.95
    root.add(treeFar)

    // 近岸稀疏點綴（不擋相機視線，放稍遠）
    if (random() > 0.45) {
      const treeNear = three.createTree(x + (random() - 0.5) * 2, halfWater + 8.5 + random() * 7, 0.85 + random() * 0.4)
      treeNear.position.y = 0.95
      root.add(treeNear)
    }
  }

  // 岸邊飄揚旗幟
  const flags: FlagRef[] = []
  const poleMat = toonMat(0xf8fafc, 0.4)
  for (let x = -2; x <= COURSE_LEN + 6; x += 8) {
    const z = -halfWater - 2.3
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 6), poleMat)
    pole.position.set(x, 2.5, z)
    root.add(pole)

    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.62, 0.06),
      toonMat(DECOR_COLORS[Math.abs(Math.floor(x / 8)) % DECOR_COLORS.length], 0.45),
    )
    flag.position.set(x + 0.58, 3.85, z)
    root.add(flag)
    flags.push({ mesh: flag, phase: x * 0.35 })
  }

  // ── 6. 晴空蓬鬆白雲 ──
  const clouds: CloudRef[] = []
  for (let i = 0; i < 12; i++) {
    const cl = createCloud(random)
    cl.position.set(-28 + i * 11 + random() * 5, 16 + random() * 8, -halfWater - 10 - random() * 24)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.55 + random() * 0.7 })
  }

  // ── 7. 1～8 艘玩家專屬 Low Poly 雙槳輕艇 ──
  const boats = new Map<string, BoatRig>()
  players.forEach((p, i) => {
    const rig = createBoat(p, laneZ[i], i)
    root.add(rig.root)
    boats.set(p.id, rig)
  })

  // ── 8. 共用 3D 頒獎台（置於湖畔草坪舞台）──
  const podium = new three.PodiumRig(new THREE.Vector3(COURSE_LEN + 24, 1.05, 52))
  root.add(podium.group)

  // ── 9. 專屬 3D 白色水花粒子池 ──
  const splashGroup = new THREE.Group()
  root.add(splashGroup)
  const splashPool: SplashDrop[] = []
  const splashGeo = new THREE.DodecahedronGeometry(0.16, 0)

  const spawnSplash = (x: number, y: number, z: number, n: number, spread = 1.6, upward = 2.6) => {
    for (let i = 0; i < n; i++) {
      const isFoam = random() > 0.35
      const mat = new THREE.MeshStandardMaterial({
        color: isFoam ? 0xffffff : 0xbae6fd,
        roughness: 0.3,
        transparent: true,
        opacity: 0.9,
        flatShading: true,
      })
      const mesh = new THREE.Mesh(splashGeo, mat)
      mesh.position.set(
        x + (random() - 0.5) * 0.45,
        y + random() * 0.15,
        z + (random() - 0.5) * 0.45,
      )
      splashGroup.add(mesh)
      splashPool.push({
        mesh,
        vx: -1.4 - random() * spread * 1.4 + (random() - 0.5) * spread,
        vy: upward * (0.55 + random() * 0.75),
        vz: (random() - 0.5) * spread * 1.6,
        life: 0,
        maxLife: 0.36 + random() * 0.26,
        baseScale: 0.6 + random() * 0.75,
      })
    }
  }

  const updateAmbient = (dt: number, t: number, excited: boolean) => {
    // 浮標隨波浪微浮
    for (const b of buoys) {
      b.mesh.position.y = b.baseY + Math.sin(t * 3.1 + b.phase) * 0.055
    }
    // 水面白色波紋流動
    for (const w of waveRibbons) {
      w.mesh.position.x -= w.speed * dt
      if (w.mesh.position.x < -16) w.mesh.position.x = COURSE_LEN + 18
      w.mesh.scale.x = 0.8 + 0.35 * Math.sin(t * 2.6 + w.phase)
    }
    // 觀眾歡呼跳躍
    const bounceAmp = excited ? 0.34 : 0.12
    const bounceFreq = excited ? 9.2 : 4.0
    for (const sp of spectators) {
      sp.mesh.position.y = sp.baseY + Math.abs(Math.sin(t * bounceFreq + sp.phase)) * bounceAmp
    }
    // 旗幟飄揚
    for (const f of flags) {
      f.mesh.rotation.y = Math.sin(t * 4.8 + f.phase) * 0.28
    }
    // 白雲飄動
    for (const cl of clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > COURSE_LEN + 55) cl.mesh.position.x = -40
    }
    // 更新水花粒子
    for (let i = splashPool.length - 1; i >= 0; i--) {
      const p = splashPool[i]
      p.life += dt
      if (p.life >= p.maxLife) {
        splashGroup.remove(p.mesh)
        ;(p.mesh.material as THREE.Material).dispose()
        splashPool.splice(i, 1)
        continue
      }
      p.vy -= 9.8 * dt
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y = Math.max(0.03, p.mesh.position.y + p.vy * dt)
      p.mesh.position.z += p.vz * dt
      const frac = p.life / p.maxLife
      const s = p.baseScale * (1 - frac * 0.65)
      p.mesh.scale.setScalar(Math.max(0.01, s))
      ;(p.mesh.material as THREE.MeshStandardMaterial).opacity = Math.max(0, 0.9 * (1 - frac))
    }
  }

  const dispose = () => {
    for (const p of splashPool) {
      splashGroup.remove(p.mesh)
      ;(p.mesh.material as THREE.Material).dispose()
    }
    splashPool.length = 0
    splashGeo.dispose()
  }

  return {
    root,
    laneZ,
    waterWidth,
    boats,
    podium,
    ribbonLeft,
    ribbonRight,
    ribbonBroken: false,
    spawnSplash,
    updateAmbient,
    dispose,
  }
}
