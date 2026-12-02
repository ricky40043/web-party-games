import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

function toonMat(color: number, roughness = 0.55, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface GeneratorStation {
  playerId: string
  root: THREE.Group
  worldPos: THREE.Vector3
  crankPivot: THREE.Group
  crankWorldPos: THREE.Vector3
  bulbWorldPos: THREE.Vector3
  energyBar: THREE.Mesh
  energyMat: THREE.MeshStandardMaterial
  bulbMesh: THREE.Mesh
  bulbMat: THREE.MeshStandardMaterial
  bulbGlow: THREE.Mesh
  bulbGlowMat: THREE.MeshBasicMaterial
  filamentMat: THREE.MeshStandardMaterial
  cableMat: THREE.MeshStandardMaterial
  leaderRing: THREE.Mesh
  flashPulse: number
  currentFill: number
}

export interface PowerPlantStage {
  root: THREE.Group
  stations: Map<string, GeneratorStation>
  chars: Map<string, three.PartyCharacter>
  podium: three.PodiumRig
  cityWindowMats: THREE.MeshStandardMaterial[]
  archLights: { mat: THREE.MeshStandardMaterial; phase: number }[]
  stars: { mesh: THREE.Mesh; phase: number; baseScale: number }[]
  twoRows: boolean
  spanX: number
  updateAmbient(dt: number, t: number, totalEnergyRatio: number): void
}

const DECOR_COLORS = [0x38bdf8, 0xfacc15, 0xf472b6, 0x4ade80, 0xc084fc, 0xfb923c]

/**
 * 建立 3D 可愛發電廠派對舞台（支援 1～8 人不擁擠佈局）。
 */
export function buildPowerPlantStage(players: RosterPlayer[], random: () => number): PowerPlantStage {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const twoRows = n >= 5

  // ── 1. 派對電力實驗室主舞台地板 ──
  const stageW = twoRows ? 21.5 : Math.max(12.5, n * 4.5 + 4.5)
  const stageD = twoRows ? 13.8 : 9.4
  const floor = new THREE.Mesh(new THREE.BoxGeometry(stageW, 0.9, stageD), toonMat(0x1e254d, 0.58, 0.14))
  floor.position.set(0, -0.45, 0)
  floor.receiveShadow = true
  root.add(floor)

  // 舞台頂面發光科技邊框
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  })
  const trimFront = new THREE.Mesh(new THREE.BoxGeometry(stageW + 0.3, 0.18, 0.24), trimMat)
  trimFront.position.set(0, 0.04, stageD / 2)
  const trimBack = new THREE.Mesh(new THREE.BoxGeometry(stageW + 0.3, 0.18, 0.24), trimMat)
  trimBack.position.set(0, 0.04, -stageD / 2)
  const trimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, stageD + 0.3), trimMat)
  trimLeft.position.set(-stageW / 2, 0.04, 0)
  const trimRight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, stageD + 0.3), trimMat)
  trimRight.position.set(stageW / 2, 0.04, 0)
  root.add(trimFront, trimBack, trimLeft, trimRight)

  // 前緣黃黑派對警戒塊（活潑電力廠質感）
  const hazardCount = Math.floor(stageW / 1.4)
  for (let i = 0; i < hazardCount; i++) {
    const hx = -stageW / 2 + 0.7 + i * (stageW / hazardCount)
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.12, 0.38),
      toonMat(i % 2 === 0 ? 0xfacc15 : 0x0f172a, 0.45),
    )
    block.position.set(hx, -0.02, stageD / 2 + 0.22)
    root.add(block)
  }

  // 5～8 人後排階梯墊高台（讓後排選手與燈泡完全不被遮擋）
  const backStepY = 0.68
  if (twoRows) {
    const riser = new THREE.Mesh(new THREE.BoxGeometry(stageW - 1.2, backStepY, 5.0), toonMat(0x273164, 0.55, 0.12))
    riser.position.set(0, backStepY / 2, -2.55)
    riser.receiveShadow = true
    riser.castShadow = true
    root.add(riser)

    const riserTrim = new THREE.Mesh(new THREE.BoxGeometry(stageW - 1.1, 0.12, 0.16), trimMat)
    riserTrim.position.set(0, backStepY + 0.04, -0.05)
    root.add(riserTrim)
  }

  // 外圍夜空地面（承接遠景與陰影）
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(85, 90, 0.6, 32), toonMat(0x0f172a, 0.9, 0.05))
  ground.position.set(0, -1.2, -10)
  ground.receiveShadow = true
  root.add(ground)

  // ── 2. 後方主配電變壓拱門與閃電霓虹燈 ──
  const archZ = -stageD / 2 - 0.8
  const archSpan = Math.min(stageW * 0.76, 15.6)
  const archH = 7.4
  const towerMat = toonMat(0x334155, 0.48, 0.3)
  const coilMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    flatShading: true,
  })
  for (const side of [-1, 1]) {
    const px = (side * archSpan) / 2
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, archH, 8), towerMat)
    pillar.position.set(px, archH / 2, archZ)
    pillar.castShadow = true
    root.add(pillar)

    // 特斯拉線圈環
    for (let r = 0; r < 3; r++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68 - r * 0.09, 0.11, 6, 12), coilMat)
      ring.rotation.x = Math.PI / 2
      ring.position.set(px, archH - 1.8 + r * 0.65, archZ)
      root.add(ring)
    }
    const orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.56, 1),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      }),
    )
    orb.position.set(px, archH + 0.5, archZ)
    root.add(orb)
  }

  // 橫樑與彩燈串
  const beam = new THREE.Mesh(new THREE.BoxGeometry(archSpan + 1.2, 0.52, 0.56), toonMat(0x1e293b, 0.45, 0.25))
  beam.position.set(0, archH - 0.1, archZ)
  root.add(beam)

  // 中央發光閃電招牌
  const boltSign = buildLightningEmblem()
  boltSign.position.set(0, archH + 0.85, archZ + 0.2)
  root.add(boltSign)

  const archLights: { mat: THREE.MeshStandardMaterial; phase: number }[] = []
  const lightCount = 12
  for (let i = 0; i < lightCount; i++) {
    const lx = -archSpan / 2 + 0.8 + (i / (lightCount - 1)) * (archSpan - 1.6)
    const c = DECOR_COLORS[i % DECOR_COLORS.length]
    const mat = new THREE.MeshStandardMaterial({
      color: c,
      emissive: c,
      emissiveIntensity: 0.7,
      roughness: 0.25,
    })
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), mat)
    bulb.position.set(lx, archH - 0.48, archZ + 0.28)
    root.add(bulb)
    archLights.push({ mat, phase: i * 0.55 })
  }

  // ── 3. 兩側彩色氣球柱（共用 createBalloonPost）──
  root.add(three.createBalloonPost(-stageW / 2 - 1.3, archZ + 1.4, 0))
  root.add(three.createBalloonPost(stageW / 2 + 1.3, archZ + 1.4, 3))
  root.add(three.createBalloonPost(-stageW / 2 - 1.5, stageD / 2 - 1.2, 2))
  root.add(three.createBalloonPost(stageW / 2 + 1.5, stageD / 2 - 1.2, 5))

  // ── 4. 遠景亮燈城市剪影 ──
  const cityWindowMats: THREE.MeshStandardMaterial[] = []
  const cityGroup = buildCitySkyline(random, cityWindowMats)
  root.add(cityGroup)

  // ── 5. 夜空星點與彎月 ──
  const stars: { mesh: THREE.Mesh; phase: number; baseScale: number }[] = []
  const starGeo = new THREE.OctahedronGeometry(0.22, 0)
  for (let i = 0; i < 72; i++) {
    const angle = (random() - 0.5) * Math.PI * 1.15
    const dist = 48 + random() * 34
    const sy = 10 + random() * 28
    const sx = Math.sin(angle) * dist
    const sz = -Math.cos(angle) * dist - 6
    const mat = new THREE.MeshBasicMaterial({ color: i % 5 === 0 ? 0xbae6fd : 0xfef9c3 })
    const star = new THREE.Mesh(starGeo, mat)
    const baseScale = 0.55 + random() * 0.95
    star.position.set(sx, sy, sz)
    star.scale.setScalar(baseScale)
    root.add(star)
    stars.push({ mesh: star, phase: random() * Math.PI * 2, baseScale })
  }
  const moon = new THREE.Mesh(
    new THREE.IcosahedronGeometry(3.2, 1),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  )
  moon.position.set(-22, 26, -54)
  root.add(moon)

  // 舞台額外派對補光（柔和電藍 + 暖金）
  const neonBlue = new THREE.PointLight(0x38bdf8, 1.4, 32)
  neonBlue.position.set(-8, 7.5, 4)
  const neonGold = new THREE.PointLight(0xfacc15, 1.2, 32)
  neonGold.position.set(8, 7.5, 4)
  root.add(neonBlue, neonGold)

  // ── 6. 1～8 座 3D 手搖發電機台 + PartyCharacter 動物選手 ──
  const stations = new Map<string, GeneratorStation>()
  const chars = new Map<string, three.PartyCharacter>()
  let spanX = 4

  const frontCount = twoRows ? Math.ceil(n / 2) : n
  const backCount = twoRows ? n - frontCount : 0

  players.forEach((p, i) => {
    let x = 0
    let y = 0
    let z = 0.2
    if (!twoRows) {
      const spacing = n === 1 ? 0 : n === 2 ? 5.2 : n === 3 ? 4.6 : 4.25
      x = (i - (n - 1) / 2) * spacing
      spanX = Math.max(spanX, (n - 1) * spacing + 4.4)
    } else if (i < frontCount) {
      const spacing = 4.4
      x = (i - (frontCount - 1) / 2) * spacing
      y = 0
      z = 2.65
      spanX = Math.max(spanX, (frontCount - 1) * spacing + 4.4)
    } else {
      const bi = i - frontCount
      const spacing = 4.55
      x = (bi - (backCount - 1) / 2) * spacing
      y = backStepY
      z = -2.45
      spanX = Math.max(spanX, (backCount - 1) * spacing + 4.4)
    }

    const st = buildGeneratorStation(p, new THREE.Vector3(x, y, z), archZ)
    root.add(st.root)
    stations.set(p.id, st)

    // 建立該玩家的 3D 動物選手，站在機台左側面向曲柄飛輪
    const ch = new three.PartyCharacter(p, i)
    ch.root.position.set(x - 0.92, y, z + 0.35)
    ch.setFacing(Math.PI * 0.26)
    ch.setAnimation('idle', 1)
    root.add(ch.root)
    chars.set(p.id, ch)
  })

  // ── 7. 3D 頒獎台（置於偏遠區域）──
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  root.add(podium.group)

  return {
    root,
    stations,
    chars,
    podium,
    cityWindowMats,
    archLights,
    stars,
    twoRows,
    spanX,
    updateAmbient(_dt, t, totalEnergyRatio) {
      for (const l of archLights) {
        l.mat.emissiveIntensity = 0.45 + 0.45 * Math.sin(t * 5.2 + l.phase) + totalEnergyRatio * 0.4
      }
      for (const s of stars) {
        const pulse = 0.72 + 0.38 * Math.sin(t * 2.6 + s.phase)
        s.mesh.scale.setScalar(s.baseScale * pulse)
      }
      const winGlow = 0.25 + Math.min(1, totalEnergyRatio) * 1.1
      for (let i = 0; i < cityWindowMats.length; i++) {
        cityWindowMats[i].emissiveIntensity = winGlow + 0.12 * Math.sin(t * 3 + i)
      }
    },
  }
}

