import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  BLOCKS,
  BOOST_COOLDOWN,
  MAP_H,
  MAP_W,
  POINTS_PER_FARE,
  ROAD,
  TaxiLogic,
  makeCrews,
  makeFares,
  splitInteger,
} from './logic'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)

function run(logic: TaxiLogic, seconds: number, from = 0, dt = 1 / 60) {
  let now = from
  for (let t = 0; t < seconds; t += dt) {
    now += dt
    logic.step(dt, now)
  }
  return now
}

describe('085-two-axis-taxi 分組', () => {
  it('2～8 人：兩人一組，奇數人最後一組 3 人，每人都有組', () => {
    const expected: Record<number, number[]> = {
      2: [2],
      3: [3],
      4: [2, 2],
      5: [2, 3],
      6: [2, 2, 2],
      7: [2, 2, 3],
      8: [2, 2, 2, 2],
    }
    for (let n = 2; n <= 8; n++) {
      const crews = makeCrews(ids(n), seededRandom(n))
      expect(crews.map((c) => c.members.length)).toEqual(expected[n])
      expect(crews.flatMap((c) => c.members).sort()).toEqual(ids(n).sort())
    }
  })

  it('同一個種子分組結果相同', () => {
    expect(makeCrews(ids(7), seededRandom(9))).toEqual(makeCrews(ids(7), seededRandom(9)))
  })

  it('角色：第一人管左右、第二人管上下、第三人喇叭', () => {
    const logic = new TaxiLogic(ids(3), 60, seededRandom(1))
    const [a, b, c] = logic.crews[0].members
    expect(logic.role.get(a)).toBe('x')
    expect(logic.role.get(b)).toBe('y')
    expect(logic.role.get(c)).toBe('horn')
    expect(logic.axesOf(a)).toEqual(['x'])
    expect(logic.axesOf(b)).toEqual(['y'])
    expect(logic.axesOf(c)).toEqual([])
  })
})

describe('085-two-axis-taxi 乘客序列與地圖', () => {
  it('乘客上車點與目的地都在路上，不會在建築裡', () => {
    const fares = makeFares(60, seededRandom(3))
    for (const f of fares) {
      for (const s of [f.from, f.to]) {
        expect(s.x).toBeGreaterThanOrEqual(0)
        expect(s.x).toBeLessThanOrEqual(MAP_W)
        expect(s.y).toBeGreaterThanOrEqual(0)
        expect(s.y).toBeLessThanOrEqual(MAP_H)
        for (const r of BLOCKS) {
          const inside = s.x > r.x && s.x < r.x + r.w && s.y > r.y && s.y < r.y + r.h
          expect(inside).toBe(false)
        }
      }
    }
  })

  it('街區之間留有路寬', () => {
    for (const r of BLOCKS) {
      expect(r.w).toBeGreaterThan(0)
      expect(r.h).toBeGreaterThan(0)
    }
    expect(BLOCKS[0].x).toBe(ROAD)
  })

  it('所有組別共用同一串乘客', () => {
    const logic = new TaxiLogic(ids(8), 60, seededRandom(5))
    const firsts = logic.cabs.map((c) => logic.currentFare(c))
    expect(new Set(firsts).size).toBe(1)
  })
})

