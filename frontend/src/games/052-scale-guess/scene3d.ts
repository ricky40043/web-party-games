import * as THREE from 'three'
import { draw } from '@/sdk'
import type { Clue, Question } from './logic'

export const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff9f1c']
const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji"'

function toonMat(color: number, roughness = 0.5, metalness = 0.12) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface LabDecorRefs {
  group: THREE.Group
  update(dt: number, t: number): void
}

/** 建立 Low Poly 齒輪幾何群組 */
function createGear(radius: number, teeth: number, thickness: number, color: number): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(color, 0.35, 0.45)

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, teeth * 2), mat)
  rim.rotation.x = Math.PI / 2
  rim.castShadow = true
  g.add(rim)

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.36, radius * 0.36, thickness * 1.4, 10), toonMat(0x1e293b, 0.4, 0.5))
  hub.rotation.x = Math.PI / 2
  g.add(hub)

  const toothW = (Math.PI * 2 * radius) / (teeth * 2.2)
  const toothH = radius * 0.24
  const toothGeo = new THREE.BoxGeometry(toothW, toothH, thickness * 0.92)
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2
    const tooth = new THREE.Mesh(toothGeo, mat)
    tooth.position.set(Math.cos(a) * (radius + toothH * 0.38), Math.sin(a) * (radius + toothH * 0.38), 0)
    tooth.rotation.z = a - Math.PI / 2
    tooth.castShadow = true
    g.add(tooth)
  }
  return g
}

/** 建立復古實驗室黃銅砝碼 */
function createBrassWeight(scale: number): THREE.Group {
  const g = new THREE.Group()
  const brass = toonMat(0xf59e0b, 0.28, 0.65)
  const darkBrass = toonMat(0xb45309, 0.35, 0.55)

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * scale, 0.52 * scale, 0.9 * scale, 10), brass)
  body.position.y = 0.45 * scale
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * scale, 0.36 * scale, 0.2 * scale, 10), darkBrass)
  neck.position.y = 1.0 * scale
  g.add(neck)

  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.22 * scale, 8, 6), brass)
  knob.position.y = 1.24 * scale
  knob.castShadow = true
  g.add(knob)

  return g
}

/** 建立實驗室發光燒瓶柱 */
function createLabFlask(color: number): { group: THREE.Group; liquidMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group()

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.3, 10), toonMat(0x334155, 0.5, 0.3))
  base.position.y = 0.15
  base.castShadow = true
  group.add(base)

  const liquidMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.1,
    flatShading: true,
  })
  const bulb = new THREE.Mesh(new THREE.ConeGeometry(0.54, 1.1, 10), liquidMat)
  bulb.position.y = 0.85
  bulb.castShadow = true
  group.add(bulb)

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.55, 8), toonMat(0xe2e8f0, 0.2, 0.1))
  neck.position.y = 1.55
  group.add(neck)

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 12), toonMat(0xf8fafc, 0.2, 0.1))
  rim.rotation.x = Math.PI / 2
  rim.position.y = 1.82
  group.add(rim)

  return { group, liquidMat }
}

/** 建立懸浮裝飾迷你 3D 天平雕塑 */
function createMiniScaleProp(): { group: THREE.Group; beam: THREE.Group } {
  const group = new THREE.Group()
  const gold = toonMat(0xfbbf24, 0.3, 0.55)
  const wood = toonMat(0x78350f, 0.65, 0.1)

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.82, 0.32, 8), wood)
  pedestal.position.y = 0.16
  pedestal.castShadow = true
  group.add(pedestal)

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.9, 8), gold)
  pillar.position.y = 1.15
  pillar.castShadow = true
  group.add(pillar)

  const beam = new THREE.Group()
  beam.position.set(0, 2.08, 0)
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.14), gold)
  bar.castShadow = true
  beam.add(bar)

  for (const side of [-1, 1]) {
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.32, 0.14, 10), toonMat(0xfde047, 0.35, 0.4))
    pan.position.set(side * 0.92, -0.58, 0)
    pan.castShadow = true
    beam.add(pan)

    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.58, 5), toonMat(0xb45309, 0.5))
    cord.position.set(side * 0.92, -0.29, 0)
    beam.add(cord)

    const orb = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.24, 0),
      toonMat(side < 0 ? 0xf43f5e : 0x38bdf8, 0.4),
    )
    orb.position.set(side * 0.92, -0.35, 0)
    beam.add(orb)
  }

  group.add(beam)
  return { group, beam }
}

