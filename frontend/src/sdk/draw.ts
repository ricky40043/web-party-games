/**
 * 共用的 Canvas 繪圖小工具。主畫面一律用 1920×1080 邏輯座標。
 * 美術全部程式自己畫，不使用外部圖片。
 */
import type { RosterPlayer } from './types'
import { realSeconds } from './time-scale'

export const W = 1920
export const H = 1080

/**
 * 主畫面右側會被平台介面蓋住的範圍（1920×1080 邏輯座標），取 1280×720 與 1920×1080 兩種大小的聯集：
 * `gear` 是右上角設定齒輪（固定 40px，不隨舞台縮放，畫面越小佔得越多），`joinTag` 是加入房號側標。
 */
export const OVERLAYS = {
  gear: { left: 1845, top: 10, right: 1910, bottom: 75 },
  joinTag: { left: 1886, top: 183, right: 1920, bottom: 353 },
}

/** 佔用高度 top～bottom 的面板，右緣最多能畫到哪裡才不會被齒輪或房號側標蓋住。右側面板一律從這裡往左排。 */
export function safeRight(top: number, bottom: number) {
  const gap = 8
  return Object.values(OVERLAYS).reduce((x, o) => (bottom + gap > o.top && top - gap < o.bottom ? Math.min(x, o.left - gap) : x), W - 24)
}

export const palette = {
  bg: '#2a1d5c',
  bgLight: '#3b2a7a',
  text: '#ffffff',
  dim: 'rgba(255,255,255,0.6)',
  gold: '#ffc12e',
  sky: '#4cc9f0',
  pink: '#ff5ca8',
  green: '#3ddc84',
  red: '#ff4d4d',
}

export function clear(g: CanvasRenderingContext2D, top = '#3b2a7a', bottom = '#1b1340') {
  const grad = g.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, top)
  grad.addColorStop(1, bottom)
  g.fillStyle = grad
  g.fillRect(0, 0, W, H)
}

const fontOf = (px: number, weight: number) => `${weight} ${px}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`

/** 以 Canvas 實測寬度；量不到（測試替身、字型未就緒）時退回粗估。 */
export const canvasMeasure = (g: CanvasRenderingContext2D, weight: number) => (t: string, px: number) => {
  g.font = fontOf(px, weight)
  const w = g.measureText?.(t)?.width
  return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : measureApprox(t, px)
}

/** maxWidth：放得下的寬度。玩家名字可能很長，超出就先縮字（最小到六成），還放不下才從尾端截斷加「…」 */
export function text(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  size = 48,
  color = '#fff',
  align: CanvasTextAlign = 'center',
  weight = 800,
  maxWidth = Infinity,
) {
  if (maxWidth < Infinity) {
    const measure = canvasMeasure(g, weight)
    if (measure(s, size) > maxWidth) {
      const fit = fitLabel(measure, s, maxWidth, size, Math.ceil(Math.max(12, size * 0.6)))
      s = fit.text
      size = fit.size
    }
  }
  g.font = fontOf(size, weight)
  g.textAlign = align
  g.textBaseline = 'middle'
  g.fillStyle = color
  g.fillText(s, x, y)
}

/** 依字元寬度粗估文字寬度（中文與全形約 1.0 倍字級，英數約 0.58 倍字級）。 */
export function measureApprox(raw: string, size: number): number {
  return [...raw].reduce((w, ch) => w + ((ch.codePointAt(0) ?? 0) > 255 ? 1 : 0.58), 0) * size
}

/** 單行排版：先縮字求完整顯示，降到 minSize 仍放不下才以字元為單位補「…」。 */
export function fitLabel(
  measure: (text: string, size: number) => number,
  raw: string,
  maxWidth: number,
  maxSize: number,
  minSize = Math.max(12, Math.round(maxSize * 0.7)),
): { text: string; size: number; truncated: boolean } {
  const clean = String(raw ?? '')
  const room = Math.max(1, maxWidth)
  const lo = Math.max(1, Math.min(minSize, maxSize))
  for (let size = Math.round(maxSize); size >= Math.round(lo); size--) {
    if (measure(clean, size) <= room) return { text: clean, size, truncated: false }
  }
  const size = Math.round(lo)
  const chars = [...clean]
  const ellipsis = '…'
  for (let len = chars.length - 1; len >= 1; len--) {
    const candidate = `${chars.slice(0, len).join('')}${ellipsis}`
    if (measure(candidate, size) <= room) return { text: candidate, size, truncated: true }
  }
  return { text: ellipsis, size, truncated: chars.length > 0 }
}

