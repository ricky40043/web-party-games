import { describe, expect, it } from 'vitest'
import { SELECTABLE_CHARACTERS } from '@/players'
import { VOCAL_TRACKS } from './vocal-catalog'
import { assignMatchVocals, characterVocalCategory } from './vocal-casting'

describe('298 角色歌聲分類與同場不重複', () => {
  it('目錄僅包含 CC0 或 CC-BY（不含 BY-SA / NC / ND）', () => {
    expect(VOCAL_TRACKS.length).toBeGreaterThanOrEqual(7)
    const ids = new Set<string>()
    for (const t of VOCAL_TRACKS) {
      expect(['CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0']).toContain(t.license)
      expect(ids.has(t.id)).toBe(false)
      ids.add(t.id)
      expect(t.file.endsWith('.mp3')).toBe(true)
    }
  })

  it('全部 173 個可選角色皆有穩定固定對應', () => {
    expect(SELECTABLE_CHARACTERS.length).toBeGreaterThanOrEqual(173)
    const cats = new Set<string>()
    for (const id of SELECTABLE_CHARACTERS) {
      const c1 = characterVocalCategory(id)
      const c2 = characterVocalCategory(id)
      expect(c1).toBe(c2)
      cats.add(c1)
    }
    expect(cats.size).toBeGreaterThanOrEqual(8)
  })

  it('玩家數不超過曲數時，同場保證 100% 零重複', () => {
    const picked = [
      'vroid-victoria',
      'vroid-vivi',
      'naruto',
      'goku',
      'broadside-11',
      'broadside-14',
      'drive-red',
    ].slice(0, VOCAL_TRACKS.length)
    const map = assignMatchVocals(
      picked.map((character, i) => ({ id: `p${i}`, character })),
      VOCAL_TRACKS,
    )
    expect(map.size).toBe(picked.length)
    const trackIds = [...map.values()].map((t) => t.id)
    expect(new Set(trackIds).size).toBe(picked.length)
  })

  it('同場 8 人超過 7 首時，仍會盡量均勻分配不崩潰', () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i}`,
      character: SELECTABLE_CHARACTERS[i * 15],
    }))
    const map = assignMatchVocals(eight, VOCAL_TRACKS)
    expect(map.size).toBe(8)
    expect(new Set([...map.values()].map((t) => t.id)).size).toBe(VOCAL_TRACKS.length)
  })
})
