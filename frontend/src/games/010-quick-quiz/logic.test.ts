import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { ANSWER_SEC, pickQuestions, POINTS, QuickQuizLogic, REVEAL_SEC, ROUND_SIZE, WRONG_PENALTY, type QuizItem } from './logic'
import { QUESTIONS } from './questions'

const item = (answerIndex = 0): QuizItem => ({ question: 'Q', choices: ['A', 'B', 'C', 'D'], answerIndex })

function started(ids: string[], items: QuizItem[] = [item(), item(), item()], duration = 70) {
  const g = new QuickQuizLogic(ids, items, duration)
  expect(g.tick(0, 1000)).toBe('next')
  return g
}

describe('010 極速搶答 題庫', () => {
  it('至少 40 題', () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(40)
  })

  it.each(QUESTIONS.map((q) => [q.question, q]))('%s：4 個不重複選項且正解在選項內', (_t, q) => {
    expect(q.question.trim()).not.toBe('')
    expect(q.choices).toHaveLength(4)
    expect(new Set(q.choices).size).toBe(4)
    q.choices.forEach((c) => expect(c.trim()).not.toBe(''))
    expect(q.choices).toContain(q.answer)
  })

  it('題目不重複', () => {
    expect(new Set(QUESTIONS.map((q) => q.question)).size).toBe(QUESTIONS.length)
  })

  it('抽 8 題不重複、選項打亂後正解索引仍正確、同一種子結果相同', () => {
    const a = pickQuestions(QUESTIONS, seededRandom('round-1'))
    const b = pickQuestions(QUESTIONS, seededRandom('round-1'))
    expect(a).toEqual(b)
    expect(a).toHaveLength(ROUND_SIZE)
    expect(new Set(a.map((q) => q.question)).size).toBe(ROUND_SIZE)
    a.forEach((q) => {
      const src = QUESTIONS.find((s) => s.question === q.question)!
      expect(q.choices[q.answerIndex]).toBe(src.answer)
      expect([...q.choices].sort()).toEqual([...src.choices].sort())
    })
  })
})

describe('010 極速搶答 計分', () => {
  it('答對者依作答時間先後得 100/70/50…，與輸入到達順序無關', () => {
    const g = started(['a', 'b', 'c', 'd'])
    // c 的封包最先到，但作答時間最晚
    expect(g.answer('c', 0, 1900)).toBe('ok')
    expect(g.answer('a', 0, 1200)).toBe('ok')
    expect(g.answer('b', 0, 1500)).toBe('ok')
    expect(g.answer('d', 0, 1100)).toBe('ok')
    expect(g.tick(1, 2000)).toBe('reveal')
    expect(g.scores()).toEqual({ d: POINTS[0], a: POINTS[1], b: POINTS[2], c: POINTS[3] })
    expect(g.scores()).toEqual({ d: 100, a: 70, b: 50, c: 30 })
  })

  it('第 5 名以後也有分數，同毫秒同分', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
    const g = started(ids)
    ids.forEach((id, i) => g.answer(id, 0, 1100 + i * 10))
    g.tick(1, 2000)
    expect(Object.values(g.scores())).toEqual([100, 70, 50, 30, 20, 15, 10, 5])
    const h = started(['a', 'b', 'c'])
    h.answer('a', 0, 1300)
    h.answer('b', 0, 1300)
    h.answer('c', 0, 1400)
    h.tick(1, 2000)
    expect(h.scores()).toEqual({ a: 100, b: 100, c: 50 })
  })

  it('答錯立即扣 20 並鎖住該題，不影響答對者的名次', () => {
    const g = started(['a', 'b'])
    expect(g.answer('a', 2, 1050)).toBe('wrong')
    expect(g.scores().a).toBe(WRONG_PENALTY)
    expect(g.answer('a', 0, 1100)).toBe('ignored')
    expect(g.answer('b', 0, 1600)).toBe('ok')
    g.tick(1, 2000)
    expect(g.scores()).toEqual({ a: -20, b: 100 })
    expect(g.details()).toEqual({ a: '答對 0 題・-20 分', b: '答對 1 題・100 分' })
  })

  it('重複作答、非法選項、名單外玩家、公布後或上一題的晚到輸入都忽略', () => {
    const g = started(['a', 'b', 'c'])
    expect(g.answer('a', 0, 1100)).toBe('ok')
    expect(g.answer('a', 0, 1050)).toBe('ignored')
    expect(g.answer('a', 1, 1200)).toBe('ignored')
    expect(g.answer('ghost', 0, 1100)).toBe('ignored')
    expect(g.answer('b', 7, 1100)).toBe('ignored')
    expect(g.answer('b', -1, 1100)).toBe('ignored')
    expect(g.answer('b', 0, 900)).toBe('ignored') // 早於本題開始
    g.tick(ANSWER_SEC, 9000)
    expect(g.phase).toBe('reveal')
    expect(g.answer('c', 0, 9100)).toBe('ignored')
    expect(g.scores()).toEqual({ a: 100, b: 0, c: 0 })
  })

  it('負分可以累積', () => {
    const g = started(['a', 'b'], [item(0), item(0)])
    g.answer('a', 1, 1100)
    g.answer('b', 0, 1100)
    g.tick(1, 2000)
    g.tick(1 + REVEAL_SEC, 3000)
    g.answer('a', 3, 3100)
    g.answer('b', 1, 3100)
    g.tick(3, 4000)
    expect(g.scores()).toEqual({ a: -40, b: 80 })
  })
})

