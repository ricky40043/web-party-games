import * as THREE from 'three'
import { draw, three, type RosterPlayer } from '@/sdk'
import {
  cellLabel,
  COLORS,
  COLS,
  ROWS,
  SpotLogic,
  type Cell,
  type Find,
  type Phase,
  type Puzzle,
} from './logic'

function toonMat(color: number, roughness = 0.5, metalness = 0.1) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface GalleryDecorRefs {
  group: THREE.Group
  update(dt: number, t: number): void
}

/** 建立 Low Poly 立體木畫架與彩色畫布 */
function createArtEasel(artPalette: [number, number, number]): THREE.Group {
  const g = new THREE.Group()
  const woodMat = toonMat(0x92400e, 0.78, 0.04)
  const goldMat = toonMat(0xfacc15, 0.32, 0.45)
  const canvasMat = toonMat(0xfffbeb, 0.72, 0.02)

  // 前兩支腳
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.4, 0.14), woodMat)
    leg.position.set(side * 0.72, 1.65, 0.22)
    leg.rotation.z = side * 0.14
    leg.rotation.x = -0.1
    leg.castShadow = true
    g.add(leg)
  }

  // 後支撐腳
  const backLeg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.25, 0.14), woodMat)
  backLeg.position.set(0, 1.55, -0.78)
  backLeg.rotation.x = 0.32
  backLeg.castShadow = true
  g.add(backLeg)

  // 托架橫木
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.28), woodMat)
  ledge.position.set(0, 1.38, 0.36)
  ledge.castShadow = true
  g.add(ledge)

  // 畫框群組（微往後仰）
  const boardGroup = new THREE.Group()
  boardGroup.position.set(0, 2.38, 0.18)
  boardGroup.rotation.x = -0.14

  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.96, 0.12), goldMat)
  frame.castShadow = true
  frame.receiveShadow = true
  boardGroup.add(frame)

  const painting = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.66, 0.15), canvasMat)
  boardGroup.add(painting)

  // 畫布上的 Low Poly 幾何插畫色塊
  const shapes: THREE.Mesh[] = [
    new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12), toonMat(artPalette[0], 0.45)),
    new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.08), toonMat(artPalette[1], 0.45)),
    new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.62, 4), toonMat(artPalette[2], 0.45)),
  ]
  shapes[0].rotation.x = Math.PI / 2
  shapes[0].position.set(-0.36, 0.34, 0.09)
  shapes[1].position.set(0.34, -0.28, 0.09)
  shapes[1].rotation.z = 0.25
  shapes[2].position.set(-0.28, -0.34, 0.09)
  shapes[2].rotation.z = -0.2
  boardGroup.add(...shapes)

  g.add(boardGroup)
  return g
}

/** 建立 Low Poly 彩色調色盤與畫筆 */
function createPaintPalette(): THREE.Group {
  const g = new THREE.Group()
  const boardMat = toonMat(0xfde68a, 0.55, 0.05)

  // 調色盤底座
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.08, 0.14, 14), boardMat)
  disc.scale.set(1.18, 1, 0.88)
  disc.castShadow = true
  disc.receiveShadow = true
  g.add(disc)

  // 拇指孔暗色圓片
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 10), toonMat(0x2a1f5d, 0.8))
  hole.position.set(-0.62, 0.01, 0.26)
  g.add(hole)

  // 6 顆立體彩色顏料球
  const paintColors = [0xff4d6d, 0xff9f1c, 0xfacc15, 0x3ddc84, 0x38bdf8, 0xc084fc]
  paintColors.forEach((col, i) => {
    const a = -0.7 + i * 0.62
    const blob = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), toonMat(col, 0.35, 0.08))
    blob.position.set(Math.cos(a) * 0.68, 0.14, Math.sin(a) * 0.52)
    blob.scale.set(1.1, 0.65, 1.1)
    blob.castShadow = true
    g.add(blob)
  })

  // 斜放立體畫筆
  const brush = new THREE.Group()
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.85, 7), toonMat(0x2563eb, 0.45))
  handle.castShadow = true
  brush.add(handle)
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.22, 7), toonMat(0xe2e8f0, 0.25, 0.7))
  ferrule.position.y = 0.96
  brush.add(ferrule)
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 7), toonMat(0xff4d6d, 0.4))
  tip.position.y = 1.2
  brush.add(tip)
  brush.position.set(0.35, 0.36, -0.1)
  brush.rotation.set(0.25, 0.4, -1.18)
  g.add(brush)

  return g
}

