import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  ANSWER_SEC,
  countOf,
  generateQuestion,
  generateQuiz,
  generateScene,
  GRID_COLS,
  GRID_ROWS,
  ITEMS,
  kindsIn,
  MAX_ITEMS,
  MIN_ITEMS,
  ObservationLogic,
  pointsFor,
  QUESTION_COUNT,
  REVEAL_SEC,
  TOTAL_SEC,
  VIEW_SEC,
  type QuestionKind,
} from './logic'

const SEEDS = Array.from({ length: 200 }, (_, i) => `seed-${i}`)
const KINDS: QuestionKind[] = ['count', 'most', 'absent', 'present', 'total']

/** 開一局並推進到第一題的作答期；作答開放時的伺服器時鐘設為 10_000 ms */
function toAnswer(ids: string[], seed = 'x') {
  const g = new ObservationLogic(ids, seededRandom(seed), TOTAL_SEC)
  expect(g.tick(0, 0)).toBe('view')
  expect(g.tick(VIEW_SEC, 10_000)).toBe('answer')
  return g
}

describe('008 觀察力測驗：場景與題目', () => {
  it('場景物件數 12～25、4～6 種、格子不重複、最多的那種唯一', () => {
    for (const s of SEEDS) {
      const sc = generateScene(seededRandom(s))
      expect(sc.items.length).toBeGreaterThanOrEqual(MIN_ITEMS)
      expect(sc.items.length).toBeLessThanOrEqual(MAX_ITEMS)
      const kinds = kindsIn(sc)
      expect(kinds.length).toBeGreaterThanOrEqual(4)
      expect(kinds.length).toBeLessThanOrEqual(6)
      const cells = sc.items.map((it) => it.cell)
      expect(new Set(cells).size).toBe(cells.length)
      cells.forEach((c) => expect(c).toBeLessThan(GRID_COLS * GRID_ROWS))
      expect(sc.cellColors).toHaveLength(GRID_COLS * GRID_ROWS)
      const counts = kinds.map((k) => countOf(sc, k))
      const max = Math.max(...counts)
      expect(counts.filter((c) => c === max)).toHaveLength(1)
    }
  })

  it('每種題型的正解都對得上場景（數量、最多、沒出現、有沒有、總數）', () => {
    for (const s of SEEDS) {
      const r = seededRandom(s)
      const sc = generateScene(r)
      for (const kind of KINDS) {
        const q = generateQuestion(kind, sc, r)
        const right = q.options[q.answer]
        expect(new Set(q.options).size).toBe(q.options.length) // 選項不重複
        expect(q.answer).toBeGreaterThanOrEqual(0)
        if (kind === 'count') {
          expect(q.options).toHaveLength(4)
          expect(Number(right)).toBe(countOf(sc, q.target!))
          expect(countOf(sc, q.target!)).toBeGreaterThan(0)
          expect(q.prompt).toContain(q.target!)
          q.options.forEach((o) => expect(Number(o)).toBeGreaterThanOrEqual(0))
        } else if (kind === 'total') {
          expect(q.options).toHaveLength(4)
          expect(Number(right)).toBe(sc.items.length)
        } else if (kind === 'most') {
          expect(q.options).toHaveLength(4)
          const others = q.options.filter((o) => o !== right)
          others.forEach((o) => expect(countOf(sc, right)).toBeGreaterThan(countOf(sc, o)))
          // 而且是全場最多，不只是選項裡最多
          ITEMS.filter((e) => e !== right).forEach((e) => expect(countOf(sc, right)).toBeGreaterThan(countOf(sc, e)))
        } else if (kind === 'absent') {
          expect(q.options).toHaveLength(4)
          expect(countOf(sc, right)).toBe(0)
          q.options.filter((o) => o !== right).forEach((o) => expect(countOf(sc, o)).toBeGreaterThan(0))
        } else {
          expect(q.options).toEqual(['有', '沒有'])
          expect(q.prompt).toContain(q.target!)
          expect(right).toBe(countOf(sc, q.target!) > 0 ? '有' : '沒有')
        }
      }
    }
  })

  it('一局 5 題，同一個種子產生同一份題目（主畫面重整也一樣）', () => {
    const a = generateQuiz(seededRandom('round-1'))
    const b = generateQuiz(seededRandom('round-1'))
    expect(a).toHaveLength(QUESTION_COUNT)
    expect(a).toEqual(b)
    expect(new Set(a.map((q) => q.kind)).size).toBeGreaterThanOrEqual(3)
  })
})

