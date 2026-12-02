import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import type { Outcome } from './logic'

const NEON_COLORS = [0x38bdf8, 0xf43f5e, 0xa855f7, 0x22d3ee, 0xfacc15, 0x4ade80]

function toonMat(color: number, roughness = 0.5, metalness = 0.12) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

function glowMat(color: number, emissiveIntensity = 0.9, roughness = 0.25) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity,
    roughness,
    metalness: 0.1,
    flatShading: true,
  })
}

export interface ArmStation {
  playerId: string
  playerColor: number
  root: THREE.Group
  /** 交握手臂的中心旋轉樞軸（世界座標可用於粒子生成） */
  armPivot: THREE.Group
  /** 交握拳頭核心（用來取得世界座標噴火花） */
  claspCore: THREE.Mesh
  claspMat: THREE.MeshStandardMaterial
  /** 玩家立體狀態邊框燈材質 */
  rimMat: THREE.MeshStandardMaterial
  /** 機械人胸口齒輪 */
  chestGear: THREE.Group
  /** 機械人頭部（輸了會歪頭） */
  robotHead: THREE.Group
  /** 機械人眼睛發光材質 */
  robotEyeMat: THREE.MeshStandardMaterial
  /** 機械人天線燈 */
  antennaMat: THREE.MeshStandardMaterial
  /** 3D 弧形張力表指標球 */
  gaugeNeedle: THREE.Mesh
  /** 弧形張力表半徑與高度 */
  gaugeRadius: number
  gaugeCenterY: number
  /** 獲勝浮空皇冠 */
  victoryCrown: THREE.Group
  /** 角色站立的世界座標 */
  charBasePos: THREE.Vector3
  /** 桌台世界座標中心 */
  worldPos: THREE.Vector3
}

export interface ArenaRefs {
  root: THREE.Group
  stations: Map<string, ArmStation>
  stationOrder: ArmStation[]
  /** 鏡頭建議位置與注視點 */
  idealCamPos: THREE.Vector3
  idealCamLook: THREE.Vector3
  /** 賽前運鏡起點 */
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  /** 更新舞台霓虹、聚光燈與觀眾歡呼 */
  updateAmbient(dt: number, t: number, intensity: number): void
  /** 更新單座角力台的機械臂角度、張力表、機器人反應與燈色 */
  updateStation(
    st: ArmStation,
    angle: number,
    outcome: Outcome,
    pushing: boolean,
    machinePower: number,
    t: number,
    dt: number,
  ): void
}

/**
 * 建立 3D 霓虹未來角力競技場：
 * - 1～4 人單排置中、5～8 人雙排階梯式不遮擋
 * - 每座角力台含金屬桌、玩家 3D 動物位、紅色金屬機械臂機器人、立體交握臂柱與發光弧形張力表
 * - 四周發光霓虹環、聚光燈柱、氣球柱與歡呼觀眾席
 */
