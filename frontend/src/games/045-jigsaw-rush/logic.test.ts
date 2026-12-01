import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { cellLabel, countCorrect, isSolved, JigsawLogic, MAX_CORRECT_AFTER_SHUFFLE, N, scramble } from './logic'

/** 用選擇排序的交換把某人的盤面拼好（回傳最後一次 tap 的結果） */
function solve(g: JigsawLogic, id: string, atMs: number, t: number) {
  const s = g.solvers.get(id)!
  let last: ReturnType<JigsawLogic['tap']> = { result: 'ignored' }
  for (let pos = 0; pos < N; pos++) {
    if (s.board[pos] === pos) continue
    const from = s.board.indexOf(pos)
    g.tap(id, pos, atMs, t)
    last = g.tap(id, from, atMs, t)
  }
  return last
}

describe('045 拼圖快手', () => {
  it('打亂後一定不是完成狀態，放對的塊數有上限，且同種子結果相同', () => {
    for (let seed = 0; seed < 300; seed++) {
      const b = scramble(seededRandom(seed))
      expect(isSolved(b)).toBe(false)
      expect(countCorrect(b)).toBeLessThanOrEqual(MAX_CORRECT_AFTER_SHUFFLE)
      expect([...b].sort((x, y) => x - y)).toEqual(Array.from({ length: N }, (_, i) => i))
    }
    expect(scramble(seededRandom('r1'))).toEqual(scramble(seededRandom('r1')))
  })

  it('每人一份同樣的盤面，互不影響', () => {
    const g = new JigsawLogic(['a', 'b'], seededRandom(1), 60)
    expect(g.solvers.get('a')!.board).toEqual(g.start)
    g.tap('a', 0, 0, 1)
    g.tap('a', 1, 0, 1)
    expect(g.solvers.get('a')!.board).not.toEqual(g.solvers.get('b')!.board)
    expect(g.solvers.get('b')!.board).toEqual(g.start)
  })

  it('點兩格交換、點同一格取消、無效格與陌生人忽略', () => {
    const g = new JigsawLogic(['a'], seededRandom(2), 60)
    const before = g.start.slice()
    expect(g.tap('a', 3, 0, 1)).toEqual({ result: 'select', cell: 3 })
    expect(g.tap('a', 3, 0, 1)).toEqual({ result: 'deselect', cell: 3 })
    expect(g.solvers.get('a')!.board).toEqual(before)
    expect(g.tap('a', 9, 0, 1).result).toBe('ignored')
    expect(g.tap('a', -1, 0, 1).result).toBe('ignored')
    expect(g.tap('a', NaN, 0, 1).result).toBe('ignored')
    expect(g.tap('ghost', 0, 0, 1).result).toBe('ignored')
    g.tap('a', 0, 0, 1)
    const r = g.tap('a', 8, 0, 1)
    expect(r.result === 'swap' || r.result === 'finish').toBe(true)
    const s = g.solvers.get('a')!
    expect(s.board[0]).toBe(before[8])
    expect(s.board[8]).toBe(before[0])
    expect(s.selected).toBeNull()
    expect(s.swaps).toBe(1)
  })

  it('拼完依完成先後排名，完成者分數高過沒完成的人', () => {
    const g = new JigsawLogic(['a', 'b', 'c'], seededRandom(3), 60)
    expect(solve(g, 'b', 5000, 5).result).toBe('finish')
    expect(solve(g, 'a', 8000, 8)).toEqual(expect.objectContaining({ result: 'finish', rank: 2 }))
    expect(g.rank('b')).toBe(1)
    expect(g.rank('c')).toBeNull()
    // 完成後不能再動
    expect(g.tap('a', 0, 9000, 9).result).toBe('ignored')
    const s = g.scores()
    expect(s.b).toBeGreaterThan(s.a)
    expect(s.a).toBeGreaterThan(s.c)
    expect(s.c).toBe(g.correct('c'))
    expect(s.c).toBeLessThan(N)
    expect(g.details().b).toContain('第 1 個拼完')
    expect(g.details().c).toContain('放對')
  })

  it('排名看伺服器時鐘，不看處理順序', () => {
    const g = new JigsawLogic(['a', 'b'], seededRandom(4), 60)
    solve(g, 'a', 7000, 7)
    solve(g, 'b', 6500, 7)
    expect(g.rank('b')).toBe(1)
    expect(g.rank('a')).toBe(2)
  })

  it('時間到比放對的塊數，同樣塊數同分', () => {
    const g = new JigsawLogic(['a', 'b'], seededRandom(5), 60)
    expect(g.isOver(59.9)).toBe(false)
    expect(g.isOver(60)).toBe(true)
    expect(g.tap('a', 0, 60000, 60).result).toBe('ignored')
    const s = g.scores()
    expect(s.a).toBe(s.b)
    expect(s.a).toBe(countCorrect(g.start))
  })

  it('全員完成就提早結束；離線的人不擋', () => {
    const g = new JigsawLogic(['a', 'b', 'c'], seededRandom(6), 60)
    solve(g, 'a', 1000, 1)
    solve(g, 'b', 2000, 2)
    expect(g.isOver(2)).toBe(false)
    g.connected.delete('c')
    expect(g.isOver(2)).toBe(true)
  })

  it('座標標籤與手機一致', () => {
    expect(cellLabel(0)).toBe('A1')
    expect(cellLabel(5)).toBe('B3')
    expect(cellLabel(8)).toBe('C3')
  })
})
