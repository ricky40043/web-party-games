import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { shotReach, BasketShotLogic, BASE_IDEAL, COOLDOWN_MS, IDEAL_MAX, IDEAL_MIN, idealSchedule, judge, SHIFT_EVERY } from './logic'

const always = (v: number) => () => v

describe('028 投籃高手', () => {
  it('預設籃框：0.6～0.65 空心 3 分、0.55～0.7 命中 2 分', () => {
    expect(judge(0.6, BASE_IDEAL, always(0.9))).toEqual({ kind: 'swish', points: 3 })
    expect(judge(0.65, BASE_IDEAL, always(0.9))).toEqual({ kind: 'swish', points: 3 })
    expect(judge(0.625, BASE_IDEAL, always(0.9)).points).toBe(3)
    expect(judge(0.55, BASE_IDEAL, always(0.9))).toEqual({ kind: 'make', points: 2 })
    expect(judge(0.7, BASE_IDEAL, always(0.9))).toEqual({ kind: 'make', points: 2 })
    expect(judge(0.59, BASE_IDEAL, always(0.9)).kind).toBe('make')
  })

  it('偏差小擦框：亂數 < 0.5 滾進 2 分，否則彈出 0 分；再偏就不進', () => {
    expect(judge(0.72, BASE_IDEAL, always(0.2))).toEqual({ kind: 'rim-in', points: 2 })
    expect(judge(0.72, BASE_IDEAL, always(0.7))).toEqual({ kind: 'rim-out', points: 0 })
    expect(judge(0.52, BASE_IDEAL, always(0.2)).kind).toBe('rim-in')
    expect(judge(0.3, BASE_IDEAL, always(0.2))).toEqual({ kind: 'short', points: 0 })
    expect(judge(0.95, BASE_IDEAL, always(0.2))).toEqual({ kind: 'long', points: 0 })
  })

  it('籃框序列：第一段是預設，每段微調且在範圍內；同一個種子所有人看到同一序列', () => {
    const a = idealSchedule(30, seededRandom('round-1'))
    const b = idealSchedule(30, seededRandom('round-1'))
    expect(a).toEqual(b)
    expect(a[0]).toBe(BASE_IDEAL)
    expect(a.length).toBeGreaterThanOrEqual(30 / SHIFT_EVERY)
    for (let i = 1; i < a.length; i++) {
      expect(a[i]).toBeGreaterThanOrEqual(IDEAL_MIN)
      expect(a[i]).toBeLessThanOrEqual(IDEAL_MAX)
      expect(Math.abs(a[i] - a[i - 1])).toBeLessThanOrEqual(0.081)
    }
    const g = new BasketShotLogic(['x'], 30, seededRandom('round-1'))
    expect(g.idealAt(0)).toBe(BASE_IDEAL)
    expect(g.idealAt(SHIFT_EVERY + 0.1)).toBe(g.schedule[1])
    expect(g.nextShiftAt(7)).toBe(10)
  })

  it('依當下的籃框位置判定，並累計分數與命中率', () => {
    const g = new BasketShotLogic(['a', 'b'], 30, always(0.1))
    const ideal2 = g.idealAt(6)
    expect(g.shoot('a', 0.625, 0, 1)!.kind).toBe('swish')
    expect(g.shoot('a', ideal2, 2000, 6)!.kind).toBe('swish')
    expect(g.shoot('a', 0.1, 4000, 7)!.kind).toBe('short')
    expect(g.shooters.get('a')).toMatchObject({ score: 6, attempts: 3, made: 2, swishes: 2 })
    expect(g.details().a).toContain('2/3')
    expect(g.shoot('ghost', 0.6, 0, 1)).toBeNull()
  })

  it('出手後 1 秒冷卻', () => {
    const g = new BasketShotLogic(['a'], 30, always(0.1))
    expect(g.shoot('a', 0.62, 1000, 1)).not.toBeNull()
    expect(g.shoot('a', 0.62, 1000 + COOLDOWN_MS - 1, 2)).toBeNull()
    expect(g.shoot('a', 0.62, 1000 + COOLDOWN_MS, 2)).not.toBeNull()
    expect(g.shooters.get('a')!.attempts).toBe(2)
  })

  it('時間到結束且不再計分；同分（都沒投）同分數', () => {
    const g = new BasketShotLogic(['a', 'b'], 30, always(0.1))
    expect(g.isOver(29.9)).toBe(false)
    expect(g.isOver(30)).toBe(true)
    expect(g.shoot('a', 0.625, 0, 30)).toBeNull()
    expect(g.scores()).toEqual({ a: 0, b: 0 })
  })
})

it('輕揮不會飛到框高，近框及空心球維持完整弧線', () => {
  for (const ideal of [.45, .625, .8]) {
    const reach = (power: number) => shotReach({ ...judge(power, ideal, () => 0), power, ideal, at: 0 })
    expect(reach(.05)).toBeLessThan(.16)
    expect(reach(.1)).toBeLessThan(reach(.25))
    expect(reach(ideal - .1)).toBe(1)
    expect(reach(ideal)).toBe(1)
  }
})
