import { draw } from '@/sdk'

/** 主畫面上每台彈珠台的格子。4 人以內排成一排，直式檯面才放得大；更多人用共用格線。 */
export function tableCells(n: number) {
  if (n > 4) return draw.grid(n, 90, 1070, 20, 1900)
  const w = Math.min(500, 1880 / n), h = 850, left = 960 - (w * n) / 2
  return Array.from({ length: n }, (_, i) => ({ x: left + i * w, y: 138, w, h, cx: left + i * w + w / 2, cy: 138 + h / 2 }))
}