/** 建立單座 3D 手搖發電機台 */
function buildGeneratorStation(player: RosterPlayer, pos: THREE.Vector3, archZ: number): GeneratorStation {
  const g = new THREE.Group()
  g.position.copy(pos)

  const playerColor = new THREE.Color(player.hex).getHex()
  const metalDark = toonMat(0x334155, 0.45, 0.35)
  const metalLight = toonMat(0x94a3b8, 0.35, 0.45)
  const accentMat = toonMat(playerColor, 0.42, 0.12)

  // 1. 機台底座（八角形，包覆機台與選手站位感）
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.56, 0.26, 8), toonMat(0x1e293b, 0.55, 0.2))
  base.position.set(0.18, 0.13, 0)
  base.receiveShadow = true
  base.castShadow = true
  g.add(base)

  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.46, 0.08, 6, 16), accentMat)
  baseRing.rotation.x = Math.PI / 2
  baseRing.position.set(0.18, 0.26, 0)
  g.add(baseRing)

  // 領先者金色發光環
  const leaderRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.66, 0.09, 8, 24),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xfacc15,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    }),
  )
  leaderRing.rotation.x = Math.PI / 2
  leaderRing.position.set(0.18, 0.08, 0)
  leaderRing.visible = false
  g.add(leaderRing)

  // 2. 機台核心變壓箱（連接飛輪與蓄電柱）
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.05, 0.92), toonMat(0x475569, 0.48, 0.28))
  body.position.set(-0.08, 0.78, -0.04)
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 0.96), accentMat)
  plate.position.set(-0.08, 0.48, -0.04)
  g.add(plate)

  // 3. 3D 曲柄飛輪組件（位於變壓箱正面）
  const crankX = -0.08
  const crankY = 1.12
  const crankZ = 0.54

  const wheelOuter = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.09, 8, 18), metalDark)
  wheelOuter.position.set(crankX, crankY, crankZ)
  wheelOuter.castShadow = true
  g.add(wheelOuter)

  const crankPivot = new THREE.Group()
  crankPivot.position.set(crankX, crankY, crankZ)
  g.add(crankPivot)

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.09, 12), toonMat(0x7dd3fc, 0.35, 0.25))
  disc.rotation.x = Math.PI / 2
  crankPivot.add(disc)

  // 6 根輻條與紅藍磁鐵
  const redMag = toonMat(0xff4d6d, 0.35, 0.2)
  const blueMag = toonMat(0x3b82f6, 0.35, 0.2)
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI * 2) / 6
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.12), metalDark)
    spoke.position.set(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.02)
    spoke.rotation.z = a - Math.PI / 2
    crankPivot.add(spoke)

    const magnet = new THREE.Mesh(new THREE.SphereGeometry(0.095, 7, 6), k % 2 === 0 ? redMag : blueMag)
    magnet.position.set(Math.cos(a) * 0.39, Math.sin(a) * 0.39, 0.06)
    crankPivot.add(magnet)
  }

  // 搖桿把手（玩家色立體圓球）
  const handleArm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 7), metalLight)
  handleArm.rotation.x = Math.PI / 2
  handleArm.position.set(0.46, 0, 0.16)
  crankPivot.add(handleArm)

  const handleKnob = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), accentMat)
  handleKnob.position.set(0.46, 0, 0.3)
  handleKnob.castShadow = true
  crankPivot.add(handleKnob)

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8), toonMat(0xfacc15, 0.3, 0.3))
  hub.rotation.x = Math.PI / 2
  hub.position.z = 0.06
  crankPivot.add(hub)

  // 4. 透明發光能量蓄電柱
  const colX = 0.72
  const colZ = -0.08
  const colH = 2.45

  const colFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.28, 10), metalDark)
  colFoot.position.set(colX, 0.38, colZ)
  colFoot.castShadow = true
  g.add(colFoot)

  const colCap = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.24, 10), metalDark)
  colCap.position.set(colX, 0.52 + colH, colZ)
  colCap.castShadow = true
  g.add(colCap)

  // 玻璃圓柱外罩
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.4, colH, 12, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.24,
      roughness: 0.1,
      metalness: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  glass.position.set(colX, 0.52 + colH / 2, colZ)
  g.add(glass)

  // 5 條金屬刻度環
  for (let k = 1; k <= 4; k++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.025, 6, 16), metalLight)
    ring.rotation.x = Math.PI / 2
    ring.position.set(colX, 0.52 + (colH * k) / 5, colZ)
    g.add(ring)
  }

  // 內部發光蓄電液柱（底部 pivot）
  const energyGeo = new THREE.CylinderGeometry(0.31, 0.31, colH - 0.12, 10)
  energyGeo.translate(0, (colH - 0.12) / 2, 0)
  const energyMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    flatShading: true,
  })
  const energyBar = new THREE.Mesh(energyGeo, energyMat)
  energyBar.position.set(colX, 0.56, colZ)
  energyBar.scale.set(1, 0.03, 1)
  g.add(energyBar)

  // 橫向導管連接變壓箱與蓄電柱
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.58, 7), metalLight)
  pipe.rotation.z = Math.PI / 2
  pipe.position.set(0.32, 0.85, colZ)
  g.add(pipe)

  // 5. 頂端巨型 3D 燈泡
  const bulbY = 0.52 + colH + 0.72
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.26, 10), metalLight)
  socket.position.set(colX, bulbY - 0.54, colZ)
  g.add(socket)

  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    emissive: 0xfef08a,
    emissiveIntensity: 0.05,
    roughness: 0.22,
    metalness: 0.08,
    flatShading: true,
  })
  const bulbMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.56, 1), bulbMat)
  bulbMesh.position.set(colX, bulbY, colZ)
  bulbMesh.castShadow = true
  g.add(bulbMesh)

  const filamentMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xfacc15,
    emissiveIntensity: 0.1,
    roughness: 0.2,
  })
  const filament = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 10), filamentMat)
  filament.position.set(colX, bulbY - 0.05, colZ)
  g.add(filament)

  const bulbGlowMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  })
  const bulbGlow = new THREE.Mesh(new THREE.SphereGeometry(0.84, 12, 10), bulbGlowMat)
  bulbGlow.position.set(colX, bulbY, colZ)
  g.add(bulbGlow)

  // 6. 連向後方主配電拱門的發光電纜
  const cableLen = Math.max(1.2, pos.z - archZ)
  const cableMat = new THREE.MeshStandardMaterial({
    color: playerColor,
    emissive: playerColor,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  })
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, cableLen, 6), cableMat)
  cable.rotation.x = Math.PI / 2
  cable.position.set(colX, 0.08 - pos.y * 0.5, -cableLen / 2 - 0.2)
  g.add(cable)

  return {
    playerId: player.id,
    root: g,
    worldPos: pos.clone(),
    crankPivot,
    crankWorldPos: new THREE.Vector3(pos.x + crankX, pos.y + crankY, pos.z + crankZ + 0.25),
    bulbWorldPos: new THREE.Vector3(pos.x + colX, pos.y + bulbY, pos.z + colZ),
    energyBar,
    energyMat,
    bulbMesh,
    bulbMat,
    bulbGlow,
    bulbGlowMat,
    filamentMat,
    cableMat,
    leaderRing,
    flashPulse: 0,
    currentFill: 0.03,
  }
}

