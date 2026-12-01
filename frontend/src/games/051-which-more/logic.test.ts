import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { ANSWER_SEC, diffFor, makeQuestions, QUESTIONS, scatter, SHOW_SEC, speedPoints, WhichMoreLogic, type Question } from './logic'

const Q: Question = {
  left: { emoji: '🍬', count: 20, items: [] },
  right: { emoji: '🍬', count: 23, items: [] },
  choices: ['left', 'right'],
  answer: 'right',
}

describe('051 哪邊比較多', () => {
  it('顯示時間在作答時間內', () => {
    expect(SHOW_SEC).toBe(2.5)
    expect(SHOW_SEC).toBeLessThan(ANSWER_SEC)
  })

  it('差距從 8 逐題縮小到 1', () => {
    expect(diffFor(0)).toBe(8)
    expect(diffFor(QUESTIONS - 1)).toBe(1)
    for (let q = 1; q < QUESTIONS; q++) expect(diffFor(q)).toBeLessThanOrEqual(diffFor(q - 1))
  })

  it('題目：數量與物件一致、答案正確、差距逐題縮小、3 題有「一樣多」', () => {
    for (let s = 0; s < 60; s++) {
      const qs = makeQuestions(seededRandom(s))
      expect(qs).toHaveLength(QUESTIONS)
      expect(qs.filter((q) => q.choices.includes('same'))).toHaveLength(3)
      const eq = qs.filter((q) => q.answer === 'same').length
      expect(eq === 1 || eq === 2).toBe(true)
      qs.forEach((q, i) => {
        expect(q.left.items).toHaveLength(q.left.count)
        expect(q.right.items).toHaveLength(q.right.count)
        expect(q.choices).toContain(q.answer)
        const d = q.left.count - q.right.count
        if (q.answer === 'same') {
          expect(d).toBe(0)
          expect(q.choices).toContain('same')
        } else {
          expect(Math.abs(d)).toBe(diffFor(i))
          expect(q.answer).toBe(d > 0 ? 'left' : 'right')
        }
        if (!q.choices.includes('same')) expect(q.answer).not.toBe('same')
        for (const it of [...q.left.items, ...q.right.items]) {
          expect(it.x).toBeGreaterThan(0)
          expect(it.x).toBeLessThan(1)
          expect(it.y).toBeGreaterThan(0)
          expect(it.y).toBeLessThan(1)
        }
      })
    }
  })

  it('左右都會出現正解', () => {
    const answers = new Set<string>()
    for (let s = 0; s < 10; s++) makeQuestions(seededRandom(s)).forEach((q) => answers.add(q.answer))
    expect(answers).toEqual(new Set(['left', 'right', 'same']))
  })

  it('散佈不重疊（每個物件在不同格子）', () => {
    const items = scatter(30, 0.6, 1, seededRandom(4))
    const keys = new Set(items.map((i) => `${Math.round(i.x * 100)},${Math.round(i.y * 100)}`))
    expect(keys.size).toBe(30)
  })

  it('速度分：0 秒 100、ANSWER_SEC 秒 40、超時以 40 計', () => {
    expect(speedPoints(0)).toBe(100)
    expect(speedPoints(2000)).toBe(70)
    expect(speedPoints(ANSWER_SEC * 1000)).toBe(40)
    expect(speedPoints(99999)).toBe(40)
  })

  it('答對依速度給分、答錯 0、只算第一次、無此按鈕與晚到不收', () => {
    const g = new WhichMoreLogic(['a', 'b', 'c', 'd'], [Q])
    expect(g.answer('a', 'right', 0)).toBe(false)
    g.begin()
    expect(g.answer('a', 'right', 1000)).toBe(true)
    expect(g.answer('a', 'left', 1100)).toBe(false)
    expect(g.answer('b', 'left', 500)).toBe(true)
    expect(g.answer('c', 'same', 500)).toBe(false) // 本題沒有「一樣多」
    expect(g.answer('c', 'right', -100)).toBe(false) // 上一題晚到
    expect(g.answer('x', 'right', 100)).toBe(false)
    expect(g.answer('c', 'right', 4000)).toBe(true)
    expect(g.allAnswered()).toBe(false)
    g.close()
    expect(g.scores()).toEqual({ a: 85, b: 0, c: 40, d: 0 })
    expect(g.finished).toBe(true)
    expect(g.begin()).toBe(false)
  })

  it('同速答對同分；10 題後結束並累計', () => {
    const qs = Array.from({ length: QUESTIONS }, () => Q)
    const g = new WhichMoreLogic(['a', 'b'], qs)
    for (let i = 0; i < QUESTIONS; i++) {
      expect(g.finished).toBe(false)
      g.begin()
      g.answer('a', 'right', 1200)
      g.answer('b', 'right', 1200)
      g.close()
    }
    expect(g.finished).toBe(true)
    expect(g.scores().a).toBe(g.scores().b)
    expect(g.scores().a).toBe(820)
    expect(g.details().a).toBe('820 分・答對 10 / 10 題')
  })
})