/**
 * 在綜藝舞台兩側加入實驗室砝碼、旋轉齒輪、發光燒瓶與迷你天平裝飾
 * （避開中央 LED 螢幕與前排 1~8 隻動物）
 */
export function buildLabDecor(): LabDecorRefs {
  const group = new THREE.Group()

  // 1. 兩側旋轉巨型齒輪組（立於大螢幕兩側後方牆面）
  const gears: { mesh: THREE.Group; speed: number }[] = []

  const gL1 = createGear(1.45, 12, 0.32, 0xfbbf24)
  gL1.position.set(-9.4, 7.6, -4.7)
  group.add(gL1)
  gears.push({ mesh: gL1, speed: 0.7 })

  const gL2 = createGear(0.92, 9, 0.32, 0x38bdf8)
  gL2.position.set(-11.4, 5.7, -4.6)
  group.add(gL2)
  gears.push({ mesh: gL2, speed: -1.1 })

  const gR1 = createGear(1.45, 12, 0.32, 0xfbbf24)
  gR1.position.set(9.4, 7.6, -4.7)
  group.add(gR1)
  gears.push({ mesh: gR1, speed: -0.7 })

  const gR2 = createGear(0.92, 9, 0.32, 0x4ade80)
  gR2.position.set(11.4, 5.7, -4.6)
  group.add(gR2)
  gears.push({ mesh: gR2, speed: 1.1 })

  // 2. 左側實驗展示台：階梯黃銅砝碼組
  const leftBench = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 2.0), toonMat(0x334155, 0.55, 0.2))
  leftBench.position.set(-9.5, 0.5, -1.6)
  leftBench.castShadow = true
  leftBench.receiveShadow = true
  group.add(leftBench)

  const wBig = createBrassWeight(1.25)
  wBig.position.set(-10.2, 1.0, -1.6)
  group.add(wBig)

  const wMid = createBrassWeight(0.92)
  wMid.position.set(-9.1, 1.0, -1.3)
  group.add(wMid)

  const wSmall = createBrassWeight(0.68)
  wSmall.position.set(-8.4, 1.0, -1.8)
  group.add(wSmall)

  // 3. 右側實驗展示台：迷你搖擺天平 + 發光燒瓶
  const rightBench = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 2.0), toonMat(0x334155, 0.55, 0.2))
  rightBench.position.set(9.5, 0.5, -1.6)
  rightBench.castShadow = true
  rightBench.receiveShadow = true
  group.add(rightBench)

  const miniScale = createMiniScaleProp()
  miniScale.group.position.set(9.5, 1.0, -1.6)
  miniScale.group.rotation.y = -0.32
  group.add(miniScale.group)

  // 4. 舞台兩側前景發光實驗燒瓶柱
  const flaskL = createLabFlask(0x22d3ee)
  flaskL.group.position.set(-9.8, 0, 1.5)
  flaskL.group.scale.setScalar(1.15)
  group.add(flaskL.group)

  const flaskR = createLabFlask(0x4ade80)
  flaskR.group.position.set(9.8, 0, 1.5)
  flaskR.group.scale.setScalar(1.15)
  group.add(flaskR.group)

  return {
    group,
    update(dt, t) {
      for (const item of gears) {
        item.mesh.rotation.z += item.speed * dt
      }
      miniScale.beam.rotation.z = Math.sin(t * 2.1) * 0.22
      flaskL.liquidMat.emissiveIntensity = 0.55 + 0.3 * Math.sin(t * 3.2)
      flaskR.liquidMat.emissiveIntensity = 0.55 + 0.3 * Math.sin(t * 3.2 + 1.6)
    },
  }
}

