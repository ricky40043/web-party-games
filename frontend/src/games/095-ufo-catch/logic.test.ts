import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { ARENA, BEAM_COOLDOWN, BEAM_TIME, UfoCatchLogic } from './logic'
import { INTRO, hunterScore, planSegments, runnerScore } from './rounds'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const mk = (n = 4, dur = 60, seed = 't-095') => new UfoCatchLogic(ids(n), dur, seededRandom(seed))

function run(g: UfoCatchLogic, from: number, to: number, dt = 0.02, each?: (t: number) => void) {
  let t = from
  while (t < to - 1e-9) {
    t = Math.min(to, t + dt)
    each?.(t)
    g.step(dt, t)
  }
  return t
}

describe('095 飛碟抓人：分段輪替', () => {
  it('段數 = min(4, 人數)，每段主角不重複，時間切滿整回合', () => {
    for (const n of [2, 3, 4, 5, 8]) {
      const segs = planSegments(ids(n), 60, seededRandom('x'))
      expect(segs.length).toBe(Math.min(4, n))
      expect(new Set(segs.map((s) => s.hunterId)).size).toBe(segs.length)
      expect(segs[0].start).toBe(0)
      expect(segs[segs.length - 1].end).toBeCloseTo(60)
      for (const s of segs) expect(s.playStart - s.start).toBeCloseTo(INTRO)
    }
  })

  it('同一種子得到同樣的主角順序', () => {
    const a = planSegments(ids(6), 60, seededRandom('same')).map((s) => s.hunterId)
    const b = planSegments(ids(6), 60, seededRandom('same')).map((s) => s.hunterId)
    expect(a).toEqual(b)
  })

  it('換算分數限制在 0～100', () => {
    expect(hunterScore(3, 3)).toBe(100)
    expect(hunterScore(5, 3)).toBe(100)
    expect(hunterScore(0, 0)).toBe(0)
    expect(runnerScore(6.5, 13)).toBeCloseTo(50)
    expect(runnerScore(-1, 13)).toBe(0)
  })
})

