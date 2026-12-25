import * as THREE from 'three'
import { draw, three, type RosterPlayer } from '@/sdk'
import { ANSWER_MS, QUESTIONS, type Question } from './logic'

export const OPTION_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ff9f1c']

export type StagePhase = 'wait' | 'flash' | 'ask' | 'reveal' | 'podium'

interface FloatingProp {
  mesh: THREE.Object3D
  baseY: number
  phase: number
  rotSpeedX: number
  rotSpeedY: number
  bobAmp: number
}

interface SpotBeam {
  pivot: THREE.Group
  baseZ: number
  phase: number
}

export interface FlashCircusStage {
  show: three.ShowStageRefs
  floatingProps: FloatingProp[]
  spotBeams: SpotBeam[]
  updateAmbient(dt: number, t: number, excited: boolean): void
  setDeskLight(playerId: string, mode: 'idle' | 'locked' | 'correct' | 'wrong', defaultHex: string): void
}

function toonMat(color: number, roughness = 0.55, metalness = 0.08, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
    flatShading: true,
  })
}

/** 建立紅白條紋嘉年華立柱 */
function createCarnivalPillar(x: number, z: number, height = 7.2): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)

  // 金色底座
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 0.5, 10), toonMat(0xfacc15, 0.35, 0.25))
  base.position.y = 0.25
  base.castShadow = true
  base.receiveShadow = true
  g.add(base)

  // 紅白交替條紋段
  const segCount = 8
  const segH = (height - 0.8) / segCount
  const redMat = toonMat(0xef4444, 0.45, 0.05)
  const whiteMat = toonMat(0xfef2f2, 0.45, 0.05)
  for (let i = 0; i < segCount; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, segH + 0.01, 10),
      i % 2 === 0 ? redMat : whiteMat,
    )
    seg.position.y = 0.5 + segH * (i + 0.5)
    seg.castShadow = true
    g.add(seg)
  }

  // 頂部金色圓飾 + 發光星星寶珠
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.42, 0.35, 10), toonMat(0xfacc15, 0.3, 0.3))
  cap.position.y = height - 0.12
  g.add(cap)

  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    toonMat(0xfde047, 0.2, 0.15, 0xfacc15, 0.65),
  )
  orb.position.y = height + 0.48
  g.add(orb)

  return g
}

/** 建立立體發光星辰（雙四面體交錯 Low Poly 魔法星） */
function createMagicStar(color: number, scale = 0.55): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(color, 0.25, 0.15, color, 0.55)
  const a = new THREE.Mesh(new THREE.OctahedronGeometry(scale, 0), mat)
  const b = new THREE.Mesh(new THREE.OctahedronGeometry(scale * 0.85, 0), mat)
  b.rotation.set(Math.PI / 4, Math.PI / 4, 0)
  g.add(a, b)
  return g
}

/** 建立舞台高處聚光燈與柔和半透明光束 */
function createSpotlightBeam(x: number, y: number, z: number, color: number, tiltZ: number): SpotBeam {
  const pivot = new THREE.Group()
  pivot.position.set(x, y, z)
  pivot.rotation.z = tiltZ

  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.5, 0.8, 8), toonMat(0x1e293b, 0.4, 0.3))
  pivot.add(housing)

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 10),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
  )
  lens.rotation.x = Math.PI / 2
  lens.position.y = -0.41
  pivot.add(lens)

  const coneGeo = new THREE.ConeGeometry(2.6, 12.5, 12, 1, true)
  const coneMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const cone = new THREE.Mesh(coneGeo, coneMat)
  cone.position.y = -6.65
  pivot.add(cone)

  return { pivot, baseZ: tiltZ, phase: x * 0.35 }
}

/** 建立馬戲團頂部三角彩旗串 */
function createCircusBunting(screenW: number, topY: number, z: number): THREE.Group {
  const g = new THREE.Group()
  const colors = [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc]
  const count = 14
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1)
    const x = (t - 0.5) * (screenW + 4.4)
    const sag = Math.sin(t * Math.PI) * 0.55
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.72, 3), toonMat(colors[i % colors.length], 0.45))
    flag.rotation.x = Math.PI
    flag.position.set(x, topY - sag, z)
    g.add(flag)
  }
  return g
}

