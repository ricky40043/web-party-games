import { describe, expect, it } from 'vitest'
import { normalizeTimeScale, realSeconds, logicalSeconds, scaleTimestamp, formatSeconds } from './time-scale'
describe('time scale', () => {
  it.each([.5, 1, 2])('倍率 %s 同時套用整局與單題', scale => {
    expect(realSeconds(60, scale)).toBe(60 * scale)
    expect(realSeconds(5, scale)).toBe(5 * scale)
    expect(logicalSeconds(realSeconds(5, scale), scale)).toBe(5)
    expect(scaleTimestamp(1000 + 5000 * scale, 1000, scale)).toBe(6000)
  })
  it('非法倍率回到 1，保留 2.5 秒精度', () => {
    for (const x of [undefined, NaN, Infinity, 0, .49, 2.01, -1]) expect(normalizeTimeScale(x)).toBe(1)
    expect(formatSeconds(2.5)).toBe('2.5')
    expect(formatSeconds(120)).toBe('120')
  })
})
