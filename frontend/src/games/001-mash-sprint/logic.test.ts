import { describe, expect, it } from 'vitest'
import { FINISH, MashSprintLogic, MIN_GAP_MS } from './logic'

describe('001 極速連打', () => {
  it('每按一下前進一步，太快的連點不算', () => {
    const g = new MashSprintLogic(['a'], 20)
    expect(g.press('a', 0, 0)).toBe(true)
    expect(g.press('a', MIN_GAP_MS - 1, 0)).toBe(false)
    expect(g.press('a', MIN_GAP_MS, 0)).toBe(true)
    expect(g.runners.get('a')!.steps).toBe(2)
    expect(g.press('ghost', 1000, 0)).toBe(false)
  })

  it('先到終點的分數較高，且高過沒到的人', () => {
    const g = new MashSprintLogic(['a', 'b', 'c'], 20)
    for (let i = 0; i < FINISH; i++) g.press('a', i * 100, i * 0.1)
    for (let i = 0; i < FINISH; i++) g.press('b', i * 120, i * 0.12)
    for (let i = 0; i < 50; i++) g.press('c', i * 100, i * 0.1)
    const s = g.scores()
    expect(s.a).toBeGreaterThan(s.b)
    expect(s.b).toBeGreaterThan(s.c)
    expect(s.c).toBe(50)
    expect(g.details().a).toContain('秒抵達')
    expect(g.firstFinisherId).toBe('a')
  })

  it('全員抵達或時間到就結束，結束後不再計步', () => {
    const g = new MashSprintLogic(['a', 'b'], 20)
    expect(g.isOver(5)).toBe(false)
    expect(g.isOver(20)).toBe(true)
    expect(g.press('a', 99999, 20)).toBe(false)
    const h = new MashSprintLogic(['a'], 20)
    for (let i = 0; i < FINISH; i++) h.press('a', i * 100, 1)
    expect(h.isOver(1)).toBe(true)
  })

  it('同分（都沒按）同分數，排名同分同名次', () => {
    const g = new MashSprintLogic(['a', 'b'], 20)
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    const r = g.rankings()
    expect(r[0].rank).toBe(1)
    expect(r[1].rank).toBe(1)
  })

  it('連打速率（tapRate）正確追蹤近 1 秒內點擊頻率', () => {
    const g = new MashSprintLogic(['a'], 20)
    for (let i = 0; i < 6; i++) g.press('a', 1000 + i * 100, 1 + i * 0.1)
    expect(g.tapRate('a', 1600)).toBe(6)
    expect(g.tapRate('a', 2600)).toBe(0)
  })

  it('支援 1 人試玩及 2、4、6、8 人正式模式排名', () => {
    for (const n of [1, 2, 4, 6, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const g = new MashSprintLogic(ids, 20)
      ids.forEach((id, i) => {
        for (let k = 0; k < 20 - i; k++) g.press(id, k * 100, k * 0.1)
      })
      const ranks = g.rankings()
      expect(ranks).toHaveLength(n)
      expect(ranks[0].id).toBe('p0')
      expect(ranks[0].rank).toBe(1)
    }
  })
})
