import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { POP_AT, TARGET_HIGH, TARGET_LOW } from './logic'

const DECOR_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.58, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 氣球充氣百分比 (0~100+) 對應的 3D 半徑 */
export function radiusForSize(size: number): number {
  const clamped = Math.max(0, Math.min(106, size))
  return 0.24 + (clamped / POP_AT) * 1.08
}

/** 角色與打氣筒面向：側對鏡頭，看得到下壓動作 */
const PUMP_YAW = 1.1
/** 把手在壓桿上的高度 */
export const HANDLE_Y = 0.42

export interface PumpStation {
  playerId: string
  root: THREE.Group
  char: three.PartyCharacter
  charHomePos: THREE.Vector3
  /** 整支打氣筒；高度依角色肩膀調整 */
  pump: THREE.Group
  plunger: THREE.Group
  balloonCenter: THREE.Vector3 // 局部座標系內的氣球中心
  balloonWorldCenter: THREE.Vector3 // 世界座標系內的氣球中心（供粒子系統使用）
  nozzleWorldPos: THREE.Vector3 // 打氣筒氣嘴世界座標
  balloonPivot: THREE.Group
  balloonMat: THREE.MeshStandardMaterial
  stringMesh: THREE.Mesh
  targetHalo: THREE.Group
  dangerRingMat: THREE.MeshStandardMaterial
  baseRingMat: THREE.MeshStandardMaterial
  gaugeFill: THREE.Mesh
  gaugeFillMat: THREE.MeshStandardMaterial
  poppedBurst: THREE.Group
  baseColor: THREE.Color
}

export interface BalloonPlazaRefs {
  root: THREE.Group
  stations: Map<string, PumpStation>
  clouds: { mesh: THREE.Group; speed: number }[]
  flags: { mesh: THREE.Mesh; phase: number }[]
  twoRows: boolean
  spanX: number
}

/**
 * 建立「陽光嘉年華氣球廣場」3D 場景與 1～8 座 3D 手動打氣站。
 * - 1～4 人單排；5～8 人雙排階梯式不遮擋
 */