/** 建立 Low Poly 巨型放大鏡 */
function createGiantMagnifier(): { group: THREE.Group; rimMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group()

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.55,
    flatShading: true,
  })

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.14, 8, 20), rimMat)
  rim.position.y = 2.45
  rim.castShadow = true
  group.add(rim)

  // 半透明發光鏡片
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.86, 0.08, 18),
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.52,
    }),
  )
  glass.rotation.x = Math.PI / 2
  glass.position.y = 2.45
  group.add(glass)

  // 金屬頸部與木質握柄
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.36, 8), toonMat(0xe2e8f0, 0.3, 0.6))
  neck.position.y = 1.38
  group.add(neck)

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 1.35, 8), toonMat(0xb45309, 0.65, 0.08))
  grip.position.y = 0.62
  grip.castShadow = true
  group.add(grip)

  // 底座圓台
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, 0.22, 12), toonMat(0x4c1d95, 0.5, 0.2))
  stand.position.y = 0.11
  stand.receiveShadow = true
  group.add(stand)

  return { group, rimMat }
}

/**
 * 畫廊找碴秀專屬 Low Poly 3D 舞台裝飾：
 * - 兩側立體木畫架與彩色幾何畫框
 * - 浮動彩色調色盤與畫筆
 * - 緩慢掃視擺動的巨型發光放大鏡
 * - 外圍彩色氣球柱
 */
export function buildGalleryShowDecor(): GalleryDecorRefs {
  const group = new THREE.Group()

  const magnifiers: { mesh: THREE.Group; rimMat: THREE.MeshStandardMaterial; baseRotY: number; phase: number }[] = []
  const palettes: { mesh: THREE.Group; baseY: number; phase: number }[] = []

  // 1. 左右立體木畫架
  const leftEasel = createArtEasel([0xff4d6d, 0x38bdf8, 0xfacc15])
  leftEasel.position.set(-9.6, 0, -1.6)
  leftEasel.rotation.y = 0.45
  group.add(leftEasel)

  const rightEasel = createArtEasel([0x3ddc84, 0xc084fc, 0xff9f1c])
  rightEasel.position.set(9.6, 0, -1.6)
  rightEasel.rotation.y = -0.45
  group.add(rightEasel)

  // 2. 兩側巨型放大鏡
  const magL = createGiantMagnifier()
  magL.group.position.set(-8.6, 0, 1.35)
  magL.group.rotation.y = 0.35
  group.add(magL.group)
  magnifiers.push({ mesh: magL.group, rimMat: magL.rimMat, baseRotY: 0.35, phase: 0 })

  const magR = createGiantMagnifier()
  magR.group.position.set(8.6, 0, 1.35)
  magR.group.rotation.y = -0.35
  group.add(magR.group)
  magnifiers.push({ mesh: magR.group, rimMat: magR.rimMat, baseRotY: -0.35, phase: Math.PI })

  // 3. 浮動展示彩色調色盤
  const palL = createPaintPalette()
  palL.position.set(-10.5, 1.3, 1.1)
  palL.rotation.set(0.55, 0.5, -0.2)
  group.add(palL)
  palettes.push({ mesh: palL, baseY: 1.3, phase: 0.4 })

  const palR = createPaintPalette()
  palR.position.set(10.5, 1.3, 1.1)
  palR.rotation.set(0.55, -0.5, 0.2)
  group.add(palR)
  palettes.push({ mesh: palR, baseY: 1.3, phase: 2.5 })

  // 4. 外圍額外彩色氣球柱
  group.add(three.createBalloonPost(-11.4, -0.3, 2))
  group.add(three.createBalloonPost(11.4, -0.3, 5))

  // 5. 畫廊暖金聚光補光
  const galleryLight = new THREE.PointLight(0xfef3c7, 1.45, 34)
  galleryLight.position.set(0, 9.8, 5.8)
  group.add(galleryLight)

  return {
    group,
    update(dt, t) {
      for (const m of magnifiers) {
        m.mesh.rotation.y = m.baseRotY + Math.sin(t * 1.6 + m.phase) * 0.28
        m.mesh.rotation.z = Math.sin(t * 2.1 + m.phase) * 0.08
        m.rimMat.emissiveIntensity = 0.3 + 0.28 * Math.sin(t * 3.8 + m.phase)
      }
      for (const p of palettes) {
        p.mesh.position.y = p.baseY + Math.sin(t * 2.4 + p.phase) * 0.16
        p.mesh.rotation.y += dt * 0.45
      }
    },
  }
}

