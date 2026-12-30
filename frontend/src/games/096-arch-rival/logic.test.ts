import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { ArchRivalLogic, GRAVITY, HALF, MAX_TURNS, PREP, WALK_ACCEL } from './logic'

const DT = 1 / 60

function run(g: ArchRivalLogic, from: number, to: number) {
  const events = []
  for (let t = from; t < to; t += DT) events.push(...g.step(DT, t))
  return events
}

describe('096 拱門平衡', () => {
  it('段數 = min(人數, 4)，每段橋主不重複，其他人都在橋上', () => {
    for (let n = 2; n <= 8; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const g = new ArchRivalLogic(ids, 60, seededRandom(n))
      expect(g.turns).toBe(Math.min(n, MAX_TURNS))
      expect(new Set(g.order).size).toBe(g.turns)
      expect(g.walkers.length).toBe(n - 1)
      expect(g.walkers.some((w) => w.id === g.lead)).toBe(false)
      expect(g.walkers.every((w) => Math.abs(w.s) <= HALF / 2)).toBe(true)
    }
  })

  it('準備期橋保持水平、不會掉；之後橋主傾斜會讓不動的人滑下去', () => {
    const g = new ArchRivalLogic(['a', 'b', 'c'], 60, seededRandom(1))
    g.setTilt(g.lead, 1)
    run(g, 0, PREP - 0.1)
    expect(Math.abs(g.angle)).toBeLessThan(0.01)
    expect(g.walkers.every((w) => w.alive)).toBe(true)
    const ev = run(g, PREP, PREP + 0.5)
    expect(g.angle).toBeGreaterThan(0)
    ev.push(...run(g, PREP + 0.5, PREP + 6))
    expect(ev.filter((e) => e.type === 'fall').length).toBe(2)
  })

  it('全部掉下就提早換下一段，橋主拿滿分，掉下的人依存活秒數得分', () => {
    const g = new ArchRivalLogic(['a', 'b', 'c'], 60, seededRandom(2))
    const firstLead = g.lead
    g.setTilt(firstLead, 1)
    const ev = run(g, 0, 12)
    expect(ev.some((e) => e.type === 'segmentEnd' && e.fallen === 2)).toBe(true)
    expect(g.segIndex).toBe(1)
    expect(g.lead).not.toBe(firstLead)
    const t = g.tally.get(firstLead)!
    expect(t.leadPts).toBe(100)
    expect(t.knocked).toBe(2)
    for (const id of ['a', 'b', 'c'].filter((x) => x !== firstLead)) {
      const e = g.tally.get(id)!
      expect(e.escPts).toBeGreaterThan(0)
      expect(e.escPts).toBeLessThan(100)
    }
  })

  it('逃跑方全力往高處走可以撐住最大傾角', () => {
    const g = new ArchRivalLogic(['a', 'b'], 60, seededRandom(3))
    const esc = g.walkers[0].id
    g.setTilt(g.lead, 1)
    // 簡單的回授：往高處推、但別走過頭
    for (let t = 0; t < g.segLen - 0.05; t += DT) {
      const w = g.walkers[0]
      const hold = (Math.sin(g.angle) * GRAVITY) / WALK_ACCEL
      g.setTilt(esc, Math.max(-1, Math.min(1, -hold - w.s / 150 - w.v / 300)))
      g.step(DT, t)
    }
    expect(g.maxAngle(g.segLen - 0.1)).toBeGreaterThan(0.5)
    expect(g.walkers[0].alive).toBe(true)
  })

  it('沒人掉時橋主 0 分、逃跑方每段 100 分；時間到結束，分數 = 各段相加', () => {
    const g = new ArchRivalLogic(['a', 'b'], 60, seededRandom(4))
    run(g, 0, 61)
    expect(g.isOver(61)).toBe(true)
    expect(g.scores()).toEqual({ a: 100, b: 100 })
    expect(g.details().a).toContain('甩下 0 人')
    expect(g.details().a).toContain(`${g.scores().a} 分`)
  })

  it('斷線釋放輸入、非法輸入當 0、名單外的人被忽略', () => {
    const g = new ArchRivalLogic(['a', 'b'], 60, seededRandom(5))
    g.setTilt('ghost', 1)
    expect(g.stick('ghost')).toBe(0)
    g.setTilt('a', Number.NaN)
    expect(g.stick('a')).toBe(0)
    g.setTilt('a', 5)
    expect(g.stick('a')).toBe(1)
    g.release('a')
    expect(g.stick('a')).toBe(0)
  })

  it('8 人只輪 4 位橋主，每人參與的段數一樣（分數可比）', () => {
    const ids = Array.from({ length: 8 }, (_, i) => `p${i}`)
    const g = new ArchRivalLogic(ids, 60, seededRandom(6))
    run(g, 0, 60.1)
    g.isOver(60.1)
    const leads = ids.filter((id) => g.tally.get(id)!.leadTurns > 0)
    expect(leads.length).toBe(4)
    // 沒人掉：當過橋主的人 = 3 段 × 100，沒當過的 = 4 段 × 100
    const s = g.scores()
    for (const id of ids) expect(s[id]).toBe(leads.includes(id) ? 300 : 400)
  })
})
