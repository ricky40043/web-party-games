import { describe, expect, it } from 'vitest'
import { ARIA, ARIA_STEPS, ariaNoteAt, voicedFreq } from './aria'

describe('298 聚光燈詠嘆調', () => {
  it('音符依序、不重疊，整段剛好 64 個八分音符', () => {
    let end = 0
    for (const n of ARIA) {
      expect(n.step).toBeGreaterThanOrEqual(end)
      end = n.step + n.len
    }
    expect(end).toBe(ARIA_STEPS)
  })
  it('全部是 C 大調音階內的音（配合 BGM，不會走音）', () => {
    const scale = new Set([0, 2, 4, 5, 7, 9, 11])
    for (const n of ARIA) {
      const semis = Math.round(12 * Math.log2(n.freq / 261.63))
      expect(scale.has(((semis % 12) + 12) % 12), String(n.freq)).toBe(true)
    }
  })
  it('循環播放，只有音頭那一步會開始唱', () => {
    expect(ariaNoteAt(0)?.freq).toBe(ARIA[0].freq)
    expect(ariaNoteAt(ARIA_STEPS)?.freq).toBe(ARIA[0].freq)
    expect(ariaNoteAt(1)).toBeUndefined()
  })
  it('魔王唱低八度、被縮小的人唱高八度', () => {
    expect(voicedFreq(440, true, false)).toBe(220)
    expect(voicedFreq(440, false, true)).toBe(880)
    expect(voicedFreq(440, true, true)).toBe(440)
  })
})
