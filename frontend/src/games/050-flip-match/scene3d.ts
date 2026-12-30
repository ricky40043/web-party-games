import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { cellLabel, COLS, ROWS } from './logic'

export const TABLE_TOP_Y = 1.48
export const CARD_W = 2.02
export const CARD_D = 1.82
export const CARD_T = 0.14
export const CARD_GAP_X = 0.28
export const CARD_GAP_Z = 0.26

const DECOR_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.55, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

/** 牌正面貼在牌底、朝外：整張牌繞 Z 軸翻 180° 後，圖案朝上而且不鏡像。寫成 -π/2 會朝牌身內側，翻開只看得到牌邊的顏色 */
export const CARD_FRONT_ROTATION = new THREE.Euler(Math.PI / 2, 0, Math.PI)

export interface Card3D {
  cell: number
  group: THREE.Group
  basePos: THREE.Vector3
  edgeMat: THREE.MeshStandardMaterial
  frontMat: THREE.MeshBasicMaterial
  backMat: THREE.MeshBasicMaterial
  glowRing: THREE.Mesh
  glowMat: THREE.MeshBasicMaterial
  /** 0 = 蓋著（背面朝上），1 = 翻開（正面朝上） */
  flipProgress: number
  /** 配對成功彈跳時間戳 */
  matchAt: number
  /** 記錄最後畫在正面的 owner，避免重複重繪紋理 */
  renderedOwner: string | null
  renderedMiss: boolean
}

export interface PlayerSlot3D {
  playerId: string
  basePos: THREE.Vector3
  activePos: THREE.Vector3
  facing: number
  haloGroup: THREE.Group
  haloRing: THREE.Mesh
  haloDiscMat: THREE.MeshBasicMaterial
}

export interface MagicHallRefs {
  root: THREE.Group
  cards: Card3D[]
  playerSlots: Map<string, PlayerSlot3D>
  tableRimMat: THREE.MeshStandardMaterial
  crystals: { mesh: THREE.Mesh; baseY: number; phase: number }[]
  stars: { mesh: THREE.Mesh; baseY: number; phase: number; speed: number }[]
  bulbs: { mat: THREE.MeshStandardMaterial; phase: number }[]
  tableCenter: THREE.Vector3
  updateCardFront(cell: number, symbol: string, owner: RosterPlayer | undefined, miss: boolean): void
  updateAmbient(dt: number, t: number, excited: boolean): void
}

