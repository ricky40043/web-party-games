import { describe, expect, it } from 'vitest'
import { coverLayout } from './scene3d'

describe('093 掩體區站位', () => {
  it('1～7 人都排得進 500 寬的掩體區', () => {
    for (let n = 1; n <= 7; n++) {
      const { cols, gap, scale } = coverLayout(n)
      expect((Math.min(cols, n) - 1) * gap + 150 * scale).toBeLessThanOrEqual(500)
      expect(n).toBeLessThanOrEqual(cols * 2)
    }
  })
})
