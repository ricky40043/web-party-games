import { describe, expect, it } from 'vitest'
import { FLAG_X, HALF_WIDTH_PER_NEAR, NAME_MARGIN, tugView } from './camera'

describe('拔河鏡頭', () => {
  it('2～8 人不管繩子滑到哪，最後一位的名牌和兩支旗子都在畫面內', () => {
    for (const size of [1, 2, 3, 4]) {
      const line = 2.2 + (Math.max(size, 2) - 1) * 2.15
      for (let slide = -FLAG_X; slide <= FLAG_X; slide += 0.5) {
        const { pan, near } = tugView(line, slide, 16 / 9)
        const half = near * HALF_WIDTH_PER_NEAR + 1e-6
        for (const x of [slide - line - NAME_MARGIN, slide + line + NAME_MARGIN, -FLAG_X - 1, FLAG_X + 1]) {
          expect(Math.abs(x - pan), `每隊 ${size} 人、滑 ${slide}、x=${x}`).toBeLessThanOrEqual(half)
        }
        expect(near).toBeLessThanOrEqual(26) // 再遠角色就太小
      }
    }
  })
})
