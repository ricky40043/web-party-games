import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  answerSec,
  askedAnswerUnique,
  blanksFor,
  isLatinSquare,
  makeLatinSquare,
  makePuzzle,
  MiniLogicLogic,
  POINTS,
  QUESTIONS,
  REVEAL_SEC,
  SIZES,
  solutions,
  totalSec,
  type Puzzle,
} from './logic'

const P: Puzzle = {
  size: 3,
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
  it('5 題由 3×3 變大到 5×5，總時間放得進 100 秒', () => {
    expect(QUESTIONS).toBe(5)
    expect(SIZES).toEqual([3, 4, 4, 5, 5])
    expect(totalSec()).toBe(QUESTIONS * REVEAL_SEC + SIZES.reduce((t, n) => t + answerSec(n), 0))
    expect(totalSec()).toBeLessThanOrEqual(100)
    expect(answerSec(5)).toBeGreaterThan(answerSec(3))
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

  it('3×3 打亂後一定合法而且 12 種都會出現；4×4、5×5 也一定合法', () => {
    const seen = new Set<string>()
    const rnd = seededRandom(7)
    for (let i = 0; i < 2000; i++) {
      const g = makeLatinSquare(rnd, 3)
      expect(isLatinSquare(g)).toBe(true)
      seen.add(JSON.stringify(g))
    }
    expect(seen.size).toBe(12)
    for (let i = 0; i < 200; i++) {
      for (const n of [4, 5]) {
        const g = makeLatinSquare(rnd, n)
        expect(g).toHaveLength(n)
        expect(isLatinSquare(g)).toBe(true)
      }
    }
  })

  it('產生的謎題：大小照順序、空格多、盤面與解答一致、問的是空格、整盤唯一解', () => {
    const blankTotals = new Map<number, number>()
    const SEEDS = 60
    for (let s = 0; s < SEEDS; s++) {
      const rnd = seededRandom(s)
      for (let q = 0; q < QUESTIONS; q++) {
        const p = makePuzzle(q, rnd)
        expect(p.size).toBe(SIZES[q])
        expect(isLatinSquare(p.solution)).toBe(true)
        let blanks = 0
        p.board.forEach((row, r) =>
          row.forEach((v, c) => {
            if (v === 0) blanks++
            else expect(v).toBe(p.solution[r][c])
          }),
        )
        expect(blanks).toBeLessThanOrEqual(blanksFor(p.size))
        blankTotals.set(p.size, (blankTotals.get(p.size) ?? 0) + blanks)
        expect(p.board[p.ask.r][p.ask.c]).toBe(0)
        expect(p.answer).toBe(p.solution[p.ask.r][p.ask.c])
        const all = solutions(p.board)
        expect(all).toHaveLength(1)
        expect(all[0]).toEqual(p.solution)
        expect(askedAnswerUnique(p)).toBe(true)
      }
    }
    // 平均空格數接近目標：3×3 至少 3 格、4×4 至少 6 格、5×5 至少 10 格
    expect(blankTotals.get(3)! / SEEDS).toBeGreaterThanOrEqual(3)
    expect(blankTotals.get(4)! / (SEEDS * 2)).toBeGreaterThanOrEqual(6)
    expect(blankTotals.get(5)! / (SEEDS * 2)).toBeGreaterThanOrEqual(10)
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
    expect(g.answer('e', 4, 1800)).toBe('ignored') // 3×3 只能答 1～3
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

  it('5×5 題可以答 4、5，超出範圍忽略', () => {
    const p = makePuzzle(4, seededRandom(3))
    const g = new MiniLogicLogic(['a', 'b'])
    g.begin(p, 0)
    expect(g.answer('a', 6, 10)).toBe('ignored')
    expect(g.answer('a', p.answer, 10)).toBe('ok')
    expect(p.answer).toBeLessThanOrEqual(5)
  })

  it('舊設定的題數 8 會被限制成 5', () => {
    expect(new MiniLogicLogic(['a'], 8).questionCount).toBe(5)
    expect(new MiniLogicLogic(['a'], 2).questionCount).toBe(2)
  })

  it('5 題後結束，累計分數與答對題數', () => {
    const g = new MiniLogicLogic(['a', 'b'])
    for (let i = 0; i < QUESTIONS; i++) {
      expect(g.finished).toBe(false)
      g.begin(P, i * 1000)
      g.answer('a', 3, i * 1000 + 10)
      g.answer('b', i % 2 ? 3 : 2, i * 1000 + 20)
      g.close()
    }
    expect(g.finished).toBe(true)
    expect(g.scores()).toEqual({ a: 500, b: 160 })
    expect(g.details().a).toBe('500 分・答對 5 / 5 題')
    expect(g.details().b).toBe('160 分・答對 2 / 5 題')
  })
})
