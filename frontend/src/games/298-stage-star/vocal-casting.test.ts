import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SELECTABLE_CHARACTERS } from '@/players'
import { VOCAL_TRACKS } from './vocal-catalog'
import { assignMatchVocals, characterVocalCategory } from './vocal-casting'

const PUBLIC_DIR = resolve(process.cwd(), 'public')

describe('298 角色歌聲分類、授權紀錄與同場不重複', () => {
  it('收錄完整第一批 12 首，授權與欄位完整且嚴禁 NC / ND', () => {
    expect(VOCAL_TRACKS).toHaveLength(12)
    const allowed = new Set([
      'CC0-1.0',
      'CC-BY-4.0',
      'CC-BY-3.0',
      'CC-BY-SA-4.0',
      'CC-BY-SA-2.5',
      'CC-BY-SA-2.0',
    ])
    const ids = new Set<string>()
    for (const t of VOCAL_TRACKS) {
      expect(allowed.has(t.license)).toBe(true)
      expect(t.license).not.toMatch(/NC|ND/)
      expect(ids.has(t.id)).toBe(false)
      ids.add(t.id)
      expect(t.title.trim().length).toBeGreaterThan(0)
      expect(t.composer.trim().length).toBeGreaterThan(0)
      expect(t.compositionLicense.trim().length).toBeGreaterThan(0)
      expect(t.performer.trim().length).toBeGreaterThan(0)
      expect(t.sourceUrl.startsWith('https://')).toBe(true)
      expect(t.licenseUrl.startsWith('https://creativecommons.org/')).toBe(true)
      expect(t.modifications).toContain('已剪輯')
      expect(t.rawSha256).toMatch(/^[0-9a-f]{64}$/)
      expect(t.clipSha256).toMatch(/^[0-9a-f]{64}$/)
      expect(t.file.endsWith('.mp3')).toBe(true)

      const bytes = readFileSync(resolve(PUBLIC_DIR, t.file))
      const actualSha = createHash('sha256').update(bytes).digest('hex')
      expect(actualSha).toBe(t.clipSha256)
    }
  })

  it('全部 188 個可選角色皆有穩定固定對應與代表角色聲部', () => {
    expect(SELECTABLE_CHARACTERS.length).toBe(188)
    const cats = new Set<string>()
    for (const id of SELECTABLE_CHARACTERS) {
      const c1 = characterVocalCategory(id)
      const c2 = characterVocalCategory(id)
      expect(c1).toBe(c2)
      cats.add(c1)
    }
    expect(cats.size).toBeGreaterThanOrEqual(8)
    expect(characterVocalCategory('bear')).toBe('stage_jazz')
    expect(characterVocalCategory('penguin')).toBe('cute_quirky')
    expect(characterVocalCategory('owl')).toBe('opera_baritone')
    expect(characterVocalCategory('bunny')).toBe('idol_pop')
    expect(characterVocalCategory('cat')).toBe('jpop')
    expect(characterVocalCategory('frog')).toBe('cute_quirky')
    expect(characterVocalCategory('fox')).toBe('tenor_pop')
    expect(characterVocalCategory('panda')).toBe('stage_jazz')
    expect(characterVocalCategory('chick')).toBe('hiphop_street')
    expect(characterVocalCategory('otter')).toBe('rock')
    expect(characterVocalCategory('dino')).toBe('bass_boss')
    expect(characterVocalCategory('pig')).toBe('soprano')
    expect(characterVocalCategory('vroid-victoria')).toBe('soprano')
    expect(characterVocalCategory('sanji')).toBe('opera_baritone')
    expect(characterVocalCategory('naruto')).toBe('rock')
    expect(characterVocalCategory('vroid-vivi')).toBe('idol_pop')
    expect(characterVocalCategory('luffy')).toBe('rock')
    expect(characterVocalCategory('tanjiro')).toBe('rock')
    expect(characterVocalCategory('anya')).toBe('cute_quirky')
    expect(characterVocalCategory('conan')).toBe('tenor_pop')
    expect(characterVocalCategory('usagi')).toBe('idol_pop')
    expect(characterVocalCategory('cc-sakura')).toBe('jpop')
    expect(characterVocalCategory('rimuru')).toBe('tenor_pop')
  })

  it('代表 4 人組同場涵蓋女高音、男中音、搖滾與偶像電音且不重複', () => {
    const map = assignMatchVocals(
      [
        { id: 'p0', character: 'vroid-victoria' },
        { id: 'p1', character: 'sanji' },
        { id: 'p2', character: 'naruto' },
        { id: 'p3', character: 'vroid-vivi' },
      ],
      VOCAL_TRACKS,
    )
    expect(map.get('p0')?.category).toBe('soprano')
    expect(map.get('p1')?.category).toBe('opera_baritone')
    expect(map.get('p2')?.category).toBe('rock')
    expect(map.get('p3')?.category).toBe('idol_pop')
    expect(new Set([...map.values()].map((t) => t.id)).size).toBe(4)
  })

  it('同場 8 人 100% 零重複', () => {
    const eight = [
      'vroid-victoria',
      'sanji',
      'naruto',
      'vroid-vivi',
      'goku',
      'broadside-11',
      'broadside-14',
      'drive-red',
    ]
    const map = assignMatchVocals(
      eight.map((character, i) => ({ id: `p${i}`, character })),
      VOCAL_TRACKS,
    )
    expect(map.size).toBe(8)
    expect(new Set([...map.values()].map((t) => t.id)).size).toBe(8)
  })

  it('同場 12 人亦 100% 零重複', () => {
    const twelve = Array.from({ length: 12 }, (_, i) => ({
      id: `p${i}`,
      character: SELECTABLE_CHARACTERS[i * 10],
    }))
    const map = assignMatchVocals(twelve, VOCAL_TRACKS)
    expect(map.size).toBe(12)
    expect(new Set([...map.values()].map((t) => t.id)).size).toBe(12)
  })

  it('3 位原創動物、3 位新開放與保留角色同場 8 人 100% 零重複', () => {
    const eight = ['bear', 'penguin', 'owl', 'luffy', 'anya', 'conan', 'usagi', 'tanjiro']
    const map = assignMatchVocals(
      eight.map((character, i) => ({ id: `p${i}`, character })),
      VOCAL_TRACKS,
    )
    expect(map.size).toBe(8)
    expect(new Set([...map.values()].map((t) => t.id)).size).toBe(8)
  })

  it('全部 12 隻原創動物同場 12 人 100% 零重複', () => {
    const twelve = ['bunny', 'bear', 'cat', 'frog', 'fox', 'penguin', 'panda', 'chick', 'otter', 'dino', 'owl', 'pig']
    const map = assignMatchVocals(
      twelve.map((character, i) => ({ id: `p${i}`, character })),
      VOCAL_TRACKS,
    )
    expect(map.size).toBe(12)
    expect(new Set([...map.values()].map((t) => t.id)).size).toBe(12)
  })
})