export interface FindPopFx {
  playerId: string
  hex: string
  at: number
  points: number
  rank: number
}

export interface WrongMarkFx {
  playerId: string
  cell: number
  at: number
}

export interface SpotLedState {
  started: boolean
  phase: Phase
  round: number
  totalRounds: number
  puzzle: Puzzle
  timeLeft: number
  roundTime: number
  now: number
  ambientTime: number
  players: RosterPlayer[]
  finds: Find[]
  findFx: FindPopFx[]
  wrongFx: WrongMarkFx[]
  hasFound: (id: string) => boolean
  isLocked: (id: string) => boolean
  totalScore: (id: string) => number
}

const SCREEN_W = 1280
const SCREEN_H = 720
const LABEL = 34
const CELL = 88
const PANEL_W = LABEL + CELL * COLS // 562
const PANEL_H = LABEL + CELL * ROWS // 386
const PANEL_GAP = 44
const PANEL_Y = 120
const PANEL_X = [
  (SCREEN_W - (PANEL_W * 2 + PANEL_GAP)) / 2,
  (SCREEN_W - (PANEL_W * 2 + PANEL_GAP)) / 2 + PANEL_W + PANEL_GAP,
]

/** 畫一個圖案（中心 cx,cy，大小 s），完整保留原版 8 種圖形與旋轉/雙數量邏輯 */
function drawCellShape(g: CanvasRenderingContext2D, c: Cell, cx: number, cy: number, s: number) {
  if (c.shape === 'none') return
  const offsets = c.count === 2 ? [-0.24, 0.24] : [0]
  const size = c.count === 2 ? s * 0.62 : s
  for (const ox of offsets) {
    g.save()
    g.translate(cx + ox * s * 1.3, cy)
    g.rotate((c.rot * Math.PI) / 2)
    g.fillStyle = COLORS[c.color]
    g.strokeStyle = 'rgba(15,23,42,0.42)'
    g.lineWidth = 2.6
    const r = size / 2
    g.beginPath()
    switch (c.shape) {
      case 'circle':
        g.arc(0, 0, r, 0, Math.PI * 2)
        break
      case 'square':
        g.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7)
        break
      case 'diamond':
        g.moveTo(0, -r)
        g.lineTo(r * 0.75, 0)
        g.lineTo(0, r)
        g.lineTo(-r * 0.75, 0)
        g.closePath()
        break
      case 'triangle':
        g.moveTo(0, -r)
        g.lineTo(r * 0.95, r * 0.8)
        g.lineTo(-r * 0.95, r * 0.8)
        g.closePath()
        break
      case 'star':
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5
          const rr = i % 2 ? r * 0.45 : r
          g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
        }
        g.closePath()
        break
      case 'heart':
        g.moveTo(0, r * 0.85)
        g.bezierCurveTo(-r * 1.3, -r * 0.1, -r * 0.6, -r * 1.1, 0, -r * 0.45)
        g.bezierCurveTo(r * 0.6, -r * 1.1, r * 1.3, -r * 0.1, 0, r * 0.85)
        g.closePath()
        break
      case 'arrow':
        g.moveTo(r, 0)
        g.lineTo(r * 0.1, -r * 0.85)
        g.lineTo(r * 0.1, -r * 0.35)
        g.lineTo(-r, -r * 0.35)
        g.lineTo(-r, r * 0.35)
        g.lineTo(r * 0.1, r * 0.35)
        g.lineTo(r * 0.1, r * 0.85)
        g.closePath()
        break
      case 'moon':
        g.arc(0, 0, r, Math.PI * 0.5, Math.PI * 1.5)
        g.arc(-r * 0.35, 0, r * 0.75, Math.PI * 1.5, Math.PI * 0.5, true)
        g.closePath()
        break
    }
    g.fill()
    g.stroke()
    g.restore()
  }
}