/**
 * 建立「024 數字閃現」專屬 3D 魔法馬戲團閃現綜藝舞台。
 */
export function buildFlashCircusStage(players: RosterPlayer[]): FlashCircusStage {
  const screenW = 14.0
  const screenH = 7.875 // 精準 16:9

  const show = three.buildShowStage(players, { buzzers: true,
    floorColor: 0x3b1764,
    wallColor: 0x220a40,
    screenW,
    screenH,
  })

  // 舞台地毯紅毯裝飾圓盤
  const carpet = new THREE.Mesh(
    new THREE.CylinderGeometry(9.8, 10.1, 0.08, 28),
    toonMat(0x7e22ce, 0.65, 0.05),
  )
  carpet.position.set(0, 0.04, 1.4)
  carpet.receiveShadow = true
  show.root.add(carpet)

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(9.8, 0.14, 8, 32),
    toonMat(0xfde047, 0.3, 0.25, 0xfacc15, 0.25),
  )
  innerRing.rotation.x = Math.PI / 2
  innerRing.position.set(0, 0.1, 1.4)
  show.root.add(innerRing)

  // 兩側紅白條紋嘉年華立柱
  show.root.add(createCarnivalPillar(-screenW / 2 - 1.35, -4.15, 8.6))
  show.root.add(createCarnivalPillar(screenW / 2 + 1.35, -4.15, 8.6))
  show.root.add(createCarnivalPillar(-screenW / 2 - 4.2, -1.6, 6.2))
  show.root.add(createCarnivalPillar(screenW / 2 + 4.2, -1.6, 6.2))

  // 外側額外氣球柱，加強嘉年華熱鬧氛圍
  show.root.add(three.createBalloonPost(-screenW / 2 - 3.6, 1.2, 2))
  show.root.add(three.createBalloonPost(screenW / 2 + 3.6, 1.2, 5))

  // 馬戲團頂部三角彩旗
  show.root.add(createCircusBunting(screenW, 5.6 + screenH / 2 + 1.65, -4.2))

  // 漂浮旋轉的立體發光星辰與魔法幾何方塊
  const floatingProps: FloatingProp[] = []
  const propSpecs = [
    { x: -9.4, y: 7.4, z: -2.4, kind: 'star', color: 0xfde047, size: 0.58 },
    { x: 9.4, y: 7.4, z: -2.4, kind: 'star', color: 0x38bdf8, size: 0.58 },
    { x: -10.8, y: 4.8, z: -0.6, kind: 'cube', color: 0xff4d6d, size: 0.62 },
    { x: 10.8, y: 4.8, z: -0.6, kind: 'cube', color: 0x4ade80, size: 0.62 },
    { x: -8.6, y: 9.6, z: -3.8, kind: 'cube', color: 0xc084fc, size: 0.48 },
    { x: 8.6, y: 9.6, z: -3.8, kind: 'cube', color: 0xff9f1c, size: 0.48 },
    { x: -11.5, y: 8.6, z: -3.2, kind: 'star', color: 0xf472b6, size: 0.44 },
    { x: 11.5, y: 8.6, z: -3.2, kind: 'star', color: 0xfde047, size: 0.44 },
  ]
  propSpecs.forEach((sp, i) => {
    const obj: THREE.Object3D =
      sp.kind === 'star'
        ? createMagicStar(sp.color, sp.size)
        : new THREE.Mesh(
            new THREE.BoxGeometry(sp.size, sp.size, sp.size),
            toonMat(sp.color, 0.3, 0.15, sp.color, 0.42),
          )
    obj.position.set(sp.x, sp.y, sp.z)
    show.root.add(obj)
    floatingProps.push({
      mesh: obj,
      baseY: sp.y,
      phase: i * 0.9,
      rotSpeedX: 0.65 + (i % 3) * 0.3,
      rotSpeedY: 1.0 + (i % 2) * 0.45,
      bobAmp: 0.32 + (i % 3) * 0.1,
    })
  })

  // 舞台頂部左右聚光燈柱與光束
  const spotBeams: SpotBeam[] = [
    createSpotlightBeam(-9.2, 11.8, -1.8, 0xfde047, -0.45),
    createSpotlightBeam(9.2, 11.8, -1.8, 0x38bdf8, 0.45),
    createSpotlightBeam(-5.0, 12.2, -2.5, 0xf472b6, -0.22),
    createSpotlightBeam(5.0, 12.2, -2.5, 0x4ade80, 0.22),
  ]
  spotBeams.forEach((sb) => show.root.add(sb.pivot))

  return {
    show,
    floatingProps,
    spotBeams,
    updateAmbient(dt, t, excited) {
      show.updateAmbient(dt, t)
      const speedMul = excited ? 2.1 : 1.0
      for (const fp of floatingProps) {
        fp.mesh.position.y = fp.baseY + Math.sin(t * 2.2 * speedMul + fp.phase) * fp.bobAmp
        fp.mesh.rotation.x += fp.rotSpeedX * speedMul * dt
        fp.mesh.rotation.y += fp.rotSpeedY * speedMul * dt
      }
      for (const sb of spotBeams) {
        sb.pivot.rotation.z = sb.baseZ + Math.sin(t * 1.3 * speedMul + sb.phase) * 0.16
      }
    },
    setDeskLight(playerId, mode, defaultHex) {
      const mat = show.deskLights.get(playerId)
      if (!mat) return
      if (mode === 'correct') {
        mat.color.setHex(0x4ade80)
        mat.emissive.setHex(0x22c55e)
        mat.emissiveIntensity = 1.6
      } else if (mode === 'wrong') {
        mat.color.setHex(0xf87171)
        mat.emissive.setHex(0xef4444)
        mat.emissiveIntensity = 1.35
      } else if (mode === 'locked') {
        mat.color.setHex(0xfef08a)
        mat.emissive.setHex(0xfacc15)
        mat.emissiveIntensity = 1.25
      } else {
        mat.color.setHex(0xffffff)
        mat.emissive.set(defaultHex)
        mat.emissiveIntensity = 0.45
      }
    },
  }
}

