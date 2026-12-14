import { audioSettings } from '@/sdk/audio'
import {
 INNER_RADIUS,
 OUTER_RADIUS,
 SPAWN_RADIUS,
 laneAngle,
 point,
 slidePoint,
 slideVisualProgress,
 target,
 type Grade,
 type Kind,
 type Note,
 type TimingBias,
} from './logic'

export const SPAWN_LEAD_MS = 1260
export const MOVE_LEAD_MS = 1000
export const RING_R = 5.35
export const TOUCH_R = 4.9
export const SHAKE_R = 8.4

export interface HitBurst {
 x: number
 y: number
 lane: number
 grade: Grade
 bias: TimingBias
 kind: Kind
 atMs: number
}

export interface LanePressFx {
 lane: number
 atMs: number
}

export interface DrumRenderState {
 notes: readonly Note[]
 judged: ReadonlyMap<number, Grade>
 activeNoteIds: ReadonlySet<number>
 activeSlideSteps?: ReadonlyMap<number, number>
 songMs: number
 nowPerfMs: number
 combo: number
 clean: number
 pulse: number
 bursts: readonly HitBurst[]
 laneFlashes: readonly LanePressFx[]
 /** 大螢幕半透明投影模式（疊加在 3D 巨型洗衣機玻璃門上） */
 hostOverlay?: boolean
}

export interface CalibrationDrumState {
 /** 當前拍內進度 0..1（1 / 0 為正中拍點重合瞬間） */
 beatPhase: number
 bpm: number
 mode: 'measure' | 'verify' | 'ready'
 measureCount: number
 verifyCount: number
 targetTaps: number
 offsetMs: number
 lastTapDeltaMs: number | null
 lastTapAtPerf: number
 nowPerfMs: number
}

const NOTE_COLORS: Record<Kind, string> = {
 tap: '#ff5ca8',
 hold: '#fbbf24',
 slide: '#38bdf8',
 touch: '#22d3ee',
 touchHold: '#c084fc',
 break: '#ff6b2b',
 ex: '#a5f3fc',
 shake: '#4ade80',
}

const GRADE_STYLE: Record<Grade, { label: string; color: string; glow: string }> = {
 perfect: { label: 'PERFECT', color: '#fde047', glow: '#f59e0b' },
 great: { label: 'GREAT', color: '#f472b6', glow: '#ec4899' },
 good: { label: 'GOOD', color: '#4ade80', glow: '#16a34a' },
 miss: { label: 'MISS', color: '#fca5a5', glow: '#ef4444' },
}

/**
 * 計算外圈飛行音符在給定 songMs 時的滾筒座標 (0..100 空間) 與縮放：
 * - [n.t - 1260, n.t - 1000]: 在生成環 r=10.5 原地放大浮現（預告方位）
 * - [n.t - 1000, n.t]: 從 r=10.5 完全等速直線飛向 r=40（在 t === n.t 時 1:1 同心重合！）
 * - (n.t, n.t + 220]: 絕不急煞定格！維持同速度繼續向外穿出至 r=46.5 並淡出
 */
export function outerApproachState(lane: number, noteTimeMs: number, songMs: number) {
 const dt = noteTimeMs - songMs // >0 代表還沒到，0 代表正中拍點，<0 代表已過拍點
 const a = laneAngle(lane)
 const speedPerMs = (OUTER_RADIUS - SPAWN_RADIUS) / MOVE_LEAD_MS
 let r = OUTER_RADIUS
 let scale = 1
 let alpha = 1

 if (dt > MOVE_LEAD_MS) {
  const spawnProgress = 1 - Math.min(1, (dt - MOVE_LEAD_MS) / (SPAWN_LEAD_MS - MOVE_LEAD_MS))
  r = SPAWN_RADIUS
  scale = 0.35 + 0.65 * spawnProgress
  alpha = 0.25 + 0.75 * spawnProgress
 } else if (dt >= 0) {
  const moveProgress = 1 - dt / MOVE_LEAD_MS
  r = SPAWN_RADIUS + (OUTER_RADIUS - SPAWN_RADIUS) * moveProgress
 } else {
  // 過拍後維持完全相同速度向外滑出並淡化，動態視覺零頓挫
  r = OUTER_RADIUS + (-dt) * speedPerMs
  alpha = Math.max(0, 1 - (-dt) / 210)
 }

 return {
  x: 50 + Math.cos(a) * r,
  y: 50 + Math.sin(a) * r,
  r,
  angle: a,
  scale,
  alpha,
 }
}

function drawStarShape(ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, innerR: number, points = 5, rot = -Math.PI / 2) {
 ctx.beginPath()
 for (let i = 0; i < points * 2; i++) {
  const rad = i % 2 === 0 ? outerR : innerR
  const a = rot + (i * Math.PI) / points
  const x = cx + Math.cos(a) * rad
  const y = cy + Math.sin(a) * rad
  if (i === 0) ctx.moveTo(x, y)
  else ctx.lineTo(x, y)
 }
 ctx.closePath()
}

function drawHexCapsule(
 ctx: CanvasRenderingContext2D,
 x1: number,
 y1: number,
 x2: number,
 y2: number,
 radius: number,
 fill: string,
 stroke: string,
 lineW: number,
) {
 const dx = x2 - x1, dy = y2 - y1
 const len = Math.hypot(dx, dy)
 if (len < 0.5) {
  ctx.beginPath()
  ctx.arc(x1, y1, radius, 0, Math.PI * 2)
  ctx.strokeStyle = stroke
  ctx.lineWidth = lineW
  ctx.stroke()
  return
 }
 const ang = Math.atan2(dy, dx)
 ctx.save()
 ctx.beginPath()
 ctx.arc(x1, y1, radius, ang + Math.PI / 2, ang + (Math.PI * 3) / 2)
 ctx.arc(x2, y2, radius, ang - Math.PI / 2, ang + Math.PI / 2)
 ctx.closePath()
 ctx.fillStyle = fill
 ctx.fill()
 ctx.strokeStyle = stroke
 ctx.lineWidth = lineW
 ctx.stroke()
 ctx.restore()
}

