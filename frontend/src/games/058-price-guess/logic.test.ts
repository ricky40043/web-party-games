import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  CLOSEST_BONUS,
  formatPrice,
  ITEMS,
  nicePrice,
  priceMax,
  PriceGuessLogic,
  priceToX,
  QUESTION_TIME,
  QUESTIONS,
  REVEAL_TIME,
  scoreFor,
  xToPrice,
  type Item,
} from './logic'

const item = (price: number): Item => ({ emoji: '🧪', name: '測試品', desc: '', price })

describe('058 價格猜猜', () => {
  it('題庫至少 20 題、價格合理、名稱不重複', () => {
    expect(ITEMS.length).toBeGreaterThanOrEqual(20)
    expect(new Set(ITEMS.map((i) => i.name)).size).toBe(ITEMS.length)
    for (const it of ITEMS) {
      expect(it.price).toBeGreaterThan(0)
      expect(priceMax(it.price)).toBeGreaterThanOrEqual(it.price * 2)
      // 參考價在滑桿上一定拉得到（誤差 < 3%）
      let best = Infinity
      for (let x = 0; x <= 1; x += 0.001) best = Math.min(best, scoreFor(xToPrice(x, priceMax(it.price)), it.price).err)
      expect(best, it.name).toBeLessThan(0.03)
    }
  })

  it('對數刻度：0 → 0 元、1 → 上限、單調遞增，與 priceToX 互逆', () => {
    expect(xToPrice(0, 1000)).toBe(0)
    expect(xToPrice(1, 1000)).toBe(1000)
    expect(xToPrice(-3, 1000)).toBe(0)
    expect(xToPrice(5, 1000)).toBe(1000)
    let prev = -1
    for (let x = 0; x <= 1; x += 0.05) {
      const p = xToPrice(x, 100000)
      expect(p).toBeGreaterThanOrEqual(prev)
      prev = p
    }
    expect(xToPrice(0.5, 1000)).toBeLessThan(100) // 對數：中間點遠小於一半
    expect(priceToX(1000, 1000)).toBeCloseTo(1)
    expect(xToPrice(priceToX(500, 2000), 2000)).toBe(500)
    expect(nicePrice(1234)).toBe(1230)
    expect(nicePrice(123)).toBe(125)
    expect(formatPrice(32900)).toBe('NT$32,900')
  })

  it('計分：誤差越小越高，超過 100% 為 0', () => {
    expect(scoreFor(100, 100).points).toBe(100)
    expect(scoreFor(80, 100).points).toBe(80)
    expect(scoreFor(150, 100).points).toBe(50)
    expect(scoreFor(300, 100).points).toBe(0)
  })

  it('拖曳中更新、放開鎖定；鎖定後不能改；最接近者 +20（同誤差都加）', () => {
    const g = new PriceGuessLogic(['a', 'b', 'c', 'd'], seededRandom(1), 1000, [item(100)])
    const max = g.max
    const xFor = (p: number) => priceToX(p, max)
    expect(g.drag('a', xFor(50), true, 1)).toBe('move')
    expect(g.current('a')).toBe(50)
    expect(g.drag('a', xFor(90), false, 2)).toBe('lock')
    expect(g.drag('a', xFor(100), true, 3)).toBe('ignored')
    g.drag('b', xFor(110), true, 1)
    g.drag('b', xFor(110), false, 1)
    g.drag('c', xFor(300), true, 1)
    g.drag('c', xFor(300), false, 1)
    // d 沒作答
    expect(g.advance(QUESTION_TIME)).toBe('reveal')
    const ans = g.answers[0]
    expect(ans.get('a')).toMatchObject({ guess: 90, points: 90, bonus: CLOSEST_BONUS })
    expect(ans.get('b')).toMatchObject({ guess: 110, points: 90, bonus: CLOSEST_BONUS })
    expect(ans.get('c')).toMatchObject({ points: 0, bonus: 0 })
    expect(ans.has('d')).toBe(false)
    expect(g.scores()).toEqual({ a: 110, b: 110, c: 0, d: 0 })
    expect(g.details().d).toBe('沒有作答')
    expect(g.details().a).toBe('1 題，平均誤差 10%・110 分')
  })

  it('沒按下就收到 down=0（上一題的心跳）不鎖定；本題開始前的輸入不算', () => {
    const g = new PriceGuessLogic(['a', 'b'], seededRandom(2), 1000, [item(100), item(1000)])
    g.phaseStart = 5
    expect(g.drag('a', 0.5, false, 6)).toBe('ignored')
    expect(g.drag('a', 0.5, true, 4.9)).toBe('ignored')
    expect(g.isLocked('a')).toBe(false)
    // 快速點一下：只有 tap 跟 down=0 到達
    expect(g.tap('b', 0.6, 6)).toBe('move')
    expect(g.drag('b', 0.6, false, 6)).toBe('lock')
  })

  it('時間到還按著的人以當下位置作答；斷線的人手指歸零', () => {
    const g = new PriceGuessLogic(['a', 'b', 'c'], seededRandom(3), 1000, [item(100), item(200)])
    g.drag('a', priceToX(100, g.max), true, 1)
    g.drag('b', 0.5, true, 1)
    g.release('b')
    g.connected.delete('b')
    expect(g.advance(QUESTION_TIME)).toBe('reveal')
    expect(g.answers[0].get('a')?.guess).toBe(100)
    expect(g.answers[0].has('b')).toBe(false)
    expect(g.advance(QUESTION_TIME + REVEAL_TIME)).toBe('next')
    expect(g.item.price).toBe(200)
    expect(g.isLocked('a')).toBe(false)
    expect(g.current('a')).toBe(null)
  })

  it('全員鎖定提前公布；最後一題公布完結束；時間到強制結束', () => {
    const g = new PriceGuessLogic(['a', 'b'], seededRandom(4), 1000)
    expect(g.items).toHaveLength(QUESTIONS)
    let t = 0
    for (let q = 0; q < QUESTIONS; q++) {
      g.drag('a', 0.5, true, t + 1)
      g.drag('a', 0.5, false, t + 1)
      expect(g.advance(t + 1)).toBe(null)
      g.drag('b', 0.7, true, t + 2)
      g.drag('b', 0.7, false, t + 2)
      expect(g.advance(t + 2)).toBe('reveal')
      expect(g.advance(t + 2 + REVEAL_TIME)).toBe(q === QUESTIONS - 1 ? 'over' : 'next')
      t += 2 + REVEAL_TIME
    }
    expect(g.isOver(t)).toBe(true)
    const h = new PriceGuessLogic(['a', 'b'], seededRandom(5), 50, [item(100)])
    h.drag('a', priceToX(100, h.max), true, 1)
    expect(h.advance(50)).toBe('over')
    expect(h.scores().a).toBe(100 + CLOSEST_BONUS)
    expect(h.isOver(50)).toBe(true)
  })
})
