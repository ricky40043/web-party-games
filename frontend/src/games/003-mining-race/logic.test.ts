import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { generateVein, MIN_GAP_MS, MiningLogic, VEIN_DEPTH } from './logic'

describe('003 挖礦大賽', () => {
  it('必須左右交替才算，同一顆連按不算', () => {
    const g = new MiningLogic(['a'], 20, [10, 0, 25, 0])
    expect(g.nextSide('a')).toBe(null)
    expect(g.hit('a', 'L', 0, 0)).toBe(10)
    expect(g.nextSide('a')).toBe('R')
    expect(g.hit('a', 'L', 100, 0)).toBe(null)
    expect(g.hit('a', 'R', 200, 0)).toBe(0)
    expect(g.hit('a', 'R', 300, 0)).toBe(null)
    expect(g.hit('a', 'L', 400, 0)).toBe(25)
    const m = g.miners.get('a')!
    expect(m.depth).toBe(3)
    expect(m.value).toBe(35)
  })

  it('也可以先按右邊開始', () => {
    const g = new MiningLogic(['a'], 20, [0, 0])
    expect(g.hit('a', 'R', 0, 0)).toBe(0)
    expect(g.nextSide('a')).toBe('L')
  })

  it('兩下間隔小於 45ms 不算，剛好 45ms 算', () => {
    const g = new MiningLogic(['a'], 20, [0, 0, 0])
    expect(g.hit('a', 'L', 1000, 0)).toBe(0)
    expect(g.hit('a', 'R', 1000 + MIN_GAP_MS - 1, 0)).toBe(null)
    expect(g.hit('a', 'R', 1000 + MIN_GAP_MS, 0)).toBe(0)
    expect(g.miners.get('a')!.depth).toBe(2)
  })

  it('不明按鈕、不在名單的人、時間到之後都不算', () => {
    const g = new MiningLogic(['a'], 20, [10, 10])
    expect(g.hit('a', 'X', 0, 0)).toBe(null)
    expect(g.hit('ghost', 'L', 0, 0)).toBe(null)
    expect(g.isOver(19.99)).toBe(false)
    expect(g.isOver(20)).toBe(true)
    expect(g.hit('a', 'L', 0, 20)).toBe(null)
    expect(g.miners.get('a')!.depth).toBe(0)
  })

  it('挖到礦脈底就不再加深', () => {
    const g = new MiningLogic(['a'], 20, [50])
    expect(g.hit('a', 'L', 0, 0)).toBe(50)
    expect(g.hit('a', 'R', 100, 0)).toBe(null)
    expect(g.miners.get('a')!.depth).toBe(1)
  })

  it('分數 = 礦石價值，同價值時較深者略高', () => {
    const vein = [10, 0, 0, 0]
    const g = new MiningLogic(['a', 'b', 'c'], 20, vein)
    g.hit('a', 'L', 0, 0) // 深度 1、10 元
    for (let i = 0; i < 3; i++) g.hit('b', i % 2 ? 'R' : 'L', i * 100, 0) // 深度 3、10 元
    const s = g.scores()
    expect(s.a).toBeCloseTo(10.001)
    expect(s.b).toBeCloseTo(10.003)
    expect(s.b).toBeGreaterThan(s.a)
    expect(s.c).toBe(0)
    expect(g.details().b).toBe('深度 3・礦石 10 元')
  })

  it('沒人挖時大家同分', () => {
    const g = new MiningLogic(['a', 'b'], 20, [10])
    expect(g.scores()).toEqual({ a: 0, b: 0 })
  })

  it('礦脈：同種子相同、只含合法價值、越深越值錢', () => {
    const a = generateVein(seededRandom('round-1'))
    const b = generateVein(seededRandom('round-1'))
    expect(a).toEqual(b)
    expect(a.length).toBe(VEIN_DEPTH)
    expect(a.every((v) => [0, 10, 25, 50, 100].includes(v))).toBe(true)
    // 淺層沒有金和鑽石
    expect(a.slice(0, 30).some((v) => v >= 50)).toBe(false)
    // 多個種子平均：深層（200～400）每格價值高於淺層（0～60）
    let shallow = 0
    let deep = 0
    for (let s = 0; s < 20; s++) {
      const v = generateVein(seededRandom(`seed-${s}`))
      shallow += v.slice(0, 60).reduce((x, y) => x + y, 0) / 60
      deep += v.slice(200, 400).reduce((x, y) => x + y, 0) / 200
    }
    expect(deep).toBeGreaterThan(shallow * 2)
  })
})