/**
 * 在 Canvas (任意像素尺寸) 以 0..100 邏輯滾筒座標系繪製 maimai 泡泡洗衣音遊畫面
 */
export function renderLaundryDrum(ctx: CanvasRenderingContext2D, width: number, height: number, state: DrumRenderState) {
 const size = Math.min(width, height)
 const ox = (width - size) / 2
 const oy = (height - size) / 2
 const u = size / 100 // 1 單位 = size/100 px

 ctx.save()
 ctx.translate(ox, oy)
 ctx.scale(u, u)

 const { notes, judged, activeNoteIds, songMs, nowPerfMs, pulse, hostOverlay } = state

 // 1. 滾筒外框與深海泡泡水渦底盤
 ctx.save()
 if (hostOverlay) {
  const bg = ctx.createRadialGradient(50, 50, 4, 50, 50, 48.5)
  bg.addColorStop(0, 'rgba(10, 38, 56, 0.72)')
  bg.addColorStop(0.76, 'rgba(7, 24, 40, 0.80)')
  bg.addColorStop(1, 'rgba(15, 48, 68, 0.90)')
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.arc(50, 50, 48.5, 0, Math.PI * 2)
  ctx.fill()
 } else {
  const bg = ctx.createRadialGradient(50, 46, 5, 50, 50, 49)
  bg.addColorStop(0, '#17485e')
  bg.addColorStop(0.65, '#0c253b')
  bg.addColorStop(1, '#06111f')
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.arc(50, 50, 48.5, 0, Math.PI * 2)
  ctx.fill()
 }

 // 金屬外圈與隨音樂 BPM 呼吸的霓虹燈環
 ctx.strokeStyle = hostOverlay ? 'rgba(125, 233, 226, 0.85)' : '#94a8b8'
 ctx.lineWidth = hostOverlay ? 1.8 : 2.6
 ctx.beginPath()
 ctx.arc(50, 50, 48.2, 0, Math.PI * 2)
 ctx.stroke()

 ctx.strokeStyle = `rgba(103, 232, 249, ${0.35 + pulse * 0.5})`
 ctx.lineWidth = 0.8 + pulse * 0.6
 ctx.beginPath()
 ctx.arc(50, 50, 45.8, 0, Math.PI * 2)
 ctx.stroke()

 // 旋轉水渦弧線（視覺化滾筒運轉與節奏律動）
 const spin = songMs * 0.0014
 ctx.strokeStyle = `rgba(125, 211, 252, ${0.09 + pulse * 0.08})`
 ctx.lineWidth = 1.1
 for (let k = 0; k < 4; k++) {
  const startA = spin + (k * Math.PI) / 2
  ctx.beginPath()
  ctx.arc(50, 50, 29 + (k % 2) * 3.5, startA, startA + 0.85)
  ctx.stroke()
 }

 // 中心音符生成環 (r = SPAWN_RADIUS) 與外圈判定軌道環 (r = OUTER_RADIUS)
 ctx.strokeStyle = `rgba(186, 230, 253, ${0.22 + pulse * 0.22})`
 ctx.lineWidth = 0.55
 ctx.beginPath()
 ctx.arc(50, 50, SPAWN_RADIUS, 0, Math.PI * 2)
 ctx.stroke()

 // 內圈 Touch 參考虛線環 (r = INNER_RADIUS = 21，精準對齊內圈音符座標！)
 ctx.save()
 ctx.setLineDash([1.6, 2.2])
 ctx.strokeStyle = 'rgba(125, 211, 252, 0.26)'
 ctx.lineWidth = 0.45
 ctx.beginPath()
 ctx.arc(50, 50, INNER_RADIUS, 0, Math.PI * 2)
 ctx.stroke()
 ctx.restore()

 // 外圈主判定基準圓 (r = OUTER_RADIUS = 40)
 ctx.strokeStyle = `rgba(183, 247, 239, ${0.52 + pulse * 0.35})`
 ctx.lineWidth = 0.9
 ctx.beginPath()
 ctx.arc(50, 50, OUTER_RADIUS, 0, Math.PI * 2)
 ctx.stroke()

 // 八條中心放射微導引線，讓眼睛瞬間看清音符飛往哪一顆按鍵
 ctx.strokeStyle = 'rgba(148, 210, 242, 0.13)'
 ctx.lineWidth = 0.4
 for (let lane = 0; lane < 8; lane++) {
  const a = laneAngle(lane)
  ctx.beginPath()
  ctx.moveTo(50 + Math.cos(a) * SPAWN_RADIUS, 50 + Math.sin(a) * SPAWN_RADIUS)
  ctx.lineTo(50 + Math.cos(a) * (OUTER_RADIUS - RING_R), 50 + Math.sin(a) * (OUTER_RADIUS - RING_R))
  ctx.stroke()
 }
 ctx.restore()

 // 2. 按鍵扇區按壓聚光燈（點下去瞬間亮起扇形水藍光束，零延遲確認觸控有效！）
 for (const lf of state.laneFlashes) {
  const age = (nowPerfMs - lf.atMs) / 240
  if (age < 0 || age >= 1) continue
  const a = laneAngle(lf.lane)
  const span = Math.PI / 8.5
  ctx.save()
  ctx.globalAlpha = (1 - age) * 0.34
  const grad = ctx.createRadialGradient(50, 50, SPAWN_RADIUS, 50, 50, 47)
  grad.addColorStop(0, 'rgba(56, 189, 248, 0)')
  grad.addColorStop(0.65, 'rgba(103, 232, 249, 0.55)')
  grad.addColorStop(1, 'rgba(224, 242, 254, 0.95)')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.moveTo(50, 50)
  ctx.arc(50, 50, 47, a - span, a + span)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
 }

 // 3. 外圈 8 顆 maimai 感應判定圓環（半徑 RING_R = 5.35，與飛來的音符圓環 1:1 完全同尺寸！）
 for (let lane = 0; lane < 8; lane++) {
  const p = point(lane)
  const flashFx = state.laneFlashes.find(f => f.lane === lane && nowPerfMs - f.atMs < 220)
  const flashAmt = flashFx ? Math.max(0, 1 - (nowPerfMs - flashFx.atMs) / 220) : 0
  // 當有音符進入 ±85ms 最佳拍點區間時，目標判定圈自動微亮提示「重合瞬間」！
  const imminent = notes.some(
   n =>
    !judged.has(n.id) &&
    n.lane === lane &&
    n.kind !== 'touch' &&
    n.kind !== 'touchHold' &&
    n.kind !== 'shake' &&
    Math.abs(n.t - songMs) <= 85,
  )

  ctx.save()
  ctx.beginPath()
  ctx.arc(p.x, p.y, RING_R + flashAmt * 0.45, 0, Math.PI * 2)
  ctx.fillStyle = flashAmt > 0
   ? `rgba(56, 189, 248, ${0.28 + flashAmt * 0.42})`
   : imminent
    ? 'rgba(253, 224, 71, 0.20)'
    : 'rgba(15, 45, 68, 0.78)'
  ctx.fill()
  ctx.lineWidth = imminent || flashAmt > 0 ? 1.35 : 0.95
  ctx.strokeStyle = flashAmt > 0 ? '#ffffff' : imminent ? '#fde047' : '#bae6fd'
  ctx.stroke()

  // 內層小刻度環
  ctx.beginPath()
  ctx.arc(p.x, p.y, RING_R - 1.35, 0, Math.PI * 2)
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)'
  ctx.lineWidth = 0.35
  ctx.stroke()

  ctx.fillStyle = flashAmt > 0 ? '#ffffff' : 'rgba(224, 242, 254, 0.72)'
  ctx.font = '800 2.7px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(lane + 1), p.x, p.y + 0.15)
  ctx.restore()
 }

 // 建立同拍雙押索引表（同一毫秒有 >=2 顆音符即標記為亮金黃色雙押，並畫雙押連接弧線！）
 const timeGroups = new Map<number, Note[]>()
 for (const n of notes) {
  if (judged.has(n.id)) continue
  if (songMs < n.t - SPAWN_LEAD_MS || songMs > Math.max(n.t, n.end) + 210) continue
  const list = timeGroups.get(n.t)
  if (list) list.push(n)
  else timeGroups.set(n.t, [n])
 }

 // 4. 先繪製雙押連接線（maimai 靈魂視覺：兩顆同拍音符之間有同步擴張的黃色連接圓弧／直線！）
 for (const [t, group] of timeGroups) {
  const outerGroup = group.filter(n => n.kind !== 'touch' && n.kind !== 'touchHold' && n.kind !== 'shake')
  if (outerGroup.length < 2) continue
  const aState = outerApproachState(outerGroup[0].lane, t, songMs)
  const bState = outerApproachState(outerGroup[1].lane, t, songMs)
  ctx.save()
  ctx.globalAlpha = Math.min(aState.alpha, bState.alpha) * 0.82
  ctx.strokeStyle = '#fde047'
  ctx.lineWidth = 0.95
  ctx.setLineDash([1.8, 1.2])
  // 若非正對角線，畫同半徑圓弧；若正對角線，畫穿心雙押橫線
  const l1 = outerGroup[0].lane, l2 = outerGroup[1].lane
  const diff = ((l2 - l1) % 8 + 8) % 8
  ctx.beginPath()
  if (diff === 4) {
   ctx.moveTo(aState.x, aState.y)
   ctx.lineTo(bState.x, bState.y)
  } else {
   const anticlockwise = diff > 4
   ctx.arc(50, 50, aState.r, aState.angle, bState.angle, anticlockwise)
  }
  ctx.stroke()
  ctx.restore()
 }

 // 5. 繪製所有可視音符（依種類精準還原 maimai 動態對拍）
 const visible = notes.filter(
  n => !judged.has(n.id) && songMs >= n.t - SPAWN_LEAD_MS && songMs <= Math.max(n.t, n.end) + 210,
 )

 // 5A. 先畫 Slide 的魚骨箭頭軌道（置於圓環音符下層，畫面乾淨不遮擋）
 for (const n of visible) {
  if (n.kind !== 'slide') continue
  const isHeld = activeNoteIds.has(n.id)
  const spatialDone = state.activeSlideSteps?.get(n.id) ?? 0
  const prog = songMs >= n.t ? slideVisualProgress(n, songMs) : 0
  const clearedRatio = Math.max(prog * (isHeld ? 1 : 0), spatialDone / 6)

  ctx.save()
  const appearAlpha = songMs < n.t ? Math.min(1, 0.3 + 0.7 * (1 - (n.t - songMs) / SPAWN_LEAD_MS)) : 1
  ctx.globalAlpha = appearAlpha

  // 滑軌柔和底帶
  ctx.beginPath()
  for (let i = 0; i <= 24; i++) {
   const p = i / 24
   const pt = slidePoint(n, p)
   if (i === 0) ctx.moveTo(pt.x, pt.y)
   else ctx.lineTo(pt.x, pt.y)
  }
  ctx.strokeStyle = isHeld ? 'rgba(56, 189, 248, 0.34)' : 'rgba(56, 189, 248, 0.18)'
  ctx.lineWidth = 4.6
  ctx.lineCap = 'round'
  ctx.stroke()

  // maimai 經典魚骨方向箭頭 (Chevrons) — 已滑過的路段會逐顆熄滅消融！
  const totalChevrons = 11
  for (let step = 1; step <= totalChevrons; step++) {
   const p = step / (totalChevrons + 1)
   if (p < clearedRatio - 0.02) continue
   const cur = slidePoint(n, p)
   const nxt = slidePoint(n, Math.min(1, p + 0.02))
   const ang = Math.atan2(nxt.y - cur.y, nxt.x - cur.x)
   ctx.save()
   ctx.translate(cur.x, cur.y)
   ctx.rotate(ang)
   ctx.beginPath()
   ctx.moveTo(-1.6, -2.0)
   ctx.lineTo(0.8, 0)
   ctx.lineTo(-1.6, 2.0)
   ctx.strokeStyle = isHeld ? '#e0f2fe' : '#38bdf8'
   ctx.lineWidth = 0.95
   ctx.lineCap = 'round'
   ctx.lineJoin = 'round'
   ctx.stroke()
   ctx.restore()
  }

  // 終點目標星環提示
  const endPt = slidePoint(n, 1)
  ctx.beginPath()
  ctx.arc(endPt.x, endPt.y, RING_R * 0.78, 0, Math.PI * 2)
  ctx.strokeStyle = isHeld ? '#fde047' : 'rgba(56, 189, 248, 0.65)'
  ctx.lineWidth = 0.85
  ctx.stroke()
  ctx.restore()
 }

 // 5B. 繪製 SHAKE（中央滾筒脫水漩渦環：只聚焦最近的一拍向心等速收縮，絕不把多顆疊成一團！）
 const upcomingShakes = visible.filter(n => n.kind === 'shake').sort((a, b) => a.t - b.t)
 if (upcomingShakes.length) {
  // 畫中央固定脫水核心目標圈 (r = SHAKE_R = 8.4)
  const primary = upcomingShakes[0]
  const nearBeat = Math.abs(primary.t - songMs) <= 105
  ctx.save()
  ctx.beginPath()
  ctx.arc(50, 50, SHAKE_R, 0, Math.PI * 2)
  ctx.fillStyle = nearBeat ? 'rgba(74, 222, 128, 0.28)' : 'rgba(20, 83, 45, 0.45)'
  ctx.fill()
  ctx.lineWidth = nearBeat ? 1.7 : 1.15
  ctx.strokeStyle = nearBeat ? '#fef08a' : '#4ade80'
  ctx.stroke()

  ctx.fillStyle = '#ecfdf5'
  ctx.font = '900 3.6px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('搖 / 拍', 50, 50.2)
  ctx.restore()

  // 最多顯示 2 圈正在向心等速收縮的脫水節拍波紋環 (從 r=27 等速收縮到 r=SHAKE_R，t===n.t 時完美貼合！)
  for (let idx = 0; idx < Math.min(2, upcomingShakes.length); idx++) {
   const n = upcomingShakes[idx]
   const dt = n.t - songMs
   const speed = (27 - SHAKE_R) / MOVE_LEAD_MS
   const ringRadius = dt >= 0
    ? SHAKE_R + Math.min(1, dt / MOVE_LEAD_MS) * (27 - SHAKE_R)
    : Math.max(2.5, SHAKE_R + dt * speed)
   const alpha = dt < 0 ? Math.max(0, 1 + dt / 200) : idx === 0 ? 0.95 : 0.38
   ctx.save()
   ctx.globalAlpha = alpha
   ctx.beginPath()
   ctx.arc(50, 50, ringRadius, 0, Math.PI * 2)
   ctx.strokeStyle = idx === 0 && Math.abs(dt) <= 95 ? '#fde047' : '#86efac'
   ctx.lineWidth = idx === 0 ? 1.65 : 0.9
   ctx.stroke()
   ctx.restore()
  }
 }

 // 5C. 繪製內圈 TOUCH / TOUCH HOLD（maimai DX 四瓣快門等速縮合設計！）
 for (const n of visible) {
  if (n.kind !== 'touch' && n.kind !== 'touchHold') continue
  const pt = target(n)
  const isHeld = activeNoteIds.has(n.id)
  const isDual = (timeGroups.get(n.t)?.length ?? 0) >= 2
  const baseCol = isDual ? '#fde047' : NOTE_COLORS[n.kind]
  const dt = n.t - songMs

  ctx.save()
  const alpha = dt < 0 && !isHeld ? Math.max(0, 1 + dt / 200) : Math.min(1, 0.35 + 0.65 * (1 - Math.max(0, dt - MOVE_LEAD_MS) / (SPAWN_LEAD_MS - MOVE_LEAD_MS)))
  ctx.globalAlpha = alpha

  // 1) 固定在 (pt.x, pt.y) 的目標基準圓環 (半徑 TOUCH_R = 4.9)，讓玩家清楚知道快門縮到哪裡是拍點！
  ctx.beginPath()
  ctx.arc(pt.x, pt.y, TOUCH_R, 0, Math.PI * 2)
  ctx.fillStyle = isHeld ? 'rgba(192, 132, 252, 0.35)' : 'rgba(14, 58, 82, 0.55)'
  ctx.fill()
  ctx.lineWidth = isHeld || Math.abs(dt) <= 85 ? 1.35 : 0.85
  ctx.strokeStyle = Math.abs(dt) <= 85 ? '#fef08a' : baseCol
  ctx.stroke()

  // 2) 四瓣快門（從偏移 11.5 全程等速線性收攏至 TOUCH_R = 4.9，在 dt === 0 時完美貼合鎖定！）
  const approachFrac = isHeld ? 0 : Math.max(-0.18, Math.min(1, dt / MOVE_LEAD_MS))
  const petalDist = TOUCH_R + approachFrac * 7.2

  // 同步縮合細外環
  if (!isHeld && dt > -150) {
   ctx.beginPath()
   ctx.arc(pt.x, pt.y, Math.max(1.5, petalDist), 0, Math.PI * 2)
   ctx.strokeStyle = baseCol
   ctx.lineWidth = 0.8
   ctx.stroke()
  }

  for (let k = 0; k < 4; k++) {
   const a = (k * Math.PI) / 2 + Math.PI / 4
   const px = pt.x + Math.cos(a) * Math.max(2.2, petalDist)
   const py = pt.y + Math.sin(a) * Math.max(2.2, petalDist)
   ctx.save()
   ctx.translate(px, py)
   ctx.rotate(a + Math.PI)
   ctx.beginPath()
   ctx.moveTo(1.5, 0)
   ctx.lineTo(-1.3, -1.45)
   ctx.lineTo(-1.3, 1.45)
   ctx.closePath()
   ctx.fillStyle = baseCol
   ctx.fill()
   ctx.strokeStyle = '#ffffff'
   ctx.lineWidth = 0.35
   ctx.stroke()
   ctx.restore()
  }

  // TouchHold 長按倒數進度弧
  if (n.kind === 'touchHold' && songMs >= n.t) {
   const remain = Math.max(0, 1 - (songMs - n.t) / Math.max(1, n.end - n.t))
   ctx.beginPath()
   ctx.arc(pt.x, pt.y, TOUCH_R + 1.35, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remain)
   ctx.strokeStyle = '#fde047'
   ctx.lineWidth = 1.35
   ctx.stroke()
  }

  ctx.fillStyle = '#ffffff'
  ctx.font = '900 2.8px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(n.kind === 'touchHold' ? 'H' : '＋', pt.x, pt.y + 0.15)
  ctx.restore()
 }

 // 5D. 繪製外圈 HOLD 長條與 TAP / BREAK / EX / SLIDE 起點星星
 for (const n of visible) {
  if (n.kind === 'touch' || n.kind === 'touchHold' || n.kind === 'shake') continue
  const isHeld = activeNoteIds.has(n.id)
  const isDual = (timeGroups.get(n.t)?.length ?? 0) >= 2
  const mainColor = n.kind === 'break' ? '#ff6b2b' : isDual ? '#fde047' : NOTE_COLORS[n.kind]

  // HOLD 長條：頭尾雙環同步拉出彩色膠囊帶！按住時頭端鎖定在外圈判定點，尾端等速收進判定點！
  if (n.kind === 'hold') {
   const head = isHeld || songMs >= n.t
    ? { ...point(n.lane), r: OUTER_RADIUS, scale: 1, alpha: 1, angle: laneAngle(n.lane) }
    : outerApproachState(n.lane, n.t, songMs)
   const tail = songMs < n.end - SPAWN_LEAD_MS
    ? { ...point(n.lane, SPAWN_RADIUS), r: SPAWN_RADIUS, scale: 0.5, alpha: 0.7 }
    : songMs >= n.end
     ? { ...point(n.lane), r: OUTER_RADIUS, scale: 1, alpha: 1 }
     : outerApproachState(n.lane, n.end, songMs)

   ctx.save()
   ctx.globalAlpha = isHeld ? 1 : head.alpha
   drawHexCapsule(
    ctx,
    tail.x,
    tail.y,
    head.x,
    head.y,
    RING_R * 0.86,
    isHeld ? 'rgba(251, 191, 36, 0.36)' : 'rgba(251, 191, 36, 0.22)',
    isHeld ? '#fef08a' : mainColor,
    1.55,
   )

   // 頭端與尾端圓環
   for (const endPt of [tail, head]) {
    ctx.beginPath()
    ctx.arc(endPt.x, endPt.y, RING_R * 0.86, 0, Math.PI * 2)
    ctx.fillStyle = '#0f2942'
    ctx.fill()
    ctx.lineWidth = 1.45
    ctx.strokeStyle = '#ffffff'
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(endPt.x, endPt.y, RING_R * 0.68, 0, Math.PI * 2)
    ctx.strokeStyle = mainColor
    ctx.lineWidth = 1.15
    ctx.stroke()
   }

   ctx.fillStyle = '#fef08a'
   ctx.font = '900 2.9px system-ui, -apple-system, sans-serif'
   ctx.textAlign = 'center'
   ctx.textBaseline = 'middle'
   ctx.fillText('H', head.x, head.y + 0.15)
   ctx.restore()
   continue
  }

  // SLIDE 星星頭與軌道導引星
  if (n.kind === 'slide') {
   if (songMs < n.t && !isHeld) {
    // 階段 1：旋轉五角星從中心等速飛向外圈起點，在 n.t 與外圈判定環完美重合！
    const st = outerApproachState(n.lane, n.t, songMs)
    ctx.save()
    ctx.globalAlpha = st.alpha
    // 外層對拍圓環（與外圈判定環等大，確保對拍準度 100% 一致！）
    ctx.beginPath()
    ctx.arc(st.x, st.y, RING_R * st.scale, 0, Math.PI * 2)
    ctx.strokeStyle = isDual ? '#fde047' : '#38bdf8'
    ctx.lineWidth = 1.35
    ctx.stroke()

    drawStarShape(ctx, st.x, st.y, 3.8 * st.scale, 1.75 * st.scale, 5, songMs * 0.0045)
    ctx.fillStyle = isDual ? '#fde047' : '#7dd3fc'
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 0.65
    ctx.stroke()
    ctx.restore()
   } else {
    // 階段 2：先在起點蓄力 22% 時間，再沿魚骨箭頭滑向終點的大導引星！
    const prog = slideVisualProgress(n, songMs)
    const guidePt = slidePoint(n, prog)
    ctx.save()
    ctx.shadowColor = '#38bdf8'
    ctx.shadowBlur = 8
    drawStarShape(ctx, guidePt.x, guidePt.y, 4.7, 2.15, 5, songMs * 0.006)
    ctx.fillStyle = isHeld ? '#fef08a' : '#e0f2fe'
    ctx.fill()
    ctx.strokeStyle = '#0284c7'
    ctx.lineWidth = 0.85
    ctx.stroke()
    ctx.restore()
   }
   continue
  }

  // TAP / BREAK / EX：正宗 maimai 空心雙層厚圓環（半徑 RING_R = 5.35，抵達時與外圈判定環 1:1 完美重合！）
  const st = outerApproachState(n.lane, n.t, songMs)
  const rad = RING_R * st.scale
  ctx.save()
  ctx.globalAlpha = st.alpha

  if (n.kind === 'ex' || n.kind === 'break') {
   ctx.shadowColor = n.kind === 'break' ? '#fb923c' : '#67e8f9'
   ctx.shadowBlur = 10
  }

  // 外白邊襯底環
  ctx.beginPath()
  ctx.arc(st.x, st.y, rad, 0, Math.PI * 2)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2.15 * st.scale
  ctx.stroke()

  // 主色厚圓環
  ctx.beginPath()
  ctx.arc(st.x, st.y, rad, 0, Math.PI * 2)
  ctx.strokeStyle = mainColor
  ctx.lineWidth = 1.45 * st.scale
  ctx.stroke()

  // 內白細邊
  if (rad > 2.4) {
   ctx.beginPath()
   ctx.arc(st.x, st.y, Math.max(0.8, rad - 1.1 * st.scale), 0, Math.PI * 2)
   ctx.strokeStyle = n.kind === 'break' ? '#fde047' : 'rgba(255,255,255,0.85)'
   ctx.lineWidth = 0.45
   ctx.stroke()
  }

  // 中心識別符號（Tap 圓珠 / Break 旋轉四角星 / EX 字樣）
  if (n.kind === 'break') {
   drawStarShape(ctx, st.x, st.y, 2.3 * st.scale, 0.95 * st.scale, 4, songMs * 0.005)
   ctx.fillStyle = '#fde047'
   ctx.fill()
  } else if (n.kind === 'ex') {
   ctx.fillStyle = '#ecfeff'
   ctx.font = `900 ${(2.5 * st.scale).toFixed(2)}px system-ui, sans-serif`
   ctx.textAlign = 'center'
   ctx.textBaseline = 'middle'
   ctx.fillText('EX', st.x, st.y + 0.1)
  } else {
   ctx.beginPath()
   ctx.arc(st.x, st.y, 1.15 * st.scale, 0, Math.PI * 2)
   ctx.fillStyle = mainColor
   ctx.fill()
  }
  ctx.restore()
 }

 // 6. 原地打擊爆破特效（Hit Bursts：雙層泡泡擴散波紋＋放射星芒粒子＋原地彈跳判定字與 FAST/LATE！）
 for (const b of state.bursts) {
  const age = (nowPerfMs - b.atMs) / 480
  if (age < 0 || age >= 1) continue
  const style = GRADE_STYLE[b.grade]
  ctx.save()

  if (b.grade !== 'miss') {
   // 外擴光環
   ctx.globalAlpha = (1 - age) * 0.92
   ctx.beginPath()
   ctx.arc(b.x, b.y, RING_R * (0.85 + age * 1.35), 0, Math.PI * 2)
   ctx.strokeStyle = style.color
   ctx.lineWidth = (1 - age) * 2.4 + 0.4
   ctx.stroke()

   // 8 顆放射泡泡星芒粒子
   const count = b.grade === 'perfect' ? 8 : 5
   for (let i = 0; i < count; i++) {
    const ang = (i * Math.PI * 2) / count + b.lane * 0.4
    const distR = RING_R * 0.5 + age * 9.5
    const px = b.x + Math.cos(ang) * distR
    const py = b.y + Math.sin(ang) * distR
    ctx.beginPath()
    ctx.arc(px, py, Math.max(0.3, (1 - age) * 1.25), 0, Math.PI * 2)
    ctx.fillStyle = i % 2 === 0 ? style.color : '#ffffff'
    ctx.fill()
   }
  }

  // 向圓心微移顯示判定字，確保在滾筒邊界內 100% 完整清晰不裁切
  const tx = b.x + (50 - b.x) * 0.24
  const ty = b.y + (50 - b.y) * 0.24 - age * 2.8
  const pop = age < 0.16 ? 0.75 + (age / 0.16) * 0.35 : Math.max(0.85, 1.1 - (age - 0.16) * 0.25)

  ctx.globalAlpha = age > 0.7 ? (1 - age) / 0.3 : 1
  ctx.translate(tx, ty)
  ctx.scale(pop, pop)
  ctx.font = '900 3.7px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 0.95
  ctx.strokeStyle = '#061325'
  ctx.strokeText(style.label, 0, 0)
  ctx.fillStyle = style.color
  ctx.fillText(style.label, 0, 0)

  // 非正中完美時顯示 maimai 經典 FAST (藍) / LATE (紅) 微調提示，幫助玩家瞬間校準手感！
  if (b.grade !== 'miss' && b.bias !== 'exact') {
   const subText = b.bias === 'fast' ? 'FAST' : 'LATE'
   const subCol = b.bias === 'fast' ? '#38bdf8' : '#fb7185'
   ctx.font = '900 2.1px system-ui, -apple-system, sans-serif'
   ctx.lineWidth = 0.65
   ctx.strokeText(subText, 0, 3.1)
   ctx.fillStyle = subCol
   ctx.fillText(subText, 0, 3.1)
  }
  ctx.restore()
 }

 // 7. 滾筒正中央半透明大連擊數字（像真機 maimai 一樣在圓心顯示 COMBO！）
 if (!hostOverlay && state.combo >= 2 && upcomingShakes.length === 0) {
  ctx.save()
  const bounce = 1 + pulse * 0.08
  ctx.translate(50, 50)
  ctx.scale(bounce, bounce)
  ctx.globalAlpha = 0.32
  ctx.fillStyle = '#bae6fd'
  ctx.font = '900 3.0px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('COMBO', 0, -4.6)
  ctx.font = '900 9.2px system-ui, sans-serif'
  ctx.fillStyle = state.combo >= 15 ? '#fde047' : '#e0f2fe'
  ctx.fillText(String(state.combo), 0, 2.2)
  ctx.restore()
 }

 ctx.restore()
}

