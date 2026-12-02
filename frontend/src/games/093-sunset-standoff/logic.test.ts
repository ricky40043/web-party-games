import { describe, expect, it } from 'vitest'
import { durationForAll, KEEPER_FACTOR, SEGMENT_SEC, segmentsThatFit, StandoffLogic, sweepPos, zoneOf, type Side } from './logic'

describe('093 夕陽對決', () => {
  it('準星是三角波，位置對應左中右', () => {
    expect(sweepPos(0, 2)).toBeCloseTo(0)
    expect(sweepPos(0.5, 2)).toBeCloseTo(0.5)
    expect(sweepPos(1, 2)).toBeCloseTo(1)
    expect(sweepPos(1.5, 2)).toBeCloseTo(0.5)
    expect(sweepPos(2, 2)).toBeCloseTo(0)
    expect(sweepPos(0, 2, 0.5)).toBeCloseTo(1)
    expect(zoneOf(0.1)).toBe(0)
    expect(zoneOf(0.5)).toBe(1)
    expect(zoneOf(0.9)).toBe(2)
    expect(zoneOf(1)).toBe(2)
  })

  it('猜中的躲藏者淋濕、守門員依比例得分；沒猜中的 +1', () => {
    const g = new StandoffLogic(['k', 'a', 'b', 'c'])
    const o = g.resolveRound('k', 0, { a: 0, b: 1, c: 2, k: 2 })
    expect(o.wet).toEqual(['a'])
    expect(o.dry).toEqual(['b', 'c'])
    expect(o.choices.k).toBeUndefined()
    expect(g.score('a')).toBe(0)
    expect(g.score('b')).toBe(1)
    expect(g.score('k')).toBeCloseTo((KEEPER_FACTOR * 1) / 3, 2)
    expect(g.stats.get('a')!.soaked).toBe(1)
  })

  it('全部命中時守門員拿滿 KEEPER_FACTOR，全部撲空拿 0', () => {
    const g = new StandoffLogic(['k', 'a', 'b'])
    g.resolveRound('k', 1, { a: 1, b: 1 })
    expect(g.score('k')).toBe(KEEPER_FACTOR)
    g.resolveRound('k', 2, { a: 1, b: 0 })
    expect(g.score('k')).toBe(KEEPER_FACTOR)
    expect(g.score('a')).toBe(1)
  })

  it('亂猜時守門員與躲藏者每輪期望分數相同（尺度可比）', () => {
    let keeper = 0
    let hider = 0
    let cases = 0
    for (let t = 0; t < 3; t++)
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) {
          const g = new StandoffLogic(['k', 'a', 'b'])
          g.resolveRound('k', t as Side, { a: a as Side, b: b as Side })
          keeper += g.stats.get('k')!.score
          hider += g.stats.get('a')!.score
          cases++
        }
    expect(keeper / cases).toBeCloseTo(hider / cases, 6)
  })

  it('2 人也能玩，輪替後可以同分', () => {
    const g = new StandoffLogic(['a', 'b'])
    g.resolveRound('a', 0, { b: 0 }) // a 命中 +2
    g.resolveRound('a', 0, { b: 1 }) // b 躲過 +1
    g.resolveRound('b', 2, { a: 2 }) // b 命中 +2
    g.resolveRound('b', 2, { a: 0 }) // a 躲過 +1
    const s = g.scores()
    expect(s.a).toBe(3)
    expect(s.a).toBe(s.b)
    expect(Object.keys(s)).toEqual(['a', 'b'])
    expect(g.details().a).toContain('分')
  })

  it('段數依時長限制，最多每人一次', () => {
    expect(segmentsThatFit(2, 60)).toBe(2)
    expect(segmentsThatFit(8, 60)).toBe(Math.floor(60 / SEGMENT_SEC))
    expect(segmentsThatFit(8, 1000)).toBe(8)
    expect(segmentsThatFit(8, 5)).toBe(1)
    expect(segmentsThatFit(8, durationForAll(8))).toBe(8)
    expect(segmentsThatFit(2, 60) * SEGMENT_SEC).toBeLessThanOrEqual(60)
  })
})
