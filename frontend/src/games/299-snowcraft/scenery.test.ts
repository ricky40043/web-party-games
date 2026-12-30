import { describe, expect, it } from 'vitest'
import { OUTER_SNOW_TOP_Y, snowSceneryPlacements } from './index'

describe('299-snowcraft scenery grounding', () => {
  it.each([false, true])('compact=%s 時石塊與樹幹底座紮實嵌入外圍雪面且正常露出', (compact) => {
    const { rocks, trees } = snowSceneryPlacements(compact)
    expect(rocks.length).toBe(compact ? 8 : 14)
    expect(trees.length).toBe(compact ? 5 : 10)
    for (const r of rocks) {
      expect(r.y).toBeLessThanOrEqual(OUTER_SNOW_TOP_Y - r.height * 0.18)
      expect(r.y + r.height).toBeGreaterThan(0.8)
    }
    for (const t of trees) {
      expect(t.y).toBeLessThan(OUTER_SNOW_TOP_Y)
      expect(t.y + t.height).toBeGreaterThan(4)
    }
  })
})
