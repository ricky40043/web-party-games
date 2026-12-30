import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { CRATE_W, CraneBlameLogic, FALL_TIME, HIT_COST, HIT_TARGET, PLAT, RELOAD, RUNNER_R, STUN } from './logic'
import { INTRO, planSegments } from './rounds'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const mk = (n = 4, dur = 60, seed = 't-098') => new CraneBlameLogic(ids(n), dur, seededRandom(seed))

function run(g: CraneBlameLogic, from: number, to: number, dt = 0.02) {
  let t = from
  const hits: string[] = []
  while (t < to - 1e-9) {
    t = Math.min(to, t + dt)
    hits.push(...g.step(dt, t).hits)
  }
  return hits
}

describe('098 起重機危機', () => {
  it('段數 = min(4, 人數)、主角輪替不重複；逃跑方開局在平台內不重疊', () => {
    for (const n of [2, 3, 5, 8]) {
      expect(planSegments(ids(n), 60, seededRandom('k')).length).toBe(Math.min(4, n))
      const g = mk(n)
      g.step(0.02, 0.02)
      const xs = [...g.runners.values()].map((r) => r.x)
      expect(xs.length).toBe(n - 1)
      for (const x of xs) {
        expect(x).toBeGreaterThanOrEqual(PLAT.left + RUNNER_R)
        expect(x).toBeLessThanOrEqual(PLAT.right - RUNNER_R)
      }
    }
  })

  it('只有主角能放木箱、準備時間不行，放完要等 RELOAD', () => {
    const g = mk(3)
    run(g, 0, 0.5)
    const h = g.hunterId()!
    expect(g.pressAction(h, 0.5)).toBe(false)
    run(g, 0.5, INTRO + 0.1)
    const t = INTRO + 0.1
    expect(g.pressAction([...g.runners.keys()][0], t)).toBe(false)
    expect(g.pressAction(h, t)).toBe(true)
    expect(g.pressAction(h, t + RELOAD - 0.05)).toBe(false)
    expect(g.pressAction(h, t + RELOAD)).toBe(true)
  })

  it('吊鉤與逃跑方依搖桿左右移動，不會出界', () => {
    const g = mk(2)
    run(g, 0, INTRO)
    const h = g.hunterId()!
    const r = [...g.runners.values()][0]
    const hx = g.hookX
    const rx = r.x
    g.setStick(h, -1)
    g.setStick(r.id, 1)
    run(g, INTRO, INTRO + 0.3)
    expect(g.hookX).toBeLessThan(hx)
    expect(r.x).toBeGreaterThan(rx)
    run(g, INTRO + 0.3, INTRO + 6)
    expect(g.hookX - CRATE_W / 2).toBeGreaterThanOrEqual(PLAT.left - 1e-6)
    expect(r.x + RUNNER_R).toBeLessThanOrEqual(PLAT.right + 1e-6)
  })

  it('木箱在按下時的位置落下，落地前不算，落地瞬間範圍內的人被砸、暈眩不能動', () => {
    const g = mk(3)
    run(g, 0, INTRO + 0.02)
    const h = g.hunterId()!
    const [a, b] = [...g.runners.values()]
    a.x = g.hookX + 30
    b.x = g.hookX + CRATE_W / 2 + RUNNER_R + 50
    const t = INTRO + 0.02
    g.pressAction(h, t)
    g.setStick(h, 1) // 吊鉤移走不影響已放下的木箱
    expect(run(g, t, t + FALL_TIME - 0.05)).toEqual([])
    expect(run(g, t + FALL_TIME - 0.05, t + FALL_TIME + 0.05)).toEqual([a.id])
    expect(a.hits).toBe(1)
    expect(b.hits).toBe(0)
    expect(g.isStunned(a.id, t + FALL_TIME + 1)).toBe(true)
    const x0 = a.x
    g.setStick(a.id, 1)
    run(g, t + FALL_TIME + 0.05, t + FALL_TIME + 1)
    expect(a.x).toBeCloseTo(x0)
    run(g, t + FALL_TIME + 1, t + FALL_TIME + STUN + 0.3)
    expect(a.x).toBeGreaterThan(x0)
  })

  it('暈眩中再被砸不重複計算；暈完可以再被砸', () => {
    const g = mk(2)
    run(g, 0, INTRO + 0.02)
    const h = g.hunterId()!
    const r = [...g.runners.values()][0]
    r.x = g.hookX
    let t = INTRO + 0.02
    g.pressAction(h, t)
    run(g, t, t + RELOAD)
    t += RELOAD
    r.x = g.hookX
    g.pressAction(h, t) // 落地時 r 仍在暈眩
    run(g, t, t + RELOAD)
    expect(r.hits).toBe(1)
    t += RELOAD
    r.x = g.hookX
    g.pressAction(h, t)
    run(g, t, t + FALL_TIME + 0.1)
    expect(r.hits).toBe(2)
  })

  it('計分：逃跑方每被砸一次少 HIT_COST 秒；主角砸中 逃跑方×HIT_TARGET 次就滿分', () => {
    const g = mk(2, 60)
    run(g, 0, INTRO + 0.02)
    const h = g.hunterId()!
    const r = [...g.runners.values()][0]
    let t = INTRO + 0.02
    for (let k = 0; k < HIT_TARGET; k++) {
      r.x = g.hookX
      g.pressAction(h, t)
      run(g, t, t + STUN + 0.5)
      t += STUN + 0.5
    }
    expect(r.hits).toBe(HIT_TARGET)
    run(g, t, 30.05)
    const playLen = 30 - INTRO
    expect(g.ledger.records.get(h)![0]).toMatchObject({ role: 'hunter', count: HIT_TARGET, score: 100 })
    expect(g.ledger.records.get(r.id)![0].score).toBeCloseTo(((playLen - HIT_TARGET * HIT_COST) / playLen) * 100)
    expect(g.hunterId()).toBe(r.id)
  })

  it('沒人被砸：逃跑方每段 100 分；總分 = 各段相加；時間到結束', () => {
    for (const n of [2, 4, 8]) {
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
      for (const id of g.ids) expect(g.details()[id]).toMatch(new RegExp(`被砸 0 次・${sc[id]} 分$`))
    }
  })

  it('斷線時搖桿歸零；名單外輸入無效', () => {
    const g = mk(2)
    run(g, 0, INTRO)
    const r = [...g.runners.values()][0]
    g.setStick(r.id, 1)
    g.onDisconnected(r.id)
    const x0 = r.x
    run(g, INTRO, INTRO + 0.5)
    expect(r.x).toBeCloseTo(x0)
    g.setStick('ghost', 1)
    expect(g.pressAction('ghost', INTRO + 1)).toBe(false)
  })
})