describe('085-two-axis-taxi 駕駛', () => {
  it('左右玩家只影響 x、上下玩家只影響 y（搖桿另一軸被忽略）', () => {
    const logic = new TaxiLogic(ids(2), 60, seededRandom(2))
    const cab = logic.cabs[0]
    const [xp, yp] = cab.team.members
    const sx = cab.body.x
    const sy = cab.body.y
    // 左右玩家把搖桿往右上推：只有往右
    logic.setStick(xp, 1, 1)
    run(logic, 0.3)
    expect(cab.body.x).toBeGreaterThan(sx + 20)
    expect(cab.body.y).toBeCloseTo(sy, 5)
    // 上下玩家往右上推：只有往上（畫面 y 變小）
    logic.setStick(xp, 0, 0)
    // 回到路口再測上下
    cab.body.x = sx
    cab.body.y = sy
    cab.body.vx = 0
    cab.body.vy = 0
    logic.setStick(yp, 1, 1)
    run(logic, 0.3, 3)
    expect(cab.body.y).toBeLessThan(sy - 20)
    expect(cab.body.x).toBeCloseTo(sx, 5)
  })

  it('撞到建築與邊界會被擋住', () => {
    const logic = new TaxiLogic(ids(2), 60, seededRandom(2))
    const cab = logic.cabs[0]
    const [xp, yp] = cab.team.members
    logic.setStick(xp, -1, 0)
    logic.setStick(yp, 0, 1)
    run(logic, 6)
    expect(cab.body.x).toBeGreaterThanOrEqual(cab.body.r - 0.01)
    expect(cab.body.y).toBeGreaterThanOrEqual(cab.body.r - 0.01)
    // 從路口往下開到街區旁：不會穿進建築
    for (const r of BLOCKS) {
      const nx = Math.max(r.x, Math.min(cab.body.x, r.x + r.w))
      const ny = Math.max(r.y, Math.min(cab.body.y, r.y + r.h))
      expect(Math.hypot(cab.body.x - nx, cab.body.y - ny)).toBeGreaterThanOrEqual(cab.body.r - 0.5)
    }
  })

  it('載到乘客再送到目的地 +1，換下一位', () => {
    const logic = new TaxiLogic(ids(2), 60, seededRandom(4))
    const cab = logic.cabs[0]
    const fare = logic.currentFare(cab)
    cab.body.x = fare.from.x
    cab.body.y = fare.from.y
    let ev = logic.step(1 / 60, 1)
    expect(ev.picks).toEqual([cab.team.id])
    expect(cab.carrying).toBe(true)
    // 還沒到目的地不算
    ev = logic.step(1 / 60, 1.1)
    expect(ev.deliveries).toEqual([])
    cab.body.x = fare.to.x
    cab.body.y = fare.to.y
    ev = logic.step(1 / 60, 2)
    expect(ev.deliveries).toEqual([cab.team.id])
    expect(cab.delivered).toBe(1)
    expect(cab.carrying).toBe(false)
    expect(logic.currentFare(cab)).toBe(logic.fares[1])
  })

  it('沒載人時經過目的地不算', () => {
    const logic = new TaxiLogic(ids(2), 60, seededRandom(4))
    const cab = logic.cabs[0]
    const fare = logic.currentFare(cab)
    cab.body.x = fare.to.x
    cab.body.y = fare.to.y
    logic.step(1 / 60, 1)
    expect(cab.delivered).toBe(0)
  })

  it('喇叭加速：3 人組只有喇叭手能按，有冷卻', () => {
    const logic = new TaxiLogic(ids(3), 60, seededRandom(1))
    const [a, , c] = logic.crews[0].members
    expect(logic.boost(a, 1)).toBe(false)
    expect(logic.boost(c, 1)).toBe(true)
    expect(logic.isBoosting(logic.cabs[0], 1.5)).toBe(true)
    expect(logic.boost(c, 2)).toBe(false)
    expect(logic.boost(c, 1 + BOOST_COOLDOWN)).toBe(true)
    expect(logic.activeTime.get(c)).toBeGreaterThan(0)
  })

  it('2 人組兩人都能按加速', () => {
    const logic = new TaxiLogic(ids(2), 60, seededRandom(1))
    const [a] = logic.crews[0].members
    expect(logic.boost(a, 1)).toBe(true)
  })

  it('負責的人斷線時隊友接手該軸，搖桿歸零', () => {
    const logic = new TaxiLogic(ids(2), 60, seededRandom(1))
    const [a, b] = logic.crews[0].members
    logic.setStick(a, 1, 0)
    logic.onDisconnected(a)
    expect(logic.stick.get(a)).toEqual({ x: 0, y: 0 })
    expect(logic.axesOf(b)).toEqual(['x', 'y'])
    logic.onReconnected(a)
    expect(logic.axesOf(b)).toEqual(['y'])
  })
})

describe('085-two-axis-taxi 計分', () => {
  it('splitInteger 總和固定、依權重分配', () => {
    expect(splitInteger(30, [1, 1, 1])).toEqual([10, 10, 10])
    expect(splitInteger(10, [1, 1, 1]).reduce((a, b) => a + b)).toBe(10)
    expect(splitInteger(10, [3, 1])).toEqual([8, 2])
    expect(splitInteger(10, [0, 0])).toEqual([5, 5])
    expect(splitInteger(0, [1, 2])).toEqual([0, 0])
  })

  it('個人分數依操作時間占比、組內總和 = 載客數 × 10', () => {
    const logic = new TaxiLogic(ids(4), 60, seededRandom(6))
    const [c1, c2] = logic.cabs
    const [x1, y1] = c1.team.members
    logic.setStick(x1, 1, 0)
    logic.setStick(y1, 0, 0.5)
    run(logic, 1)
    logic.setStick(y1, 0, 0)
    run(logic, 2, 1)
    c1.delivered = 3
    c2.delivered = 1
    const s = logic.scores()
    expect(s[x1] + s[y1]).toBe(3 * POINTS_PER_FARE)
    expect(s[x1]).toBeGreaterThan(s[y1])
    const [x2, y2] = c2.team.members
    expect(s[x2] + s[y2]).toBe(POINTS_PER_FARE)
    expect(s[x2]).toBe(5) // 沒人操作就平分
    expect(Object.keys(s).sort()).toEqual(ids(4).sort())
    const tm = logic.teamMap()
    expect(tm[x1]).toBe(c1.team.id)
    expect(tm[x2]).toBe(c2.team.id)
  })

  it('同載客數同名次；時間到才結束', () => {
    const logic = new TaxiLogic(ids(6), 60, seededRandom(6))
    logic.cabs[0].delivered = 2
    logic.cabs[1].delivered = 2
    logic.cabs[2].delivered = 1
    expect(logic.rankOf(logic.cabs[0])).toBe(1)
    expect(logic.rankOf(logic.cabs[1])).toBe(1)
    expect(logic.rankOf(logic.cabs[2])).toBe(3)
    expect(logic.isOver(59.9)).toBe(false)
    expect(logic.isOver(60)).toBe(true)
  })

  it('只有 1 組時 details 顯示挑戰目標', () => {
    const logic = new TaxiLogic(ids(2), 60, seededRandom(6))
    const d = logic.details()
    expect(Object.values(d)[0]).toContain('目標')
    logic.cabs[0].delivered = 99
    expect(Object.values(logic.details())[0]).toContain('達成目標')
  })
})