export function buildRoboArena(players: RosterPlayer[], random: () => number): ArenaRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const twoRows = n > 4

  // ── 1. 科幻電競競技場圓形主舞台 ──
  const stageRadius = twoRows ? 17.5 : 15.5
  const floorBase = new THREE.Mesh(
    new THREE.CylinderGeometry(stageRadius, stageRadius + 1.4, 1.0, 32),
    toonMat(0x161b33, 0.55, 0.35),
  )
  floorBase.position.y = -0.5
  floorBase.receiveShadow = true
  root.add(floorBase)

  // 內圈深藍科技地板紋理
  const innerFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(stageRadius - 1.1, stageRadius - 1.1, 0.08, 24),
    toonMat(0x1e294b, 0.48, 0.25),
  )
  innerFloor.position.y = 0.02
  innerFloor.receiveShadow = true
  root.add(innerFloor)

  // 地板發光霓虹同心環
  const neonRings: { mat: THREE.MeshStandardMaterial; phase: number }[] = []
  for (const [rad, col, phase] of [
    [stageRadius - 0.35, 0x38bdf8, 0],
    [stageRadius - 2.6, 0xa855f7, 1.8],
    [stageRadius * 0.52, 0xf43f5e, 3.2],
  ] as [number, number, number][]) {
    const mat = glowMat(col, 0.85)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.14, 8, 48), mat)
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.06
    root.add(ring)
    neonRings.push({ mat, phase })
  }

  // 地板科技網格發光條
  const gridMat = glowMat(0x22d3ee, 0.35)
  for (let i = -3; i <= 3; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(stageRadius * 1.4, 0.03, 0.08), gridMat)
    strip.position.set(0, 0.06, i * 2.8)
    root.add(strip)
  }

  // ── 2. 雙排時的後排發光階梯高台 ──
  const backRowY = 1.65
  const backRowZ = -3.4
  const frontRowZ = twoRows ? 3.0 : 0.4
  if (twoRows) {
    const stepW = Math.min(24, Math.max(12, Math.floor(n / 2) * 5.2 + 2.4))
    const riser = new THREE.Mesh(
      new THREE.BoxGeometry(stepW, backRowY, 5.2),
      toonMat(0x1e2547, 0.5, 0.3),
    )
    riser.position.set(0, backRowY / 2, backRowZ)
    riser.castShadow = true
    riser.receiveShadow = true
    root.add(riser)

    const riserTrim = new THREE.Mesh(
      new THREE.BoxGeometry(stepW + 0.16, 0.14, 5.36),
      glowMat(0x38bdf8, 0.9),
    )
    riserTrim.position.set(0, backRowY - 0.05, backRowZ)
    root.add(riserTrim)
  }

  // ── 3. 四周霓虹能量拱柱、聚光燈柱與派對氣球柱 ──
  const spotlights: { mesh: THREE.Mesh; baseRotZ: number; phase: number }[] = []
  const pillarAngles = [-2.55, -1.95, -1.18, -0.58]
  pillarAngles.forEach((ang, idx) => {
    const r = stageRadius - 0.9
    const px = Math.cos(ang) * r
    const pz = Math.sin(ang) * r - 1.2
    const pGroup = new THREE.Group()
    pGroup.position.set(px, 0, pz)

    const colBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.44, 7.6, 6),
      toonMat(0x27304f, 0.4, 0.45),
    )
    colBody.position.y = 3.8
    colBody.castShadow = true
    pGroup.add(colBody)

    const accentColor = NEON_COLORS[idx % NEON_COLORS.length]
    for (const h of [1.6, 3.8, 6.0]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 6, 12), glowMat(accentColor, 1.1))
      band.rotation.x = Math.PI / 2
      band.position.y = h
      pGroup.add(band)
    }

    // 頂部聚光燈光束
    const beamMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 13, 12, 1, true), beamMat)
    beam.position.set(0, 7.6, 0)
    beam.geometry.translate(0, -6.5, 0)
    const baseRotZ = px > 0 ? 0.38 : -0.38
    beam.rotation.z = baseRotZ
    beam.rotation.x = 0.28
    pGroup.add(beam)
    spotlights.push({ mesh: beam, baseRotZ, phase: idx * 1.3 })

    root.add(pGroup)
  })

  // 派對氣球柱（左右舞台邊緣）
  root.add(three.createBalloonPost(-stageRadius + 2.4, twoRows ? 0.6 : -1.2, 0))
  root.add(three.createBalloonPost(stageRadius - 2.4, twoRows ? 0.6 : -1.2, 3))
  root.add(three.createBalloonPost(-stageRadius + 4.8, -stageRadius + 4.4, 1))
  root.add(three.createBalloonPost(stageRadius - 4.8, -stageRadius + 4.4, 4))

  // ── 4. 後方弧形霓虹看板與觀眾席 ──
  const archRing = new THREE.Mesh(
    new THREE.TorusGeometry(stageRadius * 0.72, 0.24, 8, 36, Math.PI),
    glowMat(0xf43f5e, 0.85),
  )
  archRing.position.set(0, 2.2, -stageRadius + 2.4)
  root.add(archRing)

  const spectators: { mesh: THREE.Group; baseY: number; phase: number }[] = []
  for (let tier = 0; tier < 2; tier++) {
    const r = stageRadius + 2.2 + tier * 2.1
    const yBase = 1.1 + tier * 1.4
    // 觀眾席階梯座
    const stand = new THREE.Mesh(
      new THREE.CylinderGeometry(r + 0.8, r + 1.1, 1.0, 24, 1, false, Math.PI * 0.68, Math.PI * 0.64),
      toonMat(0x1e1b4b, 0.7, 0.15),
    )
    stand.position.set(0, yBase - 0.5, -0.5)
    root.add(stand)

    const count = 14 + tier * 4
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1)
      const ang = Math.PI * (1.14 + t * 0.72) // 後方弧線
      const sx = Math.cos(ang) * r
      const sz = Math.sin(ang) * r - 0.5
      const spec = new THREE.Group()
      const col = NEON_COLORS[Math.floor(random() * NEON_COLORS.length)]
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.72, 6), toonMat(col, 0.5))
      body.position.y = 0.36
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), toonMat(0xfde68a, 0.55))
      head.position.y = 0.88
      spec.add(body, head)
      spec.position.set(sx, yBase, sz)
      spec.lookAt(0, yBase, 2)
      root.add(spec)
      spectators.push({ mesh: spec, baseY: yBase, phase: random() * Math.PI * 2 })
    }
  }

  // ── 5. 建立 1～8 座 3D 金屬角力台 ──
  const stations = new Map<string, ArmStation>()
  const stationOrder: ArmStation[] = []

  const frontCount = twoRows ? Math.ceil(n / 2) : n
  const backCount = twoRows ? n - frontCount : 0
  const spacingX = n <= 2 ? 5.8 : n === 3 ? 5.2 : 4.85

  players.forEach((p, idx) => {
    const isBack = twoRows && idx >= frontCount
    const rowIdx = isBack ? idx - frontCount : idx
    const rowTotal = isBack ? backCount : frontCount
    const x = (rowIdx - (rowTotal - 1) / 2) * spacingX
    const y = isBack ? backRowY : 0
    const z = isBack ? backRowZ : frontRowZ

    const st = createArmStation(p, x, y, z)
    root.add(st.root)
    stations.set(p.id, st)
    stationOrder.push(st)
  })

  // ── 6. 動態計算 1～8 人滿版鏡頭 ──
  const maxRow = Math.max(frontCount, backCount)
  const spanW = (maxRow - 1) * spacingX + 4.8
  let camY: number
  let camZ: number
  let lookY: number
  let lookZ: number

  if (!twoRows) {
    const dist = Math.max(8.4, spanW * 0.74)
    camY = 4.6 + spanW * 0.14
    camZ = frontRowZ + dist
    lookY = 1.65
    lookZ = frontRowZ - 0.3
  } else {
    const dist = Math.max(12.2, spanW * 0.78)
    camY = 8.4 + spanW * 0.13
    camZ = frontRowZ + dist * 0.92
    lookY = 2.05
    lookZ = -0.25
  }

  const idealCamPos = new THREE.Vector3(0, camY, camZ)
  const idealCamLook = new THREE.Vector3(0, lookY, lookZ)
  const introCamPos = new THREE.Vector3(spanW * 0.35, camY + 5.8, camZ + 5.5)
  const introCamLook = new THREE.Vector3(0, lookY + 0.4, lookZ - 0.6)

  return {
    root,
    stations,
    stationOrder,
    idealCamPos,
    idealCamLook,
    introCamPos,
    introCamLook,
    updateAmbient(_dt, t, intensity) {
      for (const r of neonRings) {
        r.mat.emissiveIntensity = 0.65 + 0.35 * Math.sin(t * 3.2 + r.phase)
      }
      for (const sp of spotlights) {
        sp.mesh.rotation.z = sp.baseRotZ + Math.sin(t * 1.35 + sp.phase) * 0.22
      }
      const amp = 0.14 + intensity * 0.24
      const freq = 4.4 + intensity * 5.2
      for (const s of spectators) {
        s.mesh.position.y = s.baseY + Math.abs(Math.sin(t * freq + s.phase)) * amp
      }
    },
    updateStation(st, angle, outcome, pushing, machinePower, t, dt) {
      const clamped = Math.max(0, Math.min(100, angle))
      // angle = 0 → 倒向玩家側 (+X 負側，也就是左倒 +rotZ)；100 → 壓倒機器側 (右倒 -rotZ)
      const targetRotZ = ((50 - clamped) / 50) * (Math.PI * 0.44)
      // 交鋒微震
      const jitter =
        outcome === 'playing'
          ? Math.sin(t * 38 + st.worldPos.x) * (pushing ? 0.045 : 0.015)
          : 0
      st.armPivot.rotation.z = THREE.MathUtils.lerp(
        st.armPivot.rotation.z,
        targetRotZ + jitter,
        Math.min(1, dt * 14 + 0.15),
      )

      // 3D 弧形張力表指標（左紅 0 → 上中 50 → 右綠 100）
      const gaugeTheta = Math.PI - (clamped / 100) * Math.PI
      st.gaugeNeedle.position.set(
        Math.cos(gaugeTheta) * st.gaugeRadius,
        st.gaugeCenterY + Math.sin(gaugeTheta) * st.gaugeRadius,
        -0.78,
      )

      // 機器人胸口齒輪轉速隨機器馬力提升
      if (outcome !== 'won') {
        st.chestGear.rotation.z -= dt * (1.8 + machinePower * 0.08)
      }

      // 機器人天線閃爍 & 眼睛/姿態反應
      const blink = Math.sin(t * 7.5 + st.worldPos.x) > 0
      if (outcome === 'won') {
        // 機器被壓倒：歪頭斷電
        st.robotHead.rotation.z = THREE.MathUtils.lerp(st.robotHead.rotation.z, -0.42, Math.min(1, dt * 8))
        st.robotHead.rotation.x = THREE.MathUtils.lerp(st.robotHead.rotation.x, 0.25, Math.min(1, dt * 8))
        st.robotEyeMat.color.setHex(0x334155)
        st.robotEyeMat.emissive.setHex(0x0f172a)
        st.robotEyeMat.emissiveIntensity = 0.1
        st.antennaMat.emissiveIntensity = 0.1
      } else if (outcome === 'lost') {
        // 機器獲勝：雙眼紅光大作
        st.robotHead.rotation.z = THREE.MathUtils.lerp(st.robotHead.rotation.z, 0.08, Math.min(1, dt * 8))
        st.robotEyeMat.color.setHex(0xff1744)
        st.robotEyeMat.emissive.setHex(0xff1744)
        st.robotEyeMat.emissiveIntensity = 1.5
        st.antennaMat.emissiveIntensity = blink ? 1.4 : 0.4
      } else {
        // 激戰中：機器人微晃發力
        st.robotHead.rotation.z = Math.sin(t * 5 + st.worldPos.x) * 0.06
        const redEye = clamped < 35
        st.robotEyeMat.color.setHex(redEye ? 0xff4d4d : 0x38bdf8)
        st.robotEyeMat.emissive.setHex(redEye ? 0xff1744 : 0x00e5ff)
        st.robotEyeMat.emissiveIntensity = 0.95 + (pushing ? 0.35 : 0)
        st.antennaMat.emissiveIntensity = blink ? 1.2 : 0.25
      }

      // 角力台底座邊框光色：獲勝金光 / 壓制反推綠光 / 危險或淘汰紅光 / 一般玩家色
      if (outcome === 'won') {
        st.rimMat.color.setHex(0xfacc15)
        st.rimMat.emissive.setHex(0xfacc15)
        st.rimMat.emissiveIntensity = 1.25
        st.claspMat.emissive.setHex(0xfacc15)
        st.claspMat.emissiveIntensity = 1.2
      } else if (outcome === 'lost') {
        st.rimMat.color.setHex(0xef4444)
        st.rimMat.emissive.setHex(0xef4444)
        st.rimMat.emissiveIntensity = 0.65 + 0.45 * Math.sin(t * 8)
        st.claspMat.emissive.setHex(0xff1744)
        st.claspMat.emissiveIntensity = 0.9
      } else if (clamped >= 62) {
        // 反推優勢亮綠光
        st.rimMat.color.setHex(0x4ade80)
        st.rimMat.emissive.setHex(0x22c55e)
        st.rimMat.emissiveIntensity = pushing ? 1.3 : 0.9
        st.claspMat.emissive.setHex(pushing ? 0xfde047 : 0x4ade80)
        st.claspMat.emissiveIntensity = pushing ? 1.4 : 0.75
      } else if (clamped <= 28) {
        // 危機紅光警示
        const pulse = 0.55 + 0.55 * Math.sin(t * 14)
        st.rimMat.color.setHex(0xff4d6d)
        st.rimMat.emissive.setHex(0xef4444)
        st.rimMat.emissiveIntensity = pulse
        st.claspMat.emissive.setHex(0xff4d6d)
        st.claspMat.emissiveIntensity = 0.9
      } else {
        st.rimMat.color.setHex(st.playerColor)
        st.rimMat.emissive.setHex(st.playerColor)
        st.rimMat.emissiveIntensity = pushing ? 1.15 : 0.65
        st.claspMat.emissive.setHex(pushing ? 0x38bdf8 : 0xfacc15)
        st.claspMat.emissiveIntensity = pushing ? 1.35 : 0.55
      }

      // 勝利皇冠浮空旋轉
      st.victoryCrown.visible = outcome === 'won'
      if (st.victoryCrown.visible) {
        st.victoryCrown.rotation.y += dt * 2.4
        st.victoryCrown.position.y = 3.55 + Math.sin(t * 4.5) * 0.14
      }
    },
  }
}

