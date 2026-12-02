import { describe, expect, it } from 'vitest'
import {
  CookieLogic,
  CUTS,
  HIT_R,
  KEEPER_FACTOR,
  MARKER_LIMIT,
  SEGMENT_SEC,
  chord,
  clampToCookie,
  distToLine,
  durationForAll,
  isValidCut,
  segmentsThatFit,
  startPositions,
} from './logic'

describe('094 餅乾切割', () => {
  it('點到直線的距離用無限延伸的直線計算', () => {
    const a = { x: 0.4, y: 0.5 }
    const b = { x: 0.6, y: 0.5 }
    expect(distToLine({ x: 0.9, y: 0.55 }, a, b)).toBeCloseTo(0.05)
    expect(distToLine({ x: 0.1, y: 0.2 }, a, b)).toBeCloseTo(0.3)
  })

  it('弦的兩端落在餅乾邊緣', () => {
    const ch = chord({ x: 0.45, y: 0.5 }, { x: 0.55, y: 0.5 })!
    expect(ch[0].x).toBeCloseTo(0)
    expect(ch[1].x).toBeCloseTo(1)
    expect(chord({ x: 0, y: -1 }, { x: 1, y: -1 })).toBeNull()
  })

  it('標記被限制在餅乾內，太短的線不算一刀', () => {
    const p = clampToCookie({ x: 1, y: 1 })
    expect(Math.hypot(p.x - 0.5, p.y - 0.5)).toBeCloseTo(MARKER_LIMIT)
    expect(clampToCookie({ x: 0.6, y: 0.5 })).toEqual({ x: 0.6, y: 0.5 })
    expect(isValidCut({ x: 0.5, y: 0.5 }, { x: 0.52, y: 0.5 })).toBe(false)
    expect(isValidCut({ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 })).toBe(true)
  })

  it('切線經過的人出局，切刀手依比例得分，存活者 +1', () => {
    const g = new CookieLogic(['k', 'a', 'b', 'c'])
    g.beginSegment('k')
    const pos = { a: { x: 0.3, y: 0.5 }, b: { x: 0.7, y: 0.5 + HIT_R * 0.9 }, c: { x: 0.5, y: 0.2 } }
    const o = g.resolveCut([{ x: 0.2, y: 0.5 }, { x: 0.4, y: 0.5 }], pos)
    expect(o.out.sort()).toEqual(['a', 'b'])
    expect(o.survivors).toEqual(['c'])
    expect(g.score('k')).toBeCloseTo((KEEPER_FACTOR * 2) / 3, 2)
    expect(g.score('c')).toBe(1)
    expect(g.alive.has('a')).toBe(false)
    // 出局的人下一刀不再被算
    const o2 = g.resolveCut([{ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 }], pos)
    expect(o2.out).toEqual([])
    expect(g.score('a')).toBe(0)
    expect(g.score('c')).toBe(2)
  })

  it('沒切（或太短）時所有存活者都撐過', () => {
    const g = new CookieLogic(['k', 'a', 'b'])
    g.beginSegment('k')
    const pos = { a: { x: 0.5, y: 0.5 }, b: { x: 0.5, y: 0.5 } }
    expect(g.resolveCut(null, pos).survivors.length).toBe(2)
    const o = g.resolveCut([{ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.5 }], pos)
    expect(o.line).toBeNull()
    expect(o.out).toEqual([])
    expect(g.score('a')).toBe(2)
    expect(g.score('k')).toBe(0)
  })

  it('全部切光拿滿分，等於躲藏者全撐過的分數（尺度可比）', () => {
    const g = new CookieLogic(['k', 'a', 'b'])
    g.beginSegment('k')
    g.resolveCut([{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], { a: { x: 0.3, y: 0.5 }, b: { x: 0.7, y: 0.5 } })
    expect(g.score('k')).toBe(CUTS)
    g.beginSegment('a')
    for (let i = 0; i < CUTS; i++) g.resolveCut(null, {})
    expect(g.score('k')).toBe(CUTS * 2)
  })

  it('2 人輪替可以同分；起始位置平均排一圈', () => {
    const g = new CookieLogic(['a', 'b'])
    g.beginSegment('a')
    g.resolveCut([{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], { b: { x: 0.5, y: 0.5 } })
    g.beginSegment('b')
    g.resolveCut([{ x: 0, y: 0.1 }, { x: 1, y: 0.1 }], { a: { x: 0.5, y: 0.5 } })
    g.resolveCut([{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], { a: { x: 0.5, y: 0.5 } })
    expect(g.scores()).toEqual({ a: 4, b: 3 })
    const sp = startPositions(['x', 'y', 'z'])
    expect(Object.keys(sp)).toHaveLength(3)
    Object.values(sp).forEach((p) => expect(Math.hypot(p.x - 0.5, p.y - 0.5)).toBeCloseTo(0.3))
    expect(g.details().a).toContain('刀')
  })

  it('段數依時長限制，最多每人一次', () => {
    expect(segmentsThatFit(8, 60)).toBe(Math.floor(60 / SEGMENT_SEC))
    expect(segmentsThatFit(2, 1000)).toBe(2)
    expect(segmentsThatFit(8, 1)).toBe(1)
    expect(segmentsThatFit(8, durationForAll(8))).toBe(8)
  })
})
