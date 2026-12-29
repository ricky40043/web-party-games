import * as THREE from 'three'
import type { RosterPlayer } from '@/sdk'
import type { Rock } from './logic'

/** 邏輯距離單位 → 3D 世界前進公尺數（沿 -Z 方向推進） */
export const WORLD_SCALE = 0.22

const CHUNK_LEN = 32
const CHUNK_COUNT = 8
const TOTAL_SPAN = CHUNK_LEN * CHUNK_COUNT // 256m 循環景觀帶
const ROCK_POOL_SIZE = 8

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.65, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

export interface RockSlot {
  group: THREE.Group
  rockMesh: THREE.Mesh
  snowCap: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  ringMesh: THREE.Mesh
}

export interface SnowballRig {
  root: THREE.Group
  rollPivot: THREE.Group
  crownGroup: THREE.Group
  rockSlots: RockSlot[]
  visualX: number // logic x（平滑）
  visualR: number // 3D 半徑（平滑）
  rollAngle: number
  wobbleTimer: number
  crushPopTimer: number
}

export interface SnowSlopeRefs {
  root: THREE.Group
  laneX: number[]
  laneSpacing: number
  trackWidth: number
  maxBallR: number
  ballRigs: Map<string, SnowballRig>
  worldRadius: (cm: number) => number
  updateEnvironment: (dt: number, t: number, focusZ: number) => void
  updateRockSlots: (
    playerId: string,
    rocks: Rock[],
    nextRock: number,
    playerR: number,
    rockSizeFn: (k: number) => number,
  ) => void
}

/**
 * 建立 3D 陽光冬日滑雪場雪坡場景（1～8 人動態橫排適配 + 無限循環雪道裝飾）。
 */
