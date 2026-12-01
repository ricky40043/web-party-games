import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  ANSWER_SEC,
  askedAnswerUnique,
  isLatinSquare,
  makeLatinSquare,
  makePuzzle,
  MiniLogicLogic,
  POINTS,
  QUESTIONS,
  REVEAL_SEC,
  solutions,
  type Puzzle,
} from './logic'

const P: Puzzle = {
  solution: [
    [1, 2, 3],
    [2, 3, 1],
    [3, 1, 2],
  ],
  board: [
    [1, 2, 3],
    [2, 0, 1],
    [3, 1, 2],
  ],
  ask: { r: 1, c: 1 },
  answer: 3,
}

describe('046 數字小方塊', () => {
  it('8 題放得進 50 秒', () => {
    expect(QUESTIONS * (ANSWER_SEC + REVEAL_SEC)).toBeLessThanOrEqual(50)
  })

  it('拉丁方檢查', () => {
    expect(isLatinSquare(P.solution)).toBe(true)
    expect(isLatinSquare(P.board)).toBe(false)
    expect(
      isLatinSquare([
        [1, 2, 3],
        [1, 2, 3],
        [3, 1, 2],
      ]),
    ).toBe(false)
  })

  it('打亂後一定是合法拉丁方，而且 12 種都會出現', () => {
    const seen = new Set<string>()
    const rnd = seededRandom(7)
    for (let i = 0; i < 2000; i++) {
      const g = makeLatinSquare(rnd)
      expect(isLatinSquare(g)).toBe(true)
      seen.add(JSON.stringify(g))
    }
    expect(seen.size).toBe(12)
  })

  it('產生的謎題：解答合法、盤面與解答一致、挖 1～2 格、問的是空格、答案唯一', () => {
    let twoBlanks = 0
    for (let s = 0; s < 200; s++) {
      const rnd = seededRandom(s)
      for (let q = 0; q < QUESTIONS; q++) {
        const p = makePuzzle(q, rnd)
        expect(isLatinSquare(p.solution)).toBe(true)
        let blanks = 0
        p.board.forEach((row, r) =>
          row.forEach((v, c) => {
            if (v === 0) blanks++
            else expect(v).toBe(p.solution[r][c])
          }),
        )
        expect(blanks === 1 || blanks === 2).toBe(true)
        if (blanks === 2) twoBlanks++
        if (q < 2) expect(blanks).toBe(1)
        expect(p.board[p.ask.r][p.ask.c]).toBe(0)
        expect(p.answer).toBe(p.solution[p.ask.r][p.ask.c])
        // 整個盤面只有一種填法 → 「?」的答案唯一
        const all = solutions(p.board)
        expect(all).toHaveLength(1)
        expect(all[0]).toEqual(p.solution)
        expect(askedAnswerUnique(p)).toBe(true)
      }
    }
    expect(twoBlanks).toBeGreaterThan(100) // 偶爾挖 2 格
  })

  it('答案不唯一的盤面會被檢查出來', () => {
    const board = [
      [0, 0, 0],
      [0, 0, 0],
      [3, 1, 2],
    ]
    expect(solutions(board).length).toBe(2)
    expect(askedAnswerUnique({ ...P, board, ask: { r: 0, c: 0 }, answer: 1 })).toBe(false)
  })

  it('答對依先後 100/80/65…、答錯 0 並鎖住、同毫秒同分', () => {
    const g = new MiniLogicLogic(['a', 'b', 'c', 'd', 'e'])
    g.begin(P, 1000)
    expect(g.answer('a', 3, 1500)).toBe('ok')
    expect(g.answer('a', 1, 1600)).toBe('ignored') // 只算第一次
    expect(g.answer('b', 1, 1200)).toBe('wrong')
    expect(g.answer('b', 3, 1300)).toBe('ignored') // 答錯鎖住
    expect(g.answer('c', 3, 1400)).toBe('ok')
    expect(g.answer('d', 3, 1500)).toBe('ok') // 與 a 同毫秒
    expect(g.answer('e', 3, 999)).toBe('ignored') // 早於出題（上一題晚到）
    expect(g.answer('e', 4, 1800)).toBe('ignored')
    expect(g.answer('ghost', 3, 1800)).toBe('ignored')
    expect(g.allAnswered()).toBe(false)
    g.close()
    expect(g.scores()).toEqual({ a: POINTS[1], b: 0, c: POINTS[0], d: POINTS[1], e: 0 })
    expect(g.answer('e', 3, 2000)).toBe('ignored') // 收卷後不收
  })

  it('超過 8 人時名次分數以 10 分封底', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `p${i}`)
    const g = new MiniLogicLogic(ids)
    g.begin(P, 0)
    ids.forEach((id, i) => g.answer(id, 3, 100 + i))
    expect(g.allAnswered()).toBe(true)
    g.close()
    expect(g.scores().p0).toBe(100)
    expect(g.scores().p2).toBe(65)
    expect(g.scores().p9).toBe(10)
  })

  it('8 題後結束，累計分數與答對題數', () => {
    const g = new MiniLogicLogic(['a', 'b'])
    for (let i = 0; i < QUESTIONS; i++) {
      expect(g.finished).toBe(false)
      g.begin(P, i * 1000)
      g.answer('a', 3, i * 1000 + 10)
      g.answer('b', i % 2 ? 3 : 2, i * 1000 + 20)
      g.close()
    }
    expect(g.finished).toBe(true)
    expect(g.scores()).toEqual({ a: 800, b: 320 })
    expect(g.details().a).toBe('800 分・答對 8 / 8 題')
    expect(g.details().b).toBe('320 分・答對 4 / 8 題')
  })
})
