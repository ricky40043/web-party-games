import { describe, expect, it } from 'vitest'
import { weakLift, classify, DROP_BUSY, FLIP_BUSY, PancakeLogic, WEAK_BUSY } from './logic'

describe('014 煎餅翻翻', () => {
  it('力道分級：太小 / 剛好 / 完美 / 太大（含邊界）', () => {
    expect(classify(0)).toBe('weak')
    expect(classify(0.34)).toBe('weak')
    expect(classify(0.35)).toBe('flip')
    expect(classify(0.44)).toBe('flip')
    expect(classify(0.45)).toBe('perfect')
    expect(classify(0.5)).toBe('perfect')
    expect(classify(0.55)).toBe('perfect')
    expect(classify(0.56)).toBe('flip')
    expect(classify(0.65)).toBe('flip')
    expect(classify(0.66)).toBe('drop')
    expect(classify(1)).toBe('drop')
  })

  it('成功翻面 +1、完美再 +0.5；太小與飛出去不加分', () => {
    const g = new PancakeLogic(['a'], 30)
    expect(g.swing('a', 0.4, 0)!.kind).toBe('flip')
    expect(g.swing('a', 0.5, 1)!.kind).toBe('perfect')
    expect(g.swing('a', 0.2, 2)!.kind).toBe('weak')
    expect(g.swing('a', 0.9, 3)!.kind).toBe('drop')
    const pan = g.pans.get('a')!
    expect(pan.flips).toBe(2)
    expect(pan.perfects).toBe(1)
    expect(pan.drops).toBe(1)
    expect(pan.side).toBe(2)
    expect(g.scores().a).toBe(2.5)
    expect(g.details().a).toBe('翻 2 次・完美 1・掉 1')
  })

  it('翻面後 0.8 秒、掉落後 1.5 秒內揮動不算', () => {
    const g = new PancakeLogic(['a'], 30)
    g.swing('a', 0.5, 1)
    expect(g.swing('a', 0.5, 1 + FLIP_BUSY - 0.01)).toBeNull()
    expect(g.swing('a', 0.5, 1 + FLIP_BUSY)).not.toBeNull()
    g.swing('a', 1, 5)
    expect(g.swing('a', 0.5, 5 + DROP_BUSY - 0.01)).toBeNull()
    expect(g.swing('a', 0.5, 5 + DROP_BUSY)!.kind).toBe('perfect')
    g.swing('a', 0.1, 10)
    expect(g.swing('a', 0.5, 10 + WEAK_BUSY - 0.01)).toBeNull()
    expect(g.scores().a).toBe(4.5) // 3 次都是完美
  })

  it('時間到就結束且不再計分；不在名單或亂傳力道的輸入不出錯', () => {
    const g = new PancakeLogic(['a', 'b'], 30)
    expect(g.isOver(29.9)).toBe(false)
    expect(g.isOver(30)).toBe(true)
    expect(g.swing('a', 0.5, 30)).toBeNull()
    expect(g.swing('ghost', 0.5, 1)).toBeNull()
    expect(g.swing('b', NaN, 1)!.kind).toBe('weak')
    expect(g.swing('b', 5, 1.5)).toBeNull() // 還在動畫中
    expect(g.swing('b', 5, 3)!.kind).toBe('drop') // 超過 1 視為 1
  })

  it('沒動的人 0 分、同樣表現同分；分數高低依翻面數與完美數', () => {
    const g = new PancakeLogic(['a', 'b', 'c', 'd'], 30)
    for (let i = 0; i < 5; i++) {
      g.swing('a', 0.5, i)
      g.swing('b', 0.5, i)
      g.swing('c', 0.6, i)
    }
    const s = g.scores()
    expect(s.a).toBe(7.5)
    expect(s.b).toBe(s.a)
    expect(s.c).toBe(5)
    expect(s.d).toBe(0)
  })
})

it('手震不會讓煎餅高拋，弱揮高度隨力度增加', () => {
  expect(weakLift(0)).toBe(0)
  expect(weakLift(.05)).toBeLessThan(.06)
  expect(weakLift(.1)).toBeLessThan(.15)
  expect(weakLift(.25)).toBeGreaterThan(weakLift(.1))
})