export function buildSnowSlope(
  players: RosterPlayer[],
  random: () => number,
): SnowSlopeRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const laneSpacing = n <= 4 ? 4.2 : n <= 6 ? 3.45 : 3.0
  const trackWidth = n * laneSpacing
  const maxBallR = laneSpacing * 0.43

  const laneX: number[] = []
  for (let i = 0; i < n; i++) {
    laneX.push((i - (n - 1) / 2) * laneSpacing)
  }

  const worldRadius = (cm: number) => {
    const raw = 0.56 + Math.max(0, cm - 10) * 0.044
    return Math.max(0.32, Math.min(maxBallR, raw))
  }

  // ── 1. 寬闊主雪坡地面（跟隨鏡頭焦點移動，永無邊界斷層） ──
  const groundGroup = new THREE.Group()
  const baseSnow = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 340),
    toonMat(0xf1f7ff, 0.88),
  )
  baseSnow.rotation.x = -Math.PI / 2
  baseSnow.position.y = -0.04
  baseSnow.receiveShadow = true
  groundGroup.add(baseSnow)

  // 雪道主滑行區（深淺交替的冰藍雪道，讓白雪球與淺色角色看得清楚）
  for (let i = 0; i < n; i++) {
    const laneStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(laneSpacing - 0.14, 340),
      toonMat(i % 2 === 0 ? 0xc6dcf4 : 0xaecbeb, 0.82),
    )
    laneStrip.rotation.x = -Math.PI / 2
    laneStrip.position.set(laneX[i], 0.005, 0)
    laneStrip.receiveShadow = true
    groundGroup.add(laneStrip)
  }

  // 雪道分隔線
  const lineMat = toonMat(0x93c5fd, 0.7)
  for (let i = 0; i <= n; i++) {
    const x = -trackWidth / 2 + i * laneSpacing
    const div = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 340), lineMat)
    div.rotation.x = -Math.PI / 2
    div.position.set(x, 0.015, 0)
    groundGroup.add(div)
  }
  root.add(groundGroup)

  // ── 2. 起跑線拱門與專屬色起跑板 ──
  const startGroup = new THREE.Group()
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(trackWidth + 0.8, 0.42),
    toonMat(0x38bdf8, 0.5),
  )
  startLine.rotation.x = -Math.PI / 2
  startLine.position.set(0, 0.025, 0)
  startGroup.add(startLine)

  players.forEach((p, i) => {
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(laneSpacing * 0.76, 0.08, 1.4),
      toonMat(new THREE.Color(p.hex).getHex(), 0.5),
    )
    pad.position.set(laneX[i], 0.03, 1.35)
    pad.receiveShadow = true
    startGroup.add(pad)
  })

  // 起跑處大型滑雪場木質歡迎門
  startGroup.add(createBannerArch(trackWidth + 2.6, 0, true))
  root.add(startGroup)

  // ── 3. 循環雪場景觀區塊（覆雪松樹林、可愛小雪人、彩色滑雪旗門、派對彩旗、遠山丘） ──
  const chunks: { group: THREE.Group; z: number }[] = []
  const animatedFlags: { mesh: THREE.Object3D; phase: number }[] = []
  const sideBase = trackWidth / 2 + 2.2

  for (let c = 0; c < CHUNK_COUNT; c++) {
    const chunkZ = 24 - c * CHUNK_LEN
    const cg = new THREE.Group()
    cg.position.z = chunkZ

    // 兩側滑雪場紅藍安全護網樁與橫繩
    for (const side of [-1, 1]) {
      const fx = side * (trackWidth / 2 + 1.0)
      for (let s = 0; s < 4; s++) {
        const pz = -s * (CHUNK_LEN / 4)
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.11, 1.35, 6),
          toonMat(s % 2 === 0 ? 0xef4444 : 0x3b82f6, 0.45),
        )
        post.position.set(fx, 0.67, pz)
        post.castShadow = true
        cg.add(post)
      }
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.1, CHUNK_LEN),
        toonMat(0xffffff, 0.5),
      )
      rail.position.set(fx, 1.05, -CHUNK_LEN / 2)
      cg.add(rail)

      // 彩色滑雪旗門（成對插在雪道邊緣）
      const gateZ = -CHUNK_LEN * (0.25 + (c % 2) * 0.45)
      const gateColor = FLAG_COLORS[(c + (side > 0 ? 2 : 0)) % FLAG_COLORS.length]
      const gate = createSkiGate(side * (trackWidth / 2 + 1.65), gateZ, gateColor)
      cg.add(gate.group)
      animatedFlags.push({ mesh: gate.flag, phase: c * 1.1 + side })

      // 覆雪松樹林（近排與遠排）
      const treeCount = 5
      for (let t = 0; t < treeCount; t++) {
        const tx = side * (sideBase + 1.8 + random() * 14)
        const tz = -random() * CHUNK_LEN
        const scale = 0.85 + random() * 0.9
        cg.add(createSnowPine(tx, tz, scale))
      }

      // 遠處低矮 Low Poly 雪丘
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(8 + random() * 6, 6 + random() * 7, 6),
        toonMat(0xe2f0ff, 0.85),
      )
      hill.position.set(side * (sideBase + 22 + random() * 10), 2.8, -CHUNK_LEN * 0.5)
      hill.rotation.y = random() * Math.PI
      cg.add(hill)
    }

    // 每隔一個區塊放一隻可愛 3D 小雪人（交替在左右兩側）
    if (c % 2 === 0) {
      const side = c % 4 === 0 ? -1 : 1
      const sm = createSnowman(
        side * (sideBase + 1.5),
        -CHUNK_LEN * 0.5,
        FLAG_COLORS[c % FLAG_COLORS.length],
      )
      sm.rotation.y = side > 0 ? -Math.PI * 0.45 : Math.PI * 0.45
      cg.add(sm)
    }

    // 每 2 個區塊架設一座派對三角彩旗橫跨雪道上方
    if (c % 2 === 1) {
      const banner = createBannerArch(trackWidth + 2.4, -CHUNK_LEN * 0.35, false)
      cg.add(banner)
    }

    root.add(cg)
    chunks.push({ group: cg, z: chunkZ })
  }

  // ── 4. 玩家專屬 3D 立體大雪球 + 領先皇冠 + 雪道石頭物件池 ──
  const ballRigs = new Map<string, SnowballRig>()
  const sharedRockGeo = new THREE.DodecahedronGeometry(1, 0)
  const sharedRockMat = toonMat(0x64748b, 0.88)
  const sharedCapGeo = new THREE.DodecahedronGeometry(0.72, 0)
  const sharedCapMat = toonMat(0xf8fafc, 0.82)
  const sharedRingGeo = new THREE.RingGeometry(0.95, 1.22, 16)

  players.forEach((p, i) => {
    const lx = laneX[i]
    const ballRoot = new THREE.Group()
    const initR = worldRadius(10)
    ballRoot.position.set(lx, initR, 0)

    const rollPivot = createSnowballMesh(new THREE.Color(p.hex).getHex())
    ballRoot.add(rollPivot)

    const crownGroup = createGoldenCrown()
    crownGroup.position.set(0, 1.08, 0)
    crownGroup.visible = false
    ballRoot.add(crownGroup)

    ballRoot.scale.setScalar(initR)
    root.add(ballRoot)

    // 石頭物件池（固定 8 顆，隨玩家進度動態覆寫位置與尺寸）
    const rockSlots: RockSlot[] = []
    for (let s = 0; s < ROCK_POOL_SIZE; s++) {
      const rg = new THREE.Group()
      rg.visible = false

      const rockMesh = new THREE.Mesh(sharedRockGeo, sharedRockMat)
      rockMesh.scale.set(1.12, 0.84, 1.0)
      rockMesh.castShadow = true
      rockMesh.receiveShadow = true
      rg.add(rockMesh)

      const snowCap = new THREE.Mesh(sharedCapGeo, sharedCapMat)
      snowCap.position.set(0, 0.56, 0)
      snowCap.scale.set(1.05, 0.42, 0.95)
      rg.add(snowCap)

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
      const ringMesh = new THREE.Mesh(sharedRingGeo, ringMat)
      ringMesh.rotation.x = -Math.PI / 2
      ringMesh.position.y = -0.68
      rg.add(ringMesh)

      root.add(rg)
      rockSlots.push({ group: rg, rockMesh, snowCap, ringMat, ringMesh })
    }

    ballRigs.set(p.id, {
      root: ballRoot,
      rollPivot,
      crownGroup,
      rockSlots,
      visualX: 0,
      visualR: initR,
      rollAngle: 0,
      wobbleTimer: 0,
      crushPopTimer: 0,
    })
  })

  // ── 5. 空中輕飄雪花粒子（THREE.Points，跟隨鏡頭區域） ──
  const snowCount = 420
  const snowPos = new Float32Array(snowCount * 3)
  const snowVel = new Float32Array(snowCount * 2) // [fallSpeed, swayPhase]
  const snowBoxW = Math.max(48, trackWidth + 28)
  const snowBoxD = 90
  const snowBoxH = 26

  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (random() - 0.5) * snowBoxW
    snowPos[i * 3 + 1] = random() * snowBoxH
    snowPos[i * 3 + 2] = (random() - 0.5) * snowBoxD
    snowVel[i * 2] = 1.8 + random() * 2.4
    snowVel[i * 2 + 1] = random() * Math.PI * 2
  }
  const snowGeo = new THREE.BufferGeometry()
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3))
  const snowMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.34,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  })
  const snowPoints = new THREE.Points(snowGeo, snowMat)
  root.add(snowPoints)

  // ── 更新環境：捲動區塊、飄雪、旗幟與皇冠 ──
  const updateEnvironment = (dt: number, t: number, focusZ: number) => {
    groundGroup.position.z = focusZ

    // 循環景觀區塊（確保玩家往前推進無限遠也不會看到盡頭）
    for (const ch of chunks) {
      while (ch.z > focusZ + 52) {
        ch.z -= TOTAL_SPAN
        ch.group.position.z = ch.z
      }
      while (ch.z < focusZ - TOTAL_SPAN + 52) {
        ch.z += TOTAL_SPAN
        ch.group.position.z = ch.z
      }
    }

    // 旗門微風飄動
    for (const f of animatedFlags) {
      f.mesh.rotation.y = Math.sin(t * 4.5 + f.phase) * 0.28
    }

    // 皇冠微浮動與旋轉
    ballRigs.forEach((rig) => {
      if (rig.crownGroup.visible) {
        rig.crownGroup.rotation.y = t * 2.2
        rig.crownGroup.position.y = 1.06 + Math.sin(t * 4.8) * 0.08
      }
    })

    // 飄雪更新（始終維持在 focusZ 附近）
    const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    const zMin = focusZ - snowBoxD * 0.65
    const zMax = focusZ + snowBoxD * 0.35
    for (let i = 0; i < snowCount; i++) {
      const idx = i * 3
      const fall = snowVel[i * 2]
      const phase = snowVel[i * 2 + 1]
      arr[idx] += Math.sin(t * 1.4 + phase) * 0.9 * dt
      arr[idx + 1] -= fall * dt
      if (arr[idx + 1] < 0.2) arr[idx + 1] = snowBoxH
      if (arr[idx] > snowBoxW * 0.5) arr[idx] -= snowBoxW
      if (arr[idx] < -snowBoxW * 0.5) arr[idx] += snowBoxW
      if (arr[idx + 2] > zMax) arr[idx + 2] -= snowBoxD
      if (arr[idx + 2] < zMin) arr[idx + 2] += snowBoxD
    }
    attr.needsUpdate = true
  }

  // ── 更新單一玩家雪道上的 3D 石頭池 ──
  const updateRockSlots = (
    playerId: string,
    rocks: Rock[],
    nextRock: number,
    playerR: number,
    rockSizeFn: (k: number) => number,
  ) => {
    const rig = ballRigs.get(playerId)
    if (!rig) return
    const pIdx = players.findIndex((p) => p.id === playerId)
    const lx = laneX[pIdx] ?? 0
    const startK = Math.max(0, nextRock - 1)

    for (let s = 0; s < rig.rockSlots.length; s++) {
      const slot = rig.rockSlots[s]
      const k = startK + s
      const rock = rocks[k]
      if (!rock) {
        slot.group.visible = false
        continue
      }
      slot.group.visible = true
      const rz = -rock.x * WORLD_SCALE
      const passed = k < nextRock
      const reqCm = rockSizeFn(k)
      const r3d = worldRadius(reqCm) * 0.88

      if (passed) {
        // 已壓過/撞過的碎石殘骸
        slot.group.position.set(lx, 0.16, rz)
        slot.group.scale.set(r3d * 0.8, 0.24, r3d * 0.8)
        slot.snowCap.visible = false
        slot.ringMesh.visible = false
      } else {
        slot.group.position.set(lx, r3d * 0.72, rz)
        slot.group.scale.setScalar(r3d)
        slot.rockMesh.rotation.y = k * 1.37
        slot.snowCap.visible = true
        slot.ringMesh.visible = true
        const canCrush = playerR >= reqCm - 1e-6
        slot.ringMat.color.setHex(canCrush ? 0x22c55e : 0xf97316)
        slot.ringMat.opacity = canCrush ? 0.72 : 0.5
      }
    }
  }

  return {
    root,
    laneX,
    laneSpacing,
    trackWidth,
    maxBallR,
    ballRigs,
    worldRadius,
    updateEnvironment,
    updateRockSlots,
  }
}