describe('010 極速搶答 流程', () => {
  it('全員作答立即公布；否則 7 秒到才公布；公布 1.5 秒後下一題', () => {
    const g = started(['a', 'b'])
    expect(g.tick(3, 4000)).toBe(null)
    g.answer('a', 0, 2000)
    expect(g.tick(3.1, 4100)).toBe(null)
    g.answer('b', 1, 4200)
    expect(g.tick(3.2, 4200)).toBe('reveal')
    expect(g.tick(3.2 + REVEAL_SEC - 0.01, 5000)).toBe(null)
    expect(g.tick(3.2 + REVEAL_SEC, 5700)).toBe('next')
    expect(g.index).toBe(1)
    expect(g.answers.size).toBe(0)
    expect(g.tick(4.7 + ANSWER_SEC - 0.01, 9000)).toBe(null)
    expect(g.tick(4.8 + ANSWER_SEC, 12000)).toBe('reveal')
  })

  it('題目出完就結束', () => {
    const g = started(['a', 'b'], [item(1)])
    g.answer('a', 1, 1100)
    g.answer('b', 1, 1200)
    expect(g.tick(1, 2000)).toBe('reveal')
    expect(g.isOver()).toBe(false)
    expect(g.tick(1 + REVEAL_SEC, 3000)).toBe('end')
    expect(g.isOver()).toBe(true)
    expect(g.scores()).toEqual({ a: 100, b: 70 })
    expect(g.details()).toEqual({ a: '答對 1 題・100 分', b: '答對 1 題・70 分' })
  })

  it('時間到就結束，作答中的題目照樣結算，之後不再收答案', () => {
    const g = started(['a', 'b'], [item(), item()], 5)
    g.answer('a', 0, 1100)
    expect(g.tick(5, 6000)).toBe('end')
    expect(g.isOver()).toBe(true)
    expect(g.scores()).toEqual({ a: 100, b: 0 })
    expect(g.answer('b', 0, 6100)).toBe('ignored')
    expect(g.tick(6, 7000)).toBe(null)
  })

  it('8 題在 70 秒內一定出得完（最長每題 7 + 1.5 秒）', () => {
    expect(ROUND_SIZE * (ANSWER_SEC + REVEAL_SEC)).toBeLessThanOrEqual(70)
  })
})
