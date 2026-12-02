import * as THREE from 'three'
import { draw, three, type RosterPlayer } from '@/sdk'
import {
  ANSWER_SEC,
  countOf,
  GRID_COLS,
  GRID_ROWS,
  ITEM_NAMES,
  QUESTION_COUNT,
  REVEAL_SEC,
  VIEW_SEC,
  type Phase,
  type PlayerState,
  type Question,
  type Scene,
} from './logic'

export const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#f4a100']
const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"'
const TEXT_FONT = '"PingFang TC", "Noto Sans TC", system-ui, sans-serif'

function toonMat(color: number, roughness = 0.48, metalness = 0.14) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface DetectiveDecorRefs {
  group: THREE.Group
  update(dt: number, t: number): void
}

/** 建立巨大 Low Poly 立體偵探放大鏡（含發光鏡片與底座） */
function createMagnifierProp(accentHex: number): {
  group: THREE.Group
  lensPivot: THREE.Group
  lensMat: THREE.MeshStandardMaterial
} {
  const group = new THREE.Group()

  // 舞台立座
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.36, 12), toonMat(0x1e293b, 0.45, 0.25))
  base.position.y = 0.18
  base.castShadow = true
  base.receiveShadow = true
  group.add(base)

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.18, 0.06, 6, 20),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    }),
  )
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.38
  group.add(ring)

  // 可微幅擺動的放大鏡本體
  const lensPivot = new THREE.Group()
  lensPivot.position.y = 0.36
  group.add(lensPivot)

  // 木質手柄
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.9, 8), toonMat(0x92400e, 0.7, 0.05))
  handle.position.set(0, 0.95, 0)
  handle.castShadow = true
  lensPivot.add(handle)

  // 金屬頸環
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.26, 8), toonMat(0xfacc15, 0.28, 0.6))
  collar.position.set(0, 1.96, 0)
  collar.castShadow = true
  lensPivot.add(collar)

  // 金色厚實放大鏡外框
  const frame = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 8, 20), toonMat(0xfacc15, 0.28, 0.55))
  frame.position.set(0, 3.12, 0)
  frame.castShadow = true
  lensPivot.add(frame)

  // 半透明青藍發光鏡片
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.4,
    roughness: 0.1,
    metalness: 0.1,
    transparent: true,
    opacity: 0.52,
  })
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 0.08, 18), lensMat)
  lens.rotation.x = Math.PI / 2
  lens.position.set(0, 3.12, 0)
  lensPivot.add(lens)

  // 鏡片斜向高光條
  const glint = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 1.15, 0.11),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }),
  )
  glint.position.set(-0.34, 3.24, 0.02)
  glint.rotation.z = -0.52
  lensPivot.add(glint)

  return { group, lensPivot, lensMat }
}

/** 建立舞台側邊聚光燈柱（含燈頭與半透明光錐） */
function createSpotlightTower(beamColor: number, aimDir: number): {
  group: THREE.Group
  headPivot: THREE.Group
  beamMat: THREE.MeshBasicMaterial
} {
  const group = new THREE.Group()

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 0.35, 8), toonMat(0x0f172a, 0.5, 0.3))
  base.position.y = 0.175
  base.castShadow = true
  group.add(base)

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.8, 8), toonMat(0x334155, 0.4, 0.4))
  pole.position.y = 2.6
  pole.castShadow = true
  group.add(pole)

  // 燈柱發光節環
  for (const y of [1.6, 3.2]) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.04, 6, 12),
      new THREE.MeshStandardMaterial({
        color: beamColor,
        emissive: beamColor,
        emissiveIntensity: 0.85,
        roughness: 0.3,
      }),
    )
    band.rotation.x = Math.PI / 2
    band.position.y = y
    group.add(band)
  }

  // 可擺動燈頭 + 半透明光錐
  const headPivot = new THREE.Group()
  headPivot.position.set(0, 5.05, 0)
  headPivot.rotation.z = aimDir * 0.55
  group.add(headPivot)

  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.72, 10), toonMat(0x1e293b, 0.35, 0.45))
  housing.rotation.z = Math.PI / 2
  housing.castShadow = true
  headPivot.add(housing)

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  )
  bulb.position.set(aimDir * 0.34, 0, 0)
  headPivot.add(bulb)

  const beamMat = new THREE.MeshBasicMaterial({
    color: beamColor,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.7, 6.2, 12, 1, true), beamMat)
  cone.position.set(aimDir * 3.2, 0, 0)
  cone.rotation.z = aimDir * (Math.PI / 2)
  headPivot.add(cone)

  return { group, headPivot, beamMat }
}

