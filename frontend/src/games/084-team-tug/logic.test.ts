import { describe, expect, it } from 'vitest'
import { handicap, makeTeams, type Team } from '@/sdk/teams'
import { seededRandom } from '@/sdk'
import { MAX_POWER, MIN_GAP_MS, PULL_K, TugLogic, WIN_BONUS, WIN_LINE } from './logic'

const T = (red: string[], blue: string[]): Team[] => [
  { id: 'red', name: '紅隊', color: '#f00', members: red },
  { id: 'blue', name: '藍隊', color: '#00f', members: blue },
]
const make = (red: string[], blue: string[], dur = 40) => {
  const t = T(red, blue)
  return new TugLogic(t, handicap(t), dur)
}

describe('084 團隊拔河', () => {
  it('繩子位置 = 兩隊（補正後）力量差', () => {
    const g = make(['a', 'b'], ['c', 'd'])
    g.shake('a', 0, 1, 0)
    g.shake('b', 0, 1, 0)
    g.shake('c', 0, 0.5, 0)
    expect(g.position).toBeCloseTo(PULL_K * 1.5)
    expect(g.team('a')).toBe('red')
  })

  it('人少的隊伍力量依 handicap 放大', () => {
    const g = make(['a', 'b'], ['c'])
    g.shake('a', 0, 1, 0)
    g.shake('b', 0, 1, 0)
    g.shake('c', 0, 1, 0)
    expect(g.position).toBeCloseTo(0) // 1 人 × 2 倍 = 2 人
    expect(g.scores().c).toBeCloseTo(g.scores().a + g.scores().b)
  })

  it('太快的重送、無效力量會被忽略，力量有上限', () => {
    const g = make(['a'], ['b'])
    expect(g.shake('a', 0, 1, 0)).toBe(true)
    expect(g.shake('a', MIN_GAP_MS - 1, 1, 0)).toBe(false)
    expect(g.shake('a', 1000, 0, 0)).toBe(false)
    expect(g.shake('a', 1000, NaN, 0)).toBe(false)
    expect(g.shake('a', 2000, 9, 0)).toBe(true)
    expect(g.power.get('a')).toBeCloseTo(1 + MAX_POWER)
    expect(g.shake('ghost', 3000, 1, 0)).toBe(false)
  })

  it('拉過標線立即獲勝並結束，之後不再計算', () => {
    const g = make(['a'], ['b'])
    let t = 0
    while (!g.isOver(1)) {
      g.shake('b', t, 1, 1)
      t += 100
    }
    expect(g.position).toBeLessThanOrEqual(-WIN_LINE)
    expect(g.winner()).toBe('blue')
    expect(g.endedAt).toBe(1)
    expect(g.shake('a', t + 1000, 1, 2)).toBe(false)
    const s = g.scores()
    expect(s.b).toBeCloseTo(g.power.get('b')! + WIN_BONUS)
    expect(s.a).toBe(0)
  })

  it('時間到比位置；完全相同則平手、沒有獎勵', () => {
    const g = make(['a'], ['b'])
    g.shake('a', 0, 1, 0)
    expect(g.isOver(39)).toBe(false)
    expect(g.isOver(40)).toBe(true)
    expect(g.winner()).toBe('red')
    const h = make(['a'], ['b'])
    h.shake('a', 0, 1, 0)
    h.shake('b', 0, 1, 0)
    expect(h.winner()).toBeNull()
    expect(h.scores()).toEqual({ a: 1, b: 1 })
  })

  it('勝隊總分一定比較高（3 對 4 也一樣）', () => {
    const g = make(['a', 'b', 'c'], ['d', 'e', 'f', 'g'])
    for (let i = 0; i < 20; i++) {
      ;['a', 'b', 'c'].forEach((id) => g.shake(id, i * 100, 0.9, 1))
      ;['d', 'e', 'f', 'g'].forEach((id) => g.shake(id, i * 100, 0.6, 1))
    }
    expect(g.winner()).toBe('red')
    const s = g.scores()
    const red = s.a + s.b + s.c
    const blue = s.d + s.e + s.f + s.g
    expect(red).toBeGreaterThan(blue)
  })

  it('最近 1 秒的拉力與斷線清除', () => {
    const g = make(['a'], ['b'])
    g.shake('a', 0, 1, 0)
    g.shake('a', 500, 1, 0)
    expect(g.rate('red', 600)).toBeCloseTo(2)
    expect(g.rate('red', 1400)).toBeCloseTo(1)
    g.dropRecent('a')
    expect(g.rate('red', 1400)).toBe(0)
  })

  it('2～8 人都能分隊', () => {
    for (let n = 2; n <= 8; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const t = makeTeams(ids, 2, seededRandom(n))
      const g = new TugLogic(t, handicap(t), 40)
      expect(Object.keys(g.scores())).toHaveLength(n)
    }
  })
})
