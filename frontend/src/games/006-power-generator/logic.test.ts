import { describe, expect, it } from 'vitest'
import { BULBS, bulbsLit, KJ_PER_BULB, PowerLogic, TAU } from './logic'

describe('006 發電大賽', () => {
  it('每轉一圈 = 10 kJ，用累計角度的差算增量', () => {
    const g = new PowerLogic(['a'], 20)
    g.begin(0)
    expect(g.crank('a', TAU / 2, 500, 0.5)).toBeCloseTo(5)
    expect(g.crank('a', TAU, 1000, 1)).toBeCloseTo(5)
    expect(g.crank('a', TAU * 3, 2000, 2)).toBeCloseTo(20)
    expect(g.energyOf('a')).toBe(30)
    expect(g.details().a).toBe('30.0 kJ')
  })

  it('心跳重送同一個角度不加分，角度變小只當新基準', () => {
    const g = new PowerLogic(['a'], 20)
    g.begin(0)
    g.crank('a', TAU, 1000, 1)
    expect(g.crank('a', TAU, 1250, 1.25)).toBe(0)
    expect(g.crank('a', 0.5, 1500, 1.5)).toBe(0) // 手機重整，角度歸零
    expect(g.crank('a', 0.5 + TAU, 2000, 2)).toBeCloseTo(10)
    expect(g.energyOf('a')).toBe(20)
  })

  it('單次增量上限 = 經過時間 × 每秒 4 圈，超過的捨去', () => {
    const g = new PowerLogic(['a'], 20)
    g.begin(0)
    // 0.5 秒最多 2 圈，送 10 圈只算 2 圈
    expect(g.crank('a', TAU * 10, 500, 0.5)).toBeCloseTo(20)
    // 超過的部分已捨去：下一筆從 10 圈開始算
    expect(g.crank('a', TAU * 11, 1000, 1)).toBeCloseTo(10)
    // 時間沒前進（或倒退）就不能加分
    expect(g.crank('a', TAU * 12, 1000, 1)).toBe(0)
    expect(g.crank('a', TAU * 13, 900, 1)).toBe(0)
    expect(g.energyOf('a')).toBe(30)
  })

  it('沒有 begin 時第一筆只當基準；未知玩家與非數字忽略', () => {
    const g = new PowerLogic(['a'], 20)
    expect(g.crank('a', TAU * 5, 1000, 1)).toBe(0)
    expect(g.crank('a', TAU * 6, 1500, 1.5)).toBeCloseTo(10)
    expect(g.crank('ghost', TAU, 2000, 2)).toBe(0)
    expect(g.crank('a', NaN, 2000, 2)).toBe(0)
    expect(g.energyOf('a')).toBe(10)
  })

  it('轉速：超過 500ms 沒轉動歸零，斷線歸零且重連第一筆只當基準', () => {
    const g = new PowerLogic(['a'], 20)
    g.begin(0)
    g.crank('a', TAU, 500, 0.5) // 2 圈/秒
    expect(g.speed('a', 600)).toBeCloseTo(2)
    g.crank('a', TAU, 800, 0.8) // 心跳不更新轉動時間
    expect(g.speed('a', 1001)).toBe(0)
    g.crank('a', TAU * 2, 1200, 1.2)
    expect(g.speed('a', 1300)).toBeGreaterThan(0)
    g.disconnect('a')
    expect(g.speed('a', 1300)).toBe(0)
    expect(g.crank('a', TAU * 3, 1400, 1.4)).toBe(0)
    expect(g.crank('a', TAU * 4, 1900, 1.9)).toBeCloseTo(10)
    g.disconnect('ghost')
  })

  it('時間到結束，結束後的輸入不計；分數取 1 位小數', () => {
    const g = new PowerLogic(['a', 'b'], 20)
    g.begin(0)
    g.crank('a', TAU * 0.123, 1000, 1)
    expect(g.isOver(19.9)).toBe(false)
    expect(g.isOver(20)).toBe(true)
    expect(g.crank('b', TAU, 20000, 20)).toBe(0)
    expect(g.scores()).toEqual({ a: 1.2, b: 0 })
    expect(g.details()).toEqual({ a: '1.2 kJ', b: '0.0 kJ' })
  })

  it('同分同分數、領先者可多人；都沒轉則沒有領先者', () => {
    const g = new PowerLogic(['a', 'b', 'c'], 20)
    g.begin(0)
    expect(g.leaders()).toEqual([])
    g.crank('a', TAU, 1000, 1)
    g.crank('b', TAU, 1000, 1)
    g.crank('c', TAU / 2, 1000, 1)
    expect(g.scores().a).toBe(g.scores().b)
    expect(g.leaders().sort()).toEqual(['a', 'b'])
  })

  it('燈泡數依電量增加且有上限', () => {
    expect(bulbsLit(0)).toBe(0)
    expect(bulbsLit(KJ_PER_BULB - 0.1)).toBe(0)
    expect(bulbsLit(KJ_PER_BULB * 3)).toBe(3)
    expect(bulbsLit(99999)).toBe(BULBS)
  })

  it('8 人各自計分互不影響', () => {
    const ids = Array.from({ length: 8 }, (_, i) => `p${i}`)
    const g = new PowerLogic(ids, 20)
    g.begin(0)
    ids.forEach((id, i) => g.crank(id, TAU * (i + 1) * 0.5, 1000, 1))
    const s = g.scores()
    ids.forEach((id, i) => expect(s[id]).toBe((i + 1) * 5 > 40 ? 40 : (i + 1) * 5))
  })
})
