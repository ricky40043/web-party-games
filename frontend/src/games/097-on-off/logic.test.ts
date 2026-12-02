import { describe, expect, it } from 'vitest'
import { durationForAll, isTile, KEEPER_FACTOR, OnOffLogic, ROUNDS_PER_SEGMENT, SEGMENT_SEC, segmentsThatFit, TILE_IDS, type TileId } from './logic'

describe('097 開關陷阱', () => {
  it('站在被關地板上的人掉下去，開關手依比例得分，其他人 +1', () => {
    const g = new OnOffLogic(['k', 'a', 'b', 'c'])
    g.beginSegment('k')
    const o = g.resolveRound('red', { a: 'red', b: 'blue', c: 'red', k: 'red' })
    expect(o.fell).toEqual(['a', 'c'])
    expect(o.safe).toEqual(['b'])
    expect(o.choices.k).toBeUndefined()
    expect(g.score('k')).toBeCloseTo((KEEPER_FACTOR * 2) / 3, 2)
    expect(g.score('b')).toBe(1)
    expect(g.alive.has('a')).toBe(false)
  })

  it('出局的人本段不再計分，下一段重新上場', () => {
    const g = new OnOffLogic(['k', 'a', 'b'])
    g.beginSegment('k')
    g.resolveRound('red', { a: 'red', b: 'blue' })
    const o = g.resolveRound('blue', { a: 'blue', b: 'green' })
    expect(o.fell).toEqual([])
    expect(o.safe).toEqual(['b'])
    expect(g.score('a')).toBe(0)
    g.beginSegment('a')
    expect(g.alive.has('k')).toBe(true)
    expect(g.alive.has('a')).toBe(false)
  })

  it('全部掉光拿滿 KEEPER_FACTOR 分', () => {
    const g = new OnOffLogic(['k', 'a', 'b'])
    g.beginSegment('k')
    g.resolveRound('green', { a: 'green' , b: 'yellow' })
    g.resolveRound('yellow', { b: 'yellow' })
    expect(g.score('k')).toBe(KEEPER_FACTOR)
    expect(g.alive.size).toBe(0)
  })

  it('亂選時開關手與挑戰者一段的期望分數相同（尺度可比）', () => {
    // 1 位挑戰者、5 輪全部情況的期望值：挑戰者 Σ(3/4)^k，開關手 3 × (1 - (3/4)^5)
    const q = 0.75
    let hider = 0
    for (let k = 1; k <= ROUNDS_PER_SEGMENT; k++) hider += q ** k
    const keeper = KEEPER_FACTOR * (1 - q ** ROUNDS_PER_SEGMENT)
    expect(keeper).toBeCloseTo(hider, 6)
    // 單輪窮舉驗證每輪的掉落率
    let falls = 0
    for (const off of TILE_IDS)
      for (const pick of TILE_IDS) {
        const g = new OnOffLogic(['k', 'a'])
        g.beginSegment('k')
        falls += g.resolveRound(off, { a: pick }).fell.length
      }
    expect(falls / 16).toBe(1 - q)
  })

  it('不合法的地板與名單外的人會被忽略', () => {
    expect(isTile('red')).toBe(true)
    expect(isTile('purple')).toBe(false)
    const g = new OnOffLogic(['k', 'a'])
    g.beginSegment('k')
    const o = g.resolveRound('red', { a: 'purple' as TileId, ghost: 'red' })
    expect(o.fell).toEqual([])
    expect(o.safe).toEqual([])
    expect(g.scores()).toEqual({ k: 0, a: 0 })
  })

  it('2 人輪替可以同分', () => {
    const g = new OnOffLogic(['a', 'b'])
    g.beginSegment('a')
    g.resolveRound('red', { b: 'blue' })
    g.resolveRound('red', { b: 'blue' })
    g.resolveRound('red', { b: 'red' })
    g.beginSegment('b')
    g.resolveRound('green', { a: 'blue' })
    g.resolveRound('green', { a: 'blue' })
    g.resolveRound('green', { a: 'green' })
    const s = g.scores()
    expect(s.a).toBe(5)
    expect(s.a).toBe(s.b)
    expect(g.details().a).toContain('輪')
  })

  it('段數依時長限制，最多每人一次', () => {
    expect(segmentsThatFit(8, 60)).toBe(Math.floor(60 / SEGMENT_SEC))
    expect(segmentsThatFit(3, 1000)).toBe(3)
    expect(segmentsThatFit(8, 1)).toBe(1)
    expect(segmentsThatFit(8, durationForAll(8))).toBe(8)
  })
})