/**
 * 繪製開局前「點 5 次自動拍點校正 ＋ 再點 5 次對準驗收」互動滾筒畫面
 */
export function renderCalibrationDrum(
 ctx: CanvasRenderingContext2D,
 width: number,
 height: number,
 state: CalibrationDrumState,
) {
 const size = Math.min(width, height)
 const ox = (width - size) / 2
 const oy = (height - size) / 2
 const u = size / 100

 ctx.save()
 ctx.translate(ox, oy)
 ctx.scale(u, u)

 const { beatPhase, mode, measureCount, verifyCount, targetTaps, offsetMs, lastTapDeltaMs, lastTapAtPerf, nowPerfMs } = state
 const nearBeat = beatPhase < 0.14 || beatPhase > 0.88
 const pulse = beatPhase < 0.28 ? 1 - beatPhase / 0.28 : 0
 const tapAge = (nowPerfMs - lastTapAtPerf) / 380
 const hasTapFx = lastTapAtPerf > 0 && tapAge >= 0 && tapAge < 1

 // 底盤
 const bg = ctx.createRadialGradient(50, 48, 4, 50, 50, 49)
 bg.addColorStop(0, mode === 'measure' ? '#1a4a63' : '#144943')
 bg.addColorStop(0.7, '#0c2238')
 bg.addColorStop(1, '#06101e')
 ctx.fillStyle = bg
 ctx.beginPath()
 ctx.arc(50, 50, 48.5, 0, Math.PI * 2)
 ctx.fill()

 // 外框金屬環
 ctx.strokeStyle = mode === 'measure' ? '#7dd3fc' : '#6ee7b7'
 ctx.lineWidth = 2.2
 ctx.beginPath()
 ctx.arc(50, 50, 48.2, 0, Math.PI * 2)
 ctx.stroke()

 // 外圈固定目標判定環 (r = 38)：當擴張環抵達此圈時點擊！
 const targetR = 38
 ctx.beginPath()
 ctx.arc(50, 50, targetR, 0, Math.PI * 2)
 ctx.lineWidth = nearBeat ? 2.4 : 1.4
 ctx.strokeStyle = nearBeat ? '#fde047' : 'rgba(186, 230, 253, 0.72)'
 ctx.stroke()

 // 8 個外圈方位參考點（同步閃動）
 for (let lane = 0; lane < 8; lane++) {
  const p = point(lane, targetR)
  ctx.beginPath()
  ctx.arc(p.x, p.y, 2.3 + pulse * 0.6, 0, Math.PI * 2)
  ctx.fillStyle = nearBeat ? '#fde047' : '#0f2d44'
  ctx.fill()
  ctx.lineWidth = 0.8
  ctx.strokeStyle = nearBeat ? '#ffffff' : '#7dd3fc'
  ctx.stroke()
 }

 // 中心生成環 (r = 10)
 const spawnR = 10
 ctx.beginPath()
 ctx.arc(50, 50, spawnR, 0, Math.PI * 2)
 ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)'
 ctx.lineWidth = 0.6
 ctx.stroke()

 // 等速向外擴張的對拍圓環：從 spawnR 等速走到 targetR，在 beatPhase === 0/1 時與外圈 1:1 完美重合！
 const approachR = spawnR + (targetR - spawnR) * beatPhase
 ctx.save()
 ctx.beginPath()
 ctx.arc(50, 50, approachR, 0, Math.PI * 2)
 ctx.strokeStyle = mode === 'measure' ? '#ff5ca8' : '#4ade80'
 ctx.lineWidth = 2.2
 ctx.stroke()
 ctx.beginPath()
 ctx.arc(50, 50, approachR, 0, Math.PI * 2)
 ctx.strokeStyle = '#ffffff'
 ctx.lineWidth = 0.7
 ctx.stroke()
 ctx.restore()

 // 點擊瞬間的擴散波紋回饋
 if (hasTapFx) {
  ctx.save()
  ctx.globalAlpha = 1 - tapAge
  ctx.beginPath()
  ctx.arc(50, 50, targetR + tapAge * 7, 0, Math.PI * 2)
  ctx.strokeStyle = mode === 'measure' ? '#fde047' : Math.abs(lastTapDeltaMs ?? 0) <= 50 ? '#4ade80' : '#fbbf24'
  ctx.lineWidth = 2.6 * (1 - tapAge)
  ctx.stroke()
  ctx.restore()
 }

 // 中央文字與 5 顆進度圓點
 ctx.textAlign = 'center'
 ctx.textBaseline = 'middle'

 if (mode === 'ready') {
  ctx.fillStyle = '#86efac'
  ctx.font = '900 5.5px system-ui, sans-serif'
  ctx.fillText('✓ 校正完成', 50, 44)
  ctx.fillStyle = '#e0f2fe'
  ctx.font = '800 3.8px system-ui, sans-serif'
  ctx.fillText(`自動補償 ${offsetMs > 0 ? '+' : ''}${offsetMs} ms`, 50, 52)
  ctx.fillStyle = '#93c5fd'
  ctx.font = '700 3.0px system-ui, sans-serif'
  ctx.fillText('等待其他玩家開局…', 50, 59)
 } else {
  const isVerify = mode === 'verify'
  ctx.fillStyle = isVerify ? '#86efac' : '#fde047'
  ctx.font = '900 4.0px system-ui, sans-serif'
  ctx.fillText(isVerify ? '第 2 步：試點驗收拍點' : '第 1 步：跟著拍點點 5 下', 50, 34)

  ctx.fillStyle = '#e0f2fe'
  ctx.font = '700 2.9px system-ui, sans-serif'
  ctx.fillText(
   isVerify
    ? `已自動套用 ${offsetMs > 0 ? '+' : ''}${offsetMs} ms・再點 ${targetTaps} 下確認準度`
    : '圓環擴張碰到外圈（聽到鼓聲）時點畫面',
   50,
   40,
  )

  // 5 顆進度燈
  const count = isVerify ? verifyCount : measureCount
  for (let i = 0; i < targetTaps; i++) {
   const dx = 50 + (i - (targetTaps - 1) / 2) * 6.2
   const filled = i < count
   ctx.beginPath()
   ctx.arc(dx, 48.5, 2.15, 0, Math.PI * 2)
   ctx.fillStyle = filled ? (isVerify ? '#4ade80' : '#fde047') : 'rgba(15, 38, 58, 0.9)'
   ctx.fill()
   ctx.lineWidth = 0.75
   ctx.strokeStyle = filled ? '#ffffff' : '#64748b'
   ctx.stroke()
  }

  // 即時單拍誤差回饋
  if (lastTapDeltaMs !== null) {
   const absD = Math.abs(lastTapDeltaMs)
   const signText = `${lastTapDeltaMs > 0 ? '+' : ''}${lastTapDeltaMs} ms`
   if (isVerify) {
    const tag = absD <= 45 ? 'PERFECT 超準！' : absD <= 85 ? 'PERFECT 準確！' : absD <= 135 ? 'GREAT' : '偏離拍點，可重校'
    ctx.fillStyle = absD <= 85 ? '#fde047' : absD <= 135 ? '#86efac' : '#fca5a5'
    ctx.font = '900 4.1px system-ui, sans-serif'
    ctx.fillText(`${tag} (${signText})`, 50, 57.5)
   } else {
    ctx.fillStyle = '#bae6fd'
    ctx.font = '800 3.7px system-ui, sans-serif'
    ctx.fillText(`第 ${measureCount} 拍偵測偏移：${signText}`, 50, 57.5)
   }
  } else {
   ctx.fillStyle = 'rgba(186, 230, 253, 0.75)'
   ctx.font = '800 3.4px system-ui, sans-serif'
   ctx.fillText('👆 點擊圓筒任意處對拍', 50, 57.5)
  }
 }

 ctx.restore()
}