/** 繪製卡片背面紋理（深紫魔法牌背 + 金框 + 超清晰座標 A1..D5） */
function createBackTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const g = canvas.getContext('2d')
  if (g) {
    // 深紫魔法漸層底
    const grad = g.createLinearGradient(0, 0, 256, 256)
    grad.addColorStop(0, '#5b3fd1')
    grad.addColorStop(0.5, '#4328a8')
    grad.addColorStop(1, '#2b1975')
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 256)

    // 菱形魔法底紋
    g.strokeStyle = 'rgba(255, 224, 130, 0.14)'
    g.lineWidth = 3
    for (let i = -256; i < 512; i += 32) {
      g.beginPath()
      g.moveTo(i, 0)
      g.lineTo(i + 256, 256)
      g.stroke()
      g.beginPath()
      g.moveTo(i + 256, 0)
      g.lineTo(i, 256)
      g.stroke()
    }

    // 雙層金色邊框
    g.strokeStyle = '#ffd23f'
    g.lineWidth = 10
    g.strokeRect(10, 10, 236, 236)

    g.strokeStyle = 'rgba(255, 255, 255, 0.45)'
    g.lineWidth = 4
    g.strokeRect(24, 24, 208, 208)

    // 四角小星點
    g.fillStyle = '#fde047'
    for (const [cx, cy] of [
      [38, 38],
      [218, 38],
      [38, 218],
      [218, 218],
    ]) {
      g.beginPath()
      g.arc(cx, cy, 6, 0, Math.PI * 2)
      g.fill()
    }

    // 中央光暈圓盤
    g.fillStyle = 'rgba(15, 23, 42, 0.36)'
    g.beginPath()
    g.arc(128, 128, 72, 0, Math.PI * 2)
    g.fill()

    // 超清晰白色座標字 A1..D5
    g.fillStyle = '#ffffff'
    g.font = '900 92px system-ui, -apple-system, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.shadowColor = 'rgba(0,0,0,0.45)'
    g.shadowBlur = 10
    g.fillText(label, 128, 134)
    g.shadowBlur = 0
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** 繪製卡片正面紋理（明亮底色 + 鮮明彩色 Emoji + 玩家歸屬標記） */
export function drawFrontCanvas(
  canvas: HTMLCanvasElement,
  label: string,
  symbol: string,
  owner: RosterPlayer | undefined,
  miss: boolean,
) {
  const g = canvas.getContext('2d')
  if (!g) return
  g.clearRect(0, 0, 256, 256)

  // 底色（已配對微暖金白、配錯微紅底、一般純白）
  g.fillStyle = miss ? '#fff1f2' : owner ? '#fffbeb' : '#ffffff'
  g.fillRect(0, 0, 256, 256)

  // 內框
  const borderColor = miss ? '#ef4444' : owner ? owner.hex : '#facc15'
  g.strokeStyle = borderColor
  g.lineWidth = 14
  g.strokeRect(7, 7, 242, 242)

  // 中央柔光圓圈襯托圖案
  g.fillStyle = miss ? 'rgba(239,68,68,0.12)' : owner ? 'rgba(250,204,21,0.16)' : 'rgba(99,102,241,0.08)'
  g.beginPath()
  g.arc(128, 134, 82, 0, Math.PI * 2)
  g.fill()

  // 大尺寸鮮明 Emoji 圖案；彩色圖案也會吃到 fillStyle 的透明度，要先換回不透明
  g.fillStyle = '#1e293b'
  g.font = '132px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.globalAlpha = owner ? 0.92 : 1
  g.fillText(symbol, 128, 142)
  g.globalAlpha = 1

  // 左上角座標
  g.fillStyle = 'rgba(30, 41, 59, 0.45)'
  g.font = '800 30px system-ui, sans-serif'
  g.textAlign = 'left'
  g.textBaseline = 'top'
  g.fillText(label, 22, 20)

  // 右上角歸屬玩家色球
  if (owner) {
    g.fillStyle = owner.hex
    g.beginPath()
    g.arc(224, 34, 18, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#ffffff'
    g.lineWidth = 4
    g.stroke()
  }
}

/** 建立奇幻魔法派對大廳 + 3D 絨布圓角牌桌 + 20 張立體翻轉牌 + 玩家光環站位 */
export function buildMagicHall(
  players: RosterPlayer[],
  symbols: string[],
  random: () => number,
): MagicHallRefs {
  const root = new THREE.Group()
  const tableCenter = new THREE.Vector3(0, TABLE_TOP_Y, 0.2)

  // ── 1. 魔法派對大廳舞台地板 ──
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(24, 25.5, 0.8, 32), toonMat(0x251b5c, 0.65))
  floor.position.set(0, -0.4, 0)
  floor.receiveShadow = true
  root.add(floor)

  const innerFloor = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 14.8, 0.08, 24), toonMat(0x312475, 0.58))
  innerFloor.position.set(0, 0.04, 0)
  innerFloor.receiveShadow = true
  root.add(innerFloor)

  // 金色魔法陣雙環
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(14.6, 0.16, 8, 48), toonMat(0xfacc15, 0.3, 0.25))
  outerRing.rotation.x = Math.PI / 2
  outerRing.position.y = 0.09
  root.add(outerRing)

  const midRing = new THREE.Mesh(new THREE.TorusGeometry(11.4, 0.09, 6, 40), toonMat(0x818cf8, 0.3, 0.2))
  midRing.rotation.x = Math.PI / 2
  midRing.position.y = 0.09
  root.add(midRing)

  // ── 2. 3D 絨布圓角魔法牌桌 ──
  const boardW = COLS * CARD_W + (COLS - 1) * CARD_GAP_X
  const boardD = ROWS * CARD_D + (ROWS - 1) * CARD_GAP_Z
  const tableW = boardW + 1.55
  const tableD = boardD + 1.45

  const tableGroup = new THREE.Group()
  tableGroup.position.set(tableCenter.x, 0, tableCenter.z)
  root.add(tableGroup)

  // 四根華麗胡桃木桌腳
  const legMat = toonMat(0x5c3a21, 0.65)
  const goldMat = toonMat(0xfbbf24, 0.32, 0.3)
  const legOffsets = [
    [-tableW / 2 + 0.9, -tableD / 2 + 0.9],
    [tableW / 2 - 0.9, -tableD / 2 + 0.9],
    [-tableW / 2 + 0.9, tableD / 2 - 0.9],
    [tableW / 2 - 0.9, tableD / 2 - 0.9],
  ]
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, TABLE_TOP_Y - 0.15, 8), legMat)
    leg.position.set(lx, (TABLE_TOP_Y - 0.15) / 2, lz)
    leg.castShadow = true
    leg.receiveShadow = true
    tableGroup.add(leg)

    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.18, 8), goldMat)
    foot.position.set(lx, 0.09, lz)
    tableGroup.add(foot)
  }

  // 桌底基座
  const apron = new THREE.Mesh(new THREE.BoxGeometry(tableW - 0.4, 0.44, tableD - 0.4), legMat)
  apron.position.y = TABLE_TOP_Y - 0.28
  apron.castShadow = true
  apron.receiveShadow = true
  tableGroup.add(apron)

  // 寶石綠絨布桌面（與白卡/紫卡形成極佳對比）
  const feltMat = toonMat(0x135e54, 0.82, 0.02)
  const felt = new THREE.Mesh(new THREE.BoxGeometry(tableW - 0.36, 0.16, tableD - 0.36), feltMat)
  felt.position.y = TABLE_TOP_Y - 0.08
  felt.receiveShadow = true
  tableGroup.add(felt)

  // 圓角立體木質包邊（四條圓柱邊 + 四角圓球）
  const railR = 0.24
  const railMat = toonMat(0x6d3f1f, 0.48, 0.12)
  const railFront = new THREE.Mesh(new THREE.CylinderGeometry(railR, railR, tableW - 0.3, 10), railMat)
  railFront.rotation.z = Math.PI / 2
  railFront.position.set(0, TABLE_TOP_Y + 0.02, tableD / 2 - 0.12)
  railFront.castShadow = true
  tableGroup.add(railFront)

  const railBack = railFront.clone()
  railBack.position.z = -tableD / 2 + 0.12
  tableGroup.add(railBack)

  const railLeft = new THREE.Mesh(new THREE.CylinderGeometry(railR, railR, tableD - 0.3, 10), railMat)
  railLeft.rotation.x = Math.PI / 2
  railLeft.position.set(-tableW / 2 + 0.12, TABLE_TOP_Y + 0.02, 0)
  railLeft.castShadow = true
  tableGroup.add(railLeft)

  const railRight = railLeft.clone()
  railRight.position.x = tableW / 2 - 0.12
  tableGroup.add(railRight)

  for (const [cx, cz] of [
    [-tableW / 2 + 0.12, -tableD / 2 + 0.12],
    [tableW / 2 - 0.12, -tableD / 2 + 0.12],
    [-tableW / 2 + 0.12, tableD / 2 - 0.12],
    [tableW / 2 - 0.12, tableD / 2 - 0.12],
  ]) {
    const corner = new THREE.Mesh(new THREE.SphereGeometry(railR * 1.18, 10, 8), goldMat)
    corner.position.set(cx, TABLE_TOP_Y + 0.04, cz)
    corner.castShadow = true
    tableGroup.add(corner)
  }

  // 桌面內圈發光魔力光帶（配對閃金光、配錯閃紅光）
  const tableRimMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xfacc15,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  })
  const trimThickness = 0.06
  const trimY = TABLE_TOP_Y + 0.015
  const trimN = new THREE.Mesh(new THREE.BoxGeometry(tableW - 0.65, 0.04, trimThickness), tableRimMat)
  trimN.position.set(0, trimY, -tableD / 2 + 0.38)
  const trimS = trimN.clone()
  trimS.position.z = tableD / 2 - 0.38
  const trimW = new THREE.Mesh(new THREE.BoxGeometry(trimThickness, 0.04, tableD - 0.65), tableRimMat)
  trimW.position.set(-tableW / 2 + 0.38, trimY, 0)
  const trimE = trimW.clone()
  trimE.position.x = tableW / 2 - 0.38
  tableGroup.add(trimN, trimS, trimW, trimE)

  // 牌桌上方柔和溫暖點光源，確保牌面清晰明亮
  const tableLight = new THREE.PointLight(0xfff7ed, 1.3, 28, 1.2)
  tableLight.position.set(tableCenter.x, TABLE_TOP_Y + 8.5, tableCenter.z + 1.5)
  root.add(tableLight)

  // ── 3. 建立 20 張真實厚度的立體 3D 卡片（4×5）──
  const cards: Card3D[] = []
  const frontCanvases: HTMLCanvasElement[] = []
  const frontTextures: THREE.CanvasTexture[] = []
  const startX = tableCenter.x - boardW / 2 + CARD_W / 2
  const startZ = tableCenter.z - boardD / 2 + CARD_D / 2
  const cardGeo = new THREE.BoxGeometry(CARD_W, CARD_T, CARD_D)
  const faceGeo = new THREE.PlaneGeometry(CARD_W * 0.96, CARD_D * 0.96)
  const glowGeo = new THREE.RingGeometry(Math.max(CARD_W, CARD_D) * 0.56, Math.max(CARD_W, CARD_D) * 0.68, 4)

  for (let cell = 0; cell < ROWS * COLS; cell++) {
    const r = Math.floor(cell / COLS)
    const c = cell % COLS
    const x = startX + c * (CARD_W + CARD_GAP_X)
    const z = startZ + r * (CARD_D + CARD_GAP_Z)
    const basePos = new THREE.Vector3(x, TABLE_TOP_Y + CARD_T / 2 + 0.02, z)

    const group = new THREE.Group()
    group.position.copy(basePos)

    // 卡身厚度（金色邊框）
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      roughness: 0.38,
      metalness: 0.2,
    })
    const body = new THREE.Mesh(cardGeo, edgeMat)
    body.castShadow = true
    body.receiveShadow = true
    group.add(body)

    // 背面貼片（+Y 面，未翻開朝上，印有座標 A1..D5）
    const label = cellLabel(cell)
    const backTex = createBackTexture(label)
    const backMat = new THREE.MeshBasicMaterial({ map: backTex })
    const backMesh = new THREE.Mesh(faceGeo, backMat)
    backMesh.position.y = CARD_T / 2 + 0.005
    backMesh.rotation.x = -Math.PI / 2
    group.add(backMesh)

    // 正面貼片（-Y 面，當 group 繞 Z 軸旋轉 Math.PI 後剛好完全正向朝上！）
    const frontCanvas = document.createElement('canvas')
    frontCanvas.width = 256
    frontCanvas.height = 256
    drawFrontCanvas(frontCanvas, label, symbols[cell] ?? '⭐', undefined, false)
    const frontTex = new THREE.CanvasTexture(frontCanvas)
    frontTex.colorSpace = THREE.SRGBColorSpace
    frontTex.anisotropy = 4
    const frontMat = new THREE.MeshBasicMaterial({ map: frontTex })
    const frontMesh = new THREE.Mesh(faceGeo, frontMat)
    frontMesh.position.y = -CARD_T / 2 - 0.005
    frontMesh.rotation.copy(CARD_FRONT_ROTATION)
    group.add(frontMesh)

    // 卡片下方配對閃光外環（平時隱藏）
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    })
    const glowRing = new THREE.Mesh(glowGeo, glowMat)
    glowRing.rotation.x = -Math.PI / 2
    glowRing.rotation.z = Math.PI / 4
    glowRing.position.set(x, TABLE_TOP_Y + 0.012, z)
    root.add(glowRing)

    root.add(group)
    frontCanvases.push(frontCanvas)
    frontTextures.push(frontTex)
    cards.push({
      cell,
      group,
      basePos,
      edgeMat,
      frontMat,
      backMat,
      glowRing,
      glowMat,
      flipProgress: 0,
      matchAt: -9,
      renderedOwner: null,
      renderedMiss: false,
    })
  }

  // ── 4. 玩家圍桌站位（依人數環繞牌桌左、後、右三側，絕不遮擋前景視角）──
  const playerSlots = new Map<string, PlayerSlot3D>()
  const slotPositions = computeTableSlots(players.length, tableW, tableD, tableCenter)
  players.forEach((p, i) => {
    const pos = slotPositions[i]
    const dx = tableCenter.x - pos.x
    const dz = tableCenter.z - pos.z
    const dist = Math.hypot(dx, dz) || 1
    const activePos = new THREE.Vector3(pos.x + (dx / dist) * 0.45, 0, pos.z + (dz / dist) * 0.45)
    const facing = Math.atan2(dx, dz)

    // 腳下金色魔法光環（輪到誰時發光旋轉）
    const haloGroup = new THREE.Group()
    haloGroup.position.set(pos.x, 0.08, pos.z)
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.09, 8, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xfacc15,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      }),
    )
    haloRing.rotation.x = Math.PI / 2
    haloGroup.add(haloRing)

    const haloDiscMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    })
    const haloDisc = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), haloDiscMat)
    haloDisc.rotation.x = -Math.PI / 2
    haloGroup.add(haloDisc)

    haloGroup.visible = false
    root.add(haloGroup)

    playerSlots.set(p.id, {
      playerId: p.id,
      basePos: pos,
      activePos,
      facing,
      haloGroup,
      haloRing,
      haloDiscMat,
    })
  })

  // ── 5. 魔法派對大廳周圍裝飾（氣球柱、魔法水晶柱、派對彩燈、漂浮星辰）──
  root.add(three.createBalloonPost(-11.2, -7.2, 0))
  root.add(three.createBalloonPost(11.2, -7.2, 3))
  root.add(three.createBalloonPost(-12.8, 3.2, 1))
  root.add(three.createBalloonPost(12.8, 3.2, 4))

  // 四座魔法水晶柱
  const crystals: { mesh: THREE.Mesh; baseY: number; phase: number }[] = []
  const pillarCoords = [
    [-9.8, -8.8, 0x38bdf8],
    [9.8, -8.8, 0xc084fc],
    [-13.5, -2.5, 0xff4d6d],
    [13.5, -2.5, 0x4ade80],
  ] as const
  pillarCoords.forEach(([px, pz, color], idx) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 3.4, 6), toonMat(0x4c3a94, 0.55))
    pillar.position.set(px, 1.7, pz)
    pillar.castShadow = true
    root.add(pillar)

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.52, 0.28, 6), goldMat)
    cap.position.set(px, 3.5, pz)
    root.add(cap)

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.68, 0),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.65,
        roughness: 0.2,
        flatShading: true,
      }),
    )
    crystal.position.set(px, 4.7, pz)
    root.add(crystal)
    crystals.push({ mesh: crystal, baseY: 4.7, phase: idx * 1.4 })
  })

  // 後方彩色派對燈串弧線
  const bulbs: { mat: THREE.MeshStandardMaterial; phase: number }[] = []
  for (let i = 0; i < 15; i++) {
    const u = i / 14
    const angle = Math.PI + (u - 0.5) * Math.PI * 0.78
    const radius = 14.2
    const bx = Math.sin(angle) * radius
    const bz = Math.cos(angle) * radius
    const by = 6.2 - Math.sin(u * Math.PI) * 1.4
    const col = DECOR_COLORS[i % DECOR_COLORS.length]
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    })
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mat)
    bulb.position.set(bx, by, bz)
    root.add(bulb)
    bulbs.push({ mat, phase: i * 0.55 })
  }

  // 星空漂浮魔法小星星
  const stars: { mesh: THREE.Mesh; baseY: number; phase: number; speed: number }[] = []
  const starGeo = new THREE.OctahedronGeometry(0.22, 0)
  for (let i = 0; i < 26; i++) {
    const a = random() * Math.PI * 2
    const rad = 11 + random() * 14
    const sx = Math.cos(a) * rad
    const sz = Math.sin(a) * rad
    if (sz > 8 && Math.abs(sx) < 9) continue // 避開正前方鏡頭視線
    const sy = 4.2 + random() * 7.5
    const col = DECOR_COLORS[i % DECOR_COLORS.length]
    const mesh = new THREE.Mesh(
      starGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: col,
        emissiveIntensity: 0.8,
        roughness: 0.2,
      }),
    )
    mesh.position.set(sx, sy, sz)
    root.add(mesh)
    stars.push({ mesh, baseY: sy, phase: random() * Math.PI * 2, speed: 1.2 + random() * 1.4 })
  }

  return {
    root,
    cards,
    playerSlots,
    tableRimMat,
    crystals,
    stars,
    bulbs,
    tableCenter,
    updateCardFront(cell, symbol, owner, miss) {
      const card = cards[cell]
      if (!card) return
      const ownerId = owner?.id ?? null
      if (card.renderedOwner === ownerId && card.renderedMiss === miss) return
      card.renderedOwner = ownerId
      card.renderedMiss = miss
      drawFrontCanvas(frontCanvases[cell], cellLabel(cell), symbol, owner, miss)
      frontTextures[cell].needsUpdate = true
    },
    updateAmbient(dt, t, excited) {
      const rate = excited ? 2.4 : 1.0
      for (const cr of crystals) {
        cr.mesh.position.y = cr.baseY + Math.sin(t * 2.2 * rate + cr.phase) * 0.28
        cr.mesh.rotation.y += dt * 1.1 * rate
      }
      for (const st of stars) {
        st.mesh.position.y = st.baseY + Math.sin(t * st.speed + st.phase) * 0.35
        st.mesh.rotation.y += dt * 1.5
      }
      for (const b of bulbs) {
        b.mat.emissiveIntensity = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 4.5 * rate + b.phase))
      }
    },
  }
}

