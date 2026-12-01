import { describe, expect, it } from 'vitest'
import { BOMB_PENALTY, FruitLogic, GRAVITY, LAUNCH_Y, MAX_BONUS, itemPos, makeSchedule, segDist, type Item } from './logic'

const seq = () => {
  let i = 0
  return () => (i++ * 0.618) % 1
}

/** 在 t=0 出場、t=1 時正好在 (x, 0.5) 的物件 */
function itemAt(id: number, x: number, bomb = false): Item {
  // y(1) = LAUNCH_Y + vy + G/2 = 0.5
  const vy = 0.5 - LAUNCH_Y - GRAVITY / 2
  return { id, t0: 0, x0: x, vx: 0, vy, bomb, kind: bomb ? '💣' : '🍎', tEnd: 3 }
}

function game(items: Item[]) {
  const L = new FruitLogic(['a', 'b'], seq(), 30)
  L.items = items
  return L
}

describe('044 水果切切：物理與出場', () => {
  it('拋物線：往上飛再落下，tEnd 時落回果盤下方', () => {
    const it0 = makeSchedule(seq(), 30)[0]
    const top = itemPos(it0, it0.t0 + -it0.vy / GRAVITY)
    expect(top.y).toBeGreaterThan(0.05)
    expect(top.y).toBeLessThan(0.5)
    expect(itemPos(it0, it0.tEnd).y).toBeGreaterThan(1)
  })

  it('序列共用：同種子同序列；整場都有水果、有炸彈，且全在時間內出場', () => {
    const a = makeSchedule(seq(), 30)
    const b = makeSchedule(seq(), 30)
    expect(a).toEqual(b)
    expect(a.length).toBeGreaterThan(30)
    expect(a.some((x) => x.bomb)).toBe(true)
    expect(a.filter((x) => x.bomb).length).toBeLessThan(a.length / 3)
    expect(a.every((x) => x.t0 < 30 && x.x0 > 0.1 && x.x0 < 0.9)).toBe(true)
    const L = new FruitLogic(['a', 'b'], seq(), 30)
    expect(L.items).toEqual(a)
  })

  it('點到線段距離', () => {
    expect(segDist({ x: 0.5, y: 0.1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(0.1)
    expect(segDist({ x: 2, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(1)
  })
})

describe('044 水果切切：刀光', () => {
  it('快速劃過水果才切開 +1；慢慢拖不算', () => {
    const L = game([itemAt(0, 0.5)])
    L.penDown('a', { x: 0.3, y: 0.5 }, 1000, 1)
    const slow = L.swipe('a', { x: 0.7, y: 0.5 }, true, 1000 + 240, 1) // 0.4 / 0.24s ≈ 1.67 → 算
    expect(slow.blade).toBe(true)
    expect(slow.cuts.length).toBe(1)
    expect(L.slicers.get('a')!.score).toBe(1)
    L.penDown('b', { x: 0.45, y: 0.5 }, 1000, 1)
    const r = L.swipe('b', { x: 0.55, y: 0.5 }, true, 1000 + 200, 1) // 0.1 / 0.2s = 0.5 → 太慢
    expect(r.blade).toBe(false)
    expect(L.slicers.get('b')!.score).toBe(0)
  })

  it('同一顆只能切一次；每人切自己的（互不影響）', () => {
    const L = game([itemAt(0, 0.5)])
    for (const id of ['a', 'b']) {
      L.penDown(id, { x: 0.2, y: 0.5 }, 0, 1)
      L.swipe(id, { x: 0.8, y: 0.5 }, true, 40, 1)
      L.swipe(id, { x: 0.2, y: 0.5 }, true, 80, 1)
    }
    expect(L.scores()).toEqual({ a: 1, b: 1 })
  })

  it('沒經過水果、不同筆畫之間、間隔太久都不算', () => {
    const L = game([itemAt(0, 0.5)])
    L.penDown('a', { x: 0.2, y: 0.9 }, 0, 1)
    expect(L.swipe('a', { x: 0.8, y: 0.9 }, true, 40, 1).cuts.length).toBe(0)
    // 放開再從另一頭按下：不和上一筆連線
    L.swipe('a', { x: 0.8, y: 0.9 }, false, 60, 1)
    L.penDown('a', { x: 0.2, y: 0.5 }, 80, 1)
    expect(L.swipe('a', { x: 0.25, y: 0.5 }, true, 400, 1).cuts.length).toBe(0) // 間隔 320ms
    expect(L.slicers.get('a')!.score).toBe(0)
    // 還沒出場或已落下的不能切
    expect(L.active(5).length).toBe(0)
  })

  it('一刀切多個有連段加成', () => {
    const L = game([itemAt(0, 0.3), itemAt(1, 0.5), itemAt(2, 0.7)])
    L.penDown('a', { x: 0.1, y: 0.5 }, 0, 1)
    const r = L.swipe('a', { x: 0.9, y: 0.5 }, true, 40, 1)
    expect(r.cuts.map((c) => c.combo)).toEqual([1, 2, 3])
    expect(r.cuts.map((c) => c.item.id)).toEqual([0, 1, 2])
    expect(L.slicers.get('a')!.score).toBe(1 + 2 + 3)
    expect(L.slicers.get('a')!.bestCombo).toBe(3)
  })

  it(`連段加成最多 +${MAX_BONUS}`, () => {
    const L = game(Array.from({ length: 6 }, (_, k) => itemAt(k, 0.2 + k * 0.12)))
    L.penDown('a', { x: 0.05, y: 0.5 }, 0, 1)
    const r = L.swipe('a', { x: 0.95, y: 0.5 }, true, 40, 1)
    expect(r.cuts.map((c) => c.points)).toEqual([1, 2, 3, 4, 4, 4])
  })

  it(`切到炸彈 −${BOMB_PENALTY} 並中斷連段，分數可為負`, () => {
    const L = game([itemAt(0, 0.3), itemAt(1, 0.5, true), itemAt(2, 0.7)])
    L.penDown('a', { x: 0.1, y: 0.5 }, 0, 1)
    const r = L.swipe('a', { x: 0.9, y: 0.5 }, true, 40, 1)
    expect(r.bomb).toBe(true)
    expect(r.cuts.map((c) => c.points)).toEqual([1, 1])
    expect(L.slicers.get('a')!.score).toBe(1 - BOMB_PENALTY + 1)
    expect(L.details().a).toContain('炸 1 次')
  })

  it('斷線收刀；時間到結束、不再計分；同分同分數', () => {
    const L = game([itemAt(0, 0.5)])
    L.penDown('a', { x: 0.2, y: 0.5 }, 0, 1)
    L.release('a')
    expect(L.swipe('a', { x: 0.8, y: 0.5 }, true, 40, 1).blade).toBe(false)
    expect(L.isOver(29.9)).toBe(false)
    expect(L.isOver(30)).toBe(true)
    L.penDown('b', { x: 0.2, y: 0.5 }, 0, 30)
    expect(L.swipe('b', { x: 0.8, y: 0.5 }, true, 40, 30).blade).toBe(false)
    expect(L.scores()).toEqual({ a: 0, b: 0 })
  })
})