/** 建立立體 3D 大雪球（主球體 + 凹凸雪塊 + 玩家專屬色圍巾彩帶，滾動超清晰） */
function createSnowballMesh(accentColor: number): THREE.Group {
  const g = new THREE.Group()

  // 主雪球（Low Poly 純白微帶冬日冰藍感）
  const sphere = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 2),
    toonMat(0xf8fbff, 0.78),
  )
  sphere.castShadow = true
  sphere.receiveShadow = true
  g.add(sphere)

  // 玩家專屬色圍巾環帶（垂直繞球一圈，往前滾動時像輪胎花紋一樣一目了然）
  const bandMat = toonMat(accentColor, 0.45)
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.985, 0.085, 6, 18), bandMat)
  band.rotation.y = Math.PI / 2
  band.castShadow = true
  g.add(band)

  // 球面立體雪塊突起與玩家色點綴（看得見翻滾！）
  const lumpMat = toonMat(0xe0f2fe, 0.8)
  const lumpPositions: [number, number, number][] = [
    [0.62, 0.56, 0.42],
    [-0.64, 0.48, -0.45],
    [0.52, -0.62, -0.46],
    [-0.56, -0.52, 0.52],
    [0.12, 0.84, -0.44],
    [-0.14, -0.82, 0.48],
  ]
  lumpPositions.forEach(([x, y, z], idx) => {
    const lump = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.24, 0),
      idx % 3 === 0 ? bandMat : lumpMat,
    )
    lump.position.set(x, y, z)
    lump.castShadow = true
    g.add(lump)
  })

  return g
}

