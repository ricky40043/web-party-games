import { describe, expect, it } from 'vitest'
import { FINISH, GRACE, makeSchedule, RedLightLogic, YELLOW, type Segment } from './logic'

// 固定燈號：綠 0～2、黃 2～2.6、紅 2.6～4.6、綠 4.6～100
const fixed: Segment[] = [
  { light: 'green', start: 0, end: 2 },
  { light: 'yellow', start: 2, end: 2.6 },
  { light: 'red', start: 2.6, end: 4.6 },
  { light: 'green', start: 4.6, end: 100 },
]

describe('017 紅綠燈', () => {
  it('燈號序列：綠→黃→紅循環，長度都在範圍內並涵蓋整場', () => {
    let s = 7
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const sch = makeSchedule(rnd, 30)
    expect(sch[0].light).toBe('green')
    expect(sch[0].start).toBe(0)
    expect(sch[sch.length - 1].end).toBeGreaterThanOrEqual(30)
    const order = ['green', 'yellow', 'red']
    sch.forEach((seg, i) => {
      expect(seg.light).toBe(order[i % 3])
      const len = seg.end - seg.start
      const [lo, hi] = seg.light === 'green' ? [1.5, 4] : seg.light === 'red' ? [1, 3] : [YELLOW - 1e-9, YELLOW + 1e-9]
      expect(len).toBeGreaterThanOrEqual(lo)
      expect(len).toBeLessThanOrEqual(hi)
      if (i > 0) expect(seg.start).toBeCloseTo(sch[i - 1].end)
    })
  })

  it('綠燈、黃燈按一下前進一步；太快連點不算', () => {
    const g = new RedLightLogic(['a'], 30, fixed)
    expect(g.press('a', 0.1, 0.1)).toBe('step')
    expect(g.press('a', 0.12, 0.12)).toBe('ignored')
    expect(g.press('a', 2.3, 2.3)).toBe('step') // 黃燈
    expect(g.walkers.get('a')!.steps).toBe(2)
    expect(g.press('ghost', 1, 1)).toBe('ignored')
  })

  it('紅燈按就退回起點；紅燈剛亮 150ms 內按的不罰也不前進', () => {
    const g = new RedLightLogic(['a'], 30, fixed)
    for (let i = 0; i < 10; i++) g.press('a', 0.1 * i, 1)
    expect(g.walkers.get('a')!.steps).toBe(10)
    expect(g.press('a', 2.6 + GRACE - 0.01, 2.8)).toBe('grace')
    expect(g.walkers.get('a')!.steps).toBe(10)
    expect(g.press('a', 2.6 + GRACE + 0.05, 2.8)).toBe('penalty')
    expect(g.walkers.get('a')!.steps).toBe(0)
    expect(g.walkers.get('a')!.penalties).toBe(1)
    expect(g.walkers.get('a')!.best).toBe(10)
  })

  it('以按下的時間判斷燈號，不是收到的時間', () => {
    const g = new RedLightLogic(['a', 'b'], 30, fixed)
    // 綠燈最後一刻按下，主畫面收到時已經紅燈：仍算前進
    expect(g.press('a', 1.99, 2.7)).toBe('step')
    // 紅燈中按下，綠燈亮了才收到：仍要罰
    expect(g.press('b', 4.5, 4.7)).toBe('penalty')
  })

  it('先到終點分數較高，且高過沒到的人；時間到比步數', () => {
    const g = new RedLightLogic(['a', 'b', 'c'], 30, fixed)
    for (let i = 0; i < FINISH; i++) g.press('a', 5 + i * 0.1, 5 + i * 0.1)
    for (let i = 0; i < FINISH; i++) g.press('b', 5 + i * 0.12, 5 + i * 0.12)
    for (let i = 0; i < 30; i++) g.press('c', 5 + i * 0.1, 5 + i * 0.1)
    expect(g.walkers.get('a')!.finishedAt).not.toBeNull()
    const s = g.scores()
    expect(s.a).toBeGreaterThan(s.b)
    expect(s.b).toBeGreaterThan(s.c)
    expect(s.c).toBe(30)
    expect(g.details().a).toContain('秒抵達')
    expect(g.press('a', 20, 20)).toBe('ignored') // 抵達後不再計
  })

  it('全員抵達或時間到結束；同分同分數', () => {
    const g = new RedLightLogic(['a', 'b'], 30, fixed)
    expect(g.isOver(10)).toBe(false)
    expect(g.isOver(30)).toBe(true)
    expect(g.press('a', 30, 30)).toBe('ignored')
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    const h = new RedLightLogic(['a'], 30, fixed)
    for (let i = 0; i < FINISH; i++) h.press('a', 5 + i * 0.1, 12)
    expect(h.isOver(12)).toBe(true)
  })
})
