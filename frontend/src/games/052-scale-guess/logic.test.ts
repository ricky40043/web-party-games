import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  ANSWER_SEC,
  answerFor,
  clueHolds,
  makeQuestions,
  possibleAnswers,
  QUESTIONS,
  questionText,
  REVEAL_SEC,
  ScaleGuessLogic,
  type Question,
} from './logic'

/** 測試自己的暴力列舉（不共用出題程式）：1..maxW 的所有整數重量組合 */
function bruteForce(q: Question, maxW: number) {
  const n = q.items.length
  const answers = new Set<string>()
  let count = 0
  const w = new Array<number>(n).fill(1)
  const rec = (i: number) => {
    if (i === n) {
      const ok = q.clues.every((c) => {
        const a = c.left.reduce((s, k) => s + w[k], 0)
        const b = c.right.reduce((s, k) => s + w[k], 0)
        return c.rel === '>' ? a > b : c.rel === '<' ? a < b : a === b
      })
      if (!ok) return
      count++
      if (q.ask.type === 'heaviest') {
        const max = Math.max(...w)
        const tops = w.map((v, k) => (v === max ? k : -1)).filter((k) => k >= 0)
        answers.add(tops.length === 1 ? q.items[tops[0]] : '並列')
      } else {
        const r = w[q.ask.x] / w[q.ask.y]
        answers.add(String(r))
      }
      return
    }
    for (let v = 1; v <= maxW; v++) {
      w[i] = v
      rec(i + 1)
    }
  }
  rec(0)
  return { answers, count }
}

describe('052 天平猜重', () => {
  it('6 題放得進 45 秒', () => {
    expect(QUESTIONS * (ANSWER_SEC + REVEAL_SEC)).toBeLessThanOrEqual(45)
  })

  it('暴力列舉所有符合天平的整數重量（1..15），答案都一致且等於正解', () => {
    for (let s = 0; s < 12; s++) {
      for (const q of makeQuestions(seededRandom(s))) {
        const { answers, count } = bruteForce(q, 15)
        expect(count).toBeGreaterThan(0)
        expect(answers.size).toBe(1)
        const only = [...answers][0]
        expect(only).toBe(q.options[q.answerIndex])
      }
    }
  })

  it('題目結構：3～4 物品、2～3 天平、實際重量符合天平、選項含正解、倍數題不直接畫出答案', () => {
    for (let s = 0; s < 40; s++) {
      const qs = makeQuestions(seededRandom(1000 + s))
      expect(qs).toHaveLength(QUESTIONS)
      expect(qs.filter((q) => q.ask.type === 'ratio').length).toBe(3)
      for (const q of qs) {
        expect([3, 4]).toContain(q.items.length)
        expect(new Set(q.items).size).toBe(q.items.length)
        expect(q.clues.length === 2 || q.clues.length === 3).toBe(true)
        q.clues.forEach((c) => {
          expect(clueHolds(c, q.weights)).toBe(true)
          expect(c.left.length).toBeGreaterThan(0)
          expect(c.left.length).toBeLessThanOrEqual(4)
          expect(c.right.length).toBeLessThanOrEqual(4)
        })
        const used = new Set(q.clues.flatMap((c) => [...c.left, ...c.right]))
        expect(used.size).toBe(q.items.length)
        expect(new Set(q.options).size).toBe(q.options.length)
        if (q.ask.type === 'heaviest') {
          expect(q.options).toEqual(q.items)
          expect(q.answerIndex).toBe(answerFor(q.ask, q.weights))
        } else {
          const { x, y } = q.ask
          expect(q.options).toHaveLength(4)
          expect(Number(q.options[q.answerIndex])).toBe(q.weights[x] / q.weights[y])
          q.options.forEach((o) => expect(Number(o)).toBeGreaterThanOrEqual(1))
          const direct = q.clues.some(
            (c) =>
              c.rel === '=' &&
              ((c.left.length === 1 && c.left[0] === x && c.right.every((r) => r === y)) ||
                (c.right.length === 1 && c.right[0] === x && c.left.every((r) => r === y))),
          )
          expect(direct).toBe(false)
          expect(questionText(q)).toBe(`1 個 ${q.items[x]} 等於幾個 ${q.items[y]}？`)
        }
      }
    }
  })

  it('不唯一的天平會被判定為不唯一', () => {
    // 只知道 A > B，C 可能更重
    expect(possibleAnswers(3, [{ left: [0], right: [1], rel: '>' }], { type: 'heaviest' }).size).toBeGreaterThan(1)
    // A = B + C、C = B + B → A = 3B
    const s = possibleAnswers(
      3,
      [
        { left: [0], right: [1, 2], rel: '=' },
        { left: [2], right: [1, 1], rel: '=' },
      ],
      { type: 'ratio', x: 0, y: 1 },
    )
    expect([...s]).toEqual([3])
  })

  it('同一個種子出一樣的題目', () => {
    expect(makeQuestions(seededRandom(5))).toEqual(makeQuestions(seededRandom(5)))
  })

  const Q = makeQuestions(seededRandom(2))[0]
  it('答對依先後給分、答錯 0 分鎖住、只算第一次、晚到與非名單不收', () => {
    const g = new ScaleGuessLogic(['a', 'b', 'c', 'd'], [Q])
    expect(g.answer('a', Q.answerIndex, 10)).toBe('ignored')
    expect(g.begin(1000)).toBe(true)
    const wrong = (Q.answerIndex + 1) % Q.options.length
    expect(g.answer('a', Q.answerIndex, 900)).toBe('ignored')
    expect(g.answer('b', Q.answerIndex, 2500)).toBe('ok')
    expect(g.answer('a', Q.answerIndex, 2000)).toBe('ok')
    expect(g.answer('a', wrong, 2100)).toBe('ignored')
    expect(g.answer('c', wrong, 1500)).toBe('wrong')
    expect(g.answer('x', Q.answerIndex, 1500)).toBe('ignored')
    expect(g.answer('d', 99, 1500)).toBe('ignored')
    g.close()
    expect(g.scores()).toEqual({ a: 100, b: 70, c: 0, d: 0 })
    expect(g.finished).toBe(true)
    expect(g.begin(9000)).toBe(false)
  })

  it('同毫秒同分；6 題後結束並累計', () => {
    const qs = makeQuestions(seededRandom(8))
    const g = new ScaleGuessLogic(['a', 'b', 'c'], qs)
    for (let i = 0; i < QUESTIONS; i++) {
      expect(g.finished).toBe(false)
      g.begin(i * 1000)
      g.answer('a', qs[i].answerIndex, i * 1000 + 300)
      g.answer('b', qs[i].answerIndex, i * 1000 + 300)
      g.close()
    }
    expect(g.finished).toBe(true)
    expect(g.scores()).toEqual({ a: 600, b: 600, c: 0 })
    expect(g.details().a).toBe('600 分・答對 6 / 6 題')
  })
})