/** 名字和分數寫在同一行時用：放不下只縮／截名字，`line` 加上的分數、進度一定完整。 */
export function fitNameLine(
  measure: (text: string, size: number) => number,
  name: string,
  line: (name: string) => string,
  maxWidth: number,
  maxSize: number,
  minSize = Math.ceil(Math.max(12, maxSize * 0.6)),
): { text: string; size: number } {
  const fit = fitLabel((t, size) => measure(line(t), size), name, maxWidth, maxSize, minSize)
  return { text: line(fit.text), size: fit.size }
}

function splitTwoLines(
  measure: (text: string, size: number) => number,
  chars: string[],
  maxWidth: number,
  size: number,
): [string, string] {
  let cut = 1
  for (let i = 1; i < chars.length; i++) {
    if (measure(chars.slice(0, i).join(''), size) <= maxWidth) cut = i
    else break
  }
  return [chars.slice(0, cut).join(''), chars.slice(cut).join('')]
}

/** 兩行排版：優先單行縮字，放不下再縮字換兩行，最後才在第二行補「…」。 */
export function fitTwoLineLabel(
  measure: (text: string, size: number) => number,
  raw: string,
  maxWidth: number,
  maxSize: number,
  minSize = Math.max(11, Math.round(maxSize * 0.68)),
): { lines: string[]; size: number; truncated: boolean } {
  const clean = String(raw ?? '')
  const room = Math.max(1, maxWidth)
  const hi = Math.round(maxSize)
  const lo = Math.max(1, Math.min(Math.round(minSize), hi))
  for (let size = hi; size >= lo; size--) {
    if (measure(clean, size) <= room) return { lines: [clean], size, truncated: false }
  }
  const chars = [...clean]
  for (let size = hi; size >= lo; size--) {
    const [first, second] = splitTwoLines(measure, chars, room, size)
    if (measure(first, size) <= room && measure(second, size) <= room) {
      return { lines: second ? [first, second] : [first], size, truncated: false }
    }
  }
  const [first, second] = splitTwoLines(measure, chars, room, lo)
  const tail = fitLabel(measure, second, room, lo, lo)
  return { lines: [first, tail.text], size: lo, truncated: true }
}

/** 以 Canvas 實測寬度（無效時退回 measureApprox）執行單行縮字／安全省略並繪製。 */
export function fitText(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  maxWidth: number,
  maxSize: number,
  minSize = Math.max(12, Math.round(maxSize * 0.7)),
  color = '#fff',
  align: CanvasTextAlign = 'center',
  weight = 800,
) {
  const res = fitLabel(canvasMeasure(g, weight), s, maxWidth, maxSize, minSize)
  text(g, res.text, x, y, res.size, color, align, weight)
  return res
}

/** Where the hint pill of an expansion game ends. */
const HINT_RIGHT = 612