/** 建立偵探證物發光問號方塊柱 */
function createCluePillar(colorHex: number): { group: THREE.Group; orb: THREE.Mesh } {
  const group = new THREE.Group()
  const ped = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 1.15), toonMat(0x1e293b, 0.45, 0.2))
  ped.position.y = 0.675
  ped.castShadow = true
  ped.receiveShadow = true
  group.add(ped)

  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.14, 1.26), toonMat(0xfacc15, 0.3, 0.45))
  topTrim.position.y = 1.38
  group.add(topTrim)

  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.54, 0),
    new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.35,
      flatShading: true,
    }),
  )
  orb.position.y = 2.25
  orb.castShadow = true
  group.add(orb)

  return { group, orb }
}

/**
 * 舞台兩側專屬「觀察偵探秀」Low Poly 3D 裝飾：
 * - 左右巨大立體放大鏡（微微掃描晃動）
 * - 左右舞台聚光燈柱（半透明掃描光錐）
 * - 偵探證物發光寶石柱
 * - 外圍彩色氣球柱
 */
export function buildDetectiveShowDecor(): DetectiveDecorRefs {
  const group = new THREE.Group()

  // 1. 左右巨大立體放大鏡
  const magL = createMagnifierProp(0x38bdf8)
  magL.group.position.set(-9.6, 0, -0.6)
  magL.group.rotation.y = 0.42
  group.add(magL.group)

  const magR = createMagnifierProp(0xfacc15)
  magR.group.position.set(9.6, 0, -0.6)
  magR.group.rotation.y = -0.42
  group.add(magR.group)

  // 2. 左右聚光燈柱
  const spotL = createSpotlightTower(0x38bdf8, 1)
  spotL.group.position.set(-8.7, 0, -3.5)
  group.add(spotL.group)

  const spotR = createSpotlightTower(0xfacc15, -1)
  spotR.group.position.set(8.7, 0, -3.5)
  group.add(spotR.group)

  // 3. 前側偵探證物展示柱
  const clueL = createCluePillar(0x38bdf8)
  clueL.group.position.set(-10.1, 0, 2.0)
  clueL.group.rotation.y = 0.3
  group.add(clueL.group)

  const clueR = createCluePillar(0xf472b6)
  clueR.group.position.set(10.1, 0, 2.0)
  clueR.group.rotation.y = -0.3
  group.add(clueR.group)

  // 4. 外圍彩色氣球柱
  group.add(three.createBalloonPost(-11.4, -2.0, 2))
  group.add(three.createBalloonPost(11.4, -2.0, 5))

  // 5. 舞台前方柔光補光
  const frontLight = new THREE.PointLight(0xe0f2fe, 1.35, 34)
  frontLight.position.set(0, 9.5, 6.5)
  group.add(frontLight)

  return {
    group,
    update(dt, t) {
      // 放大鏡柔和掃描晃動與鏡片呼吸光
      magL.lensPivot.rotation.z = Math.sin(t * 1.4) * 0.14 - 0.08
      magL.lensPivot.rotation.y = Math.sin(t * 0.9) * 0.18
      magL.lensMat.emissiveIntensity = 0.32 + 0.22 * Math.sin(t * 2.8)

      magR.lensPivot.rotation.z = Math.sin(t * 1.4 + Math.PI) * 0.14 + 0.08
      magR.lensPivot.rotation.y = Math.sin(t * 0.9 + 1.2) * 0.18
      magR.lensMat.emissiveIntensity = 0.32 + 0.22 * Math.sin(t * 2.8 + 1.5)

      // 聚光燈掃光
      spotL.headPivot.rotation.z = 0.45 + Math.sin(t * 1.1) * 0.18
      spotL.beamMat.opacity = 0.11 + 0.05 * Math.sin(t * 2.4)
      spotR.headPivot.rotation.z = -0.45 - Math.sin(t * 1.1 + 1.4) * 0.18
      spotR.beamMat.opacity = 0.11 + 0.05 * Math.sin(t * 2.4 + 1.1)

      // 懸浮證物寶石自轉
      clueL.orb.rotation.y += dt * 1.5
      clueL.orb.position.y = 2.25 + Math.sin(t * 2.6) * 0.14
      clueR.orb.rotation.y -= dt * 1.5
      clueR.orb.position.y = 2.25 + Math.sin(t * 2.6 + Math.PI) * 0.14
    },
  }
}

