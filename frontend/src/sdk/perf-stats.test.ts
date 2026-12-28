import { describe, expect, it } from 'vitest'
import { frameStats } from './perf-stats'

describe('frameStats', () => {
  it('穩定 60 fps', () => {
    const s = frameStats(Array(600).fill(1000 / 60))
    expect(s).toMatchObject({ fps: 60, low1: 60, slowPct: 0 })
  })
  it('1% 的卡頓只反映在 low1，不會被平均蓋掉', () => {
    const s = frameStats([...Array(990).fill(10), ...Array(10).fill(100)])
    expect(s.low1).toBe(10)
    expect(s.fps).toBeGreaterThan(90)
    expect(s).toMatchObject({ worstMs: 100, slowPct: 1 })
  })
  it('沒有資料時回 0', () => expect(frameStats([]).fps).toBe(0))
})