/** 建立單一座 3D 金屬角力台 + 右側紅色機械臂機器人 + 中央立體交握臂 + 3D 弧形張力表 */
function createArmStation(player: RosterPlayer, x: number, y: number, z: number): ArmStation {
  const root = new THREE.Group()
  root.position.set(x, y, z)
  const playerColor = new THREE.Color(player.hex).getHex()

  // ── 底座與霓虹邊框 ──
  const padBase = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 2.3), toonMat(0x1e293b, 0.45, 0.4))
  padBase.position.y = 0.12
  padBase.castShadow = true
  padBase.receiveShadow = true
  root.add(padBase)

  const rimMat = glowMat(playerColor, 0.75)
  const rimFrame = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.1, 2.42), rimMat)
  rimFrame.position.y = 0.22
  root.add(rimFrame)

  // ── 中央金屬角力桌 ──
  const tableTopY = 1.22
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.96, 8), toonMat(0x334155, 0.4, 0.55))
  leg.position.set(0, 0.68, 0)
  leg.castShadow = true
  root.add(leg)

  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.18, 1.32), toonMat(0x475569, 0.35, 0.55))
  tableTop.position.set(0, tableTopY, 0)
  tableTop.castShadow = true
  tableTop.receiveShadow = true
  root.add(tableTop)

  // 左側（危險壓倒墊 - 紅）與右側（勝利壓倒墊 - 綠金）
  const leftPad = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.92), toonMat(0xe11d48, 0.55))
  leftPad.position.set(-0.78, tableTopY + 0.12, 0)
  const rightPad = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.92), toonMat(0x22c55e, 0.55))
  rightPad.position.set(0.78, tableTopY + 0.12, 0)
  // 中央手肘鋼鐵樞紐座
  const elbowBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.16, 10), toonMat(0x0f172a, 0.3, 0.7))
  elbowBase.position.set(0, tableTopY + 0.14, 0)
  root.add(leftPad, rightPad, elbowBase)

  // ── 中央立體交握角力手臂柱 ──
  const armPivot = new THREE.Group()
  armPivot.position.set(0, tableTopY + 0.18, 0.06)
  root.add(armPivot)

  // 左側玩家能量臂
  const pArm = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.13, 0.92, 4, 8),
    toonMat(playerColor, 0.38, 0.15),
  )
  pArm.position.set(-0.1, 0.56, 0.03)
  pArm.rotation.z = -0.08
  pArm.castShadow = true
  armPivot.add(pArm)

  // 右側紅色液壓機械臂
  const rArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 1.05, 0.24),
    toonMat(0xdc2626, 0.32, 0.65),
  )
  rArm.position.set(0.11, 0.56, -0.03)
  rArm.rotation.z = 0.08
  rArm.castShadow = true
  armPivot.add(rArm)

  // 機械臂金色液壓桿
  const piston = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.84, 6),
    toonMat(0xfacc15, 0.25, 0.7),
  )
  piston.position.set(0.22, 0.52, -0.03)
  armPivot.add(piston)

  // 頂端發光交握拳頭核心
  const claspMat = glowMat(0xfacc15, 0.75)
  const claspCore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), claspMat)
  claspCore.position.set(0, 1.12, 0)
  claspCore.castShadow = true
  armPivot.add(claspCore)

  // ── 3D 弧形發光張力儀表（立於角力桌後方） ──
  const gaugeRadius = 1.28
  const gaugeCenterY = tableTopY + 0.25
  const segCount = 11
  for (let i = 0; i < segCount; i++) {
    const frac = i / (segCount - 1) // 0=左紅, 0.5=中黃, 1=右綠
    const theta = Math.PI - frac * Math.PI
    const col = frac < 0.35 ? 0xf43f5e : frac < 0.65 ? 0xfacc15 : 0x4ade80
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.12), glowMat(col, 0.85))
    seg.position.set(Math.cos(theta) * gaugeRadius, gaugeCenterY + Math.sin(theta) * gaugeRadius, -0.82)
    seg.rotation.z = theta - Math.PI / 2
    root.add(seg)
  }

  const gaugeNeedle = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), glowMat(0xffffff, 1.25))
  gaugeNeedle.position.set(0, gaugeCenterY + gaugeRadius, -0.78)
  root.add(gaugeNeedle)

  // ── 右側：霸氣紅色金屬機械臂機器人！ ──
  const robot = new THREE.Group()
  robot.position.set(1.38, 0.24, 0)
  root.add(robot)

  const redArmor = toonMat(0xdc2626, 0.32, 0.62)
  const darkMetal = toonMat(0x1e293b, 0.35, 0.72)
  const steelMat = toonMat(0x94a3b8, 0.3, 0.75)
  const goldMat = toonMat(0xf59e0b, 0.28, 0.68)

  // 機械底座履帶腳
  const rFoot = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.45, 0.88), darkMetal)
  rFoot.position.y = 0.225
  rFoot.castShadow = true
  robot.add(rFoot)

  // 紅色重裝甲軀幹
  const rTorso = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.05, 0.82), redArmor)
  rTorso.position.y = 0.98
  rTorso.castShadow = true
  robot.add(rTorso)

  // 霸氣雙肩甲
  for (const sz of [-0.48, 0.48]) {
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.32), darkMetal)
    shoulder.position.set(-0.08, 1.38, sz)
    shoulder.castShadow = true
    robot.add(shoulder)
  }

  // 胸口旋轉金屬齒輪
  const chestGear = new THREE.Group()
  chestGear.position.set(-0.46, 0.98, 0)
  chestGear.rotation.y = -Math.PI / 2
  const gearHub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 8), goldMat)
  gearHub.rotation.x = Math.PI / 2
  chestGear.add(gearHub)
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.09), steelMat)
    tooth.position.set(Math.cos(a) * 0.26, Math.sin(a) * 0.26, 0)
    tooth.rotation.z = a
    chestGear.add(tooth)
  }
  robot.add(chestGear)

  // 機械人連接手臂到桌面的前臂支架
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.2, 0.22), steelMat)
  strut.position.set(-0.62, 1.04, 0.08)
  strut.rotation.z = 0.18
  strut.castShadow = true
  robot.add(strut)

  // 機器人頭部
  const robotHead = new THREE.Group()
  robotHead.position.set(0, 1.72, 0)
  robot.add(robotHead)

  const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.66), redArmor)
  headBox.position.y = 0.22
  headBox.castShadow = true
  robotHead.add(headBox)

  // 發光目鏡（面向左側玩家 -X）
  const robotEyeMat = glowMat(0x00e5ff, 1.05)
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.5), robotEyeMat)
  visor.position.set(-0.33, 0.25, 0)
  robotHead.add(visor)

  // 天線與警示燈
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.34, 6), steelMat)
  antenna.position.set(0, 0.65, 0)
  robotHead.add(antenna)

  const antennaMat = glowMat(0xff1744, 1.1)
  const antBulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), antennaMat)
  antBulb.position.set(0, 0.85, 0)
  robotHead.add(antBulb)

  // ── 勝利浮空皇冠 ──
  const victoryCrown = new THREE.Group()
  victoryCrown.position.set(0, 3.55, 0)
  const crownRing = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.36, 0.28, 6), glowMat(0xfacc15, 0.65))
  victoryCrown.add(crownRing)
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 4), glowMat(0xfde047, 0.8))
    spike.position.set(Math.cos(a) * 0.36, 0.22, Math.sin(a) * 0.36)
    victoryCrown.add(spike)
  }
  victoryCrown.visible = false
  root.add(victoryCrown)

  const worldPos = new THREE.Vector3(x, y, z)
  const charBasePos = new THREE.Vector3(x - 1.38, y + 0.24, z)

  return {
    playerId: player.id,
    playerColor,
    root,
    armPivot,
    claspCore,
    claspMat,
    rimMat,
    chestGear,
    robotHead,
    robotEyeMat,
    antennaMat,
    gaugeNeedle,
    gaugeRadius,
    gaugeCenterY,
    victoryCrown,
    charBasePos,
    worldPos,
  }
}