describe('008 觀察力測驗：計分與流程', () => {
  it('得分 = 100 − 秒數×10，最低 30；答錯 0', () => {
    expect(pointsFor(true, 0)).toBe(100)
    expect(pointsFor(true, 2.5)).toBe(75)
    expect(pointsFor(true, 7)).toBe(30)
    expect(pointsFor(true, 8)).toBe(30)
    expect(pointsFor(true, -1)).toBe(100)
    expect(pointsFor(false, 0.1)).toBe(0)
  })

  it('用輸入時間（伺服器時鐘）算作答秒數；答錯 0 分', () => {
    const g = toAnswer(['a', 'b', 'c'])
    const q = g.question!
    const wrong = (q.answer + 1) % q.options.length
    expect(g.answer('a', q.answer, 11_500)).toBe(85)
    expect(g.answer('b', wrong, 10_200)).toBe(0)
    expect(g.answer('c', q.answer, 19_000)).toBe(30)
    expect(g.scores()).toEqual({ a: 85, b: 0, c: 30 })
    expect(g.details()).toEqual({ a: '答對 1 題・85 分', b: '答對 0 題・0 分', c: '答對 1 題・30 分' })
  })

  it('每人每題只能答一次；觀看期、公布期、名單外、不存在的選項都不算', () => {
    const g = new ObservationLogic(['a', 'b'], seededRandom('y'), TOTAL_SEC)
    g.tick(0, 0)
    const q = g.question!
    expect(g.answer('a', q.answer, 0)).toBeNull() // 觀看期
    g.tick(VIEW_SEC, 10_000)
    expect(g.answer('ghost', q.answer, 10_000)).toBeNull()
    expect(g.answer('a', 9, 10_000)).toBeNull()
    expect(g.answer('a', NaN, 10_000)).toBeNull()
    const wrong = (q.answer + 1) % q.options.length
    expect(g.answer('a', wrong, 10_100)).toBe(0)
    expect(g.answer('a', q.answer, 10_200)).toBeNull() // 重複作答被忽略
    expect(g.players.get('a')!.total).toBe(0)
    g.tick(VIEW_SEC + ANSWER_SEC, 18_000)
    expect(g.phase).toBe('reveal')
    expect(g.answer('b', q.answer, 18_100)).toBeNull() // 公布期
  })

  it('全員答完提早公布；斷線的人不用等', () => {
    const g = toAnswer(['a', 'b', 'c'])
    const q = g.question!
    g.answer('a', q.answer, 10_500)
    g.answer('b', q.answer, 10_600)
    expect(g.tick(VIEW_SEC + 1, 11_000)).toBeNull()
    g.setActive('c', false)
    expect(g.tick(VIEW_SEC + 1.1, 11_100)).toBe('reveal')
  })

  it('沒人作答就等到時限才公布，公布後進下一題並清掉作答紀錄', () => {
    const g = toAnswer(['a', 'b'])
    expect(g.tick(VIEW_SEC + ANSWER_SEC - 0.01, 0)).toBeNull()
    expect(g.tick(VIEW_SEC + ANSWER_SEC, 0)).toBe('reveal')
    const t = VIEW_SEC + ANSWER_SEC + REVEAL_SEC
    expect(g.tick(t, 0)).toBe('view')
    expect(g.index).toBe(1)
    expect([...g.players.values()].every((p) => p.answered === null)).toBe(true)
  })

  it('5 題走完就結束，總分累計、同分同分數', () => {
    const g = new ObservationLogic(['a', 'b', 'c'], seededRandom('z'), TOTAL_SEC)
    let now = 0
    let ms = 0
    for (let i = 0; i < QUESTION_COUNT; i++) {
      expect(g.tick(now, ms)).toBe('view')
      now += VIEW_SEC
      ms += VIEW_SEC * 1000
      expect(g.tick(now, ms)).toBe('answer')
      const q = g.question!
      g.answer('a', q.answer, ms + 1000) // 每題 90
      g.answer('b', q.answer, ms + 1000)
      g.answer('c', (q.answer + 1) % q.options.length, ms)
      expect(g.tick(now, ms)).toBe('reveal')
      now += REVEAL_SEC
      ms += REVEAL_SEC * 1000
    }
    expect(g.tick(now, ms)).toBe('done')
    expect(g.isOver()).toBe(true)
    expect(g.scores()).toEqual({ a: 450, b: 450, c: 0 })
    expect(g.details().a).toBe('答對 5 題・450 分')
    expect(g.tick(now + 1, ms)).toBeNull()
    expect(now).toBeLessThanOrEqual(TOTAL_SEC)
  })

  it('時間到就結束，已得的分數保留', () => {
    const g = toAnswer(['a', 'b'])
    g.answer('a', g.question!.answer, 10_000)
    expect(g.isOver()).toBe(false)
    expect(g.tick(TOTAL_SEC, 0)).toBe('done')
    expect(g.isOver()).toBe(true)
    expect(g.scores()).toEqual({ a: 100, b: 0 })
  })
})
