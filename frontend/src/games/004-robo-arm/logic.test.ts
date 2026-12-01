import { describe, expect, it } from 'vitest'
import { machineForce, MIN_GAP_MS, pushFor, RoboArmLogic, START_ANGLE } from './logic'

/** 模擬：每 gapSec 搖一下（給定 power），直到 until 秒，60fps 推進 */
function simulate(g: RoboArmLogic, plan: Record<string, { gap: number; power: number; fallback?: boolean } | null>, until: number) {
  const next: Record<string, number> = {}
  Object.keys(plan).forEach((id) => (next[id] = 0))
  for (let t = 0; t <= until + 1e-9; t += 1 / 60) {
    for (const [id, p] of Object.entries(plan)) {
      if (!p) continue
      while (next[id] <= t) {
        g.shake(id, p.power, !!p.fallback, next[id] * 1000, next[id])
        next[id] += p.gap
      }
    }
    g.update(t)
    if (g.isOver(t)) break
  }
}

describe('004 機械腕力王', () => {
  it('推力公式：搖晃依力道、替代操作固定 0.6', () => {
    expect(pushFor(0, false)).toBe(4)
    expect(pushFor(1, false)).toBe(10)
    expect(pushFor(2, false)).toBe(10)
    expect(pushFor(0.1, true)).toBeCloseTo(7.6)
    expect(pushFor(NaN, false)).toBe(4)
    expect(machineForce(10)).toBeGreaterThan(machineForce(0))
  })

  it('同一玩家 60ms 內的輸入不算；不在名單的人不算', () => {
    const g = new RoboArmLogic(['a'], 25)
    expect(g.shake('a', 1, false, 1000, 0)).toBe(true)
    expect(g.shake('a', 1, false, 1000 + MIN_GAP_MS - 1, 0)).toBe(false)
    expect(g.shake('a', 1, false, 1000 + MIN_GAP_MS, 0)).toBe(true)
    expect(g.shake('ghost', 1, false, 5000, 0)).toBe(false)
    expect(g.rate('a', 0)).toBe(20)
  })

  it('推力只算近 1 秒，舊的會衰減掉', () => {
    const g = new RoboArmLogic(['a'], 25)
    g.shake('a', 1, false, 0, 0)
    g.update(0.5)
    expect(g.rate('a')).toBe(10)
    g.update(1.2)
    expect(g.rate('a')).toBe(0)
  })

  it('不搖就被壓倒，記下撐住時間與分數', () => {
    const g = new RoboArmLogic(['a', 'b'], 25)
    const lost: string[] = []
    for (let t = 0; t <= 25; t += 1 / 60) {
      g.update(t).forEach((c) => c.outcome === 'lost' && lost.push(c.id))
      if (g.isOver(t)) break
    }
    expect(lost.sort()).toEqual(['a', 'b'])
    const a = g.arms.get('a')!
    expect(a.outcome).toBe('lost')
    expect(a.angle).toBe(0)
    expect(a.endedAt!).toBeGreaterThan(5)
    expect(a.endedAt!).toBeLessThan(25)
    expect(g.scores().a).toBeCloseTo(a.endedAt! * 10, 1)
    expect(g.details().a).toContain('撐了')
    // 兩人一樣不動 → 同分
    expect(g.scores().a).toBe(g.scores().b)
    // 全員分出結果就提早結束
    expect(g.isOver(g.now)).toBe(true)
    expect(g.now).toBeLessThan(25)
  })

  it('狂搖會壓倒機器，越早分數越高，且勝者 > 撐到最後 > 被壓倒', () => {
    const g = new RoboArmLogic(['fast', 'mid', 'hold', 'weak'], 25)
    simulate(
      g,
      {
        fast: { gap: 0.1, power: 1 }, // 每秒 10 下 × 10
        mid: { gap: 0.13, power: 0.6, fallback: true }, // 約 58/s
        hold: { gap: 0.2, power: 0.5 }, // 每秒 5 下 × 7 = 35
        weak: { gap: 0.5, power: 0.5 },
      },
      25,
    )
    const arms = g.arms
    expect(arms.get('fast')!.outcome).toBe('won')
    expect(arms.get('mid')!.outcome).toBe('won')
    expect(arms.get('fast')!.endedAt!).toBeLessThan(arms.get('mid')!.endedAt!)
    expect(arms.get('hold')!.outcome).toBe('playing')
    expect(arms.get('weak')!.outcome).toBe('lost')
    const s = g.scores()
    expect(s.fast).toBeGreaterThan(s.mid)
    expect(s.mid).toBeGreaterThan(1000)
    expect(s.hold).toBeGreaterThanOrEqual(500)
    expect(s.hold).toBeLessThan(601)
    expect(s.mid).toBeGreaterThan(s.hold)
    expect(s.hold).toBeGreaterThan(s.weak)
    expect(s.weak).toBeLessThan(250)
    expect(g.details().fast).toContain('壓倒機器')
    expect(g.details().hold).toContain('撐到最後')
    expect(g.isOver(25)).toBe(true)
  })

  it('分出結果後輸入不再算數；時間到後也不算', () => {
    const g = new RoboArmLogic(['a', 'b'], 25)
    simulate(g, { a: { gap: 0.1, power: 1 }, b: { gap: 0.2, power: 0.5 } }, 25)
    expect(g.arms.get('a')!.outcome).toBe('won')
    expect(g.shake('a', 1, false, 999999, 24)).toBe(false)
    expect(g.isOver(25)).toBe(true)
    expect(g.shake('b', 1, false, 999999, 25)).toBe(false)
  })

  it('斷線推力歸零，角度不再上升', () => {
    const g = new RoboArmLogic(['a'], 25)
    for (let i = 0; i < 10; i++) g.shake('a', 1, false, i * 100, i * 0.1)
    g.update(0.5)
    g.release('a')
    expect(g.rate('a')).toBe(0)
    const before = g.arms.get('a')!.angle
    g.update(0.6)
    expect(g.arms.get('a')!.angle).toBeLessThan(before)
  })

  it('沒有更新前角度從 50 開始，時間到前還沒結束', () => {
    const g = new RoboArmLogic(['a', 'b'], 25)
    expect(g.arms.get('a')!.angle).toBe(START_ANGLE)
    expect(g.isOver(3)).toBe(false)
    expect(g.scores()).toEqual({ a: 550, b: 550 })
  })
})