export interface ScreenRenderParams {
  phase: StagePhase
  question: Question | null
  questionIndex: number
  phaseElapsed: number
  flashDuration: number
  answeredCount: number
  totalPlayers: number
  time: number
}

const SCREEN_W = 1280
const SCREEN_H = 720
const BOARD = { x: 76, y: 112, w: 1128, h: 556 }

/** 在 1280×720 的 3D LED 大螢幕上繪製高清晰遊戲畫面 */
export function renderCircusScreen(stage: FlashCircusStage, params: ScreenRenderParams) {
  const g = stage.show.screenCtx
  if (!g) return

  const { phase, question: q, questionIndex, phaseElapsed, flashDuration, answeredCount, totalPlayers, time } = params

  // 魔法馬戲團背景漸層
  const bg = g.createLinearGradient(0, 0, 0, SCREEN_H)
  bg.addColorStop(0, '#1e1042')
  bg.addColorStop(0.55, '#31146b')
  bg.addColorStop(1, '#1a0c38')
  g.fillStyle = bg
  g.fillRect(0, 0, SCREEN_W, SCREEN_H)

  // 馬戲團柔和放射狀條紋背景
  g.save()
  g.translate(SCREEN_W / 2, SCREEN_H / 2)
  const rays = 16
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2 + time * 0.12
    const a1 = a0 + Math.PI / rays
    g.beginPath()
    g.moveTo(0, 0)
    g.arc(0, 0, 820, a0, a1)
    g.closePath()
    g.fillStyle = 'rgba(255, 255, 255, 0.035)'
    g.fill()
  }
  g.restore()

  // 金色外框與頂部標題帶
  draw.roundRect(g, 18, 18, SCREEN_W - 36, SCREEN_H - 36, 28, 'rgba(15, 10, 36, 0.35)', '#facc15', 6)

  const qNum = Math.max(0, questionIndex) + 1

  if (phase === 'wait' || !q) {
    // 賽前預覽魔法馬戲團大螢幕
    draw.roundRect(g, 290, 96, 700, 92, 46, 'rgba(250, 204, 21, 0.18)', '#facc15', 4)
    draw.text(g, '🎪 魔法馬戲團・數字閃現 🎪', SCREEN_W / 2, 144, 46, '#fde047')

    const previewEmojis = ['🍩', '⭐', '🍎', '🎈', '🍓', '🐤']
    previewEmojis.forEach((em, i) => {
      const px = 240 + i * 160
      const py = 350 + Math.sin(time * 3.5 + i * 0.9) * 26
      g.save()
      g.translate(px, py)
      g.rotate(Math.sin(time * 2 + i) * 0.18)
      g.font = '86px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(em, 0, 0)
      g.restore()
    })

    draw.roundRect(g, 220, 510, 840, 108, 32, 'rgba(255, 255, 255, 0.12)', 'rgba(255,255,255,0.35)', 3)
    draw.text(g, '盯緊大螢幕！看清楚閃過幾個目標物件 👀', SCREEN_W / 2, 566, 38, '#ffffff')
  } else if (phase === 'flash') {
    // 閃現階段：高對比亮白魔法展示畫板，確保每一個物件極度清晰
    draw.roundRect(g, 56, 36, 250, 56, 28, 'rgba(250, 204, 21, 0.22)', '#facc15', 3)
    draw.text(g, `第 ${qNum} / ${QUESTIONS} 題`, 181, 66, 30, '#fde047')

    draw.text(g, '✨ 看清楚！ ✨', SCREEN_W / 2, 65, 42, '#ffffff')

    // 閃現剩餘進度條
    const ratio = Math.max(0, Math.min(1, 1 - phaseElapsed / Math.max(0.1, flashDuration)))
    draw.roundRect(g, 920, 48, 300, 32, 16, 'rgba(255,255,255,0.16)')
    draw.roundRect(g, 920, 48, Math.max(24, 300 * ratio), 32, 16, '#facc15')

    // 高清晰亮色展示白板
    draw.roundRect(g, BOARD.x, BOARD.y, BOARD.w, BOARD.h, 34, '#fffdf7', '#facc15', 7)

    // 進場微幅彈出縮放（前 0.14 秒）
    const pop = Math.min(1, phaseElapsed / 0.14)
    const scale = 0.72 + 0.28 * (1 - Math.pow(1 - pop, 3))
    drawBoardItems(g, q, false, scale, 0)
  } else if (phase === 'ask') {
    // 作答階段：大字題目 + 倒數條 + 四色選項卡
    draw.roundRect(g, 56, 38, 250, 56, 28, 'rgba(250, 204, 21, 0.2)', '#facc15', 3)
    draw.text(g, `第 ${qNum} / ${QUESTIONS} 題`, 181, 68, 30, '#fde047')

    draw.roundRect(g, 940, 38, 284, 56, 28, 'rgba(56, 189, 248, 0.2)', '#38bdf8', 3)
    draw.text(g, `已作答 ${answeredCount} / ${totalPlayers}`, 1082, 68, 28, '#e0f2fe')

    // 醒目提問文字
    draw.text(g, `剛才有幾個  ${q.target}  ？`, SCREEN_W / 2, 178, 86, '#ffffff')

    // 作答倒數進度條
    const totalSec = ANSWER_MS / 1000
    const left = Math.max(0, totalSec - phaseElapsed)
    const pct = Math.max(0, Math.min(1, left / totalSec))
    const barColor = left < 2 ? '#ff4d6d' : '#2ec27e'
    draw.roundRect(g, 240, 260, 800, 30, 15, 'rgba(255,255,255,0.16)', 'rgba(255,255,255,0.35)', 2)
    draw.roundRect(g, 240, 260, Math.max(30, 800 * pct), 30, 15, barColor)
    draw.text(g, `${left.toFixed(1)}s`, 1075, 275, 30, left < 2 ? '#fda4af' : '#86efac', 'left')

    // 四張發光彩色選項卡
    const cardW = 228
    const cardH = 220
    const gap = 42
    const startX = (SCREEN_W - (cardW * 4 + gap * 3)) / 2
    const cardY = 344
    q.options.forEach((v, i) => {
      const cx = startX + i * (cardW + gap)
      draw.roundRect(g, cx, cardY, cardW, cardH, 32, OPTION_COLORS[i], '#ffffff', 7)
      // 頂部反光亮帶
      draw.roundRect(g, cx + 16, cardY + 14, cardW - 32, 24, 12, 'rgba(255,255,255,0.25)')
      draw.text(g, String(v), cx + cardW / 2, cardY + cardH / 2 + 8, 114, '#ffffff')
    })

    draw.text(g, '📱 快在手機上選出答案！越快答對分數越高 ⚡', SCREEN_W / 2, 636, 34, '#fde047')
  } else {
    // 揭曉階段（reveal / podium）：重新顯示展示場地，淡化干擾物並逐一圈出所有目標物件 + 高亮正解
    draw.roundRect(g, 56, 36, 250, 56, 28, 'rgba(250, 204, 21, 0.22)', '#facc15', 3)
    draw.text(g, `第 ${qNum} / ${QUESTIONS} 題`, 181, 66, 30, '#fde047')

    // 正解大橫幅
    draw.roundRect(g, 370, 28, 540, 72, 36, '#ff2d55', '#fde047', 5)
    draw.text(g, `✨ 答案：${q.count} 個 ${q.target} ✨`, SCREEN_W / 2, 66, 44, '#ffffff')

    // 右上角正解選項小卡高亮
    const ansIdx = q.options.indexOf(q.count)
    const ansColor = OPTION_COLORS[Math.max(0, ansIdx) % OPTION_COLORS.length]
    draw.roundRect(g, 975, 32, 245, 64, 22, ansColor, '#ffffff', 4)
    draw.text(g, `正解：${q.count}`, 1098, 66, 34, '#ffffff')

    // 高清晰展示白板 + 逐一圈選動畫
    draw.roundRect(g, BOARD.x, BOARD.y, BOARD.w, BOARD.h, 34, '#fffdf7', '#4ade80', 7)
    // 0.65 秒內依序圈出所有目標物件（至少保證全部顯示）
    const targetCount = Math.max(1, q.count)
    const revealedTargets = Math.min(targetCount, Math.max(1, Math.floor((phaseElapsed / 0.65) * targetCount) + 1))
    drawBoardItems(g, q, true, 1, revealedTargets)
  }

  stage.show.screenTex.needsUpdate = true
}

