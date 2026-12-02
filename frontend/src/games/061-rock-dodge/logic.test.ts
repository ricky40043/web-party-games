import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { ARENA, PLAYER_R, ROCK_RADIUS, RockDodgeLogic, SURVIVOR_BONUS, WARN_MAX, WARN_MIN } from './logic'

const mk = (ids = ['a', 'b'], dur = 60, seed = 't-061') => new RockDodgeLogic(ids, dur, seededRandom(seed))

function run(g: RockDodgeLogic, from: number, secs: number, dt = 0.05) {
  let t = from
  const allImpacts = []
  const allSpawned = []
  const steps = Math.round(secs / dt)
  for (let i = 0; i < steps; i++) {
    t += dt
    const r = g.step(dt, t)
    allImpacts.push(...r.impacts)
    allSpawned.push(...r.spawned)
    if (r.ended) break
  }
  return { t, impacts: allImpacts, spawned: allSpawned }
}

describe('061 落石閃避', () => {
  it('2～8 人開局均勻分布在場地內且互不重疊', () => {
    for (const n of [2, 4, 6, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`)
      const g = mk(ids)
      const list = g.alivePlayers()
      expect(list.length).toBe(n)
      for (const p of list) {
        expect(p.x - p.r).toBeGreaterThanOrEqual(ARENA.left)
        expect(p.x + p.r).toBeLessThanOrEqual(ARENA.right)
        expect(p.y - p.r).toBeGreaterThanOrEqual(ARENA.top)
        expect(p.y + p.r).toBeLessThanOrEqual(ARENA.bottom)
      }
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const d = Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y)
          expect(d).toBeGreaterThanOrEqual(PLAYER_R * 2)
        }
      }
    }
  })

  it('搖桿控制方向正確（y 往上為正 → 畫面往上）且不會衝出邊界', () => {
    const g = mk(['a', 'b'])
    g.nextSpawnAt = 999
    const a = g.players.get('a')!
    const x0 = a.x
    const y0 = a.y

    g.setInput('a', 1, 1)
    run(g, 0, 0.3)
    expect(a.x).toBeGreaterThan(x0)
    expect(a.y).toBeLessThan(y0)

    // 持續往右下衝到底不會出界
    g.setInput('a', 1, -1)
    run(g, 0.3, 6)
    expect(a.x + a.r).toBeLessThanOrEqual(ARENA.right + 1e-6)
    expect(a.y + a.r).toBeLessThanOrEqual(ARENA.bottom + 1e-6)

    // 非法輸入與不存在的玩家不應崩潰
    g.setInput('a', NaN, Infinity)
    g.setInput('ghost', 1, 1)
    g.step(0.05, 6.35)
    expect(Number.isFinite(a.x)).toBe(true)
    expect(Number.isFinite(a.y)).toBe(true)
  })

  it('存活玩家互撞會輕微推開，淘汰玩家不參與移動', () => {
    const g = mk(['a', 'b', 'c'])
    g.nextSpawnAt = 999
    const a = g.players.get('a')!
    const b = g.players.get('b')!
    a.x = 500
    a.y = 500
    b.x = 530 // 重疊（距離 30 < 60）
    b.y = 500
    g.step(0.05, 0.05)
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThanOrEqual(PLAYER_R * 2 - 1)

    // 淘汰後即使送輸入也不會移動
    a.alive = false
    a.eliminatedAt = 1
    const ax = a.x
    const ay = a.y
    g.setInput('a', 1, 0)
    run(g, 0.05, 0.5)
    expect(a.x).toBe(ax)
    expect(a.y).toBe(ay)
  })

  it('預警時間隨時間縮短（1.15s → 0.75s），落石生成越來越密且後期有巨型落石', () => {
    const g = mk(['a', 'b'], 60)
    expect(g.warnDuration(0)).toBeCloseTo(WARN_MAX, 5)
    expect(g.warnDuration(60)).toBeCloseTo(WARN_MIN, 5)
    expect(g.warnDuration(30)).toBeLessThan(WARN_MAX)
    expect(g.warnDuration(30)).toBeGreaterThan(WARN_MIN)
    expect(g.spawnInterval(60)).toBeLessThan(g.spawnInterval(0))

    // 前 8 秒不生成巨型落石
    let giantEarly = 0
    for (let i = 0; i < 40; i++) {
      const r = g.spawnRock(3)
      if (r.size === 'giant') giantEarly++
    }
    expect(giantEarly).toBe(0)

    // 後期會出現巨型落石
    g.rocks = []
    let giantLate = 0
    for (let i = 0; i < 80; i++) {
      const r = g.spawnRock(45)
      if (r.size === 'giant') giantLate++
    }
    expect(giantLate).toBeGreaterThan(0)
  })

  it('落石命中圈內玩家淘汰、圈外安全，最後唯一存活者提早結束並 +10 分', () => {
    const g = mk(['a', 'b', 'c'], 60)
    g.nextSpawnAt = 999
    const a = g.players.get('a')!
    const b = g.players.get('b')!
    const c = g.players.get('c')!
    a.x = 400
    a.y = 400
    b.x = 430
    b.y = 400
    c.x = 1400
    c.y = 800

    // 一顆巨石同時砸向 a、b（在 t = 12.34 落地），c 在遠方安全
    g.spawnRock(11.34, { x: 415, y: 400, size: 'giant', warnDur: 1.0 })
    const res = g.step(0.05, 12.4)

    expect(res.impacts.length).toBe(1)
    expect(res.impacts[0].eliminated).toEqual(['a', 'b'])
    expect(res.ended).toBe(true)
    expect(g.isOver(12.4)).toBe(true)
    expect(a.alive).toBe(false)
    expect(b.alive).toBe(false)
    expect(c.alive).toBe(true)

    // a、b 存活 12.3 秒；c 為最後唯一存活者，12.3 + 10 = 22.3 分
    expect(g.scores()).toEqual({ a: 12.3, b: 12.3, c: 22.3 })
    expect(g.details().c).toContain(`+${SURVIVOR_BONUS}`)
    expect(g.details().a).toBe('存活 12.3 秒')

    // 結束後再推進不再改變結果
    g.step(1, 20)
    expect(g.scores()).toEqual({ a: 12.3, b: 12.3, c: 22.3 })
  })

  it('最後 2 人同瞬間被同一顆落石淘汰：遊戲結束、兩人同分且皆無 +10 加分', () => {
    const g = mk(['a', 'b'], 60)
    g.nextSpawnAt = 999
    g.players.get('a')!.x = 800
    g.players.get('a')!.y = 500
    g.players.get('b')!.x = 820
    g.players.get('b')!.y = 500

    g.spawnRock(9.0, { x: 810, y: 500, size: 'large', warnDur: 1.0 })
    const r = g.step(0.05, 10.05)
    expect(r.ended).toBe(true)
    expect(g.aliveCount()).toBe(0)
    expect(g.scores()).toEqual({ a: 10, b: 10 })
    expect(g.details().a).not.toContain(`+${SURVIVOR_BONUS}`)
  })

  it('時間到（60 秒）多人存活：所有存活者皆得 70 分同分，早淘汰者得各自秒數', () => {
    const g = mk(['a', 'b', 'c'], 60)
    g.nextSpawnAt = 999
    g.players.get('a')!.x = 300
    g.players.get('a')!.y = 300
    g.players.get('b')!.x = 1200
    g.players.get('b')!.y = 500
    g.players.get('c')!.x = 1500
    g.players.get('c')!.y = 800

    // a 在 15.6 秒淘汰
    g.spawnRock(14.6, { x: 300, y: 300, size: 'normal', warnDur: 1.0 })
    g.step(0.05, 15.65)
    expect(g.players.get('a')!.alive).toBe(false)
    expect(g.isOver(15.65)).toBe(false)

    // 撐到時間到
    const endRes = g.step(0.05, 60)
    expect(endRes.ended).toBe(true)
    expect(g.isOver(60)).toBe(true)
    expect(g.scores()).toEqual({ a: 15.6, b: 70, c: 70 })
  })

  it('斷線歸零輸入後玩家會減速停下', () => {
    const g = mk(['a', 'b'], 60)
    g.nextSpawnAt = 999
    const a = g.players.get('a')!
    g.setInput('a', 1, 0)
    run(g, 0, 0.4)
    expect(Math.hypot(a.vx, a.vy)).toBeGreaterThan(200)

    g.clearInput('a')
    run(g, 0.4, 1.5)
    expect(Math.hypot(a.vx, a.vy)).toBeLessThan(1)
  })

  it('正常進行遊戲會持續生成並結算落石', () => {
    const g = mk(['a', 'b', 'c', 'd'], 60)
    // 讓玩家持續移動避免太快被淘汰提早結束
    let t = 0
    const spawned = []
    const impacts = []
    for (let i = 0; i < 200; i++) {
      const ang = t * 2.5
      g.setInput('a', Math.cos(ang), Math.sin(ang))
      g.setInput('b', Math.cos(ang + 1.5), Math.sin(ang + 1.5))
      g.setInput('c', Math.cos(ang + 3), Math.sin(ang + 3))
      g.setInput('d', Math.cos(ang + 4.5), Math.sin(ang + 4.5))
      t += 0.05
      const r = g.step(0.05, t)
      spawned.push(...r.spawned)
      impacts.push(...r.impacts)
      if (r.ended) break
    }
    expect(spawned.length).toBeGreaterThanOrEqual(8)
    expect(impacts.length).toBeGreaterThanOrEqual(6)
    expect(ROCK_RADIUS.giant).toBeGreaterThan(ROCK_RADIUS.large)
    expect(ROCK_RADIUS.large).toBeGreaterThan(ROCK_RADIUS.normal)
  })
})
