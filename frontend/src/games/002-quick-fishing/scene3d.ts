import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

export const DOCK_Y = 1.05
export const DOCK_Z = -1.8
export const BOBBER_Z = 2.65

export type FishTier = 'common' | 'big' | 'gold' | 'legend'

export interface FishCatchAnim {
  active: boolean
  tier: FishTier
  elapsed: number
  duration: number
  startPos: THREE.Vector3
  endPos: THREE.Vector3
}

export interface SplashRing {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  age: number
  maxAge: number
  maxScale: number
  active: boolean
}

export interface AnglerRig {
  playerId: string
  slotX: number
  charHome: THREE.Vector3
  rodPivot: THREE.Group
  rodTipLocal: THREE.Vector3
  rodTipWorld: THREE.Vector3
  line: THREE.Line
  linePositions: Float32Array
  bobberGroup: THREE.Group
  bobberBasePos: THREE.Vector3
  alertGroup: THREE.Group
  fishGroup: THREE.Group
  fishModels: Record<FishTier, THREE.Group>
  catchAnim: FishCatchAnim
  splashRings: SplashRing[]
  rodPitch: number
  rodTargetPitch: number
  earlyBounce: number
}

export interface LakeCloud {
  mesh: THREE.Group
  speed: number
}

export interface LilyPad {
  mesh: THREE.Group
  baseY: number
  phase: number
  spin: number
}

export interface QuickFishingSceneRefs {
  root: THREE.Group
  anglers: Map<string, AnglerRig>
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  boundsCenter: THREE.Vector3
  triggerSplash(rig: AnglerRig, count?: number, maxScale?: number): void
  startFishJump(rig: AnglerRig, tier: FishTier): void
  resetFish(rig: AnglerRig): void
  updateLine(rig: AnglerRig, taut: boolean): void
  updateAmbient(dt: number, t: number): void
}

