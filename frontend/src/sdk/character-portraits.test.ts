import { describe, expect, it } from 'vitest'
import { CHARACTERS } from '@/players'
import { DOWNLOADED_VROID } from '@/downloaded-vroid'
import { DRIVE_VRM_CHARACTERS } from '@/drive-vrm-characters'
import { TRIAL_CHARACTER_MODELS } from './three/playable-character-models'
import { portraitColumns, portraitIndex, portraitRows } from './character-portrait-index'

describe('pre-rendered character portraits', () => {
  it('maps every selectable character to its own valid atlas tile', () => {
    const newIds = DOWNLOADED_VROID.map(c=>c.id)
    const driveIds = DRIVE_VRM_CHARACTERS.map(c=>c.id)
    const expected = Object.keys(CHARACTERS).filter(id=>!newIds.includes(id) && !driveIds.includes(id))
    const ids = Object.keys(portraitIndex)
    expect(ids).toHaveLength(148)
    expect(ids.sort()).toEqual(expected.sort())
    expect(newIds).toHaveLength(132)
    expect(Object.keys(TRIAL_CHARACTER_MODELS)).toEqual(expect.arrayContaining(Array.from(new Set([...newIds, ...driveIds]))))
    for(const id of newIds)expect(TRIAL_CHARACTER_MODELS[id].portrait).toBe(id+'.webp')
    const tiles = Object.values(portraitIndex)
    expect(new Set(tiles).size).toBe(tiles.length)
    expect(Math.min(...tiles)).toBe(0)
    expect(Math.max(...tiles)).toBeLessThan(portraitColumns * portraitRows)
  })
})
