import { describe, expect, it } from 'vitest'
import { TowerSmashLogic, SEGMENTS, HITS_PER_SEGMENT, TOTAL_HITS, MIN_GAP_MS } from './logic'

describe('113 積木塔粉碎賽', () => {
  it.each([2, 3, 4, 5, 6, 7, 8])('%i 人皆有獨立目標及結算', n => {
    const ids = Array.from({ length: n }, (_, i) => 'p' + i)
    const l = new TowerSmashLogic(ids, 25)
    for (const id of ids) expect(l.remaining(id)).toBe(SEGMENTS)
    for (let i = 0; i < TOTAL_HITS; i++) {
      const res = l.hit(ids[0], i * 100, i * 0.1)
      expect(res?.broken).toBe((i + 1) % HITS_PER_SEGMENT === 0 ? Math.floor(i / HITS_PER_SEGMENT) : null)
    }
    expect(l.winnerId).toBe(ids[0])
    expect(l.remaining(ids[0])).toBe(0)
    expect(l.isOver(4)).toBe(true)
    expect(l.hit(ids[1], 5000, 5)).toBeNull()
    expect(Object.keys(l.scores())).toEqual(ids)
    expect(l.scores()[ids[0]]).toBe(TOTAL_HITS)
    expect(l.scores()[ids[1]]).toBe(0)
  })
  it('每五擊才移除一節，兩人獨立計算', () => {
    const l = new TowerSmashLogic(['a', 'b'], 25)
    for (let i = 0; i < 4; i++) expect(l.hit('a', i * 100, i * 0.1)?.broken).toBeNull()
    expect(l.remaining('a')).toBe(8)
    expect(l.hit('a', 400, 0.4)?.broken).toBe(0)
    expect(l.remaining('a')).toBe(7)
    expect(l.remaining('b')).toBe(8)
  })
  it('拒絕非參賽者、重複或倒序時間、非法資料及逾時輸入', () => {
    const l = new TowerSmashLogic(['a', 'b'], 25)
    expect(l.hit('x', 100, 0)).toBeNull()
    expect(l.hit('a', NaN, 0)).toBeNull()
    expect(l.hit('a', 100, -1)).toBeNull()
    expect(l.hit('a', 100, 0)).not.toBeNull()
    expect(l.hit('a', 100, 0)).toBeNull()
    expect(l.hit('a', 90, 0)).toBeNull()
    expect(l.hit('a', 100 + MIN_GAP_MS, 1)).not.toBeNull()
    expect(l.hit('a', 30000, 25)).toBeNull()
    expect(l.isOver(25)).toBe(true)
    expect(l.scores()).toEqual({ a: 2, b: 0 })
  })
  it('未清空時依有效擊數排名，同分保留平手', () => {
    const l = new TowerSmashLogic(['a', 'b', 'c'], 25)
    l.hit('a', 100, 1)
    l.hit('b', 100, 1)
    expect(l.scores()).toEqual({ a: 1, b: 1, c: 0 })
    expect(l.winnerId).toBeNull()
  })
})