/** 輕量零延遲本地打擊合成音效（鈴鼓 / 泡泡水滴 / 絕讚星鈴），按下去瞬間即時發聲回饋 */
class LaundryHitSfx {
 private ac: AudioContext | null = null

 private ensure(): AudioContext | null {
  if (audioSettings.effectiveVolume <= 0.001) return null
  if (!this.ac) {
   const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
   if (!Ctor) return null
   try { this.ac = new Ctor() } catch { return null }
  }
  if (this.ac.state === 'suspended') void this.ac.resume().catch(() => {})
  return this.ac.state === 'running' ? this.ac : null
 }

 tapBlank() {
  const ac = this.ensure()
  if (!ac) return
  const vol = audioSettings.effectiveVolume * 0.045
  this.ping(ac, 520, 0.038, 'sine', vol)
 }

 hit(grade: Grade, kind: Kind) {
  if (grade === 'miss') return
  const ac = this.ensure()
  if (!ac) return
  const baseVol = audioSettings.effectiveVolume * (grade === 'perfect' ? 0.13 : grade === 'great' ? 0.10 : 0.075)
  if (kind === 'break') {
   this.ping(ac, 880, 0.09, 'triangle', baseVol)
   this.ping(ac, 1318.5, 0.14, 'sine', baseVol * 0.9, 0.015)
   this.ping(ac, 1760, 0.16, 'sine', baseVol * 0.7, 0.03)
  } else if (kind === 'touch' || kind === 'touchHold' || kind === 'shake') {
   // 清脆泡泡水滴上揚音
   const t = ac.currentTime
   const osc = ac.createOscillator()
   const g = ac.createGain()
   osc.type = 'sine'
   osc.frequency.setValueAtTime(580, t)
   osc.frequency.exponentialRampToValueAtTime(grade === 'perfect' ? 1240 : 980, t + 0.065)
   g.gain.setValueAtTime(baseVol, t)
   g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085)
   osc.connect(g).connect(ac.destination)
   osc.start(t)
   osc.stop(t + 0.095)
  } else {
   // maimai 風清脆鈴鼓雙泛音
   const hi = grade === 'perfect' ? 1046.5 : grade === 'great' ? 880 : 740
   this.ping(ac, 210, 0.045, 'triangle', baseVol * 0.75)
   this.ping(ac, hi, 0.075, 'triangle', baseVol)
   if (grade === 'perfect') this.ping(ac, hi * 1.5, 0.085, 'sine', baseVol * 0.55, 0.008)
  }
 }

 private ping(ac: AudioContext, freq: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  const t = ac.currentTime + delay
  const osc = ac.createOscillator()
  const g = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  g.gain.setValueAtTime(Math.max(0.0001, vol), t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(g).connect(ac.destination)
  osc.start(t)
  osc.stop(t + dur + 0.015)
 }

 close() {
  const ac = this.ac
  this.ac = null
  if (ac && ac.state !== 'closed') void ac.close().catch(() => {})
 }
}

export function createLaundryHitSfx() {
 return new LaundryHitSfx()
}