/** 巨型發光閃電招牌（置於主配電拱門頂端） */
function buildLightningEmblem(): THREE.Group {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.95,
    roughness: 0.2,
    flatShading: true,
  })
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, 0.28), mat)
  top.position.set(0.12, 0.42, 0)
  top.rotation.z = -0.35
  const bot = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.15, 0.28), mat)
  bot.position.set(-0.12, -0.38, 0)
  bot.rotation.z = -0.35
  g.add(top, bot)
  return g
}

/** 遠景亮燈城市剪影 */
function buildCitySkyline(random: () => number, winMats: THREE.MeshStandardMaterial[]): THREE.Group {
  const group = new THREE.Group()
  const buildingColors = [0x111936, 0x172247, 0x1b2754, 0x131d3d]
  const winColors = [0xfef08a, 0x7dd3fc, 0xfde047, 0x93c5fd]

  const count = 22
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1)
    const x = (t - 0.5) * 74 + (random() - 0.5) * 1.8
    const z = -26 - random() * 14
    const w = 2.4 + random() * 2.6
    const d = 2.4 + random() * 2.4
    const h = 7 + random() * 14

    const bldg = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      toonMat(buildingColors[i % buildingColors.length], 0.82, 0.08),
    )
    bldg.position.set(x, h / 2 - 1.2, z)
    group.add(bldg)

    // 每棟樓加幾排發光窗戶
    const wc = winColors[i % winColors.length]
    const wMat = new THREE.MeshStandardMaterial({
      color: wc,
      emissive: wc,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    })
    winMats.push(wMat)

    const rows = Math.min(6, Math.floor(h / 2.1))
    const cols = Math.max(2, Math.floor(w / 1.1))
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (random() < 0.32) continue
        const wx = x - w * 0.32 + (cols === 1 ? 0 : (c / (cols - 1)) * w * 0.64)
        const wy = 1.2 + r * 1.9
        if (wy > h - 1.8) continue
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.72), wMat)
        win.position.set(wx, wy, z + d / 2 + 0.04)
        group.add(win)
      }
    }
  }
  return group
}
