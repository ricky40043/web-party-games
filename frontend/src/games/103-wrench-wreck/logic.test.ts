import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import { MIN_GAP, MIN_POWER, PART_COUNT, partHp, SHIELD_TIME, STUN, swingDamage, totalHp, WIN_BONUS, WrenchLogic } from './logic'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const mk = (n = 2, seed = 'r') => new WrenchLogic(ids(n), 90, seededRandom(seed))
/** 找一個沒有護盾的時間 */
const calm = (g: WrenchLogic, from = 0) => {
  let t = from
  while (g.shieldAt(t)) t += 0.1
  return t
}

describe('103 扳手機器人', () => {
  it('每人分配到不同零件（人數 ≤ 6），7、8 人才會共用', () => {
    const g2 = mk(2)
    expect(g2.mechs.get('p0')!.part).not.toBe(g2.mechs.get('p1')!.part)
    const g6 = mk(6)
    expect(new Set([...g6.mechs.values()].map((m) => m.part)).size).toBe(6)
    const g8 = mk(8)
    expect(new Set([...g8.mechs.values()].map((m) => m.part)).size).toBe(PART_COUNT)
  })

  it('力道不足不算；有效敲擊依力道扣 HP；連揮太快不算', () => {
    const g = mk(2)
    const t = calm(g, 1)
    expect(g.swing('p0', MIN_POWER - 0.01, t).kind).toBe('weak')
    const r = g.swing('p0', 1, t + MIN_GAP)
    expect(r).toMatchObject({ kind: 'hit', part: 0, dmg: swingDamage(1) })
    expect(g.swing('p0', 1, t + MIN_GAP * 1.5).kind).toBe('ignored')
    expect(g.bolts[0].hp).toBe(partHp(2) - swingDamage(1))
    expect(g.swing('ghost', 1, t).kind).toBe('ignored')
    expect(swingDamage(MIN_POWER)).toBeLessThan(swingDamage(1))
  })

  it('護盾中敲擊無效且自己暈 1 秒', () => {
    const g = mk(3)
    const s = g.shields[0]
    expect(g.shieldWarnAt(s - 0.5)).toBe(true)
    expect(g.swing('p0', 1, s + 0.5).kind).toBe('blocked')
    expect(g.bolts[0].hp).toBe(g.bolts[0].maxHp)
    expect(g.swing('p0', 1, s + 0.5 + STUN - 0.01).kind).toBe('stunned')
    expect(g.shieldAt(s + SHIELD_TIME)).toBe(false)
    expect(g.swing('p0', 1, s + SHIELD_TIME + 0.6).kind).toBe('hit')
  })

  it('零件掉落後改分配到最少人敲的零件，其他人不受影響', () => {
    const g = mk(2)
    g.bolts[0].hp = 5
    const r = g.swing('p0', 1, calm(g, 1))
    expect(r).toMatchObject({ kind: 'hit', dmg: 5, broke: true })
    expect(g.mechs.get('p1')!.part).toBe(1)
    expect(g.mechs.get('p0')!.part).toBe(2)
  })

  it('全部掉落即勝利、全員 +獎勵', () => {
    const g = mk(2)
    g.bolts.forEach((b, i) => {
      if (i > 0) {
        b.hp = 0
        b.fellAt = 0
      }
    })
    g.bolts[0].hp = 3
    const r = g.swing('p0', 0.9, calm(g, 2))
    expect(r).toMatchObject({ kind: 'hit', broke: true, win: true })
    expect(g.isOver(2)).toBe(true)
    expect(g.scores()).toEqual({ p0: 3 + WIN_BONUS, p1: WIN_BONUS })
    expect(g.mechs.get('p0')!.part).toBe(-1)
  })

  it('時間到沒打完：沒有獎勵、同傷害同分', () => {
    const g = mk(2)
    expect(g.isOver(90)).toBe(true)
    expect(g.scores()).toEqual({ p0: 0, p1: 0 })
    expect(g.details().p0).toContain('敲掉 0 HP')
  })

  it('血量依人數縮放：2 人與 8 人在每人約 22 HP/秒、扣掉護盾 20% 下約 55～80 秒打完', () => {
    for (const n of [2, 8]) {
      const sec = totalHp(n) / (22 * n * 0.8)
      expect(sec).toBeGreaterThan(55)
      expect(sec).toBeLessThan(80)
    }
  })

  it('護盾時間表在時限內、彼此不重疊', () => {
    const g = mk(4, 'abc')
    expect(g.shields.length).toBeGreaterThanOrEqual(5)
    for (let i = 1; i < g.shields.length; i++) expect(g.shields[i] - g.shields[i - 1]).toBeGreaterThanOrEqual(SHIELD_TIME + 7)
    expect(g.shields.at(-1)! + SHIELD_TIME).toBeLessThan(90)
  })
})
