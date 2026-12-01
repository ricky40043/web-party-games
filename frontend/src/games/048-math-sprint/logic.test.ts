import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { makeOptions, makeRound, MathSprintLogic, QUESTIONS, speedPoints, type Question } from './logic'

/** 用 JS 重新計算題目字串，驗證正解（先乘除後加減、括號） */
function evaluate(text: string): number {
  const js = text.replace(/×/g, '*').replace(/−/g, '-')
  expect(js).toMatch(/^[\d+\-*() ]+$/)
  return Function(`return (${js})`)() as number
}

const Q: Question = { text: '3 × 4', answer: 12, options: [10, 11, 12, 22], answerIndex: 2, level: '' }

describe('048 算術衝刺', () => {
  it('每題：正解正確、在選項內、選項 4 個不重複不為負且由小到大', () => {
    for (let s = 0; s < 300; s++) {
      const round = makeRound(seededRandom(s))
      expect(round).toHaveLength(QUESTIONS)
      round.forEach((q) => {
        expect(evaluate(q.text)).toBe(q.answer)
        expect(q.answer).toBeGreaterThanOrEqual(0)
        expect(q.options).toHaveLength(4)
        expect(new Set(q.options).size).toBe(4)
        expect(q.options).toContain(q.answer)
        expect(q.options[q.answerIndex]).toBe(q.answer)
        q.options.forEach((o) => {
          expect(Number.isInteger(o)).toBe(true)
          expect(o).toBeGreaterThanOrEqual(0)
        })
        expect([...q.options].sort((a, b) => a - b)).toEqual(q.options)
      })
    }
  })

  it('難度逐題升高：加減 → 九九 → 進位借位 → 乘加減 → 混合', () => {
    const r = makeRound(seededRandom(42))
    expect(r[0].text).toMatch(/^\d\d \+ \d\d$/)
    expect(r[1].text).toMatch(/^\d\d − \d\d$/)
    expect(r[2].text).toMatch(/^\d × \d$/)
    expect(r[3].text).toMatch(/^\d × \d$/)
    expect(r[4].text).toMatch(/^\d\d \+ \d\d$/)
    expect(r[5].text).toMatch(/^\d\d − \d\d$/)
    expect(r[6].text).toMatch(/^\d × \d [+−] \d+$/)
    expect(r[8].text).toMatch(/^\d+ \+ \d × \d$/)
    expect(r[9].text).toMatch(/^\(\d \+ \d\) × \d$/)
    for (let s = 0; s < 100; s++) {
      const q = makeRound(seededRandom(s))
      const [a, b] = q[4].text.split(' + ').map(Number)
      expect((a % 10) + (b % 10)).toBeGreaterThanOrEqual(10) // 進位
      const [c, d] = q[5].text.split(' − ').map(Number)
      expect(c % 10).toBeLessThan(d % 10) // 借位
    }
  })

  it('答案很小時干擾選項不為負', () => {
    const o = makeOptions(0, seededRandom(1))
    expect(o).toHaveLength(4)
    expect(o[0]).toBe(0)
    o.forEach((v) => expect(v).toBeGreaterThanOrEqual(0))
  })

  it('速度分：0 秒 100、3 秒 70、6 秒 40', () => {
    expect(speedPoints(0)).toBe(100)
    expect(speedPoints(3000)).toBe(70)
    expect(speedPoints(6000)).toBe(40)
    expect(speedPoints(9000)).toBe(40)
  })

  it('答對依速度、答錯 0、只算第一次、晚到與無效輸入不收', () => {
    const g = new MathSprintLogic(['a', 'b', 'c'])
    g.begin(Q)
    expect(g.answer('a', 2, 1200)).toBe('ok')
    expect(g.answer('a', 1, 1300)).toBe('ignored')
    expect(g.answer('b', 0, 500)).toBe('wrong')
    expect(g.answer('c', 2, -10)).toBe('ignored')
    expect(g.answer('c', 4, 100)).toBe('ignored')
    expect(g.answer('c', 1.5, 100)).toBe('ignored')
    expect(g.allAnswered()).toBe(false)
    expect(g.answer('c', 2, 6000)).toBe('ok')
    expect(g.allAnswered()).toBe(true)
    g.close()
    expect(g.answer('b', 2, 100)).toBe('ignored')
    expect(g.scores()).toEqual({ a: 88, b: 0, c: 40 })
  })

  it('10 題後結束；同速同分', () => {
    const g = new MathSprintLogic(['a', 'b'])
    for (let i = 0; i < QUESTIONS; i++) {
      expect(g.finished).toBe(false)
      g.begin(Q)
      g.answer('a', 2, 3000)
      g.answer('b', 2, 3000)
      g.close()
    }
    expect(g.finished).toBe(true)
    expect(g.scores()).toEqual({ a: 700, b: 700 })
    expect(g.details().a).toBe('700 分・答對 10 / 10 題')
  })
})
