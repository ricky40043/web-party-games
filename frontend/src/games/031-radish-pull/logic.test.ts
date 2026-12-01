import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { BREAK_GRACE_MS, GREEN_HI, GREEN_LO, GREEN_MID, RADISHES, RadishPullLogic } from './logic'

/** 讓第 k 根需要按住多久才能到達某張力 */
const msFor = (g: RadishPullLogic, id: string, tension: number) => (tension / g.rateFor(id)) * 1000

function pullAt(g: RadishPullLogic, id: string, tension: number, startMs: number, gameTime = 1) {
  g.press(id, startMs, gameTime)
  return g.release(id, startMs + msFor(g, id, tension), gameTime)!
}

describe('031 拔蘿蔔', () => {
  it('每根速度不同但所有人共用，介於 40～75 %/秒', () => {
    const g = new RadishPullLogic(['a', 'b'], 30, seededRandom('seed'))
    expect(g.rates).toHaveLength(RADISHES)
    g.rates.forEach((r) => expect(r).toBeGreaterThanOrEqual(40))
    g.rates.forEach((r) => expect(r).toBeLessThanOrEqual(75))
    expect(g.rateFor('a')).toBe(g.rateFor('b'))
    expect(new RadishPullLogic(['a'], 30, seededRandom('seed')).rates).toEqual(g.rates)
  })

  it('張力只看按住時長（與絕對時刻無關）', () => {
    const g = new RadishPullLogic(['a', 'b'], 30, seededRandom('s'))
    const r1 = pullAt(g, 'a', GREEN_MID, 1000)
    const r2 = pullAt(g, 'b', GREEN_MID, 98765)
    expect(r1.tension).toBeCloseTo(GREEN_MID, 6)
    expect(r2.tension).toBeCloseTo(GREEN_MID, 6)
  })

  it('綠區放開拔起；太早縮回可重拉；太猛滑手可重拉；超過 100 繩斷換下一根', () => {
    const g = new RadishPullLogic(['a'], 30, seededRandom('s'))
    expect(pullAt(g, 'a', GREEN_LO - 5, 0).outcome).toBe('early')
    expect(g.pullers.get('a')!.index).toBe(0)
    expect(pullAt(g, 'a', 95, 5000).outcome).toBe('slip')
    expect(g.pullers.get('a')!.index).toBe(0)
    expect(pullAt(g, 'a', GREEN_LO + 1, 10000).outcome).toBe('pulled')
    expect(g.pullers.get('a')!.index).toBe(1)
    expect(pullAt(g, 'a', 101, 15000).outcome).toBe('broken')
    expect(g.pullers.get('a')!.index).toBe(2)
    expect(g.pulled('a')).toBe(1)
    expect(pullAt(g, 'a', GREEN_HI - 1e-6, 20000).outcome).toBe('pulled')
  })

  it('按太久沒放開：超過斷點 + 寬限就判繩斷，之後的放開不算', () => {
    const g = new RadishPullLogic(['a'], 30, seededRandom('s'))
    g.press('a', 0, 1)
    const br = g.breakMs('a')
    expect(g.checkOverhold('a', br + BREAK_GRACE_MS - 1)).toBeNull()
    expect(g.checkOverhold('a', br + BREAK_GRACE_MS + 10)).toBeGreaterThan(100)
    expect(g.pullers.get('a')!.results).toEqual(['broken'])
    expect(g.release('a', br + 1000, 2)).toBeNull()
  })

  it('延遲到達的放開仍以按住時長判定（在寬限內不會被判斷）', () => {
    const g = new RadishPullLogic(['a'], 30, seededRandom('s'))
    g.press('a', 0, 1)
    const releaseAt = msFor(g, 'a', GREEN_MID)
    // 主畫面在 release 抵達前檢查，按住時間還沒超過斷點
    expect(g.checkOverhold('a', releaseAt + 200)).toBeNull()
    expect(g.release('a', releaseAt, 2)!.outcome).toBe('pulled')
  })

  it('沒按就放開、重複按下、斷線、未知玩家', () => {
    const g = new RadishPullLogic(['a'], 30, seededRandom('s'))
    expect(g.release('a', 100, 0)).toBeNull()
    expect(g.press('a', 0, 0)).toBe(true)
    expect(g.press('a', 10, 0)).toBe(false)
    g.cancel('a')
    expect(g.release('a', 900, 0)).toBeNull()
    expect(g.press('ghost', 0, 0)).toBe(false)
  })

  it('計分：拔越多越高；同數量比誤差（越接近綠區中心越高）', () => {
    const g = new RadishPullLogic(['a', 'b', 'c', 'd'], 30, seededRandom('s'))
    pullAt(g, 'a', GREEN_MID, 0)
    pullAt(g, 'a', GREEN_MID, 5000)
    pullAt(g, 'b', GREEN_LO + 1e-6, 0)
    pullAt(g, 'b', GREEN_HI - 1e-6, 5000)
    pullAt(g, 'c', GREEN_MID, 0)
    const s = g.scores()
    expect(s.a).toBeCloseTo(200, 6)
    expect(s.b).toBeCloseTo(200 - 15, 6)
    expect(s.b).toBeGreaterThan(s.c)
    expect(s.c).toBeGreaterThan(s.d)
    expect(s.d).toBe(0)
    expect(g.details().b).toContain('2 根')
  })

  it('全員拔完或時間到結束；時間到後放開不算', () => {
    const g = new RadishPullLogic(['a', 'b'], 30, seededRandom('s'))
    for (let k = 0; k < RADISHES; k++) pullAt(g, 'a', 101, k * 5000)
    expect(g.press('a', 99999, 2)).toBe(false)
    expect(g.isOver(2)).toBe(false)
    g.press('b', 0, 29)
    expect(g.release('b', msFor(g, 'b', GREEN_MID), 30)).toBeNull()
    expect(g.isOver(30)).toBe(true)
    for (let k = 0; k < RADISHES; k++) pullAt(g, 'b', GREEN_MID, k * 5000, 3)
    expect(g.isOver(3)).toBe(true)
  })
})
