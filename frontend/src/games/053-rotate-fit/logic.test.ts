import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { cellLabel, makeRotations, MIN_ROTATED, QUESTIONS, REVEAL_TIME, RotateLogic, ROUND_TIME, tapsNeeded, TILES } from './logic'

/** 把某人這一題轉正（每下都用同一個時間） */
function solve(g: RotateLogic, id: string, atMs: number, t: number) {
  const b = g.boards.get(id)!
  let last: ReturnType<RotateLogic['tap']> = { result: 'ignored' }
  for (let cell = 0; cell < TILES; cell++) {
    while (b[cell] !== 0) last = g.tap(id, cell, atMs, t)
  }
  return last
}

function make(ids: string[], seed = 1, duration = 60) {
  const g = new RotateLogic(ids, seededRandom(seed), duration)
  g.begin(0, 0)
  return g
}

describe('053 旋轉對位', () => {
  it('每題至少兩塊是歪的，同種子同題目', () => {
    for (let s = 0; s < 300; s++) {
      const r = makeRotations(seededRandom(s))
      expect(r).toHaveLength(TILES)
      expect(r.filter((x) => x !== 0).length).toBeGreaterThanOrEqual(MIN_ROTATED)
      expect(tapsNeeded(r)).toBeGreaterThan(0)
    }
    expect(make(['a'], 7).puzzles).toEqual(make(['a'], 7).puzzles)
  })

  it('點一下順時針轉 90°，四下回到原位；無效格、陌生人忽略', () => {
    const g = make(['a'])
    const start = g.boards.get('a')![0]
    expect(g.tap('a', 0, 10, 0.1).result).not.toBe('ignored')
    expect(g.boards.get('a')![0]).toBe((start + 1) % 4)
    expect(g.tap('a', 4, 10, 0.1).result).toBe('ignored')
    expect(g.tap('a', -1, 10, 0.1).result).toBe('ignored')
    expect(g.tap('ghost', 0, 10, 0.1).result).toBe('ignored')
  })

  it('四塊轉正就完成，依伺服器時鐘排名，計 100/80/65', () => {
    const g = make(['a', 'b', 'c', 'd'])
    expect(solve(g, 'b', 3000, 3)).toEqual(expect.objectContaining({ result: 'finish', rank: 1 }))
    solve(g, 'c', 2500, 3.1) // 較晚處理但較早發生
    solve(g, 'a', 4000, 4)
    expect(g.rank('c')).toBe(1)
    expect(g.rank('b')).toBe(2)
    expect(g.rank('a')).toBe(3)
    expect(g.scores()).toEqual({ a: 65, b: 80, c: 100, d: 0 })
    // 完成後不能再轉
    expect(g.tap('a', 0, 5000, 5).result).toBe('ignored')
  })

  it('全員完成就提早公布，公布後換下一題並重置盤面；上一題的殘留輸入不算', () => {
    const g = make(['a', 'b'])
    solve(g, 'a', 1000, 1)
    expect(g.advance(1, 1000)).toBeNull()
    solve(g, 'b', 1200, 1.2)
    expect(g.advance(1.2, 1200)).toBe('reveal')
    expect(g.tap('a', 0, 1300, 1.3).result).toBe('ignored')
    expect(g.advance(1.2 + REVEAL_TIME, 3000)).toBe('next')
    expect(g.q).toBe(1)
    expect(g.boards.get('a')).toEqual(g.puzzles[1])
    expect(g.tap('a', 0, 2999, 2.8).result).toBe('ignored')
    expect(g.tap('a', 0, 3001, 2.8).result).not.toBe('ignored')
  })

  it('每題 10 秒到就公布，沒完成的人 0 分；離線的人不擋提前公布', () => {
    const g = make(['a', 'b'])
    expect(g.advance(ROUND_TIME - 0.01, 0)).toBeNull()
    expect(g.advance(ROUND_TIME, 0)).toBe('reveal')
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    const h = make(['a', 'b'])
    h.connected.delete('b')
    solve(h, 'a', 100, 0.1)
    expect(h.advance(0.1, 100)).toBe('reveal')
  })

  it('五題做完就結束，總分累加；時間到也結束', () => {
    const g = make(['a', 'b'], 3, 999)
    let t = 0
    for (let q = 0; q < QUESTIONS; q++) {
      solve(g, 'a', t * 1000 + 1, t)
      if (q % 2 === 0) solve(g, 'b', t * 1000 + 2, t)
      expect(g.advance(t + ROUND_TIME, 0)).toBe('reveal')
      t += ROUND_TIME + REVEAL_TIME
      expect(g.advance(t, t * 1000)).toBe(q === QUESTIONS - 1 ? 'over' : 'next')
    }
    expect(g.isOver(t)).toBe(true)
    expect(g.scores()).toEqual({ a: 500, b: 240 })
    expect(g.details().a).toBe(`完成 ${QUESTIONS} / ${QUESTIONS} 題・500 分`)
    const h = make(['a'], 4, 45)
    expect(h.isOver(44.9)).toBe(false)
    expect(h.advance(45, 0)).toBe('over')
    expect(h.isOver(45)).toBe(true)
  })

  it('同分同分數；座標標籤與手機一致', () => {
    const g = make(['a', 'b'])
    expect(g.scores().a).toBe(g.scores().b)
    expect(cellLabel(0)).toBe('A1')
    expect(cellLabel(3)).toBe('B2')
  })
})
