import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { boardSize, cellLabel, ColorDominationLogic, makeStars, MIN_GAP_MS, STAR_LIFE, type Star } from './logic'

const star = (cell: number, start: number): Star => ({ id: 0, cell, start, end: start + STAR_LIFE, takenBy: null })

describe('055 色塊佔地', () => {
  it('棋盤大小：6 人以下 6×8，7～8 人 8×10', () => {
    expect(boardSize(2)).toEqual({ cols: 6, rows: 8 })
    expect(boardSize(6)).toEqual({ cols: 6, rows: 8 })
    expect(boardSize(8)).toEqual({ cols: 8, rows: 10 })
  })

  it('點空格塗色；同一人 250ms 內第二下不算', () => {
    const g = new ColorDominationLogic(['a', 'b'], 6, 8, 40)
    expect(g.tap('a', 0, 1000, 1, 1).kind).toBe('paint')
    expect(g.tap('a', 1, 1000 + MIN_GAP_MS - 1, 1, 1).kind).toBe('ignored')
    expect(g.tap('a', 1, 1000 + MIN_GAP_MS, 1, 1).kind).toBe('paint')
    // 別人不受 a 的間隔影響
    expect(g.tap('b', 2, 1001, 1, 1).kind).toBe('paint')
    expect(g.scores()).toEqual({ a: 2, b: 1 })
  })

  it('別人的格子要點兩下：第一下裂痕、第二下搶走；擁有者可以修補裂痕', () => {
    const g = new ColorDominationLogic(['a', 'b', 'c'], 6, 8, 40)
    g.tap('a', 5, 0, 0, 0)
    expect(g.tap('b', 5, 0, 0, 0).kind).toBe('crack')
    expect(g.cells[5]).toEqual({ owner: 'a', crack: true })
    expect(g.tap('a', 5, 300, 0, 0).kind).toBe('repair')
    expect(g.cells[5].crack).toBe(false)
    expect(g.tap('b', 5, 300, 0, 0).kind).toBe('crack')
    // 裂痕後任何非擁有者都能搶
    const r = g.tap('c', 5, 0, 0, 0)
    expect(r.kind).toBe('steal')
    expect(r.losers).toEqual(['a'])
    expect(g.cells[5]).toEqual({ owner: 'c', crack: false })
    expect(g.tap('c', 5, 300, 0, 0).kind).toBe('own')
  })

  it('⭐ 格：點到的人連同周圍一圈全部變自己的，只能被拿一次', () => {
    const g = new ColorDominationLogic(['a', 'b'], 6, 8, 40, [star(7, 5)]) // B2，周圍 9 格
    g.tap('b', 0, 0, 1, 1)
    g.tap('b', 14, 300, 1, 1)
    expect(g.tap('a', 7, 0, 4.9, 4.9).kind).toBe('paint') // 還沒出現
    const r = g.tap('a', 7, 1000, 5.5, 5.5)
    expect(r.kind).toBe('star')
    expect(r.losers).toEqual(['b'])
    expect(g.count('a')).toBe(9)
    expect(g.count('b')).toBe(0)
    expect(g.stars[0].takenBy).toBe('a')
    expect(g.tap('b', 7, 1000, 5.6, 5.6).kind).toBe('crack')
  })

  it('⭐ 在角落只影響棋盤內的 4 格；過期的星不算', () => {
    const g = new ColorDominationLogic(['a'], 6, 8, 40, [star(0, 2)])
    expect(g.tap('a', 0, 0, 2 + STAR_LIFE, 7).kind).toBe('paint')
    const h = new ColorDominationLogic(['a'], 6, 8, 40, [star(0, 2)])
    expect(h.tap('a', 0, 0, 3, 3).kind).toBe('star')
    expect(h.count('a')).toBe(4)
  })

  it('格子編號與座標', () => {
    const g = new ColorDominationLogic(['a'], 6, 8, 40)
    expect(g.cellAt(1, 2)).toBe(8)
    expect(g.cellAt(8, 0)).toBe(-1)
    expect(g.cellAt(0, 6)).toBe(-1)
    expect(cellLabel(8, 6)).toBe('B3')
    expect(g.tap('a', 48, 0, 0, 0).kind).toBe('ignored')
    expect(g.tap('ghost', 0, 0, 0, 0).kind).toBe('ignored')
  })

  it('星星序列在時間內、格子在棋盤內，同種子相同', () => {
    const s1 = makeStars(seededRandom('r'), 40, 48)
    const s2 = makeStars(seededRandom('r'), 40, 48)
    expect(s1).toEqual(s2)
    expect(s1.length).toBeGreaterThanOrEqual(3)
    for (const s of s1) {
      expect(s.cell).toBeGreaterThanOrEqual(0)
      expect(s.cell).toBeLessThan(48)
      expect(s.end).toBeLessThanOrEqual(40)
    }
  })

  it('時間到結束、不再接受點擊；同分同數', () => {
    const g = new ColorDominationLogic(['a', 'b'], 6, 8, 40)
    g.tap('a', 0, 0, 1, 1)
    g.tap('b', 1, 0, 1, 1)
    expect(g.isOver(39.9)).toBe(false)
    expect(g.isOver(40)).toBe(true)
    expect(g.tap('a', 2, 9999, 40, 40).kind).toBe('ignored')
    expect(g.scores()).toEqual({ a: 1, b: 1 })
    expect(g.details().a).toBe('1 格')
  })
})
