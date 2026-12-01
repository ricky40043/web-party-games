import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import { BalanceTrayLogic, CUP_R, makeDrops, makeGusts, MAX_ANGLE, TRAY_R, type Gust } from './logic'

const DROPS = makeDrops(() => 0, 40) // 全部放在正中央

function run(g: BalanceTrayLogic, from: number, to: number, each?: (t: number) => void) {
  let t = from
  const dt = 1 / 60
  while (t < to - 1e-9) {
    t = Math.min(to, t + dt)
    each?.(t)
    g.step(dt, t)
  }
  return t
}

describe('038 平衡托盤', () => {
  it('陣風序列與補杯位置由種子決定，所有人一樣', () => {
    expect(makeGusts(seededRandom('a'), 40)).toEqual(makeGusts(seededRandom('a'), 40))
    const gusts = makeGusts(seededRandom('b'), 40)
    expect(gusts.length).toBeGreaterThanOrEqual(4)
    gusts.forEach((g) => expect(g.at).toBeLessThan(40))
    const drops = makeDrops(seededRandom('c'), 40)
    expect(drops.map((d) => d.at)).toEqual([8, 16, 24, 32])
    drops.forEach((d) => expect(Math.hypot(d.x, d.y)).toBeLessThanOrEqual(0.35))
  })

  it('托盤水平、沒有風：杯子不動，每秒加上杯數，每 8 秒多一杯', () => {
    const g = new BalanceTrayLogic(['a'], 40, [], DROPS)
    run(g, 0, 7.9)
    expect(g.trays.get('a')!.cups.length).toBe(1)
    expect(g.trays.get('a')!.score).toBeCloseTo(7.9, 1)
    run(g, 7.9, 8.5)
    expect(g.trays.get('a')!.cups.length).toBe(2)
    // 兩個杯子放在同一點會被推開
    const [p, q] = g.trays.get('a')!.cups
    expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(CUP_R * 2 - 1e-6)
  })

  it('杯子往低的一邊加速滑動（∝ sin 角度），滑出邊緣掉落，全掉光就出局', () => {
    const g = new BalanceTrayLogic(['a', 'b'], 40, [], DROPS)
    g.tilt('a', 1, 0)
    g.tilt('b', 0, 1) // 往前傾 → 杯子往畫面上方滑
    run(g, 0, 0.5)
    const a = g.trays.get('a')!
    const b = g.trays.get('b')!
    expect(a.cups[0].vx).toBeGreaterThan(0)
    expect(a.angX).toBeGreaterThan(0)
    expect(a.angX).toBeLessThanOrEqual(MAX_ANGLE)
    expect(b.cups[0].vy).toBeLessThan(0)
    const outs: string[] = []
    let t = 0.5
    for (let k = 0; k < 600 && outs.length < 2; k++) {
      t += 1 / 60
      outs.push(...g.step(1 / 60, t).out)
    }
    expect(outs.sort()).toEqual(['a', 'b'])
    expect(a.cups.length).toBe(0)
    expect(a.fallen.length).toBe(1)
    expect(Math.hypot(a.fallen[0].x, a.fallen[0].y)).toBeGreaterThan(TRAY_R)
    expect(g.isOver(t)).toBe(true)
    // 出局後不再補杯、不再得分
    const s = a.score
    g.step(1 / 60, 9)
    expect(a.cups.length).toBe(0)
    expect(a.score).toBe(s)
  })

  it('陣風會推動杯子，所有人同時受到同一陣', () => {
    const gust: Gust = { at: 1, dur: 1, ax: 1, ay: 0 }
    const g = new BalanceTrayLogic(['a', 'b'], 40, [gust], DROPS)
    expect(g.gustAt(0.5).active).toBe(false)
    expect(g.gustAt(1.5).active).toBe(true)
    run(g, 0, 2)
    expect(g.trays.get('a')!.cups[0].x).toBeGreaterThan(0.05)
    expect(g.trays.get('a')!.cups[0].x).toBeCloseTo(g.trays.get('b')!.cups[0].x)
  })

  it('反方向傾斜可以抵銷陣風', () => {
    const gust: Gust = { at: 0, dur: 4, ax: 0.8, ay: 0 }
    const g = new BalanceTrayLogic(['calm', 'fight'], 40, [gust], DROPS)
    run(g, 0, 4, () => {
      const c = g.trays.get('fight')!.cups[0]
      // 簡單 PD 控制：杯子往右跑就往左傾
      g.tilt('fight', -(c.x * 4 + c.vx * 2), 0)
    })
    expect(g.trays.get('calm')!.cups.length).toBe(0)
    expect(g.trays.get('fight')!.cups.length).toBe(1)
  })

  it('計分：存活越久、杯子越多分數越高；同樣表現同分', () => {
    const g = new BalanceTrayLogic(['a', 'b', 'c'], 40, [], DROPS)
    g.tilt('c', 1, 0)
    run(g, 0, 40)
    const s = g.scores()
    expect(s.a).toBe(s.b)
    // 0～8 秒 1 杯、8～16 2 杯、16～24 3 杯、24～32 4 杯、32～40 5 杯 → 120
    expect(s.a).toBeCloseTo(120, 0)
    expect(s.c).toBeLessThan(s.a)
    expect(g.isOver(40)).toBe(true)
    expect(g.details().a).toContain('剩 5 杯')
    expect(g.details().c).toContain('出局')
  })

  it('輸入亂值被夾住，斷線歸零，未知玩家忽略', () => {
    const g = new BalanceTrayLogic(['a'], 40, [], DROPS)
    g.tilt('a', 5, 'x')
    expect(g.trays.get('a')!.tx).toBe(1)
    expect(g.trays.get('a')!.ty).toBe(0)
    g.release('a')
    expect(g.trays.get('a')!.tx).toBe(0)
    g.tilt('ghost', 1, 1)
    expect(g.trays.size).toBe(1)
  })
})