function drawBoardItems(
  g: CanvasRenderingContext2D,
  q: Question,
  highlight: boolean,
  scaleMul: number,
  revealedTargets: number,
) {
  let targetIdx = 0
  q.items.forEach((it) => {
    const x = BOARD.x + 54 + it.x * (BOARD.w - 108)
    const y = BOARD.y + 48 + it.y * (BOARD.h - 96)
    const isTarget = it.emoji === q.target
    const sizePx = Math.round(74 * it.size * scaleMul)

    g.save()
    g.globalAlpha = highlight && !isTarget ? 0.2 : 1
    g.translate(x, y)
    g.rotate(it.rot)
    g.font = `${sizePx}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(it.emoji, 0, 0)
    g.restore()

    if (highlight && isTarget) {
      targetIdx += 1
      if (targetIdx <= revealedTargets) {
        const radius = 48 * it.size
        // 外層發光金圈 + 紅圈
        g.save()
        g.beginPath()
        g.arc(x, y, radius + 4, 0, Math.PI * 2)
        g.lineWidth = 6
        g.strokeStyle = 'rgba(250, 204, 21, 0.7)'
        g.stroke()

        g.beginPath()
        g.arc(x, y, radius, 0, Math.PI * 2)
        g.lineWidth = 7
        g.strokeStyle = '#ff2d55'
        g.stroke()

        // 目標序號小徽章（1, 2, 3...）
        const bx = x + radius * 0.74
        const by = y - radius * 0.74
        g.fillStyle = '#ff2d55'
        g.beginPath()
        g.arc(bx, by, 17, 0, Math.PI * 2)
        g.fill()
        g.lineWidth = 3
        g.strokeStyle = '#ffffff'
        g.stroke()
        draw.text(g, String(targetIdx), bx, by + 1, 20, '#ffffff')
        g.restore()
      }
    }
  })
}
