import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { flashSeconds, FlashCountLogic, makeOptions, makeQuestion, QUESTIONS, speedPoints, type Question } from './logic'

const Q: Question = { target: '🍩', count: 5, items: [], options: [3, 4, 5, 7] }

describe('024 數字閃現', () => {
  it('閃現時間從 1.5 秒縮短到 0.8 秒', () => {
    expect(flashSeconds(0)).toBe(1.5)
    expect(flashSeconds(QUESTIONS - 1)).toBe(0.8)
    for (let q = 1; q < QUESTIONS; q++) expect(flashSeconds(q)).toBeLessThan(flashSeconds(q - 1))
  })

  it('題目：3～4 種 emoji、目標數量正確、選項含正解且干擾在 ±3 內', () => {
    for (let s = 0; s < 50; s++) {
      const rnd = seededRandom(s)
      for (let q = 0; q < QUESTIONS; q++) {
        const qq = makeQuestion(q, rnd)
        const kinds = new Set(qq.items.map((i) => i.emoji))
        expect(kinds.size === 3 || kinds.size === 4).toBe(true)
        expect(qq.items.filter((i) => i.emoji === qq.target)).toHaveLength(qq.count)
        expect(qq.options).toHaveLength(4)
        expect(new Set(qq.options).size).toBe(4)
        expect(qq.options).toContain(qq.count)
        qq.options.forEach((o) => {
          expect(o).toBeGreaterThanOrEqual(0)
          expect(Math.abs(o - qq.count)).toBeLessThanOrEqual(3)
        })
        qq.items.forEach((i) => {
          expect(i.x).toBeGreaterThan(0)
          expect(i.x).toBeLessThan(1)
          expect(i.y).toBeGreaterThan(0)
          expect(i.y).toBeLessThan(1)
        })
      }
    }
  })

  it('答案很小時干擾選項不為負', () => {
    const o = makeOptions(0, seededRandom(1))
    expect(o).toEqual([0, 1, 2, 3])
  })

  it('速度分：0 秒 100、6 秒 40、超時以 40 計', () => {
    expect(speedPoints(0)).toBe(100)
    expect(speedPoints(3000)).toBe(70)
    expect(speedPoints(6000)).toBe(40)
    expect(speedPoints(9999)).toBe(40)
    expect(speedPoints(-50)).toBe(100)
  })

  it('答對依速度給分、答錯 0、只算第一次、未開放不收', () => {
    const g = new FlashCountLogic(['a', 'b', 'c'])
    g.begin(Q)
    expect(g.answer('a', 5, 0)).toBe(false) // 還在閃現
    g.openAnswers()
    expect(g.answer('a', 5, 1000)).toBe(true)
    expect(g.answer('a', 4, 1100)).toBe(false)
    expect(g.answer('b', 4, 500)).toBe(true)
    expect(g.answer('c', 99, 500)).toBe(false) // 不在選項裡
    expect(g.answer('ghost', 5, 500)).toBe(false)
    expect(g.allAnswered()).toBe(false)
    expect(g.answer('c', 5, 6000)).toBe(true)
    expect(g.allAnswered()).toBe(true)
    g.close()
    expect(g.scores()).toEqual({ a: 90, b: 0, c: 40 })
    expect(g.answer('b', 5, 0)).toBe(false)
  })

  it('6 題後結束，累計分數與答對題數', () => {
    const g = new FlashCountLogic(['a', 'b'])
    for (let i = 0; i < QUESTIONS; i++) {
      expect(g.finished).toBe(false)
      g.begin(Q)
      g.openAnswers()
      g.answer('a', 5, 0)
      g.close()
    }
    expect(g.finished).toBe(true)
    expect(g.scores()).toEqual({ a: 600, b: 0 })
    expect(g.details().a).toBe('600 分・答對 6 / 6 題')
  })

  it('同分（同速答對）同分數', () => {
    const g = new FlashCountLogic(['a', 'b'])
    g.begin(Q)
    g.openAnswers()
    g.answer('a', 5, 1200)
    g.answer('b', 5, 1200)
    g.close()
    expect(g.scores().a).toBe(g.scores().b)
  })
})
