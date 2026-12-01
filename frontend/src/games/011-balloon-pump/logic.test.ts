import { describe, expect, it } from 'vitest'
import { BalloonLogic, makeIncrements, MIN_GAP_MS, scoreFor } from './logic'

const seq = (v: number, n = 80) => Array.from({ length: n }, () => v)

describe('011 氣球打氣', () => {
  it('打氣量序列都在 2～4% 之間，同一個亂數種子得到同一條序列', () => {
    let s = 1
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const inc = makeIncrements(rnd)
    expect(inc.length).toBeGreaterThan(50)
    inc.forEach((v) => {
      expect(v).toBeGreaterThanOrEqual(2)
      expect(v).toBeLessThanOrEqual(4)
    })
    s = 1
    expect(makeIncrements(rnd)).toEqual(inc)
  })

  it('每個人第 n 下加的量一樣；太快的連點不算；不在名單的人不算', () => {
    const g = new BalloonLogic(['a', 'b'], 25, [2, 3.5, 4, 2.5, ...seq(3)])
    g.press('a', 0, 0)
    g.press('a', MIN_GAP_MS - 1, 0) // 太快
    g.press('a', 200, 0)
    g.press('b', 50, 0)
    g.press('b', 500, 0)
    expect(g.balloons.get('a')!.size).toBe(5.5)
    expect(g.balloons.get('a')!.pumps).toBe(2)
    expect(g.balloons.get('b')!.size).toBe(5.5)
    expect(g.press('ghost', 0, 0)).toBe(false)
  })

  it('超過 100% 爆掉 = 0 分，之後再按也不算', () => {
    const g = new BalloonLogic(['a', 'b'], 25, seq(4))
    for (let i = 0; i < 25; i++) g.press('a', i * 100, 1) // 剛好 100%，不爆
    expect(g.balloons.get('a')!.popped).toBe(false)
    expect(g.balloons.get('a')!.size).toBe(100)
    expect(g.press('a', 9999, 1)).toBe(true)
    expect(g.balloons.get('a')!.popped).toBe(true)
    expect(g.press('a', 99999, 1)).toBe(false)
    expect(g.scores().a).toBe(0)
    expect(g.details().a).toContain('爆掉')
  })

  it('分數 = 100 − |95 − 大小|，越接近 95 越高；沒打氣也有分數但最低', () => {
    expect(scoreFor({ pumps: 0, size: 95, popped: false, lastPressAt: 0 })).toBe(100)
    expect(scoreFor({ pumps: 0, size: 90, popped: false, lastPressAt: 0 })).toBe(95)
    expect(scoreFor({ pumps: 0, size: 98, popped: false, lastPressAt: 0 })).toBe(97)
    expect(scoreFor({ pumps: 0, size: 0, popped: false, lastPressAt: 0 })).toBe(5)
    expect(scoreFor({ pumps: 0, size: 99, popped: true, lastPressAt: 0 })).toBe(0)

    const g = new BalloonLogic(['a', 'b', 'c'], 25, seq(3))
    for (let i = 0; i < 31; i++) g.press('a', i * 100, 1) // 93
    for (let i = 0; i < 20; i++) g.press('b', i * 100, 1) // 60
    const s = g.scores()
    expect(s.a).toBe(98)
    expect(s.b).toBe(65)
    expect(s.c).toBe(5)
    expect(g.inTarget('a')).toBe(true)
    expect(g.inTarget('b')).toBe(false)
  })

  it('同樣按幾下同分', () => {
    const g = new BalloonLogic(['a', 'b'], 25, seq(2.7))
    for (let i = 0; i < 30; i++) {
      g.press('a', i * 100, 1)
      g.press('b', i * 100, 1)
    }
    expect(g.scores().a).toBe(g.scores().b)
  })

  it('時間到才結束；全員爆掉提早結束；結束後不再打氣', () => {
    const g = new BalloonLogic(['a', 'b'], 25, seq(4))
    expect(g.isOver(10)).toBe(false)
    expect(g.isOver(25)).toBe(true)
    expect(g.press('a', 0, 25)).toBe(false)
    const h = new BalloonLogic(['a', 'b'], 25, seq(4))
    for (let i = 0; i < 26; i++) h.press('a', i * 100, 1)
    expect(h.isOver(1)).toBe(false)
    for (let i = 0; i < 26; i++) h.press('b', i * 100, 1)
    expect(h.isOver(1)).toBe(true)
  })
})
