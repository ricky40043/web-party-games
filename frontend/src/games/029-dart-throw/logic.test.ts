import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { aimAt, DARTS, DartThrowLogic, ringPoints, STEADY_MS, wobbleRadius } from './logic'

describe('029 射飛鏢', () => {
  it('環數計分：靶心 50、內環 25、各環 20/15/10/5、脫靶 0', () => {
    expect(ringPoints({ x: 0, y: 0 })).toBe(50)
    expect(ringPoints({ x: 0.1, y: 0 })).toBe(25)
    expect(ringPoints({ x: 0, y: 0.3 })).toBe(20)
    expect(ringPoints({ x: 0.5, y: 0 })).toBe(15)
    expect(ringPoints({ x: 0.7, y: 0 })).toBe(10)
    expect(ringPoints({ x: 0.6, y: 0.6 })).toBe(5)
    expect(ringPoints({ x: 0.9, y: 0.9 })).toBe(0)
  })

  it('按越久越穩，超過 3 秒越抖越大', () => {
    expect(wobbleRadius(500)).toBeGreaterThan(wobbleRadius(1500))
    expect(wobbleRadius(1500)).toBeGreaterThan(wobbleRadius(STEADY_MS))
    expect(wobbleRadius(STEADY_MS + 1000)).toBeGreaterThan(wobbleRadius(STEADY_MS))
    expect(wobbleRadius(STEADY_MS + 3000)).toBeGreaterThan(wobbleRadius(STEADY_MS + 1000))
  })

  it('軌跡只看按住時長：每人相同、與按下的絕對時刻無關', () => {
    const g = new DartThrowLogic(['a', 'b'], 35, seededRandom('r1'))
    g.press('a', 1000, 1)
    g.press('b', 7777, 1)
    const da = g.release('a', 2200, 2)!
    const db = g.release('b', 8977, 8)!
    expect(da.x).toBeCloseTo(db.x, 10)
    expect(da.y).toBeCloseTo(db.y, 10)
    expect(da.heldMs).toBe(1200)
    const p = aimAt(1200, g.phases[0])
    expect(da.x).toBeCloseTo(p.x, 10)
  })

  it('同一回合種子重建，各鏢相位相同', () => {
    const a = new DartThrowLogic(['a'], 35, seededRandom('x'))
    const b = new DartThrowLogic(['a'], 35, seededRandom('x'))
    expect(a.phases).toEqual(b.phases)
    expect(a.phases).toHaveLength(DARTS)
  })

  it('沒按下就放開不算；按住中再按不重設；斷線取消瞄準', () => {
    const g = new DartThrowLogic(['a'], 35, seededRandom('r'))
    expect(g.release('a', 100, 0)).toBeNull()
    expect(g.press('a', 100, 0)).toBe(true)
    expect(g.press('a', 500, 0)).toBe(false)
    g.cancel('a')
    expect(g.release('a', 900, 0)).toBeNull()
    expect(g.throwers.get('a')!.darts).toHaveLength(0)
    expect(g.press('ghost', 0, 0)).toBe(false)
  })

  it('每人 5 鏢，投完不能再投；全員投完或時間到結束', () => {
    const g = new DartThrowLogic(['a', 'b'], 35, seededRandom('r'))
    for (let k = 0; k < DARTS; k++) {
      expect(g.press('a', k * 3000, 1)).toBe(true)
      expect(g.release('a', k * 3000 + 1500, 1)).not.toBeNull()
    }
    expect(g.press('a', 99999, 2)).toBe(false)
    expect(g.isOver(2)).toBe(false)
    for (let k = 0; k < DARTS; k++) {
      g.press('b', k * 3000, 3)
      g.release('b', k * 3000 + 800, 3)
    }
    expect(g.isOver(3)).toBe(true)
    const s = g.scores()
    expect(s.a).toBe(g.throwers.get('a')!.darts.reduce((x, d) => x + d.points, 0))
    expect(g.details().a).toContain('5/5')
  })

  it('時間到後放開不算；沒投的人 0 分（同分）', () => {
    const g = new DartThrowLogic(['a', 'b', 'c'], 35, seededRandom('r'))
    g.press('a', 0, 34)
    expect(g.release('a', 1000, 35)).toBeNull()
    expect(g.isOver(35)).toBe(true)
    expect(g.scores()).toEqual({ a: 0, b: 0, c: 0 })
  })
})