function toonMat(color: number, roughness = 0.6, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

/**
 * 建立 002 快手釣魚專屬 Low Poly 3D 陽光湖畔木碼頭場景與 1～8 套立體釣具組。
 */
export function buildQuickFishingScene(
  players: RosterPlayer[],
  random: () => number,
): QuickFishingSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)

  // ── 動態計算碼頭寬度與選手間距（1～8 人都滿版、無空白） ──
  const spacing = n <= 2 ? 3.2 : n <= 4 ? 2.75 : n <= 6 ? 2.45 : 2.25
  const spanW = (n - 1) * spacing
  const dockW = Math.max(7.6, spanW + 4.4)
  const dockD = 3.2

  // ── 1. 波光粼粼的立體湖面與水底 ──
  const lakeBed = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 180),
    toonMat(0x0c4a6e, 0.95),
  )
  lakeBed.rotation.x = -Math.PI / 2
  lakeBed.position.set(0, -1.6, 12)
  root.add(lakeBed)

  const waterGeo = new THREE.PlaneGeometry(200, 140, 34, 24)
  waterGeo.rotateX(-Math.PI / 2)
  const waterPos = waterGeo.attributes.position as THREE.BufferAttribute
  const waterBaseY = new Float32Array(waterPos.count)
  for (let i = 0; i < waterPos.count; i++) {
    waterBaseY[i] = waterPos.getY(i)
  }
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1ca3ec,
    roughness: 0.28,
    metalness: 0.12,
    flatShading: true,
    transparent: true,
    opacity: 0.9,
  })
  const waterMesh = new THREE.Mesh(waterGeo, waterMat)
  waterMesh.position.set(0, 0, 14)
  waterMesh.receiveShadow = true
  root.add(waterMesh)

  // ── 2. 後方陽光草地湖岸與遠景層巒 ──
  const shoreMat = toonMat(0x52c459, 0.9)
  const shore = new THREE.Mesh(new THREE.BoxGeometry(220, 2.6, 56), shoreMat)
  shore.position.set(0, -0.35, -31.2)
  shore.receiveShadow = true
  root.add(shore)

  // 岸邊細沙帶
  const sand = new THREE.Mesh(new THREE.BoxGeometry(220, 0.55, 2.4), toonMat(0xfde68a, 0.88))
  sand.position.set(0, 0.25, -3.4)
  sand.receiveShadow = true
  root.add(sand)

  // 遠景青翠山丘
  const hillConfigs: [number, number, number, number, number][] = [
    [-44, -34, 18, 9, 0x34d399],
    [-18, -42, 24, 13, 0x22c55e],
    [14, -44, 26, 14, 0x16a34a],
    [44, -36, 20, 10, 0x34d399],
    [-64, -22, 16, 7.5, 0x4ade80],
    [64, -22, 16, 7.5, 0x4ade80],
  ]
  for (const [hx, hz, hr, hh, color] of hillConfigs) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), toonMat(color, 0.88))
    hill.scale.set(1.25, hh / hr, 0.85)
    hill.position.set(hx, -1.2, hz)
    hill.receiveShadow = true
    root.add(hill)
  }

  // ── 3. 木板長碼頭（含木樁、橫向木板、兩端裝飾桶與圍柱） ──
  const dockGroup = new THREE.Group()
  const woodLight = toonMat(0xc5894b, 0.78)
  const woodMid = toonMat(0xb27337, 0.8)
  const woodDark = toonMat(0x7c4a1e, 0.84)

  // 碼頭主樑
  const beamGeo = new THREE.BoxGeometry(dockW - 0.3, 0.26, 0.24)
  for (const bz of [DOCK_Z - dockD / 2 + 0.35, DOCK_Z + dockD / 2 - 0.35]) {
    const beam = new THREE.Mesh(beamGeo, woodDark)
    beam.position.set(0, DOCK_Y - 0.24, bz)
    beam.castShadow = true
    dockGroup.add(beam)
  }

  // 橫向鋪設木板（自然高低微差與木紋雙色）
  const plankW = 0.56
  const plankCount = Math.max(8, Math.ceil(dockW / (plankW + 0.05)))
  const actualStep = dockW / plankCount
  const plankGeo = new THREE.BoxGeometry(actualStep - 0.05, 0.16, dockD)
  for (let i = 0; i < plankCount; i++) {
    const px = -dockW / 2 + actualStep * (i + 0.5)
    const plank = new THREE.Mesh(plankGeo, i % 2 === 0 ? woodLight : woodMid)
    plank.position.set(px, DOCK_Y - 0.08 + ((i % 3) - 1) * 0.008, DOCK_Z)
    plank.castShadow = true
    plank.receiveShadow = true
    dockGroup.add(plank)
  }

  // 插入水中的粗木樁
  const postCount = Math.max(3, Math.ceil(dockW / 3.4) + 1)
  const postGeo = new THREE.CylinderGeometry(0.18, 0.21, 2.7, 7)
  const capGeo = new THREE.CylinderGeometry(0.21, 0.2, 0.14, 7)
  for (let i = 0; i < postCount; i++) {
    const px = -dockW / 2 + 0.35 + (i / (postCount - 1)) * (dockW - 0.7)
    for (const pz of [DOCK_Z + dockD / 2 - 0.16, DOCK_Z - dockD / 2 + 0.16]) {
      const isEdge = i === 0 || i === postCount - 1
      const post = new THREE.Mesh(postGeo, woodDark)
      post.position.set(px, isEdge ? DOCK_Y - 0.65 : DOCK_Y - 1.15, pz)
      post.castShadow = true
      dockGroup.add(post)
      if (isEdge) {
        const cap = new THREE.Mesh(capGeo, woodLight)
        cap.position.set(px, DOCK_Y + 0.74, pz)
        dockGroup.add(cap)
      }
    }
  }

  // 碼頭兩端放一個小木魚桶裝飾
  const bucketMat = toonMat(0x9a5b25, 0.75)
  const hoopMat = toonMat(0x475569, 0.4, 0.4)
  for (const side of [-1, 1]) {
    const bx = side * (dockW / 2 - 0.85)
    const bz = DOCK_Z - 0.9
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.56, 9), bucketMat)
    bucket.position.set(bx, DOCK_Y + 0.28, bz)
    bucket.castShadow = true
    dockGroup.add(bucket)
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 12), hoopMat)
    hoop.rotation.x = Math.PI / 2
    hoop.position.set(bx, DOCK_Y + 0.42, bz)
    dockGroup.add(hoop)
  }

  root.add(dockGroup)

  // ── 4. 湖畔樹木、彩色氣球柱、白雲與睡蓮 ──
  const edgeX = dockW / 2 + 2.5
  const treeSpots: [number, number, number][] = [
    [-edgeX - 4.5, -6.5, 1.35],
    [-edgeX - 1.2, -9.5, 1.15],
    [-edgeX * 0.45, -11.5, 1.25],
    [0.6, -12.5, 1.3],
    [edgeX * 0.48, -11.2, 1.18],
    [edgeX + 1.5, -9.2, 1.22],
    [edgeX + 4.8, -6.4, 1.35],
    [-edgeX - 8.5, -12.0, 1.45],
    [edgeX + 8.5, -12.0, 1.4],
  ]
  for (const [tx, tz, ts] of treeSpots) {
    const tree = three.createTree(tx, tz, ts)
    tree.position.y = 0.92
    root.add(tree)
  }

  // 派對氣球柱（立於碼頭後方兩側岸邊）
  const bp1 = three.createBalloonPost(-edgeX + 0.4, -4.6, 0)
  bp1.position.y = 0.85
  const bp2 = three.createBalloonPost(edgeX - 0.4, -4.6, 3)
  bp2.position.y = 0.85
  root.add(bp1, bp2)

  // 金色太陽
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(3.4, 14, 12),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  )
  sunDisc.position.set(24, 21, -48)
  root.add(sunDisc)

  // 飄浮白雲
  const clouds: LakeCloud[] = []
  const cloudMat = toonMat(0xffffff, 0.92)
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group()
    for (let k = 0; k < 3; k++) {
      const r = k === 1 ? 1.85 : 1.25
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), cloudMat)
      puff.position.set((k - 1) * 1.45, k === 1 ? 0.35 : 0, (k % 2) * 0.35)
      puff.scale.set(1.25, 0.7, 0.9)
      cg.add(puff)
    }
    cg.position.set(-42 + i * 12, 13.5 + (i % 3) * 2.6, -24 - (i % 3) * 8)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.55 + (i % 4) * 0.22 })
  }

  // 湖面浮動睡蓮（散落於左右兩側與前景角落，不擋浮標）
  const lilyPads: LilyPad[] = []
  const lilyGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.06, 10, 1, false, 0.35, Math.PI * 1.82)
  const lilyMat = toonMat(0x22c55e, 0.65)
  const lotusMat = toonMat(0xf472b6, 0.45)
  const lilySpots: [number, number, number, boolean][] = [
    [-edgeX - 1.2, 1.4, 1.1, true],
    [-edgeX - 2.6, 3.8, 0.85, false],
    [-edgeX + 0.2, 5.4, 0.95, true],
    [edgeX + 1.1, 1.6, 1.05, true],
    [edgeX + 2.8, 4.1, 0.9, false],
    [edgeX - 0.1, 5.8, 1.0, false],
    [-edgeX * 0.55, 6.8, 0.8, false],
    [edgeX * 0.55, 7.0, 0.85, true],
  ]
  lilySpots.forEach(([lx, lz, ls, hasFlower], idx) => {
    const lg = new THREE.Group()
    const pad = new THREE.Mesh(lilyGeo, lilyMat)
    pad.rotation.y = random() * Math.PI * 2
    lg.add(pad)
    if (hasFlower) {
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2
        const petal = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 4), lotusMat)
        petal.position.set(Math.cos(a) * 0.14, 0.14, Math.sin(a) * 0.14)
        petal.rotation.z = -Math.cos(a) * 0.45
        petal.rotation.x = Math.sin(a) * 0.45
        lg.add(petal)
      }
    }
    lg.scale.setScalar(ls)
    lg.position.set(lx, 0.05, lz)
    root.add(lg)
    lilyPads.push({
      mesh: lg,
      baseY: 0.05,
      phase: idx * 1.15,
      spin: (idx % 2 === 0 ? 1 : -1) * 0.18,
    })
  })

  // ── 5. 為 1～8 位玩家建立專屬釣具組（地墊、釣竿、釣線、浮標、水花、驚嘆號、3D 魚） ──
  const anglers = new Map<string, AnglerRig>()
  const lineMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 })

  players.forEach((p, i) => {
    const slotX = n === 1 ? 0 : (i - (n - 1) / 2) * spacing
    const charHome = new THREE.Vector3(slotX, DOCK_Y, DOCK_Z + 0.42)

    // 玩家專屬彩色圓墊
    const padColor = new THREE.Color(p.hex).getHex()
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.74, 0.05, 14),
      toonMat(padColor, 0.45),
    )
    pad.position.set(slotX, DOCK_Y + 0.025, charHome.z)
    pad.receiveShadow = true
    root.add(pad)

    // 3D 釣竿（固定在玩家右側手持位置）
    const rodPivot = new THREE.Group()
    rodPivot.position.set(slotX + 0.42, DOCK_Y + 1.05, charHome.z + 0.25)

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.65, 7), toonMat(0x78350f, 0.75))
    handle.rotation.x = Math.PI / 2
    handle.position.set(0, 0, 0.2)
    rodPivot.add(handle)

    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 8), toonMat(0xe2e8f0, 0.3, 0.5))
    reel.rotation.z = Math.PI / 2
    reel.position.set(0.07, -0.08, 0.42)
    rodPivot.add(reel)

    const rodBody = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.05, 3.25, 6), toonMat(0xf59e0b, 0.45))
    rodBody.rotation.x = Math.PI / 2
    rodBody.position.set(0, 0, 2.05)
    rodBody.castShadow = true
    rodPivot.add(rodBody)

    const rodTipGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 6, 5),
      toonMat(padColor, 0.35),
    )
    rodTipGlow.position.set(0, 0, 3.68)
    rodPivot.add(rodTipGlow)

    // 預設微向上舉起角度
    rodPivot.rotation.x = -0.34
    root.add(rodPivot)

    // 浮標
    const bobberGroup = new THREE.Group()
    const bobberBasePos = new THREE.Vector3(slotX + 0.38, 0.06, BOBBER_Z)
    bobberGroup.position.copy(bobberBasePos)

    const bobWhite = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      toonMat(0xffffff, 0.3),
    )
    const bobRed = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      toonMat(0xef4444, 0.3),
    )
    const bobBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.028, 6, 14),
      toonMat(padColor, 0.35),
    )
    bobBand.rotation.x = Math.PI / 2
    const bobStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 6), toonMat(0xfef08a, 0.3))
    bobStem.position.y = 0.28
    bobberGroup.add(bobWhite, bobRed, bobBand, bobStem)
    root.add(bobberGroup)

    // 3D 驚嘆號標記（咬鉤時彈出於浮標正上方）
    const alertGroup = createExclamation3D()
    alertGroup.position.set(bobberBasePos.x, 1.35, bobberBasePos.z)
    alertGroup.visible = false
    root.add(alertGroup)

    // 3D 釣線（4 個控制點構成柔和弧線）
    const linePositions = new Float32Array(4 * 3)
    const lineGeo = new THREE.BufferGeometry()
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3))
    const line = new THREE.Line(lineGeo, lineMat)
    line.frustumCulled = false
    root.add(line)

    // 3D 躍起鮮魚容器（依稀有度切換不同 3D 模型）
    const fishGroup = new THREE.Group()
    fishGroup.visible = false
    const fishModels: Record<FishTier, THREE.Group> = {
      common: createFishModel('common'),
      big: createFishModel('big'),
      gold: createFishModel('gold'),
      legend: createFishModel('legend'),
    }
    ;(Object.values(fishModels) as THREE.Group[]).forEach((m) => {
      m.visible = false
      fishGroup.add(m)
    })
    root.add(fishGroup)

    // 3D 水花擴散環池（每位玩家 3 個可輪替）
    const splashRings: SplashRing[] = []
    const ringGeo = new THREE.TorusGeometry(0.32, 0.045, 6, 18)
    for (let r = 0; r < 3; r++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
      })
      const mesh = new THREE.Mesh(ringGeo, mat)
      mesh.rotation.x = Math.PI / 2
      mesh.position.set(bobberBasePos.x, 0.08, bobberBasePos.z)
      mesh.visible = false
      root.add(mesh)
      splashRings.push({ mesh, mat, age: 0, maxAge: 0.65, maxScale: 3.4, active: false })
    }

    const rig: AnglerRig = {
      playerId: p.id,
      slotX,
      charHome,
      rodPivot,
      rodTipLocal: new THREE.Vector3(0, 0, 3.68),
      rodTipWorld: new THREE.Vector3(),
      line,
      linePositions,
      bobberGroup,
      bobberBasePos,
      alertGroup,
      fishGroup,
      fishModels,
      catchAnim: {
        active: false,
        tier: 'common',
        elapsed: 0,
        duration: 0.95,
        startPos: new THREE.Vector3(),
        endPos: new THREE.Vector3(),
      },
      splashRings,
      rodPitch: -0.34,
      rodTargetPitch: -0.34,
      earlyBounce: 0,
    }
    anglers.set(p.id, rig)
  })

  // ── 6. 遠端 3D 頒獎台（賽後切換鏡頭用） ──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 96))
  root.add(podium.group)

  // ── 7. 依人數動態計算鏡頭（前景浮標 + 中景碼頭選手 + 背景湖岸遠山） ──
  const boundsCenter = new THREE.Vector3(0, 1.2, 0.4)
  const fovRad = THREE.MathUtils.degToRad(42)
  const halfTanV = Math.tan(fovRad / 2)
  const halfTanH = halfTanV * (16 / 9)

  // 視線涵蓋所有玩家與浮標左右寬度，同時保持前景水波與背景天空比例飽滿
  const requiredHalfW = Math.max(4.6, spanW * 0.5 + 2.3)
  const distForW = requiredHalfW / halfTanH
  const dist = Math.max(10.8, Math.min(20.5, distForW * 1.04))

  const camLook = new THREE.Vector3(0, 1.35, 0.15)
  const camPos = new THREE.Vector3(
    0,
    camLook.y + dist * 0.42,
    camLook.z + dist * 0.96,
  )

  const introCamPos = new THREE.Vector3(
    dist * 0.34,
    camPos.y + 2.2,
    camPos.z + 2.4,
  )
  const introCamLook = new THREE.Vector3(0, 1.5, -0.6)

  const triggerSplash = (rig: AnglerRig, count = 1, maxScale = 3.4) => {
    let spawned = 0
    for (const ring of rig.splashRings) {
      if (!ring.active || spawned < count) {
        if (!ring.active) {
          ring.active = true
          ring.age = spawned * -0.12
          ring.maxAge = 0.65
          ring.maxScale = maxScale
          ring.mesh.position.set(rig.bobberBasePos.x, 0.08, rig.bobberBasePos.z)
          ring.mesh.visible = true
          spawned++
          if (spawned >= count) break
        }
      }
    }
  }

  const startFishJump = (rig: AnglerRig, tier: FishTier) => {
    ;(Object.keys(rig.fishModels) as FishTier[]).forEach((k) => {
      rig.fishModels[k].visible = k === tier
    })
    rig.fishGroup.visible = true
    rig.catchAnim.active = true
    rig.catchAnim.tier = tier
    rig.catchAnim.elapsed = 0
    rig.catchAnim.duration = 0.95
    rig.catchAnim.startPos.set(rig.bobberBasePos.x, 0.1, rig.bobberBasePos.z)
    rig.catchAnim.endPos.set(rig.charHome.x, rig.charHome.y + 1.55, rig.charHome.z + 0.55)
    rig.fishGroup.position.copy(rig.catchAnim.startPos)
  }

  const resetFish = (rig: AnglerRig) => {
    rig.catchAnim.active = false
    rig.fishGroup.visible = false
  }

  const updateLine = (rig: AnglerRig, taut: boolean) => {
    rig.rodPivot.updateMatrixWorld(true)
    rig.rodTipWorld.copy(rig.rodTipLocal).applyMatrix4(rig.rodPivot.matrixWorld)

    const p0 = rig.rodTipWorld
    const p3x = rig.bobberGroup.position.x
    const p3y = rig.bobberGroup.position.y + 0.44
    const p3z = rig.bobberGroup.position.z
    const sag = taut ? 0.04 : 0.28

    const arr = rig.linePositions
    for (let i = 0; i < 4; i++) {
      const u = i / 3
      const x = p0.x + (p3x - p0.x) * u
      const z = p0.z + (p3z - p0.z) * u
      const y = p0.y + (p3y - p0.y) * u - Math.sin(u * Math.PI) * sag
      arr[i * 3] = x
      arr[i * 3 + 1] = y
      arr[i * 3 + 2] = z
    }
    ;(rig.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
  }

  // 初始化所有釣線
  root.updateMatrixWorld(true)
  anglers.forEach((rig) => updateLine(rig, false))

  return {
    root,
    anglers,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    boundsCenter,
    triggerSplash,
    startFishJump,
    resetFish,
    updateLine,
    updateAmbient(dt: number, t: number) {
      // 水面頂點輕微波動
      for (let i = 0; i < waterPos.count; i++) {
        const vx = waterPos.getX(i)
        const vz = waterPos.getZ(i)
        const wave = Math.sin(vx * 0.22 + t * 2.1) * 0.08 + Math.cos(vz * 0.28 + t * 1.65) * 0.07
        waterPos.setY(i, waterBaseY[i] + wave)
      }
      waterPos.needsUpdate = true

      // 白雲緩緩飄移
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > 52) cl.mesh.position.x = -52
      }

      // 睡蓮隨水波起伏
      for (const lp of lilyPads) {
        lp.mesh.position.y = lp.baseY + Math.sin(t * 2.2 + lp.phase) * 0.055
        lp.mesh.rotation.y += lp.spin * dt
      }

      // 更新每位玩家的水花環與跳躍鮮魚
      anglers.forEach((rig) => {
        for (const ring of rig.splashRings) {
          if (!ring.active) continue
          ring.age += dt
          if (ring.age < 0) {
            ring.mesh.visible = false
            continue
          }
          ring.mesh.visible = true
          const k = ring.age / ring.maxAge
          if (k >= 1) {
            ring.active = false
            ring.mesh.visible = false
            ring.mat.opacity = 0
          } else {
            const s = 0.4 + k * rig.splashRings[0].maxScale
            ring.mesh.scale.set(s, s, 1)
            ring.mat.opacity = 0.85 * (1 - k)
          }
        }

        if (rig.catchAnim.active) {
          rig.catchAnim.elapsed += dt
          const k = Math.min(1, rig.catchAnim.elapsed / rig.catchAnim.duration)
          const pos = rig.fishGroup.position
          pos.lerpVectors(rig.catchAnim.startPos, rig.catchAnim.endPos, k)
          pos.y += Math.sin(k * Math.PI) * 2.65
          // 魚在空中活潑擺動與旋轉
          rig.fishGroup.rotation.y = Math.sin(rig.catchAnim.elapsed * 18) * 0.38
          rig.fishGroup.rotation.x = -Math.cos(k * Math.PI) * 0.85
          rig.fishGroup.rotation.z = Math.sin(rig.catchAnim.elapsed * 14) * 0.2
          const scale = k < 0.85 ? 1 : 1 - ((k - 0.85) / 0.15) * 0.25
          rig.fishGroup.scale.setScalar(scale)
        }
      })
    },
  }
}

