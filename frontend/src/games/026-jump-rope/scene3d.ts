import * as THREE from 'three'
import { three } from '@/sdk'

const ROPE_SEGMENTS = 32
const HAND_Y = 2.45
const ROPE_MIN_Y = 0.12
const ROPE_Z_AMP = 2.45
const ARM_RADIUS = 0.36

const RAINBOW_COLORS = [
  0xff4d6d, // 紅粉
  0xff8c1a, // 橘
  0xffd23f, // 黃
  0x4ade80, // 綠
  0x22d3ee, // 青
  0x3b82f6, // 藍
  0xc084fc, // 紫
]

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.62, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface RopeSegmentRef {
  mesh: THREE.Mesh
  mat: THREE.MeshStandardMaterial
  baseColor: THREE.Color
}

export interface CloudRef {
  mesh: THREE.Group
  speed: number
}

export interface FlagRef {
  mesh: THREE.Mesh
  phase: number
}

export interface JumpRingRef {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  pulse: number
}

export interface JumpRopeSceneRefs {
  root: THREE.Group
  playerX: number[]
  halfSpan: number
  leftArmPivot: THREE.Group
  rightArmPivot: THREE.Group
  leftLampMat: THREE.MeshStandardMaterial
  rightLampMat: THREE.MeshStandardMaterial
  ropeSegments: RopeSegmentRef[]
  ropeShadow: THREE.Mesh
  ropeShadowMat: THREE.MeshBasicMaterial
  cueLineMat: THREE.MeshBasicMaterial
  jumpRings: JumpRingRef[]
  clouds: CloudRef[]
  flags: FlagRef[]
  updateRope(phase: number, active: boolean): { sweepIntensity: number; yMid: number; zMid: number }
  updateAmbient(dt: number, t: number): void
  triggerJumpRing(index: number): void
  setRingOut(index: number): void
  setRingIn(index: number): void
  updateJumpRings(dt: number): void
}

/**
 * 建立 026 跳繩大賽專屬 3D 陽光校園大操場舞台：
 * - 紅土跑道與翠綠條紋草地、白色圍欄、校園看台、Low Poly 樹木、氣球柱、彩旗與白雲
 * - 左右兩座可愛 3D 旋轉甩繩機械臂柱
 * - 32 段彩虹立體長繩 + 地面動態陰影條 + 起跳線脈衝警示
 */