/** 依玩家數（1～8 人）安排在牌桌左、後、右三側的自然站位 */
function computeTableSlots(n: number, tableW: number, tableD: number, center: THREE.Vector3): THREE.Vector3[] {
  const halfW = tableW / 2 + 1.55
  const backZ = center.z - tableD / 2 - 1.55
  const out: THREE.Vector3[] = []

  if (n <= 1) {
    out.push(new THREE.Vector3(center.x, 0, backZ))
    return out
  }
  if (n === 2) {
    out.push(new THREE.Vector3(center.x - halfW, 0, center.z - 0.5))
    out.push(new THREE.Vector3(center.x + halfW, 0, center.z - 0.5))
    return out
  }

  // 3～8 人：沿著牌桌左、後、右ㄇ字弧線均勻分佈（從左前 → 左後 → 後中 → 右後 → 右前）
  const arcPts: THREE.Vector3[] = []
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1) // 0..1
    // 角度從左側稍微偏前 (-112°) 繞過後方 (0°) 到右側稍微偏前 (+112°)
    const angle = -Math.PI * 0.62 + u * Math.PI * 1.24
    const rx = halfW + 0.35
    const rz = tableD / 2 + 1.65
    const x = center.x + Math.sin(angle) * rx
    const z = center.z - Math.cos(angle) * rz
    arcPts.push(new THREE.Vector3(x, 0, z))
  }
  return arcPts
}
