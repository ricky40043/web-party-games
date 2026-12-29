import { describe, expect, it, vi } from 'vitest'
import { statusLine } from './draw'

function surface() {
  let px = 0
  const g = {
    set font(v: string) { px = Number(/(\d+)px/.exec(v)![1]) },
    measureText: (s: string) => ({ width: s.length * px }),
    beginPath: vi.fn(), roundRect: vi.fn(), fill: vi.fn(), stroke: vi.fn(), fillText: vi.fn(),
  }
  return { g: g as unknown as CanvasRenderingContext2D, ...g }
}

describe('statusLine', () => {
  it('短句置中並有深色底板', () => {
    const { g, roundRect, fillText } = surface()
    statusLine(g, '剩餘 4 人')
    const [x, , w] = roundRect.mock.calls[0]
    expect(x + w / 2).toBe(960)
    expect(fillText.mock.calls[0][1]).toBe(960)
  })
  it('長句不壓到左上提示，也不超出右邊', () => {
    for (const s of ['開傘上升並推金幣｜收傘下降｜顧落地', '很長的狀態說明'.repeat(9)]) {
      const { g, roundRect } = surface()
      statusLine(g, s)
      const [x, , w] = roundRect.mock.calls[0]
      expect(x).toBeGreaterThanOrEqual(612)
      expect(x + w).toBeLessThanOrEqual(1884)
    }
  })
})
