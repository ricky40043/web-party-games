import { describe, expect, it } from 'vitest'
import { CHARACTERS, HIDDEN_CHARACTERS, SELECTABLE_CHARACTERS, SELECTABLE_GROUPS, characterGroup, isSelectableCharacter, randomSelectableCharacter } from '@/players'
import { bodyTypeOf } from '@/animations/body-type'
import { PLAYABLE_CHARACTER_MODELS } from '@/sdk/three/playable-character-models'

describe('selectable roster', () => {
  it('offers only characters with a real 3D model and never the hidden ones', () => {
    const restored = ['luffy', 'anya', 'conan', 'usagi', 'tanjiro', 'cc-sakura', 'rimuru']
    expect(HIDDEN_CHARACTERS.size).toBe(0)
    expect(SELECTABLE_CHARACTERS.length).toBe(180)
    expect(SELECTABLE_CHARACTERS.length).toBe(Object.keys(PLAYABLE_CHARACTER_MODELS).length)
    for (const id of SELECTABLE_CHARACTERS) {
      expect(Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, id)).toBe(true)
      expect(HIDDEN_CHARACTERS.has(id)).toBe(false)
    }
    for (const id of ['bunny', 'dino', 'sasuke']) expect(isSelectableCharacter(id)).toBe(false)
    for (const id of [...restored, 'naruto', 'goku', 'pikachu', 'law', 'vroid-savi']) expect(isSelectableCharacter(id)).toBe(true)
    for (const id of restored) expect(SELECTABLE_GROUPS).toContain(characterGroup(id))
    expect(SELECTABLE_GROUPS).toEqual(expect.arrayContaining(['SPY×FAMILY', '名偵探柯南', '美少女戰士', '庫洛魔法使', '轉生史萊姆', '航海王', '鬼滅之刃']))
    expect(isSelectableCharacter('constructor')).toBe(false)
  })
  it('keeps hidden characters defined so existing rooms still render them', () => {
    for (const id of HIDDEN_CHARACTERS) expect(CHARACTERS[id]).toBeDefined()
  })
  it('groups and random assignment only use selectable characters', () => {
    for (const g of SELECTABLE_GROUPS) expect(SELECTABLE_CHARACTERS.some(id => characterGroup(id) === g)).toBe(true)
    expect(SELECTABLE_GROUPS).not.toContain('原創動物')
    expect(new Set(SELECTABLE_GROUPS).size).toBe(SELECTABLE_GROUPS.length)
    for (const r of [0, 0.25, 0.5, 0.999]) expect(isSelectableCharacter(randomSelectableCharacter(() => r))).toBe(true)
    // random woman / random man only ever return that body type
    for (const r of [0, 0.3, 0.6, 0.999]) {
      expect(bodyTypeOf(randomSelectableCharacter(() => r, 'female'))).toBe('female')
      expect(bodyTypeOf(randomSelectableCharacter(() => r, 'male'))).toBe('male')
    }
  })
})
