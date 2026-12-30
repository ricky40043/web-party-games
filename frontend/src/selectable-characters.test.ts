import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHARACTERS, HIDDEN_CHARACTERS, SELECTABLE_CHARACTERS, SELECTABLE_GROUPS, characterGroup, isSelectableCharacter, randomSelectableCharacter } from '@/players'
import { bodyTypeOf } from '@/animations/body-type'
import { PLAYABLE_CHARACTER_MODELS } from '@/sdk/three/playable-character-models'

describe('selectable roster', () => {
  it('offers only characters with a real 3D model and never the hidden ones', () => {
    const hidden = ['luffy', 'tanjiro', 'usagi', 'cc-sakura', 'anya']
    const restored = ['conan', 'rimuru']
    expect(HIDDEN_CHARACTERS.size).toBe(5)
    expect([...HIDDEN_CHARACTERS].sort()).toEqual([...hidden].sort())
    expect(SELECTABLE_CHARACTERS.length).toBe(187)
    expect(SELECTABLE_CHARACTERS.length).toBe(Object.keys(PLAYABLE_CHARACTER_MODELS).length - HIDDEN_CHARACTERS.size)
    for (const id of SELECTABLE_CHARACTERS) {
      expect(Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, id)).toBe(true)
      expect(HIDDEN_CHARACTERS.has(id)).toBe(false)
    }
    for (const id of ['sasuke', ...hidden]) {
      expect(isSelectableCharacter(id)).toBe(false)
      expect(SELECTABLE_CHARACTERS).not.toContain(id)
    }
    for (const id of [...restored, 'bunny', 'bear', 'cat', 'frog', 'fox', 'penguin', 'panda', 'chick', 'otter', 'dino', 'owl', 'pig', 'naruto', 'goku', 'pikachu', 'law', 'vroid-savi']) expect(isSelectableCharacter(id)).toBe(true)
    for (const id of restored) expect(SELECTABLE_GROUPS).toContain(characterGroup(id))
    expect(SELECTABLE_GROUPS).toEqual(expect.arrayContaining(['原創動物', '名偵探柯南', '轉生史萊姆', '航海王', '鬼滅之刃']))
    expect(SELECTABLE_GROUPS).not.toContain('美少女戰士')
    expect(SELECTABLE_GROUPS).not.toContain('庫洛魔法使')
    expect(isSelectableCharacter('constructor')).toBe(false)
  })
  it('keeps hidden characters defined so existing rooms still render them', () => {
    expect([...HIDDEN_CHARACTERS].sort()).toEqual(['anya', 'cc-sakura', 'luffy', 'tanjiro', 'usagi'])
    for (const id of HIDDEN_CHARACTERS) {
      expect(CHARACTERS[id]).toBeDefined()
      expect(Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, id)).toBe(true)
    }
  })
  it('後端隱藏名單與前端一致，替補角色都是可選角色', () => {
    const go = readFileSync('../backend/internal/room/room.go', 'utf8')
    const hidden = go.match(/HiddenCharacters = map\[string\]bool\{([^}]*)\}/)?.[1] ?? ''
    expect([...hidden.matchAll(/"([^"]+)": true/g)].map(m => m[1]).sort()).toEqual([...HIDDEN_CHARACTERS].sort())
    const pool = [...(go.match(/replacementCharacters = \[\]string\{([^}]*)\}/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map(m => m[1])
    expect(pool.length).toBeGreaterThanOrEqual(8)
    for (const id of pool) expect(isSelectableCharacter(id), id).toBe(true)
  })
  it('groups and random assignment only use selectable characters', () => {
    for (const g of SELECTABLE_GROUPS) expect(SELECTABLE_CHARACTERS.some(id => characterGroup(id) === g)).toBe(true)
    expect(SELECTABLE_GROUPS).toContain('原創動物')
    expect(new Set(SELECTABLE_GROUPS).size).toBe(SELECTABLE_GROUPS.length)
    for (let i = 0; i < 200; i++) {
      const r = i / 200
      const anyPick = randomSelectableCharacter(() => r, 'any')
      const femalePick = randomSelectableCharacter(() => r, 'female')
      const malePick = randomSelectableCharacter(() => r, 'male')
      for (const pick of [anyPick, femalePick, malePick]) {
        expect(isSelectableCharacter(pick)).toBe(true)
        expect(HIDDEN_CHARACTERS.has(pick)).toBe(false)
      }
      expect(bodyTypeOf(femalePick)).toBe('female')
      expect(bodyTypeOf(malePick)).toBe('male')
    }
  })
})
