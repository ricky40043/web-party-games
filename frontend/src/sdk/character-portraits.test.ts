import { describe, expect, it } from 'vitest'
import { CHARACTERS } from '@/players'
import { portraitColumns, portraitIndex, portraitRows } from './character-portrait-index'

describe('pre-rendered character portraits', () => {
  it('maps every selectable character to its own valid atlas tile', () => {
    const expected = Object.keys(CHARACTERS)
    const ids = Object.keys(portraitIndex)
    expect(ids).toHaveLength(148)
    expect(ids.sort()).toEqual(expected.sort())
    const tiles = Object.values(portraitIndex)
    expect(new Set(tiles).size).toBe(tiles.length)
    expect(Math.min(...tiles)).toBe(0)
    expect(Math.max(...tiles)).toBeLessThan(portraitColumns * portraitRows)
  })
})
