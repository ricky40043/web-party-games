import { describe, expect, it } from 'vitest'
import { BASE_IMPULSE, DRAG, FINISH, FIRST_STROKE, MIN_GAP_MS, rhythmFactor, rhythmTag, RowingLogic } from './logic'

/** 以固定間隔划 n 槳，並模擬 60fps 物理 */
function row(g: RowingLogic, id: string, intervalSec: number, power: number, untilSec: number) {
  const dt = 1 / 60
  let t = 0
  let next = 0
  while (t < untilSec && !g.isOver(t)) {
    if (t >= next) {
      g.stroke(id, Math.round(t * 1000), power, t)
      next += intervalSec
    }
    t += dt
    g.step(dt, t)
  }
  return t
}

describe('015 划船競速', () => {
  it('節奏係數：太快 0.3、目標 0.8～1.1 秒最高 1.0、太慢遞減', () => {
    expect(rhythmFactor(null)).toBe(FIRST_STROKE)
    expect(rhythmFactor(0.2)).toBe(0.3)
    expect(rhythmFactor(0.39)).toBe(0.3)
    expect(rhythmFactor(0.6)).toBeCloseTo(0.65)
    expect(rhythmFactor(0.8)).toBe(1)
    expect(rhythmFactor(0.95)).toBe(1)
    expect(rhythmFactor(1.1)).toBe(1)
    expect(rhythmFactor(1.6)).toBeCloseTo(0.7)
    expect(rhythmFactor(1.6)).toBeLessThan(rhythmFactor(1.2))
    expect(rhythmFactor(10)).toBe(0.3)
    expect(rhythmTag(0.5)).toBe('fast')
    expect(rhythmTag(1)).toBe('good')
    expect(rhythmTag(2)).toBe('slow')
  })

  it('一槳的推進 = 基本值 × 節奏 × (0.5 + power×0.5)；重送的輸入不算', () => {
    const g = new RowingLogic(['a'], 30)
    expect(g.stroke('a', 1000, 1, 0)).toBe(true)
    expect(g.boats.get('a')!.v).toBeCloseTo(BASE_IMPULSE * FIRST_STROKE)
    expect(g.stroke('a', 1000 + MIN_GAP_MS - 1, 1, 0)).toBe(false)
    expect(g.stroke('a', 2000, 0, 0)).toBe(true) // 間隔 1 秒，力道 0 → ×0.5
    expect(g.boats.get('a')!.v).toBeCloseTo(BASE_IMPULSE * FIRST_STROKE + BASE_IMPULSE * 0.5)
    expect(g.boats.get('a')!.lastTag).toBe('good')
    expect(g.stroke('ghost', 0, 1, 0)).toBe(false)
  })

  it('慣性與阻力：不划就慢慢停下，滑行距離 = v/k', () => {
    const g = new RowingLogic(['a'], 30)
    g.stroke('a', 0, 1, 0)
    const v0 = g.boats.get('a')!.v
    for (let i = 0; i < 600; i++) g.step(1 / 60, i / 60)
    const b = g.boats.get('a')!
    expect(b.v).toBeLessThan(v0 * 0.01)
    expect(b.x).toBeCloseTo(v0 / DRAG, 0)
  })

  it('穩定的目標節奏比亂划快；力道越大越快', () => {
    const g = new RowingLogic(['good', 'fast', 'slow', 'weak'], 30)
    row(g, 'good', 0.95, 1, 15)
    row(g, 'fast', 0.3, 1, 15)
    row(g, 'slow', 2, 1, 15)
    row(g, 'weak', 0.95, 0.2, 15)
    const x = (id: string) => g.boats.get(id)!.x
    expect(x('good')).toBeGreaterThan(x('fast'))
    expect(x('good')).toBeGreaterThan(x('slow'))
    expect(x('good')).toBeGreaterThan(x('weak'))
  })

  it('目標節奏全力划能在 30 秒內到終點，抵達者分數高過沒到的人', () => {
    const g = new RowingLogic(['a', 'b'], 30)
    row(g, 'a', 0.95, 1, 30)
    row(g, 'b', 2, 0.3, 30)
    const a = g.boats.get('a')!
    expect(a.finishedAt).not.toBeNull()
    expect(a.finishedAt!).toBeLessThan(30)
    expect(a.x).toBe(FINISH)
    const s = g.scores()
    expect(s.a).toBeGreaterThan(FINISH)
    expect(s.b).toBeLessThan(FINISH)
    expect(s.a).toBeGreaterThan(s.b)
    expect(g.details().a).toContain('秒抵達')
    expect(g.details().b).toContain('m')
  })

  it('全員抵達或時間到結束，結束後不再划；沒動的人同為 0', () => {
    const g = new RowingLogic(['a', 'b'], 30)
    expect(g.isOver(29.9)).toBe(false)
    expect(g.isOver(30)).toBe(true)
    expect(g.stroke('a', 30_000, 1, 30)).toBe(false)
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    const h = new RowingLogic(['a'], 30)
    row(h, 'a', 0.95, 1, 30)
    expect(h.isOver(h.boats.get('a')!.finishedAt!)).toBe(true)
  })
})
