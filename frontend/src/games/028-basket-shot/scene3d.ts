import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

export const SHOOTER_Z = 3.8
export const POWER_RANGE_Z = 8.0 // power=0 在 SHOOTER_Z，power=1 在 SHOOTER_Z - 8.0
export const RIM_Y = 3.35
export const RIM_RADIUS = 0.46
export const BALL_RADIUS = 0.27

/** 將 0..1 的力道映射到 3D 球場的 Z 座標（越小越遠） */
export function powerToZ(power: number): number {
  return SHOOTER_Z - Math.max(0, Math.min(1, power)) * POWER_RANGE_Z
}

export interface LaneRefs {
  playerId: string
  x: number
  hoopRig: THREE.Group
  netGroup: THREE.Group
  boardGlowMat: THREE.MeshStandardMaterial
  idealStrip: THREE.Mesh
  ball: THREE.Mesh
  ballMat: THREE.MeshStandardMaterial
  netSwing: number
  glowTimer: number
  glowColor: number
}

export interface CourtSceneRefs {
  root: THREE.Group
  lanes: Map<string, LaneRefs>
  laneSpacing: number
  totalWidth: number
  updateAmbient(dt: number, t: number, excited: boolean): void
  updateHoopPositions(shownIdeal: number): void
  triggerImpact(playerId: string, kind: 'swish' | 'make' | 'rim-in' | 'rim-out'): void
}

const DECOR_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.62, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

/** 繪製帶經典黑線紋路的 3D 橘色籃球貼圖 */
function createBasketballTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = '#f97316'
    g.fillRect(0, 0, 256, 128)
    // 皮革微微亮暗漸層
    const grad = g.createLinearGradient(0, 0, 0, 128)
    grad.addColorStop(0, 'rgba(255,255,255,0.16)')
    grad.addColorStop(0.5, 'rgba(255,255,255,0)')
    grad.addColorStop(1, 'rgba(124,45,18,0.22)')
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 128)

    g.strokeStyle = '#1f130a'
    g.lineWidth = 4.5
    // 赤道橫線
    g.beginPath()
    g.moveTo(0, 64)
    g.lineTo(256, 64)
    g.stroke()
    // 兩條經線
    for (const x of [64, 192]) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, 128)
      g.stroke()
    }
    // 經典弧形側線
    g.beginPath()
    g.arc(64, 64, 42, -Math.PI * 0.42, Math.PI * 0.42)
    g.stroke()
    g.beginPath()
    g.arc(192, 64, 42, Math.PI * 0.58, Math.PI * 1.42)
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** 繪製街頭鐵絲網半透明格紋貼圖 */
function createFenceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    g.clearRect(0, 0, 64, 64)
    g.strokeStyle = 'rgba(226, 232, 240, 0.58)'
    g.lineWidth = 2.5
    g.beginPath()
    g.moveTo(0, 32)
    g.lineTo(32, 0)
    g.lineTo(64, 32)
    g.lineTo(32, 64)
    g.closePath()
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