export function buildBalloonPlaza(players: RosterPlayer[], random: () => number): BalloonPlazaRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const twoRows = n > 4
  const frontCount = twoRows ? Math.ceil(n / 2) : n
  const backCount = twoRows ? n - frontCount : 0
  const spacingX = twoRows ? 4.4 : 4.6
  const maxCols = Math.max(frontCount, backCount)
  const spanX = Math.max(4.6, (maxCols - 1) * spacingX)

  // ── 1. 陽光草地與遠景山丘 ──
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(95, 95, 0.8, 36), toonMat(0x4ade80, 0.88))
  grass.position.y = -0.42
  grass.receiveShadow = true
  root.add(grass)

  const hillCoords: [number, number, number, number, number][] = [
    [-34, -26, 16, 7.5, 0x22c55e],
    [32, -28, 18, 8.2, 0x22c55e],
    [0, -38, 24, 9.0, 0x16a34a],
    [-46, 4, 15, 6.0, 0x4ade80],
    [46, 6, 15, 6.2, 0x4ade80],
  ]
  for (const [hx, hz, hr, hh, col] of hillCoords) {
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(hr, 1), toonMat(col, 0.85))
    hill.scale.set(1.2, hh / hr, 0.9)
    hill.position.set(hx, -hh * 0.25, hz)
    hill.receiveShadow = true
    root.add(hill)
  }

  // ── 2. 嘉年華廣場舞台底座 ──
  const stageW = spanX + 7.2
  const stageD = twoRows ? 11.4 : 7.2
  const stage = new THREE.Mesh(new THREE.BoxGeometry(stageW, 0.45, stageD), toonMat(0xfef3c7, 0.65))
  stage.position.set(0, -0.22, 0)
  stage.receiveShadow = true
  root.add(stage)

  // 紅白嘉年華圍邊
  const borderFront = new THREE.Mesh(new THREE.BoxGeometry(stageW + 0.3, 0.32, 0.35), toonMat(0xff4d6d, 0.45))
  borderFront.position.set(0, -0.05, stageD / 2 + 0.05)
  root.add(borderFront)

  const borderBack = new THREE.Mesh(new THREE.BoxGeometry(stageW + 0.3, 0.32, 0.35), toonMat(0xff4d6d, 0.45))
  borderBack.position.set(0, -0.05, -stageD / 2 - 0.05)
  root.add(borderBack)

  // 雙排模式：後排加高階梯舞台（高 2.35，保證不遮擋）
  const backRowY = 2.35
  if (twoRows) {
    const riserW = Math.max(8, (backCount - 1) * spacingX + 5.6)
    const riser = new THREE.Mesh(new THREE.BoxGeometry(riserW, backRowY, 4.4), toonMat(0xfde68a, 0.62))
    riser.position.set(0, backRowY / 2, -2.9)
    riser.castShadow = true
    riser.receiveShadow = true
    root.add(riser)

    const riserTrim = new THREE.Mesh(new THREE.BoxGeometry(riserW + 0.24, 0.24, 4.56), toonMat(0x38bdf8, 0.4))
    riserTrim.position.set(0, backRowY - 0.1, -2.9)
    root.add(riserTrim)

    // 中間台階裝飾
    const step = new THREE.Mesh(new THREE.BoxGeometry(riserW * 0.92, backRowY * 0.5, 0.9), toonMat(0xfcd34d, 0.6))
    step.position.set(0, backRowY * 0.25, -0.35)
    step.receiveShadow = true
    root.add(step)
  }

  // ── 3. 嘉年華彩旗串、氣球柱與 Low Poly 樹木 ──
  const flags: { mesh: THREE.Mesh; phase: number }[] = []
  const poleX = stageW / 2 + 1.1
  const poleZ = twoRows ? -5.8 : -4.4
  const poleH = twoRows ? 8.6 : 6.8

  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, poleH, 8), toonMat(0xffffff, 0.4))
    pole.position.set(side * poleX, poleH / 2, poleZ)
    pole.castShadow = true
    root.add(pole)

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), toonMat(0xfacc15, 0.3, 0.25))
    finial.position.set(side * poleX, poleH + 0.2, poleZ)
    root.add(finial)
  }

  // 兩條彩旗繩（高空微微下垂）
  const flagStrings = [
    { yTop: poleH - 0.2, sag: 1.35, z: poleZ, count: 16 },
    { yTop: poleH - 1.5, sag: 1.0, z: poleZ + 0.2, count: 14 },
  ]
  flagStrings.forEach((fs, si) => {
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 20; i++) {
      const t = i / 20
      const x = THREE.MathUtils.lerp(-poleX, poleX, t)
      const y = fs.yTop - Math.sin(t * Math.PI) * fs.sag
      pts.push(new THREE.Vector3(x, y, fs.z))
    }
    const rope = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.035, 5, false),
      toonMat(0x475569, 0.7),
    )
    root.add(rope)

    const flagGeo = new THREE.ConeGeometry(0.34, 0.68, 3)
    for (let i = 1; i < fs.count; i++) {
      const t = i / fs.count
      const x = THREE.MathUtils.lerp(-poleX, poleX, t)
      const y = fs.yTop - Math.sin(t * Math.PI) * fs.sag - 0.32
      const fMesh = new THREE.Mesh(flagGeo, toonMat(DECOR_COLORS[(i + si * 2) % DECOR_COLORS.length], 0.45))
      fMesh.position.set(x, y, fs.z)
      fMesh.rotation.z = Math.PI
      root.add(fMesh)
      flags.push({ mesh: fMesh, phase: i * 0.55 + si * 1.4 })
    }
  })

  // 派對氣球柱（左右兩側與後方）
  root.add(three.createBalloonPost(-stageW / 2 - 1.4, stageD / 2 - 0.8, 0))
  root.add(three.createBalloonPost(stageW / 2 + 1.4, stageD / 2 - 0.8, 2))
  root.add(three.createBalloonPost(-stageW / 2 - 2.6, -stageD / 2 - 1.2, 4))
  root.add(three.createBalloonPost(stageW / 2 + 2.6, -stageD / 2 - 1.2, 1))
  root.add(three.createBalloonPost(-stageW * 0.28, -stageD / 2 - 3.6, 3))
  root.add(three.createBalloonPost(stageW * 0.28, -stageD / 2 - 3.6, 5))

  // 環繞 Low Poly 樹木
  const treeCoords: [number, number, number][] = [
    [-stageW / 2 - 6.5, -6, 1.35],
    [-stageW / 2 - 9.5, 2, 1.15],
    [-stageW / 2 - 5.2, -13, 1.5],
    [stageW / 2 + 6.5, -6, 1.3],
    [stageW / 2 + 9.5, 2, 1.2],
    [stageW / 2 + 5.2, -13, 1.45],
    [-11, -16, 1.4],
    [0, -18, 1.65],
    [11, -16, 1.35],
    [-20, -14, 1.25],
    [20, -14, 1.3],
  ]
  for (const [tx, tz, ts] of treeCoords) {
    root.add(three.createTree(tx, tz, ts))
  }

  // ── 4. 晴朗藍天飄浮白雲 ──
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true })
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group()
    const puffs = 3 + (i % 3)
    for (let k = 0; k < puffs; k++) {
      const r = 1.2 + (k === 1 ? 0.55 : 0) + (random() - 0.5) * 0.3
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), cloudMat)
      puff.position.set((k - (puffs - 1) / 2) * 1.35, (k % 2) * 0.38, (random() - 0.5) * 0.5)
      puff.scale.set(1.2, 0.72, 0.9)
      cg.add(puff)
    }
    cg.position.set(-42 + i * 12 + (random() - 0.5) * 4, 13 + (i % 3) * 2.8, -22 - (i % 4) * 6)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.45 + random() * 0.55 })
  }

  // ── 5. 1～8 座 3D 手動打氣站 ──
  const stations = new Map<string, PumpStation>()
  players.forEach((p, idx) => {
    let x = 0
    let y = 0
    let z = 0
    if (!twoRows) {
      x = (idx - (n - 1) / 2) * spacingX
      y = 0
      z = 0.2
    } else if (idx < frontCount) {
      x = (idx - (frontCount - 1) / 2) * spacingX
      y = 0
      z = 2.75
    } else {
      const bi = idx - frontCount
      x = (bi - (backCount - 1) / 2) * spacingX
      y = backRowY
      z = -2.85
    }

    const station = createPumpStation(p, idx, new THREE.Vector3(x, y, z))
    root.add(station.root)
    stations.set(p.id, station)
  })

  return { root, stations, clouds, flags, twoRows, spanX }
}