/** 建立領先者迷你金色皇冠 */
function createGoldenCrown(): THREE.Group {
  const g = new THREE.Group()
  const goldMat = toonMat(0xfacc15, 0.25, 0.35)
  const gemMat = toonMat(0xef4444, 0.2, 0.2)

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.2, 8), goldMat)
  base.position.y = 0.1
  base.castShadow = true
  g.add(base)

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 4), goldMat)
    spike.position.set(Math.cos(a) * 0.28, 0.32, Math.sin(a) * 0.28)
    spike.castShadow = true
    g.add(spike)

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), gemMat)
    gem.position.set(Math.cos(a) * 0.33, 0.14, Math.sin(a) * 0.33)
    g.add(gem)
  }
  return g
}

/** 建立 Low Poly 覆雪松樹 */
export function createSnowPine(x: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.scale.setScalar(scale)

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.34, 1.5, 6),
    toonMat(0x78350f, 0.9),
  )
  trunk.position.y = 0.75
  trunk.castShadow = true
  g.add(trunk)

  const greenMat = toonMat(0x15803d, 0.78)
  const snowMat = toonMat(0xf8fafc, 0.85)
  const tiers = [
    { y: 2.1, r: 1.55, h: 2.0 },
    { y: 3.3, r: 1.22, h: 1.75 },
    { y: 4.35, r: 0.84, h: 1.45 },
  ]
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), greenMat)
    cone.position.y = t.y
    cone.castShadow = true
    g.add(cone)

    const cap = new THREE.Mesh(new THREE.ConeGeometry(t.r * 0.76, t.h * 0.48, 7), snowMat)
    cap.position.y = t.y + t.h * 0.28
    g.add(cap)
  }
  return g
}

