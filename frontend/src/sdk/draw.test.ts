import { describe, expect, it, vi } from 'vitest'
import { hintPill, statusLine } from './draw'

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

describe('hintPill', () => {
  const lines = (s: string) => {
    let px = 0
    const drawn: { s: string; left: number; right: number; y: number }[] = [], box: number[][] = []
    const g = {
      set font(v: string) { px = Number(/(\d+)px/.exec(v)![1]) },
      measureText: (t: string) => ({ width: [...t].length * px }),
      beginPath() {}, fill() {}, stroke() {},
      roundRect: (...a: number[]) => box.push(a),
      fillText: (t: string, x: number, y: number) => drawn.push({ s: t, left: x - [...t].length * px / 2, right: x + [...t].length * px / 2, y }),
    }
    hintPill(g as unknown as CanvasRenderingContext2D, s)
    const [x, y, w, h] = box[0]
    for (const l of drawn) {
      expect(l.left, l.s).toBeGreaterThanOrEqual(x)
      expect(l.right, l.s).toBeLessThanOrEqual(x + w)
      expect(l.y).toBeGreaterThan(y)
      expect(l.y).toBeLessThan(y + h)
    }
    return drawn.map(l => l.s)
  }
  it('短提示維持一行', () => expect(lines('只可在己方半圓石台移動。')).toHaveLength(1))
  it('250 的長提示在標點處分兩行，不超出框也不缺字', () => {
    const hint = '對準拍點與方向猛抽桌布！連擊越高香檳塔越高，看到 💣 紅布別抽！'
    expect(lines(hint)).toEqual(['對準拍點與方向猛抽桌布！', '連擊越高香檳塔越高，看到 💣 紅布別抽！'])
  })
  it('沒有標點的長句也放得下', () => expect(lines('很長的操作提示'.repeat(6)).join('')).toBe('很長的操作提示'.repeat(6)))
})