/** 建立透明感白底紅框籃板 + 橘色籃圈 + 立體白色球網 */
function buildHoopRig(playerHex: string) {
  const rig = new THREE.Group()
  const accentColor = new THREE.Color(playerHex).getHex()

  // 滑軌底座與防撞護墊（位於籃框正後方 z = -0.85）
  const baseZ = -0.85
  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 1.3), toonMat(0x1e293b, 0.5, 0.25))
  basePlate.position.set(0, 0.12, baseZ - 0.1)
  basePlate.castShadow = true
  basePlate.receiveShadow = true
  rig.add(basePlate)

  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.65, 0.56), toonMat(accentColor, 0.45))
  pad.position.set(0, 1.02, baseZ)
  pad.castShadow = true
  pad.receiveShadow = true
  rig.add(pad)

  // 護墊白色斜條紋裝飾
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.2, 0.58), toonMat(0xffffff, 0.4))
  stripe.position.set(0, 1.38, baseZ)
  rig.add(stripe)

  // 金屬主立柱與斜撐臂
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.85, 8), toonMat(0x334155, 0.35, 0.45))
  pole.position.set(0, 2.05, baseZ)
  pole.castShadow = true
  rig.add(pole)

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.58), toonMat(0x334155, 0.35, 0.45))
  arm.position.set(0, RIM_Y + 0.45, baseZ + 0.26)
  arm.castShadow = true
  rig.add(arm)

  // 透明感白底籃板（位於 z = -0.52）
  const boardZ = -0.52
  const boardW = 2.05
  const boardH = 1.42
  const boardY = RIM_Y + 0.58

  const boardGlass = new THREE.Mesh(
    new THREE.BoxGeometry(boardW, boardH, 0.08),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.08,
      transparent: true,
      opacity: 0.78,
    }),
  )
  boardGlass.position.set(0, boardY, boardZ)
  boardGlass.castShadow = true
  rig.add(boardGlass)

  // 籃板紅色外框（上下左右 4 條）
  const redMat = toonMat(0xef4444, 0.35, 0.1)
  const borderT = 0.08
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.08, borderT, 0.11), redMat)
  topBar.position.set(0, boardY + boardH / 2, boardZ)
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.08, borderT, 0.11), redMat)
  botBar.position.set(0, boardY - boardH / 2, boardZ)
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(borderT, boardH, 0.11), redMat)
  leftBar.position.set(-boardW / 2, boardY, boardZ)
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(borderT, boardH, 0.11), redMat)
  rightBar.position.set(boardW / 2, boardY, boardZ)
  rig.add(topBar, botBar, leftBar, rightBar)

  // 籃板內紅框（瞄準方框）
  const innerW = 0.76
  const innerH = 0.54
  const innerY = RIM_Y + 0.32
  const inTop = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.055, 0.11), redMat)
  inTop.position.set(0, innerY + innerH / 2, boardZ + 0.01)
  const inBot = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.055, 0.11), redMat)
  inBot.position.set(0, innerY - innerH / 2, boardZ + 0.01)
  const inL = new THREE.Mesh(new THREE.BoxGeometry(0.055, innerH, 0.11), redMat)
  inL.position.set(-innerW / 2, innerY, boardZ + 0.01)
  const inR = new THREE.Mesh(new THREE.BoxGeometry(0.055, innerH, 0.11), redMat)
  inR.position.set(innerW / 2, innerY, boardZ + 0.01)
  rig.add(inTop, inBot, inL, inR)

  // 籃板頂部狀態發光燈條（進球閃金/綠光）
  const boardGlowMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  })
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(boardW * 0.84, 0.14, 0.14), boardGlowMat)
  lightBar.position.set(0, boardY + boardH / 2 + 0.13, boardZ)
  rig.add(lightBar)

  // 橘色金屬籃圈（中心位於 0, RIM_Y, 0）
  const rimBracket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.18), toonMat(0xea580c, 0.3, 0.35))
  rimBracket.position.set(0, RIM_Y, -RIM_RADIUS - 0.02)
  rig.add(rimBracket)

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(RIM_RADIUS, 0.055, 8, 22),
    new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.3, metalness: 0.35 }),
  )
  rim.rotation.x = Math.PI / 2
  rim.position.set(0, RIM_Y, 0)
  rim.castShadow = true
  rig.add(rim)

  // 立體白色球網（樞紐設在籃圈中心，方便整體擺動與伸縮）
  const netGroup = new THREE.Group()
  netGroup.position.set(0, RIM_Y, 0)
  const netMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.65,
    transparent: true,
    opacity: 0.92,
  })
  const strands = 10
  const netLen = 0.72
  const topR = RIM_RADIUS * 0.94
  const botR = RIM_RADIUS * 0.56
  for (let i = 0; i < strands; i++) {
    const a1 = (i / strands) * Math.PI * 2
    const a2 = ((i + 1) / strands) * Math.PI * 2
    const pTop = new THREE.Vector3(Math.cos(a1) * topR, 0, Math.sin(a1) * topR)
    const pBotA = new THREE.Vector3(Math.cos(a2) * botR, -netLen, Math.sin(a2) * botR)
    const pBotB = new THREE.Vector3(Math.cos(a1 - (Math.PI * 2) / strands) * botR, -netLen, Math.sin(a1 - (Math.PI * 2) / strands) * botR)
    for (const pBot of [pBotA, pBotB]) {
      const dir = new THREE.Vector3().subVectors(pBot, pTop)
      const len = dir.length()
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, len, 4), netMat)
      cord.position.copy(pTop).addScaledVector(dir, 0.5)
      cord.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
      netGroup.add(cord)
    }
  }
  // 球網底部束口白環
  const netBotRing = new THREE.Mesh(new THREE.TorusGeometry(botR, 0.018, 6, 16), netMat)
  netBotRing.rotation.x = Math.PI / 2
  netBotRing.position.y = -netLen
  netGroup.add(netBotRing)
  rig.add(netGroup)

  return { rig, netGroup, boardGlowMat }
}

