import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { ARENA, BEAM_R, FlashlightLogic, HOLD, METEOR_VALUE, SPEED, starCount } from './logic'

const mk = (ids = ['a', 'b'], dur = 40) => new FlashlightLogic(ids, dur, seededRandom('t-040'))

/** 讓所有星星與流星清空，只留一顆指定位置的星 */
function only(g: FlashlightLogic, x: number, y: number, kind: 'star' | 'meteor' = 'star') {
  g.stars = [{ id: 999, kind, x, y, vx: 0, vy: 0, bornAt: 0, hold: new Map() }]
  g.nextMeteorAt = 1e9
}

function run(g: FlashlightLogic, from: number, secs: number, dt = 0.05) {
  const out = []
  let t = from
  for (let i = 0; i < Math.round(secs / dt); i++) {
    t += dt
    out.push(...g.step(dt, t))
  }
  return { out, t }
}

describe('040 夜空手電筒', () => {
  it('開局星星數依人數，且一開始不在任何光圈內', () => {
    for (const n of [2, 5, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const g = mk(ids)
      expect(g.stars.length).toBe(starCount(n))
      for (const s of g.stars) {
        for (const b of g.beams.values()) expect(Math.hypot(b.x - s.x, b.y - s.y)).toBeGreaterThan(BEAM_R)
      }
    }
  })

  it('光圈速度與傾斜成正比，y 往前傾畫面往上，且不會出界', () => {
    const g = mk()
    only(g, 100, 1000)
    const b = g.beams.get('a')!
    const x0 = b.x
    const y0 = b.y
    g.setTilt('a', 0.5, 1)
    g.step(0.1, 0.1)
    expect(b.x - x0).toBeCloseTo(0.5 * SPEED * 0.1)
    expect(y0 - b.y).toBeCloseTo(SPEED * 0.1)
    g.setTilt('a', 9, -9) // 超出範圍會被限制
    run(g, 0.1, 5)
    expect(b.x).toBe(ARENA.right)
    expect(b.y).toBe(ARENA.bottom)
    g.setTilt('ghost', 1, 1) // 不在名單的人忽略
  })

  it('連續照住 0.6 秒才收集，中途離開就歸零', () => {
    const g = mk()
    const a = g.beams.get('a')!
    const b = g.beams.get('b')!
    b.x = ARENA.left
    b.y = ARENA.top
    only(g, a.x, a.y)
    let r = run(g, 0, HOLD - 0.1)
    expect(r.out).toEqual([])
    // 移開再回來：進度歸零
    const sx = a.x
    a.x = sx + BEAM_R * 3
    g.step(0.05, r.t + 0.05)
    expect(g.progress(g.stars[0], 'a')).toBe(0)
    a.x = sx
    r = run(g, r.t + 0.05, HOLD - 0.1)
    expect(r.out).toEqual([])
    r = run(g, r.t, 0.15)
    expect(r.out.length).toBe(1)
    expect(r.out[0].playerId).toBe('a')
    expect(g.scores()).toEqual({ a: 1, b: 0 })
    // 收集後在別處冒出新的，數量不變（只有一顆 → 仍一顆，且不在光圈內）
    expect(g.stars.length).toBe(1)
    expect(Math.hypot(g.stars[0].x - a.x, g.stars[0].y - a.y)).toBeGreaterThan(BEAM_R)
  })

  it('兩人同時照同一顆：照得久的人拿到，光圈互不阻擋', () => {
    const g = mk()
    const a = g.beams.get('a')!
    const b = g.beams.get('b')!
    a.x = 900
    a.y = 500
    b.y = 500
    b.x = ARENA.right // 先在外面
    only(g, 960, 500)
    let r = run(g, 0, 0.2)
    b.x = 1000 // b 後到，光圈與 a 重疊也可以
    b.y = 500
    r = run(g, r.t, 0.45)
    expect(r.out.map((c) => c.playerId)).toEqual(['a'])
  })

  it('同時照滿同分時，名單順序在前者拿到', () => {
    const g = mk(['a', 'b'])
    g.beams.get('a')!.x = 960
    g.beams.get('a')!.y = 500
    g.beams.get('b')!.x = 960
    g.beams.get('b')!.y = 500
    only(g, 960, 500)
    const r = run(g, 0, 0.7)
    expect(r.out.length).toBe(1)
    expect(r.out[0].playerId).toBe('a')
  })

  it('流星 +3、會移動、時間到就消失，不會補新的一般星', () => {
    const g = mk()
    g.stars = []
    g.nextMeteorAt = 1e9
    const m = g.spawnMeteor(0)
    const x0 = m.x
    g.step(0.1, 0.1)
    expect(m.x).not.toBe(x0)
    const a = g.beams.get('a')!
    // 讓光圈跟著流星
    let t = 0.1
    const got = []
    for (let i = 0; i < 20; i++) {
      a.x = m.x
      a.y = m.y
      t += 0.05
      got.push(...g.step(0.05, t))
    }
    expect(got.length).toBe(1)
    expect(got[0].value).toBe(METEOR_VALUE)
    expect(g.scores().a).toBe(3)
    expect(g.stars.length).toBe(0)
    expect(g.details().a).toContain('🌠×1')

    const h = mk()
    h.stars = []
    h.nextMeteorAt = 1e9
    h.spawnMeteor(0)
    h.beams.forEach((b) => ((b.x = ARENA.left), (b.y = ARENA.top)))
    run(h, 0, 7, 0.1)
    expect(h.meteor()).toBeUndefined()
  })

  it('流星會定期出現', () => {
    const g = mk()
    g.beams.forEach((b) => ((b.x = ARENA.left), (b.y = ARENA.top)))
    let seen = 0
    let last = -1
    let t = 0
    for (let i = 0; i < 360; i++) {
      t += 0.1
      g.step(0.1, t)
      const m = g.meteor()
      if (m && m.id !== last) {
        seen++
        last = m.id
      }
    }
    expect(seen).toBeGreaterThanOrEqual(2)
  })

  it('時間到結束，之後不再移動或計分；沒收集的人同分 0', () => {
    const g = mk(['a', 'b'], 10)
    expect(g.isOver(9.9)).toBe(false)
    expect(g.isOver(10)).toBe(true)
    const a = g.beams.get('a')!
    only(g, a.x, a.y)
    const r = run(g, 10, 1)
    expect(r.out).toEqual([])
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    expect(g.details().b).toBe('⭐×0')
  })

  it('非數字輸入當作 0', () => {
    const g = mk()
    const a = g.beams.get('a')!
    const x0 = a.x
    g.setTilt('a', NaN, NaN)
    g.step(0.1, 0.1)
    expect(a.x).toBe(x0)
  })
})
