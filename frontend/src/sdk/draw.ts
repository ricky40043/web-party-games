/**
 * 共用的 Canvas 繪圖小工具。主畫面一律用 1920×1080 邏輯座標。
 * 美術全部程式自己畫，不使用外部圖片。
 */
import type { RosterPlayer } from './types'
import { realSeconds } from './time-scale'

export const W = 1920
export const H = 1080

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

export function text(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  size = 48,
  color = '#fff',
  align: CanvasTextAlign = 'center',
  weight = 800,
) {
  g.font = `${weight} ${size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
  g.textAlign = align
  g.textBaseline = 'middle'
  g.fillStyle = color
  g.fillText(s, x, y)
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

/** 頂部倒數條 */
export function timerBar(g: CanvasRenderingContext2D, remaining: number, total: number) {
  const ratio = Math.max(0, Math.min(1, remaining / total))
  const realRemaining = realSeconds(remaining, Number(g.canvas?.dataset?.gameTimeScale))
  roundRect(g, 660, 24, 600, 44, 22, 'rgba(0,0,0,0.35)')
  roundRect(g, 664, 28, Math.max(36, 592 * ratio), 36, 18, realRemaining < 5 ? palette.red : palette.gold)
  text(g, `${Math.ceil(Math.max(0, realRemaining))}`, 960, 47, 32, '#2a1a00')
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