describe('095 飛碟抓人：規則', () => {
  it('準備時間內不能動、不能放光束', () => {
    const g = mk(3)
    g.step(0.02, 0.02)
    const h = g.hunterId()!
    expect(g.phase(0.5)).toBe('intro')
    const r = g.aliveRunners()[0]
    const x0 = r.x
    g.setStick(r.id, 1, 0)
    run(g, 0.02, 1)
    expect(r.x).toBe(x0)
    expect(g.pressAction(h, 1)).toBe(false)
  })

  it('只有主角能放光束，且有冷卻', () => {
    const g = mk(3)
    run(g, 0, INTRO + 0.1)
    const h = g.hunterId()!
    const runner = g.aliveRunners()[0].id
    const t = INTRO + 0.1
    expect(g.pressAction(runner, t)).toBe(false)
    expect(g.pressAction(h, t)).toBe(true)
    expect(g.beamActive(t + 0.5)).toBe(true)
    expect(g.beamActive(t + BEAM_TIME + 0.01)).toBe(false)
    expect(g.pressAction(h, t + BEAM_TIME + 1)).toBe(false)
    expect(g.pressAction(h, t + BEAM_TIME + BEAM_COOLDOWN)).toBe(true)
  })

  it('搖桿 y 往上為正，逃跑方不會跑出場地；飛碟比逃跑方快', () => {
    const g = mk(2)
    run(g, 0, INTRO)
    const r = g.aliveRunners()[0]
    const h = g.hunterId()!
    const y0 = r.y
    g.setStick(r.id, 0, 1)
    run(g, INTRO, INTRO + 0.2)
    expect(r.y).toBeLessThan(y0)
    g.setStick(r.id, 1, -1)
    g.setStick(h, -1, 0)
    run(g, INTRO + 0.2, INTRO + 6)
    expect(r.x + r.r).toBeLessThanOrEqual(ARENA.right + 1e-6)
    expect(r.y + r.r).toBeLessThanOrEqual(ARENA.bottom + 1e-6)
    // 速度比較：從靜止各自直線跑 1 秒
    const g2 = mk(2)
    run(g2, 0, INTRO)
    const rr = g2.aliveRunners()[0]
    const ux0 = g2.ufo.x
    const rx0 = rr.x
    g2.setStick(g2.hunterId()!, 0, -1)
    g2.setStick(rr.id, 0, -1)
    const uy0 = g2.ufo.y
    const ry0 = rr.y
    run(g2, INTRO, INTRO + 0.5)
    expect(g2.ufo.y - uy0).toBeGreaterThan(rr.y - ry0)
    expect(ux0).toBeCloseTo(g2.ufo.x)
    expect(rx0).toBeCloseTo(rr.x)
  })

  it('光束圈內的逃跑方被抓到場邊；抓光就提早結束本段', () => {
    const g = mk(3)
    run(g, 0, INTRO + 0.05)
    const h = g.hunterId()!
    // 把兩個逃跑方都搬到飛碟正下方
    for (const r of g.aliveRunners()) {
      r.x = g.ufo.x + 20
      r.y = g.ufo.y
    }
    const t = INTRO + 0.05
    expect(g.pressAction(h, t)).toBe(true)
    const caught: string[] = []
    let closed = false
    let tt = t
    for (let i = 0; i < 5; i++) {
      tt += 0.02
      const ev = g.step(0.02, tt)
      caught.push(...ev.caught)
      if (ev.segmentClosed) closed = true
    }
    expect(caught.length).toBe(2)
    expect(g.bench.length).toBe(2)
    expect(closed).toBe(true)
    expect(g.phase(tt)).toBe('closed')
    // 主角本段 100 分，逃跑方幾乎 0 分
    const recs = g.ledger.records.get(h)!
    expect(recs[0]).toMatchObject({ role: 'hunter', count: 2, score: 100 })
    for (const r of g.runners.values()) {
      const rec = g.ledger.records.get(r.id)![0]
      expect(rec.role).toBe('runner')
      expect(rec.score).toBeLessThan(5)
    }
  })

  it('光束外的人不會被抓，存活到段尾拿滿分', () => {
    const g = mk(2, 60)
    run(g, 0, INTRO + 0.05)
    const h = g.hunterId()!
    const r = g.aliveRunners()[0]
    r.x = ARENA.left + 40
    r.y = ARENA.top + 40
    g.ufo.x = ARENA.right - 100
    g.ufo.y = ARENA.bottom - 100
    g.pressAction(h, INTRO + 0.05)
    run(g, INTRO + 0.05, 30.01)
    expect(g.ledger.records.get(r.id)![0].score).toBeCloseTo(100)
    expect(g.ledger.records.get(h)![0].score).toBe(0)
    // 進入第 2 段，換人當主角
    expect(g.hunterId()).toBe(r.id)
  })

  it('每人每段都有一筆紀錄，總分 = 各段相加；時間到結束', () => {
    for (const n of [2, 5, 8]) {
      const g = mk(n)
      run(g, 0, 60, 0.05)
      const sc = g.scores()
      expect(g.isOver(60)).toBe(true)
      expect(Object.keys(sc).length).toBe(n)
      for (const id of g.ids) {
        const recs = g.ledger.records.get(id)!
        expect(recs.length).toBe(Math.min(4, n))
        expect(sc[id]).toBeCloseTo(recs.reduce((s, r) => s + r.score, 0), 1)
      }
      // 沒人動也沒人放光束：全部逃跑方滿分、主角 0 分 → 當過主角的人少 100 分
      const hunters = new Set(g.segments.map((s) => s.hunterId))
      for (const id of g.ids) {
        const expected = (Math.min(4, n) - (hunters.has(id) ? 1 : 0)) * 100
        expect(sc[id]).toBeCloseTo(expected, 0)
      }
      for (const id of g.ids) expect(g.details()[id]).toMatch(new RegExp(`存活 .*・${sc[id]} 分$`))
    }
  })

  it('斷線時搖桿歸零；不在名單的人輸入無效', () => {
    const g = mk(2)
    run(g, 0, INTRO)
    const r = g.aliveRunners()[0]
    g.setStick(r.id, 1, 0)
    g.onDisconnected(r.id)
    const x0 = r.x
    run(g, INTRO, INTRO + 0.5)
    expect(r.x).toBeCloseTo(x0)
    g.setStick('ghost', 1, 1)
    expect(g.pressAction('ghost', INTRO + 1)).toBe(false)
  })

  it('一次跳過多段（卡頓）也會依序結算', () => {
    const g = mk(4)
    g.step(0.02, 0.02)
    g.step(59, 59.5)
    expect(g.cur).toBe(3)
    for (const id of g.ids) expect(g.ledger.records.get(id)!.length).toBe(3)
    g.finish()
    for (const id of g.ids) expect(g.ledger.records.get(id)!.length).toBe(4)
  })
})