/** 建立低多邊形雲朵 */
function createCloud(scale = 1): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0xffffff, 0.85)
  const puffs = [
    { x: 0, y: 0, z: 0, r: 1.5 },
    { x: -1.2, y: -0.2, z: 0.2, r: 1.05 },
    { x: 1.3, y: -0.15, z: -0.1, r: 1.15 },
    { x: 0.4, y: 0.65, z: 0.15, r: 0.95 },
  ]
  for (const p of puffs) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(p.r, 0), mat)
    m.position.set(p.x, p.y, p.z)
    g.add(m)
  }
  g.scale.setScalar(scale)
  return g
}

/** 建立 3D 陽光街頭籃球派對球場 */
export function buildStreetCourt(players: RosterPlayer[], random: () => number): CourtSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)

  // 依人數動態調整球道間距（1～4 人寬敞，5～8 人緊湊橫排且零遮擋）
  const laneSpacing = n <= 2 ? 4.8 : n <= 4 ? 4.3 : n <= 6 ? 3.7 : 3.25
  const totalWidth = Math.max(8, (n - 1) * laneSpacing + 4.4)
  const courtHalfW = totalWidth / 2 + 2.2

  // 1. 外圍草地廣場
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), toonMat(0x4ade80, 0.88))
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.08
  grass.receiveShadow = true
  root.add(grass)

  // 2. 柏油街頭人行道外框
  const asphalt = new THREE.Mesh(
    new THREE.BoxGeometry(courtHalfW * 2 + 5.0, 0.12, 18.6),
    toonMat(0x475569, 0.85),
  )
  asphalt.position.set(0, -0.05, 0.2)
  asphalt.receiveShadow = true
  root.add(asphalt)

  // 3. 活潑彩繪街頭籃球場主地板（暖珊瑚橘 + 湖水藍禁區風格）
  const courtMain = new THREE.Mesh(
    new THREE.BoxGeometry(courtHalfW * 2, 0.1, 14.4),
    toonMat(0xf59e0b, 0.72),
  )
  courtMain.position.set(0, -0.01, 0.2)
  courtMain.receiveShadow = true
  root.add(courtMain)

  // 後半場湖水藍彩繪區
  const paintZone = new THREE.Mesh(
    new THREE.BoxGeometry(courtHalfW * 2 - 0.8, 0.11, 7.2),
    toonMat(0x0284c7, 0.68),
  )
  paintZone.position.set(0, -0.005, -2.5)
  paintZone.receiveShadow = true
  root.add(paintZone)

  // 球場白色邊線與投籃起跳線
  const lineMat = toonMat(0xffffff, 0.5)
  const frontLine = new THREE.Mesh(new THREE.BoxGeometry(courtHalfW * 2 - 0.6, 0.03, 0.14), lineMat)
  frontLine.position.set(0, 0.045, SHOOTER_Z + 1.2)
  const shootLine = new THREE.Mesh(new THREE.BoxGeometry(courtHalfW * 2 - 0.6, 0.03, 0.12), lineMat)
  shootLine.position.set(0, 0.045, SHOOTER_Z - 0.65)
  const backLine = new THREE.Mesh(new THREE.BoxGeometry(courtHalfW * 2 - 0.6, 0.03, 0.14), lineMat)
  backLine.position.set(0, 0.045, -6.5)
  const leftLine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 12.1), lineMat)
  leftLine.position.set(-courtHalfW + 0.35, 0.045, -0.5)
  const rightLine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 12.1), lineMat)
  rightLine.position.set(courtHalfW - 0.35, 0.045, -0.5)
  root.add(frontLine, shootLine, backLine, leftLine, rightLine)

  // 4. 四周街頭鐵絲網圍欄（後側與左右兩側）
  const fenceTex = createFenceTexture()
  const fenceBackW = courtHalfW * 2 + 2.4
  const fenceBackTex = fenceTex.clone()
  fenceBackTex.needsUpdate = true
  fenceBackTex.repeat.set(Math.round(fenceBackW * 1.4), 5)
  const fenceMatBack = new THREE.MeshBasicMaterial({
    map: fenceBackTex,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const fenceH = 3.8
  const backFenceZ = -7.2
  const backFence = new THREE.Mesh(new THREE.PlaneGeometry(fenceBackW, fenceH), fenceMatBack)
  backFence.position.set(0, fenceH / 2, backFenceZ)
  root.add(backFence)

  const postMat = toonMat(0x334155, 0.4, 0.4)
  const topRailBack = new THREE.Mesh(new THREE.BoxGeometry(fenceBackW, 0.12, 0.12), postMat)
  topRailBack.position.set(0, fenceH, backFenceZ)
  root.add(topRailBack)

  const postCount = Math.max(5, Math.ceil(fenceBackW / 3.8))
  for (let i = 0; i <= postCount; i++) {
    const px = -fenceBackW / 2 + (i / postCount) * fenceBackW
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, fenceH + 0.2, 6), postMat)
    p.position.set(px, fenceH / 2, backFenceZ)
    p.castShadow = true
    root.add(p)
  }

  // 左右側圍欄
  const sideLen = 14.5
  const sideTex = fenceTex.clone()
  sideTex.needsUpdate = true
  sideTex.repeat.set(Math.round(sideLen * 1.4), 5)
  const fenceMatSide = new THREE.MeshBasicMaterial({
    map: sideTex,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  for (const side of [-1, 1]) {
    const sx = side * (courtHalfW + 1.2)
    const sf = new THREE.Mesh(new THREE.PlaneGeometry(sideLen, fenceH), fenceMatSide)
    sf.rotation.y = Math.PI / 2
    sf.position.set(sx, fenceH / 2, backFenceZ + sideLen / 2)
    root.add(sf)
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, sideLen), postMat)
    rail.position.set(sx, fenceH, backFenceZ + sideLen / 2)
    root.add(rail)
    for (let k = 0; k <= 3; k++) {
      const pz = backFenceZ + (k / 3) * sideLen
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, fenceH + 0.2, 6), postMat)
      p.position.set(sx, fenceH / 2, pz)
      root.add(p)
    }
  }

  // 5. 後方階梯觀眾席與 Low Poly 派對小觀眾
  const spectators: { mesh: THREE.Group; baseY: number; phase: number }[] = []
  const standW = Math.min(34, fenceBackW + 2)
  for (let row = 0; row < 3; row++) {
    const benchY = 0.65 + row * 1.05
    const benchZ = backFenceZ - 2.0 - row * 1.35
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(standW, 0.95 + row * 1.0, 1.3),
      toonMat(row % 2 === 0 ? 0x1e293b : 0x334155, 0.72),
    )
    step.position.set(0, (0.95 + row * 1.0) / 2, benchZ)
    step.receiveShadow = true
    root.add(step)

    const count = Math.floor(standW / 1.9)
    for (let j = 0; j < count; j++) {
      if (random() < 0.22) continue
      const sx = -standW / 2 + 1.1 + j * 1.9 + (random() - 0.5) * 0.45
      const sp = new THREE.Group()
      const shirtColor = DECOR_COLORS[Math.floor(random() * DECOR_COLORS.length)]
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.68, 6), toonMat(shirtColor, 0.55))
      body.position.y = 0.34
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), toonMat(0xfde68a, 0.6))
      head.position.y = 0.86
      sp.add(body, head)
      const baseY = benchY + 0.32
      sp.position.set(sx, baseY, benchZ)
      root.add(sp)
      spectators.push({ mesh: sp, baseY, phase: random() * Math.PI * 2 })
    }
  }

  // 6. 派對樹木、氣球柱與彩旗串
  const treeXs = [-courtHalfW - 4.2, -courtHalfW - 6.8, -courtHalfW - 3.6, courtHalfW + 4.2, courtHalfW + 6.8, courtHalfW + 3.6]
  const treeZs = [-5.5, 1.0, 6.2, -5.5, 1.0, 6.2]
  treeXs.forEach((tx, idx) => {
    root.add(three.createTree(tx, treeZs[idx], 1.05 + (idx % 3) * 0.22))
  })
  root.add(three.createTree(-courtHalfW * 0.6, backFenceZ - 7.5, 1.35))
  root.add(three.createTree(courtHalfW * 0.6, backFenceZ - 7.5, 1.4))

  root.add(three.createBalloonPost(-courtHalfW - 1.5, -5.6, 0))
  root.add(three.createBalloonPost(courtHalfW + 1.5, -5.6, 2))
  root.add(three.createBalloonPost(-courtHalfW - 1.5, 4.8, 4))
  root.add(three.createBalloonPost(courtHalfW + 1.5, 4.8, 1))

  // 上空派對三角彩旗串（橫跨後排圍欄上方）
  const flags: { mesh: THREE.Mesh; phase: number }[] = []
  const flagCount = Math.max(10, Math.floor(fenceBackW / 1.4))
  const ropeY = fenceH + 1.3
  const rope = new THREE.Mesh(new THREE.BoxGeometry(fenceBackW, 0.05, 0.05), toonMat(0xffffff, 0.5))
  rope.position.set(0, ropeY, backFenceZ + 0.1)
  root.add(rope)
  for (let i = 0; i < flagCount; i++) {
    const fx = -fenceBackW / 2 + ((i + 0.5) / flagCount) * fenceBackW
    const tri = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.64, 3),
      toonMat(DECOR_COLORS[i % DECOR_COLORS.length], 0.45),
    )
    tri.rotation.x = Math.PI
    tri.position.set(fx, ropeY - 0.34, backFenceZ + 0.12)
    root.add(tri)
    flags.push({ mesh: tri, phase: i * 0.55 })
  }

  // 7. 晴空 Low Poly 飄動白雲
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  for (let i = 0; i < 7; i++) {
    const cl = createCloud(1.1 + random() * 0.9)
    cl.position.set(-45 + i * 16 + random() * 5, 14 + random() * 6, -24 - random() * 18)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.7 + random() * 0.8 })
  }

  // 8. 為每位玩家建立專屬 3D 投籃道、滑軌、籃球架與 3D 籃球
  const lanes = new Map<string, LaneRefs>()
  const ballTex = createBasketballTexture()
  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 16, 12)
  const railMat = toonMat(0x64748b, 0.35, 0.45)

  players.forEach((p, i) => {
    const x = (i - (n - 1) / 2) * laneSpacing
    const playerColor = new THREE.Color(p.hex).getHex()

    // 專屬發光球道底條
    const laneStrip = new THREE.Mesh(
      new THREE.BoxGeometry(laneSpacing * 0.72, 0.03, 9.6),
      new THREE.MeshStandardMaterial({
        color: playerColor,
        roughness: 0.65,
        transparent: true,
        opacity: 0.22,
      }),
    )
    laneStrip.position.set(x, 0.045, 0.0)
    laneStrip.receiveShadow = true
    root.add(laneStrip)

    // 投籃站位圓圈
    const standRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 6, 18), toonMat(playerColor, 0.4))
    standRing.rotation.x = Math.PI / 2
    standRing.position.set(x, 0.06, SHOOTER_Z)
    root.add(standRing)

    // 籃架地面雙金屬滑軌（讓籃框前後移動有實體機械軌道感）
    for (const rx of [-0.46, 0.46]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 4.6), railMat)
      rail.position.set(x + rx, 0.06, -2.0)
      rail.receiveShadow = true
      root.add(rail)
    }

    // 地板上對齊籃框的發光理想位置條
    const idealStrip = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.05, 0.24),
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xfacc15,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      }),
    )
    idealStrip.position.set(x, 0.065, powerToZ(0.625))
    root.add(idealStrip)

    // 專屬 3D 籃球架
    const { rig, netGroup, boardGlowMat } = buildHoopRig(p.hex)
    rig.position.set(x, 0, powerToZ(0.625))
    root.add(rig)

    // 專屬 3D 橘色黑線籃球
    const ballMat = new THREE.MeshStandardMaterial({
      map: ballTex,
      roughness: 0.55,
      metalness: 0.04,
      emissive: 0x000000,
      emissiveIntensity: 0,
    })
    const ball = new THREE.Mesh(ballGeo, ballMat)
    ball.castShadow = true
    ball.position.set(x + 0.34, 1.25, SHOOTER_Z - 0.32)
    root.add(ball)

    lanes.set(p.id, {
      playerId: p.id,
      x,
      hoopRig: rig,
      netGroup,
      boardGlowMat,
      idealStrip,
      ball,
      ballMat,
      netSwing: 0,
      glowTimer: 0,
      glowColor: playerColor,
    })
  })

  return {
    root,
    lanes,
    laneSpacing,
    totalWidth,

    updateAmbient(dt, t, excited) {
      const amp = excited ? 0.35 : 0.1
      const freq = excited ? 9.2 : 3.8
      for (const sp of spectators) {
        sp.mesh.position.y = sp.baseY + Math.abs(Math.sin(t * freq + sp.phase)) * amp
      }
      for (const f of flags) {
        f.mesh.rotation.z = Math.sin(t * 4.2 + f.phase) * 0.24
      }
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > 55) cl.mesh.position.x = -55
      }

      // 更新每座球網擺動與籃板燈條閃光
      lanes.forEach((lane) => {
        if (lane.netSwing > 0.005) {
          lane.netSwing = Math.max(0, lane.netSwing - dt * 1.9)
          const sw = lane.netSwing
          lane.netGroup.rotation.z = Math.sin(t * 28) * sw * 0.38
          lane.netGroup.rotation.x = Math.cos(t * 22) * sw * 0.28
          lane.netGroup.scale.set(1 + sw * 0.22, 1 - sw * 0.14, 1 + sw * 0.22)
        } else {
          lane.netGroup.rotation.set(0, 0, 0)
          lane.netGroup.scale.set(1, 1, 1)
        }

        if (lane.glowTimer > 0) {
          lane.glowTimer = Math.max(0, lane.glowTimer - dt)
          const pulse = 0.7 + 0.6 * Math.sin(t * 24)
          lane.boardGlowMat.color.setHex(lane.glowColor)
          lane.boardGlowMat.emissive.setHex(lane.glowColor)
          lane.boardGlowMat.emissiveIntensity = lane.glowTimer > 0 ? pulse : 0.35
        } else {
          lane.boardGlowMat.emissiveIntensity = 0.35
        }
      })
    },

    updateHoopPositions(shownIdeal) {
      const z = powerToZ(shownIdeal)
      lanes.forEach((lane) => {
        lane.hoopRig.position.z = z
        lane.idealStrip.position.z = z
      })
    },

    triggerImpact(playerId, kind) {
      const lane = lanes.get(playerId)
      if (!lane) return
      if (kind === 'swish') {
        lane.netSwing = 1.0
        lane.glowColor = 0xfacc15
        lane.glowTimer = 0.95
      } else if (kind === 'make' || kind === 'rim-in') {
        lane.netSwing = 0.72
        lane.glowColor = 0x4ade80
        lane.glowTimer = 0.75
      } else {
        lane.glowColor = 0xef4444
        lane.glowTimer = 0.45
      }
    },
  }
}