/** 建立可愛 3D 小雪人 */
export function createSnowman(x: number, z: number, scarfColor: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const snowMat = toonMat(0xf8fafc, 0.82)
  const darkMat = toonMat(0x1e293b, 0.3)
  const carrotMat = toonMat(0xf97316, 0.5)
  const scarfMat = toonMat(scarfColor, 0.5)

  const bottom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 1), snowMat)
  bottom.position.y = 0.82
  bottom.castShadow = true
  g.add(bottom)

  const mid = new THREE.Mesh(new THREE.DodecahedronGeometry(0.66, 1), snowMat)
  mid.position.y = 1.96
  mid.castShadow = true
  g.add(mid)

  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 1), snowMat)
  head.position.y = 2.84
  head.castShadow = true
  g.add(head)

  // 圍巾
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.11, 6, 14), scarfMat)
  scarf.rotation.x = Math.PI / 2
  scarf.position.y = 2.46
  g.add(scarf)

  // 紅蘿蔔鼻子與雙眼
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.36, 5), carrotMat)
  nose.rotation.x = Math.PI / 2
  nose.position.set(0, 2.82, 0.52)
  g.add(nose)

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), darkMat)
    eye.position.set(s * 0.16, 2.94, 0.4)
    g.add(eye)
  }

  // 小禮帽
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 10), darkMat)
  brim.position.y = 3.28
  g.add(brim)
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.45, 10), darkMat)
  crown.position.y = 3.52
  crown.castShadow = true
  g.add(crown)

  return g
}

/** 建立彩色滑雪旗門 */
function createSkiGate(x: number, z: number, color: number) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.08, 2.7, 6),
    toonMat(color, 0.4),
  )
  pole.position.y = 1.35
  pole.castShadow = true
  group.add(pole)

  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.58, 0.05),
    toonMat(color, 0.45),
  )
  flag.position.set(x > 0 ? 0.48 : -0.48, 2.25, 0)
  flag.castShadow = true
  group.add(flag)

  return { group, flag }
}

/** 建立橫跨雪道的派對彩旗拱門 */
function createBannerArch(spanW: number, z: number, isStart: boolean): THREE.Group {
  const g = new THREE.Group()
  g.position.z = z
  const half = spanW / 2
  const h = isStart ? 6.2 : 5.4
  const postMat = toonMat(isStart ? 0x92400e : 0xe2e8f0, 0.65)

  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, h, 7), postMat)
    post.position.set(s * half, h / 2, 0)
    post.castShadow = true
    g.add(post)
  }

  // 橫桿 / 彩旗繩
  const bar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, spanW + 0.4, 6),
    toonMat(isStart ? 0x38bdf8 : 0xf8fafc, 0.45),
  )
  bar.rotation.z = Math.PI / 2
  bar.position.y = h - 0.35
  g.add(bar)

  // 三角派對彩旗
  const flagCount = Math.max(6, Math.floor(spanW / 1.4))
  for (let i = 0; i < flagCount; i++) {
    const t = (i + 0.5) / flagCount
    const fx = -half + t * spanW
    const sag = Math.sin(t * Math.PI) * 0.45
    const pennant = new THREE.Mesh(
      new THREE.ConeGeometry(0.36, 0.68, 3),
      toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.45),
    )
    pennant.rotation.x = Math.PI
    pennant.position.set(fx, h - 0.7 - sag, 0)
    g.add(pennant)
  }

  return g
}
