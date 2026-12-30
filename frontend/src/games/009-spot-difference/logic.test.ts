import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { CELLS, cellLabel, COLS, makePuzzle, REVEAL_TIME, ROUND_TIME, ROUNDS, sameCell, SpotLogic, WRONG_LOCK } from './logic'

const ids = ['a', 'b', 'c']
const game = (seed = 'r1', who = ids) => new SpotLogic(who, seededRandom(seed), 60)
const wrongCell = (g: SpotLogic) => (g.puzzle.answer + 1) % CELLS

describe('009 找不同：出題', () => {
  it('兩張圖恰好只差一格，且就是答案那格（多個種子）', () => {
    const kinds = new Set<string>()
    for (let s = 0; s < 300; s++) {
      const p = makePuzzle(seededRandom(`seed-${s}`))
      expect(p.left).toHaveLength(CELLS)
      expect(p.right).toHaveLength(CELLS)
      const diffs = p.left.map((c, i) => (sameCell(c, p.right[i]) ? -1 : i)).filter((i) => i >= 0)
      expect(diffs).toEqual([p.answer])
      expect(p.left.every((c) => c.shape !== 'none')).toBe(true)
      kinds.add(p.kind)
    }
    expect(kinds).toEqual(new Set(['color', 'shape', 'missing', 'rotate', 'count']))
  })

  it('同一個種子出一樣的題目；座標標籤與手機一致', () => {
    expect(game('x').puzzles).toEqual(game('x').puzzles)
    expect(cellLabel(0)).toBe('A1')
    expect(cellLabel(COLS - 1)).toBe('A6')
    expect(cellLabel(COLS + 3)).toBe('B4')
    expect(cellLabel(CELLS - 1)).toBe('D6')
    const g = game()
    expect(g.puzzles).toHaveLength(ROUNDS)
  })
})

describe('009 找不同：計分', () => {
  it('依輸入時間排第幾個答對，而不是收到順序', () => {
    const g = game()
    const ans = g.puzzle.answer
    expect(g.tap('b', ans, 2000, 1)).toEqual({ result: 'correct', rank: 1 })
    // a 的輸入比較早發生但比較晚收到 → a 第 1、b 第 2
    expect(g.tap('a', ans, 1500, 1.1)).toEqual({ result: 'correct', rank: 1 })
    expect(g.tap('c', ans, 2500, 1.2)).toEqual({ result: 'correct', rank: 3 })
    expect(g.scores()).toEqual({ a: 100, b: 80, c: 65 })
  })

  it('名次分數 100/80/65/50/40… 第 8 名後都 10 分', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(SpotLogic.pointsFor)).toEqual([100, 80, 65, 50, 40, 30, 20, 10, 10])
  })

  it('答對後這題鎖住，重複點不加分；不在名單、超出範圍的格子忽略', () => {
    const g = game()
    const ans = g.puzzle.answer
    g.tap('a', ans, 100, 1)
    expect(g.tap('a', ans, 200, 1.5).result).toBe('ignored')
    expect(g.tap('a', wrongCell(g), 300, 1.6).result).toBe('ignored')
    expect(g.tap('ghost', ans, 100, 1).result).toBe('ignored')
    expect(g.tap('b', 24, 100, 1).result).toBe('ignored')
    expect(g.tap('b', -1, 100, 1).result).toBe('ignored')
    expect(g.scores().a).toBe(100)
  })

  it('多題累加，details 顯示找到幾處；都沒找到同為 0 分', () => {
    const g = game()
    let t = 0
    for (let r = 0; r < ROUNDS; r++) {
      g.tap('a', g.puzzle.answer, t * 1000 + 100, t + 0.1)
      if (r % 2 === 0) g.tap('b', g.puzzle.answer, t * 1000 + 200, t + 0.2)
      t += ROUND_TIME
      expect(g.advance(t)).toBe('reveal')
      t += REVEAL_TIME
      expect(g.advance(t)).toBe(r === ROUNDS - 1 ? 'over' : 'next')
    }
    expect(g.scores()).toEqual({ a: 500, b: 240, c: 0 })
    expect(g.details()).toEqual({ a: '找到 5 處・500 分', b: '找到 3 處・240 分', c: '找到 0 處・0 分' })
  })
})

describe('009 找不同：點錯鎖定', () => {
  it(`點錯鎖 ${WRONG_LOCK} 秒，期間點對也不算；解鎖後可再答`, () => {
    const g = game()
    const ans = g.puzzle.answer
    expect(g.tap('a', wrongCell(g), 1000, 1)).toEqual({ result: 'wrong', lockedUntil: 1 + WRONG_LOCK })
    expect(g.isLocked('a', 2.9)).toBe(true)
    expect(g.tap('a', ans, 1500, 2.9).result).toBe('ignored')
    expect(g.isLocked('a', 3)).toBe(false)
    expect(g.tap('a', ans, 3100, 3.1)).toEqual({ result: 'correct', rank: 1 })
    // 鎖定只影響自己
    expect(g.tap('b', ans, 3200, 3.2)).toEqual({ result: 'correct', rank: 2 })
  })

  it('換題時解除鎖定', () => {
    const g = game()
    g.tap('a', wrongCell(g), 1000, 9.5)
    g.advance(ROUND_TIME)
    g.advance(ROUND_TIME + REVEAL_TIME)
    expect(g.round).toBe(1)
    expect(g.isLocked('a', ROUND_TIME + REVEAL_TIME)).toBe(false)
  })
})

describe('009 找不同：流程', () => {
  it('全員答對立刻公布，公布期間不能作答，2 秒後下一題', () => {
    const g = game()
    const ans = g.puzzle.answer
    ids.forEach((id, i) => g.tap(id, ans, 100 + i, 1 + i * 0.25))
    expect(g.advance(1.5)).toBe('reveal')
    expect(g.tap('a', ans, 2000, 1.6).result).toBe('ignored')
    expect(g.advance(1.5 + REVEAL_TIME - 0.01)).toBeNull()
    expect(g.advance(1.5 + REVEAL_TIME)).toBe('next')
    expect(g.round).toBe(1)
    expect(g.phase).toBe('playing')
  })

  it('離線的人不擋全員答對', () => {
    const g = game()
    g.connected.delete('c')
    g.tap('a', g.puzzle.answer, 100, 1)
    expect(g.advance(1)).toBeNull()
    g.tap('b', g.puzzle.answer, 200, 1)
    expect(g.advance(1)).toBe('reveal')
  })

  it('每題 10 秒到就公布；總時間到就結束', () => {
    const g = game()
    expect(g.advance(ROUND_TIME - 0.01)).toBeNull()
    expect(g.advance(ROUND_TIME)).toBe('reveal')
    expect(g.isOver(30)).toBe(false)
    expect(g.advance(60)).toBe('over')
    expect(g.isOver(60)).toBe(true)
    expect(g.advance(61)).toBeNull()
    expect(g.tap('a', g.puzzle.answer, 99999, 61).result).toBe('ignored')
  })

  it('5 題 × (10+2) 秒剛好在 60 秒內結束', () => {
    const g = game()
    let t = 0
    let last: string | null = null
    while (t <= 60 && last !== 'over') {
      const e = g.advance(t)
      if (e) last = e
      t = Math.round((t + 0.1) * 10) / 10
    }
    expect(last).toBe('over')
    expect(g.round).toBe(ROUNDS - 1)
  })
})