/** 建立單座 3D 手動打氣站 */
function createPumpStation(player: RosterPlayer, index: number, origin: THREE.Vector3): PumpStation {
  const root = new THREE.Group()
  root.position.copy(origin)

  const baseColor = new THREE.Color(player.hex)
  const hexNum = baseColor.getHex()

  // 專屬圓形底座與發光邊環
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 2.02, 0.22, 18), toonMat(0xffffff, 0.5))
  pad.position.y = 0.11
  pad.receiveShadow = true
  root.add(pad)

  const baseRingMat = new THREE.MeshStandardMaterial({
    color: hexNum,
    emissive: hexNum,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  })
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.94, 0.09, 8, 28), baseRingMat)
  baseRing.rotation.x = Math.PI / 2
  baseRing.position.y = 0.21
  root.add(baseRing)

  // ── 3D 動物角色 ──
  const char = new three.PartyCharacter(player, index)
  const charHomePos = new THREE.Vector3(-0.62, 0.22, 0.44) // 站在打氣筒後面、雙手搆得到把手
  char.root.position.copy(charHomePos)
  char.setFacing(PUMP_YAW)
  char.setAnimation('idle', 1)
  root.add(char.root)

  // ── 3D 手動打氣筒 ──
  const pumpX = -0.22
  const pumpZ = 0.62
  const pump = new THREE.Group()
  pump.position.set(pumpX, 0.22, pumpZ)
  pump.rotation.y = PUMP_YAW
  root.add(pump)
  const pumpBase = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.34), toonMat(0x334155, 0.4, 0.3))
  pumpBase.position.set(0, 0.04, 0)
  pumpBase.castShadow = true
  pump.add(pumpBase)

  const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.94, 10), toonMat(hexNum, 0.38, 0.12))
  cylinder.position.set(0, 0.54, 0)
  cylinder.castShadow = true
  pump.add(cylinder)

  const cylinderStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.16, 10), toonMat(0xffffff, 0.35))
  cylinderStripe.position.set(0, 0.66, 0)
  pump.add(cylinderStripe)

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.1, 10), toonMat(0x94a3b8, 0.3, 0.4))
  cap.position.set(0, 1.03, 0)
  pump.add(cap)

  // 可下壓 T 型壓桿
  const plunger = new THREE.Group()
  plunger.position.set(0, 1.03, 0)
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.42, 8), toonMat(0xe2e8f0, 0.25, 0.6))
  rod.position.y = 0.21
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.56, 8), toonMat(0xfacc15, 0.38))
  handle.rotation.z = Math.PI / 2
  handle.position.y = HANDLE_Y
  handle.castShadow = true
  plunger.add(rod, handle)
  pump.add(plunger)

  // ── 彎曲充氣軟管（連接打氣筒與氣球噴嘴座）──
  const nozzleX = 0.62
  const nozzleZ = -0.05
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(pumpX + 0.1, 0.34, pumpZ),
    new THREE.Vector3(pumpX + 0.42, 0.27, pumpZ + 0.05),
    new THREE.Vector3(nozzleX - 0.12, 0.27, nozzleZ + 0.38),
    new THREE.Vector3(nozzleX, 0.42, nozzleZ),
  ])
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 16, 0.045, 6, false), toonMat(0x1e293b, 0.7))
  hose.castShadow = true
  root.add(hose)

  // 氣球噴嘴立座
  const nozzleStand = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.24, 10), toonMat(0x475569, 0.4, 0.3))
  nozzleStand.position.set(nozzleX, 0.34, nozzleZ)
  nozzleStand.castShadow = true
  root.add(nozzleStand)

  const nozzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.18, 8), toonMat(0xf59e0b, 0.3, 0.45))
  nozzleTip.position.set(nozzleX, 0.52, nozzleZ)
  root.add(nozzleTip)

  // ── 氣球中心與參考目標虛線環 ──
  const balloonCenter = new THREE.Vector3(nozzleX, 2.38, nozzleZ)
  const balloonWorldCenter = origin.clone().add(balloonCenter)
  const nozzleWorldPos = origin.clone().add(new THREE.Vector3(nozzleX, 0.62, nozzleZ))

  // 連接噴嘴與氣球的細繩/充氣管
  const stringMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1.75, 6),
    toonMat(0x94a3b8, 0.5),
  )
  stringMesh.position.set(nozzleX, 1.42, nozzleZ)
  root.add(stringMesh)

  // 參考目標環（同心於氣球中心，正面向鏡頭 +Z）
  const refGroup = new THREE.Group()
  refGroup.position.copy(balloonCenter)
  root.add(refGroup)

  const rLow = radiusForSize(TARGET_LOW)
  const rHigh = radiusForSize(TARGET_HIGH)
  const rPop = radiusForSize(POP_AT) + 0.04

  // 80% 進入目標虛線環（翠綠發光）
  const lowMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 0.75,
    roughness: 0.3,
    transparent: true,
    opacity: 0.85,
  })
  const dashGeo = new THREE.CapsuleGeometry(0.032, 0.14, 3, 5)
  const lowSegs = 20
  for (let i = 0; i < lowSegs; i++) {
    const a = (i / lowSegs) * Math.PI * 2
    const seg = new THREE.Mesh(dashGeo, lowMat)
    seg.position.set(Math.cos(a) * rLow, Math.sin(a) * rLow * 1.06, 0.02)
    seg.rotation.z = a
    refGroup.add(seg)
  }

  // 95% 最佳尺寸發光環（金黃實線細環）
  const highMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.7,
    roughness: 0.25,
    transparent: true,
    opacity: 0.8,
  })
  const highRing = new THREE.Mesh(new THREE.TorusGeometry(rHigh, 0.028, 6, 36), highMat)
  highRing.scale.set(1, 1.06, 1)
  highRing.position.z = 0.04
  refGroup.add(highRing)

  // 100% 爆破上限紅色虛線環
  const dangerRingMat = new THREE.MeshStandardMaterial({
    color: 0xf87171,
    emissive: 0xef4444,
    emissiveIntensity: 0.45,
    roughness: 0.3,
    transparent: true,
    opacity: 0.42,
  })
  const redDotGeo = new THREE.SphereGeometry(0.036, 6, 5)
  const redSegs = 24
  for (let i = 0; i < redSegs; i++) {
    const a = (i / redSegs) * Math.PI * 2
    const dot = new THREE.Mesh(redDotGeo, dangerRingMat)
    dot.position.set(Math.cos(a) * rPop, Math.sin(a) * rPop * 1.06, 0.05)
    refGroup.add(dot)
  }

  // 半透明參考球殼（讓 3D 空間體積對比一目了然）
  const ghostShell = new THREE.Mesh(
    new THREE.SphereGeometry((rLow + rHigh) * 0.5, 18, 14),
    new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
  )
  ghostShell.scale.set(1, 1.06, 1)
  refGroup.add(ghostShell)

  // ── 彩色亮面 3D 氣球 ──
  const balloonPivot = new THREE.Group()
  balloonPivot.position.copy(balloonCenter)
  root.add(balloonPivot)

  const balloonMat = new THREE.MeshStandardMaterial({
    color: hexNum,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.18,
    metalness: 0.06,
  })
  const balloonBody = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 18), balloonMat)
  balloonBody.scale.set(1, 1.06, 1)
  balloonBody.castShadow = true
  balloonPivot.add(balloonBody)

  // 氣球亮面反光高光（兩顆白色柔和橢圓）
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.68 })
  const shine1 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), shineMat)
  shine1.scale.set(0.7, 1.35, 0.22)
  shine1.position.set(-0.36, 0.42, 0.78)
  shine1.rotation.z = 0.45
  balloonPivot.add(shine1)

  const shine2 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), shineMat)
  shine2.scale.set(0.8, 0.8, 0.25)
  shine2.position.set(-0.52, 0.12, 0.82)
  balloonPivot.add(shine2)

  // 氣球底部綁口
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 7), balloonMat)
  knot.position.set(0, -1.12, 0)
  balloonPivot.add(knot)

  // ── 停在目標綠區亮起的金色星環 ──
  const targetHalo = new THREE.Group()
  targetHalo.position.copy(balloonCenter)
  targetHalo.visible = false
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(rHigh + 0.14, 0.045, 8, 32),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    }),
  )
  haloRing.rotation.x = Math.PI * 0.35
  targetHalo.add(haloRing)

  const starGeo = new THREE.OctahedronGeometry(0.16, 0)
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.0,
    roughness: 0.2,
  })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const star = new THREE.Mesh(starGeo, starMat)
    star.position.set(Math.cos(a) * (rHigh + 0.16), Math.sin(a) * (rHigh + 0.16), 0.15)
    targetHalo.add(star)
  }
  root.add(targetHalo)

  // ── 爆破殘骸星芒（初始隱藏）──
  const poppedBurst = new THREE.Group()
  poppedBurst.position.copy(balloonCenter)
  poppedBurst.visible = false
  const burstMat = new THREE.MeshStandardMaterial({
    color: 0xff4d6d,
    emissive: 0xff4d6d,
    emissiveIntensity: 0.65,
    roughness: 0.35,
    flatShading: true,
  })
  for (let i = 0; i < 8; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.65, 4), burstMat)
    const a = (i / 8) * Math.PI * 2
    spike.position.set(Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0)
    spike.rotation.z = a - Math.PI / 2
    poppedBurst.add(spike)
  }
  root.add(poppedBurst)

  // ── 迷你 3D 氣壓計量柱（站台右側）──
  const gx = 1.68
  const gz = 0.25
  const gaugeH = 2.3
  const gaugeTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, gaugeH, 10),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.32, roughness: 0.2 }),
  )
  gaugeTube.position.set(gx, 0.24 + gaugeH / 2, gz)
  root.add(gaugeTube)

  // 目標綠區刻度環（80%～95%）
  const zoneH = ((TARGET_HIGH - TARGET_LOW) / POP_AT) * gaugeH
  const zoneY = 0.24 + ((TARGET_LOW + TARGET_HIGH) * 0.5 / POP_AT) * gaugeH
  const gaugeZone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.135, 0.135, zoneH, 10),
    new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.65,
    }),
  )
  gaugeZone.position.set(gx, zoneY, gz)
  root.add(gaugeZone)

  // 頂部紅色爆破帽
  const gaugeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 10), toonMat(0xef4444, 0.35))
  gaugeCap.position.set(gx, 0.24 + gaugeH + 0.05, gz)
  root.add(gaugeCap)

  // 實時液柱（以 scale.y 0.01~1 變化）
  const gaugeFillMat = new THREE.MeshStandardMaterial({
    color: hexNum,
    emissive: hexNum,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  })
  const gaugeFillGeo = new THREE.CylinderGeometry(0.08, 0.08, gaugeH, 8)
  gaugeFillGeo.translate(0, gaugeH / 2, 0)
  const gaugeFill = new THREE.Mesh(gaugeFillGeo, gaugeFillMat)
  gaugeFill.position.set(gx, 0.24, gz)
  gaugeFill.scale.set(1, 0.01, 1)
  root.add(gaugeFill)

  return {
    playerId: player.id,
    root,
    char,
    charHomePos,
    pump,
    plunger,
    balloonCenter,
    balloonWorldCenter,
    nozzleWorldPos,
    balloonPivot,
    balloonMat,
    stringMesh,
    targetHalo,
    dangerRingMat,
    baseRingMat,
    gaugeFill,
    gaugeFillMat,
    poppedBurst,
    baseColor,
  }
}
