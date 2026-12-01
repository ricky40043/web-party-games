import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { END_GRACE, FireworkLogic, heightAt, makeShots, MAX_RISE, MIN_RISE, pointsFor, SHOTS, type Shot } from './logic'

const fixed: Shot[] = [
  { launch: 1, rise: 1, apex: 2, end: 3, height: 0.8 },
  { launch: 4, rise: 1.5, apex: 5.5, end: 7, height: 0.6 },
]

describe('030 煙火時機', () => {
  it('5 發序列：同一個種子結果相同，高度與速度各不相同且都在時限內', () => {
    const a = makeShots(seededRandom('round-1'))
    const b = makeShots(seededRandom('round-1'))
    expect(a).toEqual(b)
    expect(a).toHaveLength(SHOTS)
    a.forEach((s, i) => {
      expect(s.rise).toBeGreaterThanOrEqual(MIN_RISE)
      expect(s.rise).toBeLessThanOrEqual(MAX_RISE)
      expect(s.apex).toBeCloseTo(s.launch + s.rise)
      if (i > 0) expect(s.launch).toBeGreaterThan(a[i - 1].end)
    })
    expect(new Set(a.map((s) => s.height)).size).toBe(SHOTS)
    expect(a[SHOTS - 1].end + END_GRACE).toBeLessThan(30)
  })

  it('最高點在 apex，起飛與落地時高度為 0', () => {
    const s = fixed[0]
    expect(heightAt(s, s.launch)).toBeCloseTo(0)
    expect(heightAt(s, s.apex)).toBeCloseTo(0.8)
    expect(heightAt(s, s.end)).toBeCloseTo(0)
    expect(heightAt(s, s.apex - 0.3)).toBeCloseTo(heightAt(s, s.apex + 0.3))
  })

  it('誤差 0ms=100、250ms=50、≥500ms=0', () => {
    expect(pointsFor(0)).toBe(100)
    expect(pointsFor(0.25)).toBe(50)
    expect(pointsFor(0.1)).toBe(80)
    expect(pointsFor(0.5)).toBe(0)
    expect(pointsFor(0.9)).toBe(0)
  })

  it('以按下時刻計算誤差，提早或延後都一樣', () => {
    const g = new FireworkLogic(['a', 'b'], fixed, 30)
    expect(g.press('a', 1.9, 2.2)!.hit.points).toBe(80) // 晚 300ms 才收到也照按下時刻
    expect(g.press('b', 2.1, 2.1)!.hit.points).toBe(80)
    expect(g.scores()).toEqual({ a: 80, b: 80 })
  })

  it('每發只能按一次，不在飛行中按不算，沒按 0 分', () => {
    const g = new FireworkLogic(['a', 'b'], fixed, 30)
    expect(g.press('a', 0.5, 0.5)).toBeNull() // 還沒發射
    expect(g.press('a', 1.5, 1.5)!.shot).toBe(0)
    expect(g.press('a', 2, 2)).toBeNull() // 同一發第二次
    expect(g.press('a', 3.5, 3.5)).toBeNull() // 兩發之間
    expect(g.press('a', 5.5, 5.5)!.hit.points).toBe(100)
    expect(g.press('ghost', 2, 2)).toBeNull()
    const s = g.scores()
    expect(s.a).toBe(pointsFor(0.5) + 100)
    expect(s.b).toBe(0)
    expect(g.details().b).toContain('沒有引爆')
    expect(g.details().a).toContain('最佳誤差 0 ms')
  })

  it('最後一發落地後（加緩衝）或時間到結束，結束後不能再按', () => {
    const g = new FireworkLogic(['a', 'b'], fixed, 30)
    expect(g.isOver(7)).toBe(false)
    // 落地前按下、落地後才收到：仍在緩衝內就算
    expect(g.press('a', 6.9, 7 + END_GRACE / 2)).not.toBeNull()
    expect(g.isOver(7 + END_GRACE)).toBe(true)
    expect(g.press('b', 6.95, 7 + END_GRACE)).toBeNull()
    const h = new FireworkLogic(['a'], fixed, 5)
    expect(h.isOver(5)).toBe(true)
  })

  it('同分同分數，總分越高名次越前', () => {
    const g = new FireworkLogic(['a', 'b', 'c'], fixed, 30)
    g.press('a', 2, 2)
    g.press('b', 2, 2)
    g.press('c', 2.2, 2.2)
    const s = g.scores()
    expect(s.a).toBe(s.b)
    expect(s.a).toBeGreaterThan(s.c)
  })
})