export function buildJumpRopeScene(playerCount: number, playerHexes: string[], random: () => number): JumpRopeSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, playerCount)

  // 1～8 人動態排布間距與長繩半寬
  const spacing = n <= 3 ? 2.5 : n <= 5 ? 2.25 : n <= 6 ? 2.05 : 1.88
  const playerX: number[] = []
  for (let i = 0; i < n; i++) {
    playerX.push((i - (n - 1) / 2) * spacing)
  }
  const halfSpan = Math.max(5.4, ((n - 1) * spacing) / 2 + 2.55)

  // ── 1. 翠綠校園大草地 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), toonMat(0x4ade80, 0.9, 0))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.06
  grass.receiveShadow = true
  root.add(grass)

  // 草地淺綠條紋（操場割草紋路）
  const stripeMat = toonMat(0x5eead4, 0.9, 0)
  stripeMat.color.setHex(0x65d97a)
  for (let i = -8; i <= 8; i += 2) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 120), stripeMat)
    strip.rotation.x = -Math.PI / 2
    strip.position.set(i * 4.2, -0.045, -10)
    strip.receiveShadow = true
    root.add(strip)
  }

  // ── 2. 紅土跑道主跳繩舞台 ──
  const trackW = halfSpan * 2 + 10
  const trackD = 12.5
  const track = new THREE.Mesh(new THREE.BoxGeometry(trackW, 0.16, trackD), toonMat(0xd96b43, 0.85, 0.02))
  track.position.set(0, -0.08, 0)
  track.receiveShadow = true
  root.add(track)

  // 跑道白色外框與分隔線
  const lineMat = toonMat(0xffffff, 0.5)
  for (const lz of [-trackD / 2 + 0.35, -3.2, 3.2, trackD / 2 - 0.35]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(trackW - 0.8, 0.16), lineMat)
    line.rotation.x = -Math.PI / 2
    line.position.set(0, 0.015, lz)
    line.receiveShadow = true
    root.add(line)
  }

  // 中央起跳基準線（隨繩子接近腳下亮起發光脈衝，強化起跳時機判讀）
  const cueLineMat = new THREE.MeshBasicMaterial({
    color: 0xfff8dc,
    transparent: true,
    opacity: 0.78,
  })
  const cueLine = new THREE.Mesh(new THREE.PlaneGeometry(halfSpan * 2 - 0.4, 0.28), cueLineMat)
  cueLine.rotation.x = -Math.PI / 2
  cueLine.position.set(0, 0.022, 0)
  root.add(cueLine)

  // 長繩地面動態陰影條（隨繩子高度與前後位置即時移動縮放）
  const ropeShadowMat = new THREE.MeshBasicMaterial({
    color: 0x1e293b,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  })
  const ropeShadow = new THREE.Mesh(new THREE.PlaneGeometry(halfSpan * 2, 0.52), ropeShadowMat)
  ropeShadow.rotation.x = -Math.PI / 2
  ropeShadow.position.set(0, 0.026, 0)
  root.add(ropeShadow)

  // ── 3. 選手腳下起跳發光環 ──
  const jumpRings: JumpRingRef[] = []
  for (let i = 0; i < n; i++) {
    const hex = playerHexes[i] ?? '#facc15'
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex),
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.78, 20), ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.set(playerX[i], 0.03, 0)
    root.add(ring)
    jumpRings.push({ mesh: ring, mat: ringMat, pulse: 0 })
  }

  // ── 4. 左右兩座可愛 3D 旋轉甩繩機械臂柱 ──
  const leftPostX = -halfSpan - 0.55
  const rightPostX = halfSpan + 0.55
  const leftRig = buildTurnerMachine(leftPostX, 1, 0xef4444, 0xfacc15)
  const rightRig = buildTurnerMachine(rightPostX, -1, 0x3b82f6, 0xfacc15)
  root.add(leftRig.group, rightRig.group)

  // ── 5. 32 段 3D 彩虹立體長繩 ──
  const ropeSegments: RopeSegmentRef[] = []
  const segGeo = new THREE.CylinderGeometry(0.11, 0.11, 1, 8)
  for (let i = 0; i < ROPE_SEGMENTS; i++) {
    const colorHex = RAINBOW_COLORS[i % RAINBOW_COLORS.length]
    const baseColor = new THREE.Color(colorHex)
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor.clone().multiplyScalar(0.18),
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.12,
      flatShading: true,
    })
    const mesh = new THREE.Mesh(segGeo, mat)
    mesh.castShadow = true
    root.add(mesh)
    ropeSegments.push({ mesh, mat, baseColor })
  }

  // ── 6. 校園圍欄（後方與左右兩側，不遮鏡頭）──
  const fenceBackZ = -8.6
  const fenceSpan = halfSpan + 9
  buildFenceLine(root, -fenceSpan, fenceSpan, fenceBackZ, true)
  buildFenceLine(root, fenceBackZ, 7.5, -fenceSpan, false)
  buildFenceLine(root, fenceBackZ, 7.5, fenceSpan, false)

  // ── 7. 校園司令台/記分背景牆（遠處後方增添校園運動會氛圍）──
  const stageBack = new THREE.Group()
  stageBack.position.set(0, 0, -14.5)
  const schoolBase = new THREE.Mesh(new THREE.BoxGeometry(16, 3.6, 3.2), toonMat(0xfef3c7, 0.72))
  schoolBase.position.y = 1.8
  schoolBase.castShadow = true
  schoolBase.receiveShadow = true
  stageBack.add(schoolBase)

  const roof = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.55, 3.8), toonMat(0xe11d48, 0.55))
  roof.position.y = 3.85
  roof.castShadow = true
  stageBack.add(roof)

  // 校園時鐘裝飾
  const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.18, 16), toonMat(0xffffff, 0.35))
  clockFace.rotation.x = Math.PI / 2
  clockFace.position.set(0, 2.35, 1.65)
  stageBack.add(clockFace)
  const clockRim = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.1, 8, 20), toonMat(0xfacc15, 0.3, 0.2))
  clockRim.position.set(0, 2.35, 1.72)
  stageBack.add(clockRim)
  const hand1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.08), toonMat(0x1e293b))
  hand1.position.set(0, 2.55, 1.78)
  const hand2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.08), toonMat(0x1e293b))
  hand2.position.set(0.18, 2.35, 1.78)
  stageBack.add(hand1, hand2)
  root.add(stageBack)

  // ── 8. 飄揚彩旗繩（橫跨操場後方上空）──
  const flags: FlagRef[] = []
  const poleX = halfSpan + 4.8
  for (const sx of [-poleX, poleX]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 7.6, 6), toonMat(0xf8fafc, 0.4))
    pole.position.set(sx, 3.8, -8.2)
    pole.castShadow = true
    root.add(pole)
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), toonMat(0xfacc15, 0.3))
    finial.position.set(sx, 7.75, -8.2)
    root.add(finial)
  }
  const flagCount = 16
  const triGeo = new THREE.ConeGeometry(0.42, 0.82, 3)
  triGeo.rotateZ(Math.PI)
  for (let i = 0; i < flagCount; i++) {
    const u = (i + 0.5) / flagCount
    const fx = THREE.MathUtils.lerp(-poleX + 0.5, poleX - 0.5, u)
    const sag = Math.sin(u * Math.PI) * 1.15
    const flag = new THREE.Mesh(triGeo, toonMat(FLAG_COLORS[i % FLAG_COLORS.length], 0.45))
    flag.position.set(fx, 7.2 - sag, -8.2)
    flag.castShadow = true
    root.add(flag)
    flags.push({ mesh: flag, phase: i * 0.55 })
  }

  // ── 9. 氣球柱與 Low Poly 樹木 ──
  root.add(three.createBalloonPost(-halfSpan - 2.9, -5.8, 0))
  root.add(three.createBalloonPost(halfSpan + 2.9, -5.8, 3))
  root.add(three.createBalloonPost(-halfSpan - 5.2, 2.5, 2))
  root.add(three.createBalloonPost(halfSpan + 5.2, 2.5, 4))

  const treeSpots: [number, number, number][] = [
    [-halfSpan - 7.5, -10.5, 1.35],
    [-halfSpan - 3.8, -14.5, 1.15],
    [halfSpan + 7.5, -10.5, 1.3],
    [halfSpan + 3.8, -14.5, 1.2],
    [-12, -20, 1.45],
    [12, -20, 1.4],
    [-halfSpan - 10, -2, 1.25],
    [halfSpan + 10, -2, 1.25],
  ]
  for (const [tx, tz, sc] of treeSpots) {
    root.add(three.createTree(tx, tz, sc))
  }

  // ── 10. 天空太陽與蓬鬆 Low Poly 白雲 ──
  const sunDisc = new THREE.Mesh(
    new THREE.IcosahedronGeometry(3.2, 1),
    new THREE.MeshBasicMaterial({ color: 0xfde047 }),
  )
  sunDisc.position.set(24, 24, -48)
  root.add(sunDisc)

  const clouds: CloudRef[] = []
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group()
    const cMat = toonMat(0xffffff, 0.9, 0)
    const puffs = [
      { x: 0, y: 0, z: 0, r: 1.7 },
      { x: -1.45, y: -0.25, z: 0.2, r: 1.25 },
      { x: 1.5, y: -0.2, z: -0.15, r: 1.3 },
      { x: 0.4, y: 0.7, z: 0.1, r: 1.1 },
    ]
    for (const pf of puffs) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(pf.r, 0), cMat)
      m.position.set(pf.x, pf.y, pf.z)
      cg.add(m)
    }
    cg.position.set(-44 + i * 13 + random() * 4, 15 + random() * 6, -24 - random() * 24)
    cg.scale.setScalar(0.85 + random() * 0.55)
    root.add(cg)
    clouds.push({ mesh: cg, speed: 0.7 + random() * 0.9 })
  }

  // 預先配置向量，避免每幀 GC
  const pA = new THREE.Vector3()
  const pB = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const upVec = new THREE.Vector3(0, 1, 0)
  const quat = new THREE.Quaternion()
  const flashColor = new THREE.Color(0xfffbeb)
  const tmpColor = new THREE.Color()

  const updateRope = (phase: number, active: boolean) => {
    const theta = phase * Math.PI * 2
    const cosT = Math.cos(theta)
    const sinT = Math.sin(theta)

    // 機械臂旋轉同步
    leftRig.armPivot.rotation.x = -theta
    rightRig.armPivot.rotation.x = -theta

    // 最低點（phase 接近 0 或 1）白金發光強度
    const distToBottom = Math.min(phase, 1 - phase)
    const sweepIntensity = active ? Math.max(0, 1 - distToBottom / 0.11) : 0
    const warnIntensity = active && phase > 0.76 ? (phase - 0.76) / 0.24 : 0

    // 機械臂頂部警示燈隨起跳時機閃亮
    const lampGlow = 0.25 + Math.max(sweepIntensity, warnIntensity) * 1.1
    leftRig.lampMat.emissiveIntensity = lampGlow
    rightRig.lampMat.emissiveIntensity = lampGlow

    // 繩子兩端與中點位置
    const handY = HAND_Y - cosT * ARM_RADIUS
    const handZ = -sinT * ARM_RADIUS
    const yMid = HAND_Y - cosT * (HAND_Y - ROPE_MIN_Y)
    const zMid = -sinT * ROPE_Z_AMP

    // 地面陰影條位置與透明度（越靠近地面越深越銳利）
    const heightRatio = Math.max(0, Math.min(1, (yMid - ROPE_MIN_Y) / (HAND_Y * 2 - ROPE_MIN_Y)))
    ropeShadow.position.z = zMid * 0.82
    ropeShadow.scale.set(1, 0.55 + heightRatio * 1.15, 1)
    ropeShadowMat.opacity = active ? 0.52 - heightRatio * 0.3 : 0.18

    // 中央起跳白線警示脈衝
    if (sweepIntensity > 0.1) {
      cueLineMat.color.setHex(0xfef08a)
      cueLineMat.opacity = 0.75 + sweepIntensity * 0.25
    } else if (warnIntensity > 0) {
      cueLineMat.color.setHex(0xff6b9d)
      cueLineMat.opacity = 0.65 + warnIntensity * 0.35
    } else {
      cueLineMat.color.setHex(0xffffff)
      cueLineMat.opacity = 0.68
    }

    // 更新 32 段彩虹長繩
    const endX = halfSpan
    for (let i = 0; i < ROPE_SEGMENTS; i++) {
      const seg = ropeSegments[i]
      const u0 = i / ROPE_SEGMENTS
      const u1 = (i + 1) / ROPE_SEGMENTS
      const arc0 = Math.sin(u0 * Math.PI)
      const arc1 = Math.sin(u1 * Math.PI)

      pA.set(THREE.MathUtils.lerp(-endX, endX, u0), handY + (yMid - handY) * arc0, handZ + (zMid - handZ) * arc0)
      pB.set(THREE.MathUtils.lerp(-endX, endX, u1), handY + (yMid - handY) * arc1, handZ + (zMid - handZ) * arc1)

      dir.subVectors(pB, pA)
      const len = Math.max(0.001, dir.length())
      seg.mesh.position.copy(pA).addScaledVector(dir, 0.5)
      seg.mesh.scale.set(1 + sweepIntensity * 0.28, len + 0.04, 1 + sweepIntensity * 0.28)
      quat.setFromUnitVectors(upVec, dir.normalize())
      seg.mesh.quaternion.copy(quat)

      // 經過最低點時亮白金光
      tmpColor.copy(seg.baseColor).lerp(flashColor, sweepIntensity * 0.85)
      seg.mat.color.copy(tmpColor)
      seg.mat.emissive.copy(tmpColor)
      seg.mat.emissiveIntensity = 0.22 + sweepIntensity * 1.35
    }

    return { sweepIntensity, yMid, zMid }
  }

  const updateAmbient = (dt: number, t: number) => {
    for (const f of flags) {
      f.mesh.rotation.x = Math.sin(t * 4.8 + f.phase) * 0.26
      f.mesh.rotation.z = Math.PI + Math.sin(t * 3.5 + f.phase) * 0.14
    }
    for (const cl of clouds) {
      cl.mesh.position.x += cl.speed * dt
      if (cl.mesh.position.x > 55) cl.mesh.position.x = -55
    }
  }

  const triggerJumpRing = (index: number) => {
    const r = jumpRings[index]
    if (!r) return
    r.pulse = 1
  }

  const setRingOut = (index: number) => {
    const r = jumpRings[index]
    if (!r) return
    r.mat.color.setHex(0xef4444)
    r.mat.opacity = 0.25
    r.pulse = 0
    r.mesh.scale.setScalar(0.85)
  }

  /** 晚到的封包證明準時跳過：地圈恢復成原本的顏色 */
  const setRingIn = (index: number) => {
    const r = jumpRings[index]
    if (!r) return
    r.mat.color.set(playerHexes[index] ?? '#facc15')
    r.mat.opacity = 0.55
    r.mesh.scale.setScalar(1)
  }

  const updateJumpRings = (dt: number) => {
    for (const r of jumpRings) {
      if (r.pulse > 0) {
        r.pulse = Math.max(0, r.pulse - dt * 2.8)
        const s = 1 + (1 - r.pulse) * 0.95
        r.mesh.scale.setScalar(s)
        r.mat.opacity = 0.45 + r.pulse * 0.55
      } else if (r.mat.opacity > 0.3) {
        r.mesh.scale.setScalar(1)
        r.mat.opacity = 0.5
      }
    }
  }

  // 初始化繩子到頭頂預備位置（phase = 0.5）
  updateRope(0.5, false)

  return {
    root,
    playerX,
    halfSpan,
    leftArmPivot: leftRig.armPivot,
    rightArmPivot: rightRig.armPivot,
    leftLampMat: leftRig.lampMat,
    rightLampMat: rightRig.lampMat,
    ropeSegments,
    ropeShadow,
    ropeShadowMat,
    cueLineMat,
    jumpRings,
    clouds,
    flags,
    updateRope,
    updateAmbient,
    triggerJumpRing,
    setRingOut,
    setRingIn,
    updateJumpRings,
  }
}