/** The hint pill in the top left corner. A hint too long for one line shrinks a little, then takes a second line. */
export function hintPill(g: CanvasRenderingContext2D, s: string) {
  const room = 520
  const width = (t: string, px: number) => {
    g.font = `800 ${px}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    return g.measureText(t)?.width ?? t.length * px
  }
  let px = 22
  while (px > 20 && width(s, px) > room) px -= 1
  let lines = [s]
  if (width(s, px) > room) {
    // Break after the punctuation nearest the middle that leaves both lines short enough, else in the middle.
    const chars = [...s], half = chars.length / 2
    const cuts = chars.flatMap((c, i) => /[\s｜，。！？；、]/.test(c) && i < chars.length - 1 ? [i + 1] : [])
    const split = (at: number) => [chars.slice(0, at).join('').trim(), chars.slice(at).join('').trim()]
    lines = cuts.sort((a, b) => Math.abs(a - half) - Math.abs(b - half)).map(split).find(l => l.every(t => width(t, px) <= room)) ?? split(Math.ceil(half))
    while (px > 14 && lines.some(t => width(t, px) > room)) px -= 1
  }
  roundRect(g, 36, 100, HINT_RIGHT - 52, lines.length > 1 ? 74 : 48, 24, 'rgba(15,23,42,.8)', '#fbbf24', 3)
  lines.forEach((t, i) => text(g, t, 316, (lines.length > 1 ? 123 : 125) + i * 28, px))
}

/**
 * The line of game state under the timer, on a dark plate so it reads over sky, snow or lava alike.
 * A long line moves right of the hint pill, then shrinks. `sub` is a second line on the same plate.
 */
export function statusLine(g: CanvasRenderingContext2D, s: string, size = 28, sub = '', color = '#fef08a') {
  if (!s) return
  const width = (px: number) => {
    g.font = `800 ${px}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    const main = g.measureText(s)?.width ?? s.length * px
    g.font = `800 ${Math.min(px, 26)}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
    return Math.max(main, sub ? (g.measureText(sub)?.width ?? sub.length * 26) : 0) + 44
  }
  const room = W - 36 - HINT_RIGHT
  let px = size
  while (px > 18 && width(px) > room) px -= 1
  const w = Math.min(room, width(px))
  const x = Math.max(W / 2, HINT_RIGHT + w / 2)
  roundRect(g, x - w / 2, 100, w, sub ? 88 : 48, 24, 'rgba(15,23,42,.8)')
  text(g, s, x, 125, px, color)
  if (sub) text(g, sub, x, 165, Math.min(px, 26))
}

/** Course overview for a race whose camera follows the pack: one dot per racer, flag at the finish. */
export function raceStrip(g: CanvasRenderingContext2D, racers: readonly { hex: string; progress: number }[], y = 112, x = 660, w = 600) {
  roundRect(g, x - 22, y - 20, w + 74, 40, 20, 'rgba(15,23,42,.8)')
  roundRect(g, x, y - 4, w, 8, 4, 'rgba(255,255,255,.35)')
  text(g, '🏁', x + w + 26, y + 1, 24)
  racers.forEach((r, i) => {
    g.beginPath()
    g.arc(x + w * clamp(r.progress, 0, 1), y + ((i % 3) - 1) * 5, 9, 0, Math.PI * 2)
    g.fillStyle = r.hex
    g.fill()
    g.lineWidth = 2.5
    g.strokeStyle = '#fff'
    g.stroke()
  })
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, lw = 4) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (stroke) {
    g.strokeStyle = stroke
    g.lineWidth = lw
    g.stroke()
  }
}

/** 玩家頭像：彩色圓 + 角色 emoji */
export function avatar(g: CanvasRenderingContext2D, p: RosterPlayer, x: number, y: number, r = 36) {
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.fillStyle = p.hex
  g.fill()
  g.lineWidth = 5
  g.strokeStyle = '#fff'
  g.stroke()
  g.font = `${Math.round(r * 1.2)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(p.emoji, x, y + r * 0.06)
}

/** 頂部倒數條（任何剩餘長度與背景都維持高對比中央數字膠囊） */
export function timerBar(g: CanvasRenderingContext2D, remaining: number, total: number) {
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0
  const safeRemaining = Number.isFinite(remaining) ? remaining : 0
  const ratio = safeTotal > 0 ? Math.max(0, Math.min(1, safeRemaining / safeTotal)) : 0
  const realRemaining = realSeconds(safeRemaining, Number(g.canvas?.dataset?.gameTimeScale))
  const urgent = realRemaining < 5
  roundRect(g, 660, 24, 600, 44, 22, 'rgba(15, 23, 42, 0.84)', 'rgba(255, 255, 255, 0.25)', 2.5)
  if (ratio > 0) {
    roundRect(g, 664, 28, Math.max(36, 592 * ratio), 36, 18, urgent ? palette.red : palette.gold)
  }
  const label = `${Math.ceil(Math.max(0, realRemaining))}`
  g.font = '800 30px "PingFang TC","Noto Sans TC",system-ui,sans-serif'
  const labelW = g.measureText?.(label)?.width ?? label.length * 20
  const pillW = Math.max(80, Math.ceil(labelW) + 32)
  roundRect(g, 960 - pillW / 2, 27, pillW, 38, 19, 'rgba(15, 23, 42, 0.94)', urgent ? '#fda4af' : '#fef08a', 2.5)
  text(g, label, 960, 47, 30, '#ffffff')
}

/** 依人數把畫面切成 n 條水平車道，回傳每條的 y 中心與高度 */
export function lanes(n: number, top = 110, bottom = H - 30) {
  const h = (bottom - top) / n
  return Array.from({ length: n }, (_, i) => ({ y: top + h * i + h / 2, h, top: top + h * i }))
}

/** 依人數排成網格（2～8 人），回傳每格的矩形 */
export function grid(n: number, top = 110, bottom = H - 30, left = 40, right = W - 40) {
  const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 6 ? 3 : 4
  const rows = Math.ceil(n / cols)
  const w = (right - left) / cols
  const h = (bottom - top) / rows
  return Array.from({ length: n }, (_, i) => ({
    x: left + (i % cols) * w,
    y: top + Math.floor(i / cols) * h,
    w,
    h,
    cx: left + (i % cols) * w + w / 2,
    cy: top + Math.floor(i / cols) * h + h / 2,
  }))
}

export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}