export interface ObservationLedState {
  started: boolean
  phase: Phase
  index: number
  question: Question | null
  sincePhase: number
  ambientTime: number
  players: RosterPlayer[]
  playerStates: Map<string, PlayerState>
}

const SCREEN_W = 1280
const SCREEN_H = 720

function drawSceneGrid(
  g: CanvasRenderingContext2D,
  scene: Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  highlight?: string,
  ambientTime = 0,
) {
  const cw = w / GRID_COLS
  const ch = h / GRID_ROWS
  const pad = Math.min(cw, ch) * 0.055

  // 柔和明亮畫框背景（保證所有 Emoji 與格子極致清晰）
  draw.roundRect(g, x - 10, y - 10, w + 20, h + 20, 22, 'rgba(255, 255, 255, 0.96)', '#facc15', 4)

  scene.cellColors.forEach((color, i) => {
    const cx = x + (i % GRID_COLS) * cw
    const cy = y + Math.floor(i / GRID_COLS) * ch
    draw.roundRect(g, cx + pad, cy + pad, cw - pad * 2, ch - pad * 2, 14, color)
  })

  const size = Math.min(cw, ch) * 0.58
  const pulse = 1 + Math.sin(ambientTime * 8) * 0.08
  for (const it of scene.items) {
    const cx = x + (it.cell % GRID_COLS) * cw + cw / 2 + it.jx * cw * 0.12
    const cy = y + Math.floor(it.cell / GRID_COLS) * ch + ch / 2 + it.jy * ch * 0.12

    if (highlight && it.emoji === highlight) {
      g.save()
      g.beginPath()
      g.arc(cx, cy, size * 0.72 * pulse, 0, Math.PI * 2)
      g.fillStyle = 'rgba(250, 204, 21, 0.34)'
      g.fill()
      g.strokeStyle = '#ef4444'
      g.lineWidth = 6
      g.stroke()
      g.restore()
    }

    g.save()
    g.translate(cx, cy)
    g.rotate(it.rot)
    g.font = `${Math.round(size)}px ${EMOJI_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(it.emoji, 0, size * 0.05)
    g.restore()
  }
}

function drawOptionCards(
  g: CanvasRenderingContext2D,
  q: Question,
  x: number,
  y: number,
  w: number,
  h: number,
  reveal: boolean,
) {
  const n = q.options.length
  const cols = n <= 2 ? n : 2
  const rows = Math.ceil(n / cols)
  const gap = 16
  const bw = (w - gap * (cols - 1)) / cols
  const bh = (h - gap * (rows - 1)) / rows

  q.options.forEach((label, i) => {
    const bx = x + (i % cols) * (bw + gap)
    const by = y + Math.floor(i / cols) * (bh + gap)
    const isRight = i === q.answer
    const fill = reveal && !isRight ? 'rgba(255, 255, 255, 0.14)' : OPTION_COLORS[i % OPTION_COLORS.length]
    const stroke = reveal && isRight ? '#fef08a' : 'rgba(255,255,255,0.45)'
    const lineW = reveal && isRight ? 7 : 3

    draw.roundRect(g, bx, by, bw, bh, 22, fill, stroke, lineW)

    const isEmoji = Boolean(ITEM_NAMES[label])
    const labelSize = Math.round(Math.min(bh * (isEmoji ? 0.48 : 0.46), 76))
    g.save()
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (isEmoji) {
      g.font = `${labelSize}px ${EMOJI_FONT}`
      g.fillStyle = '#ffffff'
      g.fillText(label, bx + bw / 2, by + bh * 0.44)
      draw.text(g, ITEM_NAMES[label], bx + bw / 2, by + bh * 0.82, Math.min(24, Math.round(bh * 0.18)), '#ffffff', 'center', 800)
    } else {
      g.font = `900 ${labelSize}px ${TEXT_FONT}`
      g.fillStyle = reveal && !isRight ? 'rgba(255,255,255,0.55)' : '#ffffff'
      g.fillText(label, bx + bw / 2, by + bh / 2)
    }
    g.restore()

    if (reveal && isRight) {
      draw.roundRect(g, bx + bw - 102, by + 10, 92, 32, 16, '#15803d', '#fef08a', 2.5)
      draw.text(g, '✔ 正解', bx + bw - 56, by + 27, 18, '#ffffff', 'center', 900)
    }
  })
}

function drawPlayerStatusStrip(
  g: CanvasRenderingContext2D,
  players: RosterPlayer[],
  states: Map<string, PlayerState>,
  y: number,
  h: number,
  reveal: boolean,
) {
  const n = Math.max(1, players.length)
  const padX = 44
  const gap = 12
  const cardW = Math.min(220, (SCREEN_W - padX * 2 - gap * (n - 1)) / n)
  const totalW = cardW * n + gap * (n - 1)
  const startX = (SCREEN_W - totalW) / 2
  const compact = cardW < 170

  players.forEach((p, i) => {
    const st = states.get(p.id)
    const x = startX + i * (cardW + gap)
    const cx = x + cardW / 2

    const answered = st?.answered ?? null
    const isCorrect = Boolean(reveal && answered && answered.points > 0)
    const isWrong = Boolean(reveal && answered && answered.points === 0)

    const fill = isCorrect
      ? 'rgba(34, 197, 94, 0.25)'
      : isWrong
        ? 'rgba(239, 68, 68, 0.22)'
        : 'rgba(15, 23, 42, 0.8)'
    const stroke = isCorrect ? '#4ade80' : isWrong ? '#f87171' : answered ? '#38bdf8' : p.hex

    draw.roundRect(g, x, y, cardW, h, 16, fill, stroke, isCorrect ? 4.5 : 3)
    draw.avatar(g, p, x + 24, y + 26, 15)
    draw.text(g, p.name.slice(0, compact ? 4 : 6), x + 46, y + 26, compact ? 17 : 20, '#ffffff', 'left', 800)

    let statusText = '思考中…'
    let statusColor = '#cbd5e1'
    if (reveal) {
      if (!answered) {
        statusText = '⌛ 未作答'
        statusColor = '#94a3b8'
      } else if (answered.points > 0) {
        statusText = `✅ +${answered.points}`
        statusColor = '#4ade80'
      } else {
        statusText = '❌ 答錯'
        statusColor = '#fca5a5'
      }
    } else if (!st?.active) {
      statusText = '離線'
      statusColor = '#64748b'
    } else if (answered) {
      statusText = '🔒 已作答'
      statusColor = '#38bdf8'
    }

    draw.text(g, statusText, cx, y + h * 0.56, compact ? 19 : 22, statusColor, 'center', 900)
    draw.text(g, `總分 ${st?.total ?? 0}`, cx, y + h - 20, 17, '#fde047', 'center', 800)
  })
}

function answerSummaryText(q: Question): string {
  const right = q.options[q.answer]
  if (q.kind === 'count' && q.target) {
    return `畫面裡共有 ${right} 個 ${q.target}（${ITEM_NAMES[q.target] ?? ''}）`
  }
  if (q.kind === 'total') {
    return `畫面裡總共有 ${right} 個物件`
  }
  if (q.kind === 'most') {
    const cnt = countOf(q.scene, right)
    return `最多的是 ${right} ${ITEM_NAMES[right] ?? ''}（共 ${cnt} 個）`
  }
  if (q.kind === 'absent') {
    return `沒有出現的是 ${right} ${ITEM_NAMES[right] ?? ''}`
  }
  return q.target ? `${q.target} ${ITEM_NAMES[q.target] ?? ''}：${right}出現` : `正解：${right}`
}

/** 繪製高清晰 3D 偵探綜藝 LED 大螢幕（1280×720） */
export function renderObservationLedScreen(g: CanvasRenderingContext2D | null, st: ObservationLedState) {
  if (!g) return
  const W = SCREEN_W
  const H = SCREEN_H

  // 1. 深藍紫偵探綜藝背景 + 放射聚光與格線
  const bg = g.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#0f172a')
  bg.addColorStop(0.5, '#1e1b4b')
  bg.addColorStop(1, '#172554')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)

  g.save()
  const spot = g.createRadialGradient(W / 2, 160, 40, W / 2, 280, 650)
  spot.addColorStop(0, 'rgba(56, 189, 248, 0.22)')
  spot.addColorStop(0.55, 'rgba(250, 204, 21, 0.08)')
  spot.addColorStop(1, 'rgba(0, 0, 0, 0)')
  g.fillStyle = spot
  g.fillRect(0, 0, W, H)

  g.strokeStyle = 'rgba(255, 255, 255, 0.045)'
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

  const q = st.question
  const qNum = Math.max(1, Math.min(st.index + 1, QUESTION_COUNT))
  const totalSec = st.phase === 'view' ? VIEW_SEC : st.phase === 'answer' ? ANSWER_SEC : REVEAL_SEC
  const timeLeft = Math.max(0, totalSec - st.sincePhase)

  // 2. 頂部標題列與倒數徽章
  draw.roundRect(g, 36, 18, 224, 46, 23, '#1e293b', '#facc15', 3)
  draw.text(
    g,
    !st.started || !q ? '偵探準備中' : `第 ${qNum} / ${QUESTION_COUNT} 題`,
    148,
    42,
    24,
    '#fde047',
    'center',
    900,
  )

  const headerTitle =
    !st.started || !q
      ? '🔍 觀察力偵探秀'
      : st.phase === 'view'
        ? '👀 閃現觀察！記住畫面上的東西！'
        : st.phase === 'answer'
          ? '❓ 幕布蓋下！快用手機搶答！'
          : '✨ 真相大白！揭曉觀察答案！'
  draw.text(g, headerTitle, W / 2, 41, 31, '#ffffff', 'center', 900)

  const badgeFill =
    !st.started || !q
      ? '#0284c7'
      : st.phase === 'view'
        ? timeLeft <= 1.5
          ? '#ef4444'
          : '#f59e0b'
        : st.phase === 'answer'
          ? timeLeft <= 2.5
            ? '#ef4444'
            : '#16a34a'
          : '#7c3aed'
  const badgeText =
    !st.started || !q
      ? '倒數開場'
      : st.phase === 'reveal'
        ? '🔍 公布正解'
        : `⏱ 剩 ${Math.max(0, Math.ceil(timeLeft))} 秒`
  draw.roundRect(g, W - 260, 18, 224, 46, 23, badgeFill, '#ffffff', 3)
  draw.text(g, badgeText, W - 148, 42, 24, '#ffffff', 'center', 900)

  // 本階段倒數進度條
  const barX = 44
  const barW = W - 88
  draw.roundRect(g, barX, 74, barW, 12, 6, 'rgba(255,255,255,0.16)')
  if (st.started && q && (st.phase === 'view' || st.phase === 'answer' || st.phase === 'reveal')) {
    const ratio = Math.max(0, Math.min(1, timeLeft / totalSec))
    const barColor =
      st.phase === 'view'
        ? timeLeft <= 1.5
          ? '#f43f5e'
          : '#facc15'
        : st.phase === 'answer'
          ? timeLeft <= 2.5
            ? '#f43f5e'
            : '#38bdf8'
          : '#4ade80'
    draw.roundRect(g, barX, 74, Math.max(12, barW * ratio), 12, 6, barColor)
  }

  // 3. 依階段繪製主體畫面
  if (!st.started || st.phase === 'idle' || !q) {
    // 賽前預覽畫面
    draw.roundRect(g, 110, 126, W - 220, 500, 34, 'rgba(15, 23, 42, 0.78)', '#38bdf8', 5)
    const bob = Math.sin(st.ambientTime * 3.0) * 8
    g.save()
    g.font = `132px ${EMOJI_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('🔍', W / 2, 270 + bob)
    g.restore()
    draw.text(g, '準備好你的火眼金睛！', W / 2, 412, 54, '#fef08a', 'center', 900)
    draw.text(
      g,
      `每題先閃現畫面 ${VIEW_SEC} 秒 → 幕布蓋住後手機搶答（共 ${QUESTION_COUNT} 題）`,
      W / 2,
      490,
      28,
      '#e2e8f0',
      'center',
      700,
    )
    draw.text(g, '越快答對分數越高！最高 100 分！', W / 2, 546, 26, '#7dd3fc', 'center', 800)
    return
  }

  if (st.phase === 'view') {
    // 閃現觀察階段：最大化清晰展示場景物件格
    drawSceneGrid(g, q.scene, 64, 108, W - 128, 582, undefined, st.ambientTime)
    return
  }

  if (st.phase === 'answer') {
    // 幕布蓋住動畫 + 題目與彩色選項卡 + 底部玩家狀態
    const curtainEase = Math.min(1, st.sincePhase / 0.28)
    const dropOffset = (1 - curtainEase) * -45

    g.save()
    g.translate(0, dropOffset)
    // 偵探幕布底框
    draw.roundRect(g, 56, 102, W - 112, 434, 28, 'rgba(15, 23, 42, 0.84)', '#38bdf8', 4)

    // 頂部條紋幕布飾條
    for (let i = 0; i < 14; i++) {
      const sx = 64 + i * ((W - 128) / 14)
      const sw = (W - 128) / 14 - 4
      draw.roundRect(g, sx, 108, sw, 14, 7, i % 2 === 0 ? '#facc15' : '#38bdf8')
    }

    // 題目大標
    draw.roundRect(g, 96, 140, W - 192, 94, 22, 'rgba(30, 41, 59, 0.92)', '#facc15', 3.5)
    draw.text(g, `🔍 ${q.prompt}`, W / 2, 188, 44, '#ffffff', 'center', 900)

    // 選項卡片區
    drawOptionCards(g, q, 96, 254, W - 192, 262, false)
    g.restore()

    // 底部玩家狀態列
    drawPlayerStatusStrip(g, st.players, st.playerStates, 554, 142, false)
    return
  }

  if (st.phase === 'reveal') {
    // 揭曉階段：左邊重現場景並高亮目標、右邊高亮正解選項、底部顯示玩家得分
    drawSceneGrid(g, q.scene, 50, 108, 742, 414, q.target, st.ambientTime)

    // 右側題目與選項正解
    draw.roundRect(g, 814, 98, 424, 434, 24, 'rgba(15, 23, 42, 0.84)', '#facc15', 3.5)
    draw.text(g, q.prompt, 1026, 136, 26, '#fef08a', 'center', 900)
    draw.roundRect(g, 834, 162, 384, 44, 14, 'rgba(34, 197, 94, 0.24)', '#4ade80', 2)
    draw.text(g, answerSummaryText(q), 1026, 185, 20, '#86efac', 'center', 800)
    drawOptionCards(g, q, 834, 220, 384, 294, true)

    // 底部玩家本題得分列
    drawPlayerStatusStrip(g, st.players, st.playerStates, 554, 142, true)
    return
  }

  // done 緩衝畫面
  draw.roundRect(g, 140, 160, W - 280, 420, 34, 'rgba(15, 23, 42, 0.85)', '#facc15', 5)
  draw.text(g, '🎉 測驗結束！', W / 2, 310, 74, '#fde047', 'center', 900)
  draw.text(g, '前往 3D 頒獎典禮，看看誰的眼睛最利！', W / 2, 430, 36, '#ffffff', 'center', 800)
}
