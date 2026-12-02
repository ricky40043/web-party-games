import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import { BASE_DMG, bossHp, DARK_MULT, DEFEAT_BONUS, DragonLogic, FIRE_GRACE, FIRE_WARN, GLOW_MULT, GLOW_PERIOD, MIN_GAP, PARTS, STUN } from './logic'

const mk = (ids = ['a', 'b'], dur = 90, seed = 'r1') => new DragonLogic(ids, dur, seededRandom(seed))

describe('101 巨龍討伐', () => {
  it('發亮部位輪流換、不會連續同一個，涵蓋整個回合', () => {
    const g = mk()
    expect(g.glows.length).toBeGreaterThanOrEqual(Math.ceil(90 / GLOW_PERIOD))
    for (let i = 1; i < g.glows.length; i++) expect(g.glows[i].part).not.toBe(g.glows[i - 1].part)
    expect(g.glowAt(0)).toBe(g.glows[0].part)
    expect(g.glowAt(GLOW_PERIOD + 0.01)).toBe(g.glows[1].part)
  })

  it('打亮的 ×3、打暗的 ×0.5；連點太快不算；不在名單不算', () => {
    const g = mk()
    const lit = g.glowAt(1)
    const dark = PARTS.find((p) => p !== lit)!
    const r1 = g.attack('a', lit, 1)
    expect(r1).toMatchObject({ kind: 'hit', dmg: BASE_DMG * GLOW_MULT, glow: true })
    expect(g.attack('a', lit, 1 + MIN_GAP / 2).kind).toBe('ignored')
    const r2 = g.attack('a', dark, 1 + MIN_GAP)
    expect(r2).toMatchObject({ kind: 'hit', dmg: BASE_DMG * DARK_MULT, glow: false })
    expect(g.attack('ghost', lit, 2).kind).toBe('ignored')
    expect(g.heroes.get('a')!.damage).toBe(BASE_DMG * GLOW_MULT + BASE_DMG * DARK_MULT)
    expect(g.hp).toBe(g.maxHp - g.heroes.get('a')!.damage)
  })

  it('噴火預告期間沒防禦的人暈 2 秒，攻擊無效；有防禦的沒事', () => {
    const g = mk(['a', 'b', 'c'])
    const f = g.fires[0]
    expect(g.warningAt(f.warnAt + 0.5)).toBe(f)
    expect(g.shield('a', f.warnAt - 0.5)).toBe(false) // 太早按不算
    expect(g.shield('a', f.warnAt + 1)).toBe(true)
    expect(g.tick(f.warnAt + FIRE_WARN)).toEqual([]) // 寬限期內還沒結算
    const burned = g.tick(f.warnAt + FIRE_WARN + FIRE_GRACE)
    expect(burned.sort()).toEqual(['b', 'c'])
    const t = f.warnAt + FIRE_WARN + 0.5
    expect(g.attack('b', 'head', t).kind).toBe('stunned')
    expect(g.attack('a', 'head', t).kind).toBe('hit')
    expect(g.attack('b', 'head', f.warnAt + FIRE_WARN + STUN).kind).toBe('hit')
    expect(g.tick(t + 1)).toEqual([]) // 同一次噴火不重複結算
    expect(g.heroes.get('b')!.burned).toBe(1)
  })

  it('噴火時間表：每次間隔 10～14 秒，都在時限內結束', () => {
    const g = mk(['a', 'b'], 90, 'xyz')
    expect(g.fires.length).toBeGreaterThanOrEqual(5)
    for (let i = 1; i < g.fires.length; i++) {
      const gap = g.fires[i].warnAt - g.fires[i - 1].warnAt
      expect(gap).toBeGreaterThanOrEqual(10)
      expect(gap).toBeLessThan(14.01)
    }
    expect(g.fires.at(-1)!.warnAt + FIRE_WARN).toBeLessThan(90)
  })

  it('血量依人數縮放，2 人與 8 人在「每人約 50 傷害/秒 × 80 秒」下都打得倒、但需要大部分時間', () => {
    for (const n of [2, 8]) {
      const hp = bossHp(n)
      const perSec = 50 * n
      expect(hp / perSec).toBeGreaterThan(50)
      expect(hp / perSec).toBeLessThan(80)
    }
    expect(bossHp(8)).toBeGreaterThan(bossHp(2))
  })

  it('打倒巨龍立即結束，全員 +獎勵；傷害不會超過剩餘血量', () => {
    const g = mk(['a', 'b'])
    g.hp = 15
    const lit = g.glowAt(3)
    const r = g.attack('a', lit, 3)
    expect(r).toMatchObject({ kind: 'hit', dmg: 15, killed: true })
    expect(g.hp).toBe(0)
    expect(g.isOver(3)).toBe(true)
    expect(g.attack('b', lit, 3.5).kind).toBe('ignored')
    expect(g.scores()).toEqual({ a: 15 + DEFEAT_BONUS, b: DEFEAT_BONUS })
    expect(g.details().a).toContain('討伐獎勵')
  })

  it('時間到沒打倒：沒有獎勵，同傷害同分', () => {
    const g = mk(['a', 'b'])
    expect(g.isOver(89.9)).toBe(false)
    expect(g.isOver(90)).toBe(true)
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    expect(g.attack('a', 'head', 90).kind).toBe('ignored')
  })

  it('同種子同關卡', () => {
    expect(mk(['a'], 90, 's').glows).toEqual(mk(['a'], 90, 's').glows)
    expect(mk(['a'], 90, 's').fires).toEqual(mk(['a'], 90, 's').fires)
  })
})