/** 建立左右旋轉甩繩機械臂柱 */
function buildTurnerMachine(x: number, inwardDir: 1 | -1, bodyHex: number, accentHex: number) {
  const group = new THREE.Group()
  group.position.set(x, 0, 0)

  // 厚實底座
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.12, 0.45, 8), toonMat(0x334155, 0.55))
  base.position.y = 0.225
  base.castShadow = true
  base.receiveShadow = true
  group.add(base)

  // 主塔柱
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.68, 2.55, 8), toonMat(bodyHex, 0.45))
  body.position.y = 1.65
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  // 可愛白色腰帶與眼睛（讓機器人充滿派對玩具感）
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.24, 8), toonMat(0xffffff, 0.4))
  belt.position.y = 1.55
  group.add(belt)

  for (const ex of [-0.18, 0.18]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), toonMat(0x0f172a, 0.2))
    eye.position.set(ex, 2.35, 0.48)
    group.add(eye)
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), toonMat(0xffffff, 0.1))
    shine.position.set(ex + 0.03, 2.39, 0.56)
    group.add(shine)
  }

  // 頂部發光警示球
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.54, 0.26, 8), toonMat(accentHex, 0.4))
  cap.position.y = 3.02
  group.add(cap)

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  })
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lampMat)
  lamp.position.y = 3.38
  group.add(lamp)

  // 馬達轉軸與旋轉搖臂（pivot 設於 HAND_Y，連接長繩端點）
  const armPivot = new THREE.Group()
  armPivot.position.set(inwardDir * 0.55, HAND_Y, 0)
  group.add(armPivot)

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.32, 10), toonMat(accentHex, 0.35, 0.2))
  hub.rotation.z = Math.PI / 2
  armPivot.add(hub)

  const crank = new THREE.Mesh(new THREE.BoxGeometry(0.14, ARM_RADIUS + 0.12, 0.16), toonMat(0xf8fafc, 0.35))
  crank.position.set(0, -ARM_RADIUS / 2, 0)
  crank.castShadow = true
  armPivot.add(crank)

  const handle = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), toonMat(0xff4d6d, 0.3))
  handle.position.set(0, -ARM_RADIUS, 0)
  armPivot.add(handle)

  return { group, armPivot, lampMat }
}

/** 建立校園白色圍欄 */
function buildFenceLine(root: THREE.Group, start: number, end: number, fixedCoord: number, alongX: boolean) {
  const fenceMat = toonMat(0xf8fafc, 0.6)
  const len = Math.abs(end - start)
  const count = Math.max(2, Math.floor(len / 2.2))
  const mid = (start + end) / 2

  // 兩根橫桿
  for (const ry of [0.55, 1.05]) {
    const rail = new THREE.Mesh(
      alongX ? new THREE.BoxGeometry(len, 0.12, 0.1) : new THREE.BoxGeometry(0.1, 0.12, len),
      fenceMat,
    )
    rail.position.set(alongX ? mid : fixedCoord, ry, alongX ? fixedCoord : mid)
    rail.castShadow = true
    root.add(rail)
  }

  // 直立柵欄柱
  for (let i = 0; i <= count; i++) {
    const pos = THREE.MathUtils.lerp(start, end, i / count)
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 0.16), fenceMat)
    post.position.set(alongX ? pos : fixedCoord, 0.675, alongX ? fixedCoord : pos)
    post.castShadow = true
    root.add(post)
  }
}