/** 繪製高清晰 3D LED 大螢幕（1280×720） */
export function renderSpotLedScreen(g: CanvasRenderingContext2D | null, st: SpotLedState) {
  if (!g) return
  const W = SCREEN_W
  const H = SCREEN_H

  // 1. 畫廊派對背景漸層 + 微光格線
  const bg = g.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#1e1650')
  bg.addColorStop(0.5, '#312e81')
  bg.addColorStop(1, '#1e1b4b')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)

  g.save()
  const spot = g.createRadialGradient(W / 2, 120, 40, W / 2, 260, 680)
  spot.addColorStop(0, 'rgba(250, 204, 21, 0.18)')
  spot.addColorStop(0.65, 'rgba(56, 189, 248, 0.08)')
  spot.addColorStop(1, 'rgba(0, 0, 0, 0)')
  g.fillStyle = spot
  g.fillRect(0, 0, W, H)

  g.strokeStyle = 'rgba(255,255,255,0.045)'
  g.lineWidth = 2
  for (let x = 0; x <= W; x += 64) {
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, H)
    g.stroke()
  }
  for (let y = 0; y <= H; y += 64) {
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(W, y)
    g.stroke()
  }
  g.restore()

  const isReveal = st.phase !== 'playing'
  const roundNum = Math.min(st.round + 1, st.totalRounds)

  // 2. 頂部標題列 + 本題倒數進度條
  draw.roundRect(g, 36, 18, 224, 46, 23, '#3b2a7a', '#facc15', 3)
  draw.text(
    g,
    !st.started ? '🎨 準備開展！' : `第 ${roundNum} / ${st.totalRounds} 題`,
    148,
    42,
    24,
    '#fde047',
    'center',
    900,
  )

  draw.text(g, '🔍 畫廊找不同大對決', W / 2, 41, 32, '#ffffff', 'center', 900)

  const badgeFill = !st.started
    ? '#0284c7'
    : isReveal
      ? '#e11d48'
      : st.timeLeft < 3
        ? '#ef4444'
        : '#16a34a'
  const badgeText = !st.started
    ? '倒數開場'
    : isReveal
      ? `✨ 答案：${cellLabel(st.puzzle.answer)}`
      : `⏱ 剩 ${Math.max(0, Math.ceil(st.timeLeft))} 秒`
  draw.roundRect(g, W - 260, 18, 224, 46, 23, badgeFill, '#ffffff', 3)
  draw.text(g, badgeText, W - 148, 42, 24, '#ffffff', 'center', 900)

  // 倒數進度條
  const barX = 44
  const barW = W - 88
  draw.roundRect(g, barX, 74, barW, 10, 5, 'rgba(255,255,255,0.16)')
  if (st.started && !isReveal) {
    const ratio = Math.max(0, Math.min(1, st.timeLeft / st.roundTime))
    draw.roundRect(g, barX, 74, Math.max(10, barW * ratio), 10, 5, st.timeLeft < 3 ? '#f43f5e' : '#facc15')
  } else if (isReveal) {
    draw.roundRect(g, barX, 74, barW, 10, 5, '#4ade80')
  }

  // 操作提示小字
  draw.text(
    g,
    isReveal
      ? `🎉 右圖與左圖不同的就是 ${cellLabel(st.puzzle.answer)} 格！`
      : '找出右圖不一樣的那一格，在手機點同一個座標（例如 B4）！',
    W / 2,
    100,
    20,
    isReveal ? '#fde047' : '#cbd5e1',
    'center',
    700,
  )

  // 3. 左右兩張高清晰對照圖（4×6 格線 + 座標標籤）
  const pz = st.puzzle
  const ansCol = pz.answer % COLS
  const ansRow = Math.floor(pz.answer / COLS)

  ;[pz.left, pz.right].forEach((cells, side) => {
    const x0 = PANEL_X[side]
    const frameStroke = side === 1 ? '#facc15' : '#93c5fd'
    draw.roundRect(g, x0 - 10, PANEL_Y - 10, PANEL_W + 20, PANEL_H + 20, 20, '#ffffff', frameStroke, 5)

    // 左上角「左圖／右圖」角標
    draw.roundRect(g, x0 + 2, PANEL_Y + 2, LABEL - 4, LABEL - 4, 8, side === 0 ? '#e0e7ff' : '#fef3c7')
    draw.text(g, side === 0 ? '左' : '右', x0 + LABEL / 2, PANEL_Y + LABEL / 2, 18, side === 0 ? '#3730a3' : '#b45309', 'center', 900)

    // 列標 1..6
    for (let col = 0; col < COLS; col++) {
      draw.text(g, `${col + 1}`, x0 + LABEL + CELL * col + CELL / 2, PANEL_Y + LABEL / 2, 22, '#3b2a7a', 'center', 900)
    }

    // 行標 A..D 與格子
    for (let row = 0; row < ROWS; row++) {
      draw.text(
        g,
        String.fromCharCode(65 + row),
        x0 + LABEL / 2,
        PANEL_Y + LABEL + CELL * row + CELL / 2,
        22,
        '#3b2a7a',
        'center',
        900,
      )
      for (let col = 0; col < COLS; col++) {
        const x = x0 + LABEL + CELL * col
        const y = PANEL_Y + LABEL + CELL * row
        g.fillStyle = (row + col) % 2 ? '#f3f0ff' : '#fffaf0'
        g.fillRect(x, y, CELL, CELL)
        g.strokeStyle = 'rgba(59,42,122,0.22)'
        g.lineWidth = 1.5
        g.strokeRect(x, y, CELL, CELL)
        drawCellShape(g, cells[row * COLS + col], x + CELL / 2, y + CELL / 2, CELL * 0.64)
      }
    }

    // 公布答案階段：左右兩圖皆標示脈衝紅金外框
    if (isReveal) {
      const ax = x0 + LABEL + CELL * ansCol
      const ay = PANEL_Y + LABEL + CELL * ansRow
      const pulse = 1 + Math.sin(st.ambientTime * 11) * 0.05
      g.save()
      g.translate(ax + CELL / 2, ay + CELL / 2)
      g.scale(pulse, pulse)
      draw.roundRect(g, -CELL / 2 - 5, -CELL / 2 - 5, CELL + 10, CELL + 10, 14, undefined, '#ff2d6f', 8)
      draw.roundRect(g, -CELL / 2 - 9, -CELL / 2 - 9, CELL + 18, CELL + 18, 16, undefined, '#facc15', 3)
      g.restore()
    }
  })

  // 4. 右圖互動特效：答對專屬色發光圓圈 + 得分彈字；點錯短暫閃紅叉
  const rightX0 = PANEL_X[1]
  const ansCx = rightX0 + LABEL + CELL * ansCol + CELL / 2
  const ansCy = PANEL_Y + LABEL + CELL * ansRow + CELL / 2

  // 4a. 點錯短暫閃紅叉（0.8 秒）
  for (const w of st.wrongFx) {
    const age = st.now - w.at
    if (age < 0 || age > 0.8) continue
    const alpha = Math.max(0, 1 - age / 0.8)
    const wc = w.cell % COLS
    const wr = Math.floor(w.cell / COLS)
    const cx = rightX0 + LABEL + CELL * wc + CELL / 2
    const cy = PANEL_Y + LABEL + CELL * wr + CELL / 2
    const r = CELL * 0.34

    g.save()
    g.globalAlpha = alpha
    g.fillStyle = 'rgba(239, 68, 68, 0.28)'
    g.fillRect(cx - CELL / 2 + 2, cy - CELL / 2 + 2, CELL - 4, CELL - 4)
    g.strokeStyle = '#ef4444'
    g.lineWidth = 8
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(cx - r, cy - r)
    g.lineTo(cx + r, cy + r)
    g.moveTo(cx + r, cy - r)
    g.lineTo(cx - r, cy + r)
    g.stroke()
    g.restore()
  }

  // 4b. 找到不同處：玩家專屬色發光圓圈（多人同心微偏移，醒目亮眼）
  st.findFx.forEach((fx, idx) => {
    const age = Math.max(0, st.now - fx.at)
    const pop = Math.min(1, age / 0.18)
    const radius = CELL * 0.44 + idx * 5
    const pulse = 1 + Math.sin(st.ambientTime * 8 + idx) * 0.04

    g.save()
    g.translate(ansCx, ansCy)
    g.scale(pop * pulse, pop * pulse)
    g.shadowColor = fx.hex
    g.shadowBlur = 18
    g.strokeStyle = fx.hex
    g.lineWidth = 6
    g.beginPath()
    g.arc(0, 0, radius, 0, Math.PI * 2)
    g.stroke()
    g.restore()

    // 得分彈字（1.4 秒上飄淡出）
    if (age <= 1.45) {
      const t = age / 1.45
      const yOff = -CELL * 0.55 - t * 42 - idx * 24
      g.save()
      g.globalAlpha = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3)
      draw.roundRect(g, ansCx - 54, ansCy + yOff - 18, 108, 34, 17, '#0f172a', fx.hex, 3)
      draw.text(g, `+${fx.points}`, ansCx, ansCy + yOff, 22, '#fde047', 'center', 900)
      g.restore()
    }
  })

  // 5. 底部玩家即時狀態卡（1～8 人動態排開，絕不重疊）
  const n = Math.max(1, st.players.length)
  const padX = 44
  const gap = 12
  const cardW = Math.min(220, (W - padX * 2 - gap * (n - 1)) / n)
  const totalW = cardW * n + gap * (n - 1)
  const startX = (W - totalW) / 2
  const topY = 540
  const cardH = 158
  const compact = cardW < 168

  st.players.forEach((p, i) => {
    const x = startX + i * (cardW + gap)
    const cx = x + cardW / 2
    const found = st.hasFound(p.id)
    const locked = st.isLocked(p.id)
    const findRank = st.finds.findIndex((f) => f.playerId === p.id) + 1
    const recentWrong = st.wrongFx.some((w) => w.playerId === p.id && st.now - w.at < 0.65)

    const fill = found
      ? 'rgba(22, 163, 74, 0.3)'
      : recentWrong || locked
        ? 'rgba(220, 38, 38, 0.28)'
        : 'rgba(15, 23, 42, 0.78)'
    const stroke = found ? '#4ade80' : recentWrong || locked ? '#f87171' : p.hex
    draw.roundRect(g, x, topY, cardW, cardH, 18, fill, stroke, found ? 4.5 : 3)

    draw.avatar(g, p, cx, topY + 34, 22)
    draw.text(g, p.name.slice(0, compact ? 4 : 6), cx, topY + 74, compact ? 18 : 21, '#ffffff', 'center', 800)
    draw.text(g, `${st.totalScore(p.id)} 分`, cx, topY + 104, compact ? 20 : 23, '#fde047', 'center', 900)

    let statusText = ''
    let statusColor = '#cbd5e1'
    if (found) {
      const pts = SpotLogic.pointsFor(findRank)
      statusText = `✅ #${findRank} +${pts}`
      statusColor = '#4ade80'
    } else if (locked) {
      statusText = '🔒 鎖定中'
      statusColor = '#fca5a5'
    } else if (st.phase === 'playing') {
      statusText = st.started ? '🔍 找找看' : '👀 準備'
      statusColor = '#93c5fd'
    } else {
      statusText = '💤 未找到'
      statusColor = '#94a3b8'
    }
    draw.text(g, statusText, cx, topY + 136, compact ? 17 : 20, statusColor, 'center', 800)
  })
}
