import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { ARENA, CAGE_R, CageCatchLogic, DROP_TIME, RETRACT_TIME, SHADOW_START_R } from './logic'
import { INTRO, planSegments } from './rounds'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const mk = (n = 4, dur = 60, seed = 't-100') => new CageCatchLogic(ids(n), dur, seededRandom(seed))

function run(g: CageCatchLogic, from: number, to: number, dt = 0.02) {
  let t = from
  const caught: string[] = []
  while (t < to - 1e-9) {
    t = Math.min(to, t + dt)
    caught.push(...g.step(dt, t).caught)
  }
  return caught
}

describe('100 吊籠捕手', () => {
  it('段數 = min(4, 人數)、主角輪替不重複', () => {
    for (const n of [2, 3, 6, 8]) {
      const segs = planSegments(ids(n), 60, seededRandom('c'))
      expect(segs.length).toBe(Math.min(4, n))
      expect(new Set(segs.map((s) => s.hunterId)).size).toBe(segs.length)
    }
  })

  it('準備時間不能放吊籠；只有主角能放，收回前不能再放', () => {
    const g = mk(3)
    run(g, 0, 0.5)
    const h = g.hunterId()!
    expect(g.pressAction(h, 0.5)).toBe(false)
    run(g, 0.5, INTRO + 0.1)
    const t = INTRO + 0.1
    const runner = g.aliveRunners()[0].id
    expect(g.pressAction(runner, t)).toBe(false)
    expect(g.pressAction(h, t)).toBe(true)
    expect(g.pressAction(h, t + DROP_TIME + 0.5)).toBe(false)
    expect(g.canDrop(t + DROP_TIME + RETRACT_TIME)).toBe(true)
  })

  it('落點陰影由大縮小到吊籠大小', () => {
    const g = mk(2)
    run(g, 0, INTRO + 0.1)
    g.pressAction(g.hunterId()!, INTRO + 0.1)
    expect(g.shadowRadius(INTRO + 0.1)).toBeCloseTo(SHADOW_START_R)
    const mid = g.shadowRadius(INTRO + 0.1 + DROP_TIME / 2)
    expect(mid).toBeLessThan(SHADOW_START_R)
    expect(mid).toBeGreaterThan(CAGE_R)
    expect(g.shadowRadius(INTRO + 0.1 + DROP_TIME - 1e-6)).toBeCloseTo(CAGE_R, 0)
  })

  it('吊籠鎖定在按下時的位置，落地時籠內的人出局、籠外的人沒事', () => {
    const g = mk(3)
    run(g, 0, INTRO + 0.02)
    const h = g.hunterId()!
    const [a, b] = g.aliveRunners()
    a.x = g.aim.x + 40
    a.y = g.aim.y
    b.x = g.aim.x + CAGE_R + 200
    b.y = g.aim.y
    const t = INTRO + 0.02
    g.pressAction(h, t)
    const cx = g.cage!.x
    g.setStick(h, 1, 0) // 放下後準心移動不影響落點
    const before = run(g, t, t + DROP_TIME - 0.1)
    expect(before).toEqual([])
    const caught = run(g, t + DROP_TIME - 0.1, t + DROP_TIME + 0.05)
    expect(g.cage!.x).toBe(cx)
    expect(caught).toEqual([a.id])
    expect(g.bench).toEqual([a.id])
    expect(b.caughtAt).toBeNull()
    expect(a.caughtAt).toBeCloseTo(t + DROP_TIME)
  })

  it('落下途中跑出陰影就能逃掉', () => {
    const g = mk(2)
    run(g, 0, INTRO + 0.02)
    const h = g.hunterId()!
    const r = g.aliveRunners()[0]
    r.x = g.aim.x
    r.y = g.aim.y
    g.pressAction(h, INTRO + 0.02)
    g.setStick(r.id, 1, 0)
    const caught = run(g, INTRO + 0.02, INTRO + DROP_TIME + 0.2)
    expect(caught).toEqual([])
    expect(r.x - g.cage!.x).toBeGreaterThanOrEqual(CAGE_R)
  })

  it('抓光逃跑方就提早結束本段，主角 100 分', () => {
    const g = mk(2)
    run(g, 0, INTRO + 0.02)
    const h = g.hunterId()!
    const r = g.aliveRunners()[0]
    r.x = g.aim.x
    r.y = g.aim.y
    g.pressAction(h, INTRO + 0.02)
    run(g, INTRO + 0.02, INTRO + DROP_TIME + 0.1)
    expect(g.phase(INTRO + DROP_TIME + 0.1)).toBe('closed')
    expect(g.ledger.records.get(h)![0]).toMatchObject({ role: 'hunter', count: 1, score: 100 })
    expect(g.ledger.records.get(r.id)![0].score).toBeLessThan(10)
    // 下一段換對方當主角
    run(g, INTRO + DROP_TIME + 0.1, 30.05)
    expect(g.hunterId()).toBe(r.id)
  })

  it('不動也不放籠：逃跑方每段 100 分；總分 = 各段相加；時間到結束', () => {
    for (const n of [2, 4, 7]) {
      const g = mk(n)
      run(g, 0, 60, 0.05)
      const sc = g.scores()
      expect(g.isOver(60)).toBe(true)
      expect(Object.keys(sc).length).toBe(n)
      const hunters = new Set(g.segments.map((s) => s.hunterId))
      for (const id of g.ids) {
        expect(g.ledger.records.get(id)!.length).toBe(Math.min(4, n))
        expect(sc[id]).toBeCloseTo((Math.min(4, n) - (hunters.has(id) ? 1 : 0)) * 100, 0)
      }
    }
  })

  it('斷線時搖桿歸零；不會跑出場地', () => {
    const g = mk(2)
    run(g, 0, INTRO)
    const r = g.aliveRunners()[0]
    g.setStick(r.id, -1, -1)
    run(g, INTRO, INTRO + 5)
    expect(r.x - r.r).toBeGreaterThanOrEqual(ARENA.left - 1e-6)
    expect(r.y + r.r).toBeLessThanOrEqual(ARENA.bottom + 1e-6)
    g.onDisconnected(r.id)
    const x0 = r.x
    run(g, INTRO + 5, INTRO + 5.5)
    expect(Math.abs(r.x - x0)).toBeLessThan(30) // 只剩慣性滑行
  })

  it('細節文字含抓人數與存活秒數', () => {
    const g = mk(3)
    run(g, 0, 60, 0.1)
    const d = g.details()
    const h = g.segments[0].hunterId
    expect(d[h]).toContain('抓 0 人')
    for (const id of g.ids) expect(d[id]).toMatch(new RegExp(`・${g.scores()[id]} 分$`))
    expect(d[h]).toContain('存活')
  })
})
