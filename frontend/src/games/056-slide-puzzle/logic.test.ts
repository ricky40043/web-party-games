import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { cellLabel, countCorrect, isAdjacent, isSolvable, isSolved, N, neighbors, scramble, SlideLogic, SOLVED } from './logic'

/** BFS 找出最短解：回傳要依序點的格子 */
function solution(board: number[]): number[] {
  const key = (b: number[]) => b.join('')
  const goal = key(SOLVED)
  const prev = new Map<string, { from: string; tap: number } | null>([[key(board), null]])
  const queue = [board]
  for (let head = 0; head < queue.length; head++) {
    const b = queue[head]
    const k = key(b)
    if (k === goal) {
      const taps: number[] = []
      let cur = k
      while (prev.get(cur)) {
        const p = prev.get(cur)!
        taps.unshift(p.tap)
        cur = p.from
      }
      return taps
    }
    const empty = b.indexOf(0)
    for (const n of neighbors(empty)) {
      const nb = b.slice()
      nb[empty] = nb[n]
      nb[n] = 0
      const nk = key(nb)
      if (!prev.has(nk)) {
        prev.set(nk, { from: k, tap: n })
        queue.push(nb)
      }
    }
  }
  throw new Error('無解')
}

function solve(g: SlideLogic, id: string, atMs: number, t: number) {
  let last: ReturnType<SlideLogic['tap']> = { result: 'ignored' }
  for (const cell of solution(g.solvers.get(id)!.board)) last = g.tap(id, cell, atMs, t)
  return last
}

describe('056 滑塊快拼', () => {
  it('打亂一定可解、不是完成狀態，同種子相同', () => {
    for (let s = 0; s < 300; s++) {
      const b = scramble(seededRandom(s))
      expect(isSolved(b)).toBe(false)
      expect(isSolvable(b)).toBe(true)
      expect([...b].sort((x, y) => x - y)).toEqual(Array.from({ length: N }, (_, i) => i))
    }
    expect(scramble(seededRandom('x'))).toEqual(scramble(seededRandom('x')))
    expect(isSolvable([2, 1, 3, 4, 5, 6, 7, 8, 0])).toBe(false)
  })

  it('相鄰判斷', () => {
    expect(isAdjacent(0, 1)).toBe(true)
    expect(isAdjacent(0, 3)).toBe(true)
    expect(isAdjacent(2, 3)).toBe(false) // 換行不算相鄰
    expect(isAdjacent(0, 4)).toBe(false)
    expect(neighbors(4).sort()).toEqual([1, 3, 5, 7])
  })

  it('點相鄰格滑進空格並計步；不相鄰或點空格無效；陌生人忽略', () => {
    const g = new SlideLogic(['a', 'b'], seededRandom(1), 60)
    const s = g.solvers.get('a')!
    const empty = s.board.indexOf(0)
    const far = [...Array(N).keys()].find((c) => c !== empty && !isAdjacent(c, empty))!
    expect(g.tap('a', far, 0, 1)).toEqual({ result: 'invalid', cell: far })
    expect(g.tap('a', empty, 0, 1)).toEqual({ result: 'invalid', cell: empty })
    expect(g.tap('a', 9, 0, 1).result).toBe('ignored')
    expect(g.tap('ghost', 0, 0, 1).result).toBe('ignored')
    expect(s.moves).toBe(0)
    const near = neighbors(empty)[0]
    const tile = s.board[near]
    const r = g.tap('a', near, 0, 1)
    expect(r.result === 'move' || r.result === 'finish').toBe(true)
    expect(s.board[empty]).toBe(tile)
    expect(s.board[near]).toBe(0)
    expect(s.moves).toBe(1)
    // 別人的盤面不受影響
    expect(g.solvers.get('b')!.board).toEqual(g.start)
  })

  it('完成依伺服器時鐘排名，完成者高過沒完成的人', () => {
    const g = new SlideLogic(['a', 'b', 'c'], seededRandom(2), 60)
    expect(solve(g, 'a', 9000, 9).result).toBe('finish')
    expect(solve(g, 'b', 8000, 9.5)).toEqual(expect.objectContaining({ result: 'finish', rank: 1 }))
    expect(g.rank('a')).toBe(2)
    expect(g.tap('a', 0, 9999, 10).result).toBe('ignored')
    const s = g.scores()
    expect(s.b).toBeGreaterThan(s.a)
    expect(s.a).toBeGreaterThan(s.c)
    expect(g.details().b).toContain('第 1 個完成')
  })

  it('時間到比放對塊數 − 步數/1000：塊數相同時步數少的贏', () => {
    const g = new SlideLogic(['a', 'b'], seededRandom(3), 60)
    const sa = g.solvers.get('a')!
    // a 來回滑同一塊兩次：盤面不變，但多了 2 步
    const empty = sa.board.indexOf(0)
    const near = neighbors(empty)[0]
    g.tap('a', near, 0, 1)
    g.tap('a', empty, 0, 1)
    expect(sa.board).toEqual(g.start)
    expect(g.isOver(60)).toBe(true)
    expect(g.tap('b', near, 60000, 60).result).toBe('ignored')
    const s = g.scores()
    const c = countCorrect(g.start)
    expect(s.b).toBe(c)
    expect(s.a).toBeCloseTo(c - 0.002, 6)
    expect(s.b).toBeGreaterThan(s.a)
    expect(g.details().a).toContain('2 步')
  })

  it('全員完成提早結束；離線的人不擋', () => {
    const g = new SlideLogic(['a', 'b'], seededRandom(4), 60)
    solve(g, 'a', 1000, 1)
    expect(g.isOver(1)).toBe(false)
    g.connected.delete('b')
    expect(g.isOver(1)).toBe(true)
  })

  it('同分同分數；座標標籤與手機一致', () => {
    const g = new SlideLogic(['a', 'b'], seededRandom(5), 60)
    expect(g.scores().a).toBe(g.scores().b)
    expect(cellLabel(4)).toBe('B2')
  })
})
