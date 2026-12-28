import { describe, expect, it } from 'vitest'
import { tableCells } from './layout'
import { TH, TW } from './logic'

describe('彈珠台排版', () => {
  it('1～8 人的檯面都在畫面內、互不重疊，4 人以內比原本 2×2 大', () => {
    for (let n = 1; n <= 8; n++) {
      const cells = tableCells(n)
      expect(cells).toHaveLength(n)
      for (const c of cells) {
        expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x + c.w).toBeLessThanOrEqual(1920)
        expect(c.y).toBeGreaterThanOrEqual(80); expect(c.y + c.h).toBeLessThanOrEqual(1080)
      }
      const scale = Math.min((cells[0].w - 20) / TW, (cells[0].h - 60) / TH)
      if (n <= 4) expect(scale).toBeGreaterThan(0.85)
      cells.forEach((a, i) => cells.slice(i + 1).forEach((b) => expect(a.x + a.w <= b.x + 1 || b.y >= a.y + a.h - 1).toBe(true)))
    }
  })
})
