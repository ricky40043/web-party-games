import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  ANSWER_MS,
  COLOR_IDS,
  derangement,
  FIRST_REVERSE,
  makeRound,
  QUESTIONS,
  REVEAL_SEC,
  REVERSE_COUNT,
  speedPoints,
  StroopLogic,
  WRONG_PENALTY,
  type Question,
} from './logic'

const Q: Question = {
  word: 'red',
  ink: 'blue',
  reverse: false,
  answer: 'blue',
  buttons: [
    { id: 'red', bg: 'blue' },
    { id: 'blue', bg: 'green' },
    { id: 'green', bg: 'yellow' },
    { id: 'yellow', bg: 'red' },
  ],
}

describe('047 顏色陷阱', () => {
  it('12 題（每題 3 秒＋公布）放得進 40 秒', () => {
    expect(QUESTIONS * (ANSWER_MS / 1000 + REVEAL_SEC)).toBeLessThanOrEqual(40)
  })

  it('錯位排列每個位置都不同', () => {
    const rnd = seededRandom(3)
    for (let i = 0; i < 200; i++) {
      const d = derangement(COLOR_IDS, rnd)
      expect(new Set(d).size).toBe(4)
      d.forEach((v, k) => expect(v).not.toBe(COLOR_IDS[k]))
    }
  })

  it('題目：字與顏色不同、答案符合規則、按鈕 4 色不重複且底色與文字交錯', () => {
    for (let s = 0; s < 100; s++) {
      const round = makeRound(seededRandom(s))
      expect(round).toHaveLength(QUESTIONS)
      const rev = round.map((q, i) => (q.reverse ? i : -1)).filter((i) => i >= 0)
      expect(rev).toHaveLength(REVERSE_COUNT)
      rev.forEach((i) => expect(i).toBeGreaterThanOrEqual(FIRST_REVERSE))
      round.forEach((q) => {
        expect(q.word).not.toBe(q.ink)
        expect(q.answer).toBe(q.reverse ? q.word : q.ink)
        expect(new Set(q.buttons.map((b) => b.id)).size).toBe(4)
        expect(new Set(q.buttons.map((b) => b.bg)).size).toBe(4)
        q.buttons.forEach((b) => expect(b.bg).not.toBe(b.id))
        expect(q.buttons.map((b) => b.id)).toContain(q.answer)
      })
    }
  })

  it('速度分：0 秒 100、1.5 秒 70、3 秒 40', () => {
    expect(speedPoints(0)).toBe(100)
    expect(speedPoints(1500)).toBe(70)
    expect(speedPoints(3000)).toBe(40)
    expect(speedPoints(5000)).toBe(40)
  })

  it('答對依速度、答錯 −20、只算第一次、晚到與無效輸入不收', () => {
    const g = new StroopLogic(['a', 'b', 'c', 'd'])
    g.begin(Q)
    expect(g.answer('a', 'blue', 600)).toBe('ok')
    expect(g.answer('a', 'red', 700)).toBe('ignored')
    expect(g.answer('b', 'red', 300)).toBe('wrong') // 選了字的意思 → 中陷阱
    expect(g.answer('c', 'blue', -50)).toBe('ignored') // 上一題晚到
    expect(g.answer('c', 'purple', 100)).toBe('ignored')
    expect(g.answer('ghost', 'blue', 100)).toBe('ignored')
    expect(g.allAnswered()).toBe(false)
    g.close()
    expect(g.answer('c', 'blue', 100)).toBe('ignored')
    expect(g.scores()).toEqual({ a: 88, b: WRONG_PENALTY, c: 0, d: 0 })
  })

  it('反轉題回答字的意思', () => {
    const g = new StroopLogic(['a', 'b'])
    g.begin({ ...Q, reverse: true, answer: 'red' })
    expect(g.answer('a', 'red', 0)).toBe('ok')
    expect(g.answer('b', 'blue', 0)).toBe('wrong')
    expect(g.allAnswered()).toBe(true)
    expect(g.scores()).toEqual({ a: 100, b: -20 })
  })

  it('12 題後結束；分數可為負；同速同分', () => {
    const g = new StroopLogic(['a', 'b', 'c'])
    for (let i = 0; i < QUESTIONS; i++) {
      expect(g.finished).toBe(false)
      g.begin(Q)
      g.answer('a', 'blue', 1500)
      g.answer('b', 'red', 100)
      g.answer('c', 'blue', 1500)
      g.close()
    }
    expect(g.finished).toBe(true)
    expect(g.scores()).toEqual({ a: 840, b: -240, c: 840 })
    expect(g.details().a).toBe('840 分・答對 12 / 12 題')
  })
})
