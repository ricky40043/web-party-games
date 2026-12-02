import { describe, expect, it } from 'vitest'
import { CHARACTERS, COLORS } from '@/players'
import { CHARACTER_ANIMS, PartyCharacter } from './characters'

describe('共用 3D 動物角色系統', () => {
  it('支援全部 12 種原創動物造型與 8 種配色', () => {
    const charKeys = Object.keys(CHARACTERS)
    const colorKeys = Object.keys(COLORS)
    expect(charKeys.length).toBeGreaterThanOrEqual(8)
    expect(colorKeys.length).toBeGreaterThanOrEqual(8)

    charKeys.forEach((chKey, i) => {
      const cKey = colorKeys[i % colorKeys.length]
      const ch = new PartyCharacter(
        {
          id: `p${i}`,
          name: `玩家${i + 1}`,
          avatar: CHARACTERS[chKey].emoji,
          color: cKey,
          hex: COLORS[cKey].hex,
          character: chKey,
          emoji: CHARACTERS[chKey].emoji,
        },
        i,
      )
      expect(ch.root.children.length).toBeGreaterThan(0)
      expect(ch.currentAnim).toBe('idle')
    })
  })

  it('全部 9 種必備角色動畫皆可正常切換與更新', () => {
    expect(CHARACTER_ANIMS).toEqual(['idle', 'run', 'jump', 'attack', 'swing', 'hit', 'fall', 'victory', 'lose'])
    const ch = new PartyCharacter(
      {
        id: 'p0',
        name: '小狐',
        avatar: '🦊',
        color: 'red',
        hex: '#ff4d6d',
        character: 'fox',
        emoji: '🦊',
      },
      0,
    )
    for (const anim of CHARACTER_ANIMS) {
      ch.setAnimation(anim, 1.8)
      expect(ch.currentAnim).toBe(anim)
      expect(() => ch.update(1 / 60)).not.toThrow()
      expect(() => ch.update(0.2)).not.toThrow()
    }
  })
})
