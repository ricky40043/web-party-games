import { describe, expect, it } from 'vitest'
import { DEFAULT_ACTIONS, allClipsOf, shuffleClipOf } from './actions'

const DANCES = DEFAULT_ACTIONS.dance.clips

describe('tap reactions and dance shuffle', () => {
  it('a tap picks one of five reactions, one of them a random dance', () => {
    for (const body of ['female', 'male'] as const) {
      expect(DEFAULT_ACTIONS.emote.byBody![body]).toHaveLength(5)
      const seen = new Set<string>()
      for (let i = 0; i < 400; i++) seen.add(shuffleClipOf(DEFAULT_ACTIONS.emote, body, null)!)
      expect(seen.has(body === 'female' ? 'jump-joy' : 'cheer-open')).toBe(true) // cheer
      expect(seen.has(body === 'female' ? 'wave-hello' : 'wave-big')).toBe(true) // wave
      expect([...seen].filter(c => DANCES.includes(c)).length).toBeGreaterThanOrEqual(3)
      expect([...seen].some(c => c.startsWith('@'))).toBe(false)
    }
  })
  it('preloads the dance clips behind @dance', () => {
    const clips = allClipsOf(DEFAULT_ACTIONS.emote)
    for (const d of DANCES) expect(clips).toContain(d)
  })
  it('dancing again never repeats the dance that just played, and reaches every dance', () => {
    let prev: string | null = null
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const next: string = shuffleClipOf(DEFAULT_ACTIONS.dance, 'female', prev)!
      expect(next).not.toBe(prev)
      seen.add(next); prev = next
    }
    expect(seen).toEqual(new Set(DANCES))
  })
})
