import { describe, expect, it } from 'vitest'
import { collide, collideAll, keepInRect, spawnRing, steer, StickState, type Body } from './physics'

const body = (x: number, y: number, vx = 0, vy = 0, r = 40): Body => ({ x, y, vx, vy, r })

describe('physics', () => {
  it('搖桿往上（y>0）畫面往上移，且有最高速', () => {
    const b = body(0, 0)
    for (let i = 0; i < 120; i++) steer(b, 0, 1, 1 / 60)
    expect(b.vy).toBeLessThan(0)
    expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(520 + 1e-6)
  })

  it('放開搖桿會因摩擦停下', () => {
    const b = body(0, 0, 400, 0)
    for (let i = 0; i < 120; i++) steer(b, 0, 0, 1 / 60)
    expect(Math.abs(b.vx)).toBeLessThan(5)
  })

  it('互撞後不重疊、動量大致守恆', () => {
    const a = body(0, 0, 300, 0)
    const b = body(70, 0, 0, 0)
    const before = a.vx + b.vx
    const r = collide(a, b, 1)
    expect(r.hit).toBe(true)
    expect(b.x - a.x).toBeGreaterThanOrEqual(80 - 1e-6)
    expect(a.vx + b.vx).toBeCloseTo(before)
    expect(b.vx).toBeGreaterThan(a.vx)
  })

  it('8 人擠在一起多次迭代後彼此不重疊', () => {
    const bodies = Array.from({ length: 8 }, (_, i) => body(960 + i, 540 + i * 0.5))
    for (let k = 0; k < 40; k++) collideAll(bodies, 0.5)
    for (let i = 0; i < 8; i++)
      for (let j = i + 1; j < 8; j++)
        expect(Math.hypot(bodies[i].x - bodies[j].x, bodies[i].y - bodies[j].y)).toBeGreaterThan(79)
  })

  it('撞牆反彈並留在範圍內', () => {
    const b = body(-10, 50, -200, 0)
    keepInRect(b, 0, 0, 1920, 1080)
    expect(b.x).toBe(40)
    expect(b.vx).toBeGreaterThan(0)
  })

  it('出生點均勻分布', () => {
    const pts = spawnRing(4, 0, 0, 100)
    expect(pts[0].y).toBeCloseTo(-100)
    expect(pts[2].y).toBeCloseTo(100)
  })

  it('StickState 限制在單位圓、清除後歸零', () => {
    const s = new StickState()
    s.set('a', 3, 4)
    expect(Math.hypot(s.get('a').x, s.get('a').y)).toBeCloseTo(1)
    s.clear('a')
    expect(s.get('a')).toEqual({ x: 0, y: 0 })
  })
})