/** 在 1280×720 LED 螢幕上繪製一座天平 */
function drawLedScale(
  g: CanvasRenderingContext2D,
  cx: number,
  py: number,
  clue: Clue,
  items: string[],
  scaleFactor: number,
  animProgress: number,
) {
  const half = 128 * scaleFactor
  const targetTilt = clue.rel === '>' ? -0.18 : clue.rel === '<' ? 0.18 : 0
  // 輕微彈性過渡到目標傾角
  const ease = animProgress >= 1 ? 1 : 1 - Math.pow(1 - animProgress, 3)
  const wobble = animProgress < 1 ? Math.sin(animProgress * Math.PI * 2.5) * 0.05 * (1 - animProgress) : 0
  const tilt = targetTilt * ease + wobble

  const pillarH = 152 * scaleFactor

  // 底座
  draw.roundRect(g, cx - 64 * scaleFactor, py + pillarH, 128 * scaleFactor, 20 * scaleFactor, 10, '#78350f', '#fbbf24', 2)
  // 支柱
  g.fillStyle = '#d97706'
  g.fillRect(cx - 7 * scaleFactor, py, 14 * scaleFactor, pillarH + 2)
  // 金色支點三角
  g.beginPath()
  g.moveTo(cx - 18 * scaleFactor, py + 12 * scaleFactor)
  g.lineTo(cx + 18 * scaleFactor, py + 12 * scaleFactor)
  g.lineTo(cx, py - 14 * scaleFactor)
  g.closePath()
  g.fillStyle = '#facc15'
  g.fill()

  // 傾斜橫桿
  g.save()
  g.translate(cx, py)
  g.rotate(tilt)
  draw.roundRect(g, -half - 8, -7 * scaleFactor, half * 2 + 16, 14 * scaleFactor, 7, '#fde047', '#b45309', 3)
  g.restore()

  // 左右托盤與物品
  const ends = [-1, 1].map((s) => ({
    x: cx + s * half * Math.cos(tilt),
    y: py + s * half * Math.sin(tilt),
  }))
  const sides = [clue.left, clue.right]
  ends.forEach((e, k) => {
    const panY = e.y + 72 * scaleFactor
    const spread = 56 * scaleFactor
    g.strokeStyle = '#fbbf24'
    g.lineWidth = 2.5
    g.beginPath()
    g.moveTo(e.x, e.y)
    g.lineTo(e.x - spread, panY)
    g.moveTo(e.x, e.y)
    g.lineTo(e.x + spread, panY)
    g.stroke()

    g.beginPath()
    g.ellipse(e.x, panY, 68 * scaleFactor, 16 * scaleFactor, 0, 0, Math.PI)
    g.fillStyle = '#f59e0b'
    g.fill()
    g.lineWidth = 3
    g.strokeStyle = '#fef08a'
    g.stroke()

    const list = sides[k]
    const baseSize = list.length >= 4 ? 30 : list.length === 3 ? 35 : 42
    const size = Math.round(baseSize * scaleFactor)
    const gap = size * 0.94
    g.font = `${size}px ${EMOJI_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    list.forEach((it, i) => {
      g.fillText(items[it], e.x + (i - (list.length - 1) / 2) * gap, panY + 2)
    })
  })

  // 關係符號徽章（> / < / =）
  const badgeY = py + pillarH * 0.66
  const badgeBg = clue.rel === '=' ? '#0ea5e9' : '#7c3aed'
  draw.roundRect(g, cx - 26 * scaleFactor, badgeY - 24 * scaleFactor, 52 * scaleFactor, 48 * scaleFactor, 14, badgeBg, '#ffffff', 3)
  draw.text(g, clue.rel, cx, badgeY + 2, Math.round(34 * scaleFactor), '#ffffff')
}

export interface LedScreenState {
  phase: 'wait' | 'ask' | 'reveal' | 'podium' | 'done'
  question: Question | undefined
  questionIndex: number
  totalQuestions: number
  questionPrompt: string
  timeLeft: number
  answerSec: number
  sincePhase: number
  ambientTime: number
  answeredCount: number
  totalPlayers: number
}

/** 繪製中央巨型 3D LED 大螢幕（1280×720 高解析度） */
export function renderLedScreen(g: CanvasRenderingContext2D | null, state: LedScreenState) {
  if (!g) return
  const W = 1280
  const H = 720

  // 1. 實驗室深翠綠科技背景
  const bg = g.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b2924')
  bg.addColorStop(1, '#0f172a')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)

  // 柔和實驗室方格紋理
  g.save()
  g.strokeStyle = 'rgba(56, 189, 248, 0.08)'
  g.lineWidth = 1.5
  for (let x = 40; x < W; x += 64) {
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, H)
    g.stroke()
  }
  for (let y = 40; y < H; y += 64) {
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(W, y)
    g.stroke()
  }
  g.restore()

  // 外框霓虹裝飾線
  draw.roundRect(g, 14, 14, W - 28, H - 28, 22, 'rgba(15, 23, 42, 0.35)', '#2dd4bf', 4)

  // 賽前預覽畫面
  if (!state.question || state.phase === 'wait') {
    draw.roundRect(g, 290, 64, 700, 74, 37, 'rgba(20, 184, 166, 0.25)', '#5eead4', 3)
    draw.text(g, '⚖️ 實驗室天平猜重 ⚖️', W / 2, 102, 46, '#fef08a')

    // 示範動態搖擺天平
    const demoTilt = Math.sin(state.ambientTime * 2.2) * 0.16
    const cx = W / 2
    const py = 270
    const half = 165
    draw.roundRect(g, cx - 80, py + 170, 160, 22, 11, '#78350f', '#fbbf24', 2)
    g.fillStyle = '#d97706'
    g.fillRect(cx - 8, py, 16, 172)
    g.save()
    g.translate(cx, py)
    g.rotate(demoTilt)
    draw.roundRect(g, -half - 8, -8, half * 2 + 16, 16, 8, '#fde047', '#b45309', 3)
    g.restore()

    const demoItems = ['🍎', '🍇']
    ;[-1, 1].forEach((s, k) => {
      const ex = cx + s * half * Math.cos(demoTilt)
      const ey = py + s * half * Math.sin(demoTilt)
      const panY = ey + 82
      g.strokeStyle = '#fbbf24'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(ex, ey)
      g.lineTo(ex - 64, panY)
      g.moveTo(ex, ey)
      g.lineTo(ex + 64, panY)
      g.stroke()
      g.beginPath()
      g.ellipse(ex, panY, 76, 18, 0, 0, Math.PI)
      g.fillStyle = '#f59e0b'
      g.fill()
      g.font = `54px ${EMOJI_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'alphabetic'
      g.fillText(demoItems[k], ex, panY + 2)
    })

    draw.text(g, '觀察天平傾角推理重量，用手機快速搶答！', W / 2, 560, 34, '#ccfbf1')
    draw.text(g, '越早答對分數越高，共 6 題準備開始！', W / 2, 618, 28, '#fde047')
    return
  }

  const q = state.question
  const showAns = state.phase === 'reveal' || state.phase === 'podium' || state.phase === 'done'

  // 2. 頂部題號、作答人數與題目
  draw.roundRect(g, 34, 30, 195, 48, 24, 'rgba(250, 204, 21, 0.2)', '#facc15', 2.5)
  draw.text(g, `第 ${Math.max(0, state.questionIndex) + 1} / ${state.totalQuestions} 題`, 131, 55, 24, '#fef08a')

  if (state.phase === 'ask') {
    draw.roundRect(g, W - 235, 30, 200, 48, 24, 'rgba(56, 189, 248, 0.2)', '#38bdf8', 2.5)
    draw.text(g, `已作答 ${state.answeredCount} / ${state.totalPlayers}`, W - 135, 55, 23, '#bae6fd')
  } else {
    draw.roundRect(g, W - 235, 30, 200, 48, 24, 'rgba(74, 222, 128, 0.25)', '#4ade80', 2.5)
    draw.text(g, '💡 揭曉答案', W - 135, 55, 24, '#bbf7d0')
  }

  draw.text(g, state.questionPrompt, W / 2, 64, 48, '#ffffff')

  // 單題倒數條
  if (state.phase === 'ask') {
    const ratio = Math.max(0, Math.min(1, state.timeLeft / state.answerSec))
    draw.roundRect(g, 340, 102, 600, 14, 7, 'rgba(255,255,255,0.16)')
    draw.roundRect(g, 340, 102, Math.max(14, 600 * ratio), 14, 7, state.timeLeft < 2 ? '#f43f5e' : '#2dd4bf')
  }

  // 3. 中央 2～3 座天平卡片
  const k = q.clues.length
  const areaX = 34
  const areaW = W - 68
  const gap = 18
  const cardW = (areaW - gap * (k - 1)) / k
  const scaleFactor = k === 3 ? 0.9 : 1.08
  const animProgress = Math.min(1, state.sincePhase / 0.45)

  q.clues.forEach((clue, i) => {
    const x = areaX + i * (cardW + gap)
    const cx = x + cardW / 2
    draw.roundRect(g, x, 130, cardW, 315, 22, 'rgba(255, 255, 255, 0.08)', 'rgba(94, 234, 212, 0.45)', 2.5)
    drawLedScale(g, cx, 198, clue, q.items, scaleFactor, animProgress)
  })

  // 4. 下方選項卡（對應手機 4 色按鈕）
  const m = q.options.length
  const bw = 220
  const bgap = 28
  const x0 = W / 2 - (m * bw + (m - 1) * bgap) / 2
  const optY = 468
  const optH = 148

  q.options.forEach((opt, i) => {
    const x = x0 + i * (bw + bgap)
    const isAns = i === q.answerIndex
    g.save()
    if (showAns && !isAns) g.globalAlpha = 0.28
    const lift = showAns && isAns ? -6 : 0
    draw.roundRect(
      g,
      x,
      optY + lift,
      bw,
      optH,
      24,
      OPTION_COLORS[i % OPTION_COLORS.length],
      showAns && isAns ? '#fef08a' : '#ffffff',
      showAns && isAns ? 10 : 4,
    )
    if (q.ask.type === 'heaviest') {
      g.font = `76px ${EMOJI_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(opt, x + bw / 2, optY + lift + optH / 2 + 4)
    } else {
      draw.text(g, opt, x + bw / 2, optY + lift + optH / 2 + 2, 82, '#ffffff')
    }
    if (showAns && isAns) {
      draw.roundRect(g, x + bw / 2 - 48, optY + lift - 18, 96, 32, 16, '#facc15')
      draw.text(g, '正解', x + bw / 2, optY + lift - 2, 20, '#0f172a')
    }
    g.restore()
  })

  // 5. 底部實際重量揭曉列／作答提示
  if (showAns) {
    const weights = q.items.map((it, i) => `${it} = ${q.weights[i]}`).join('　　')
    draw.roundRect(g, 110, 636, W - 220, 56, 28, 'rgba(250, 204, 21, 0.2)', '#facc15', 2.5)
    draw.text(g, `⚖️ 實際重量：${weights}`, W / 2, 665, 32, '#fef08a')
  } else {
    draw.text(g, '觀察天平傾角推理，在手機上搶先選出正解！', W / 2, 666, 28, '#99f6e4')
  }
}