/** 建立立體發光「！」驚嘆號模型 */
function createExclamation3D(): THREE.Group {
  const g = new THREE.Group()
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xff2e43,
    emissive: 0xff1e38,
    emissiveIntensity: 0.65,
    roughness: 0.28,
    flatShading: true,
  })
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.9,
  })

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.78, 8), redMat)
  bar.position.y = 0.48
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), redMat)
  dot.position.y = -0.08
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 18), ringMat)
  halo.position.y = 0.28

  g.add(bar, dot, halo)
  return g
}

/** 依稀有度建立可愛 Low Poly 3D 鮮魚模型 */
function createFishModel(tier: FishTier): THREE.Group {
  const g = new THREE.Group()

  if (tier === 'legend') {
    // 傳說金皇冠巨魚
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.45,
      flatShading: true,
    })
    const finMat = toonMat(0xf97316, 0.35, 0.2)
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 1), bodyMat)
    body.scale.set(0.72, 0.95, 1.55)
    body.castShadow = true
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.56, 4), finMat)
    tail.rotation.x = Math.PI / 2
    tail.position.z = -0.82
    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.44, 4), finMat)
    dorsal.position.set(0, 0.46, -0.05)
    dorsal.rotation.x = -0.35
    // 小皇冠
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.18, 5), toonMat(0xfef08a, 0.25, 0.5))
    crown.position.set(0, 0.54, 0.26)
    g.add(body, tail, dorsal, crown)
    addFishEyes(g, 0.24, 0.12, 0.46)
    g.scale.setScalar(1.18)
    return g
  }

  const palette: Record<Exclude<FishTier, 'legend'>, { body: number; fin: number; scale: number }> = {
    common: { body: 0xfb923c, fin: 0xffffff, scale: 0.88 },
    big: { body: 0x38bdf8, fin: 0x0284c7, scale: 1.05 },
    gold: { body: 0xfbbf24, fin: 0xfef08a, scale: 1.12 },
  }
  const cfg = palette[tier]
  const bodyMat = toonMat(cfg.body, 0.38, tier === 'gold' ? 0.32 : 0.08)
  const finMat = toonMat(cfg.fin, 0.45)

  const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), bodyMat)
  body.scale.set(0.68, 0.9, 1.48)
  body.castShadow = true

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.48, 4), finMat)
  tail.rotation.x = Math.PI / 2
  tail.position.z = -0.68

  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 4), finMat)
  dorsal.position.set(0, 0.36, -0.04)
  dorsal.rotation.x = -0.3

  g.add(body, tail, dorsal)
  addFishEyes(g, 0.2, 0.1, 0.38)
  g.scale.setScalar(cfg.scale)
  return g
}

function addFishEyes(g: THREE.Group, x: number, y: number, z: number) {
  const white = toonMat(0xffffff, 0.2)
  const pupil = toonMat(0x0f172a, 0.2)
  for (const side of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.08, 7, 6), white)
    e.position.set(side * x, y, z)
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 5), pupil)
    p.position.set(side * (x + 0.04), y, z + 0.03)
    g.add(e, p)
  }
}
