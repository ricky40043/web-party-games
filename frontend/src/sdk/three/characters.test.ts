import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CHARACTERS, COLORS } from '@/players'
import { ANIME_CHARACTERS } from '@/anime-characters'
import { CHARACTER_ANIMS, PartyCharacter } from './characters'

describe('共用 3D 角色系統', () => {
  it('支援全部原創動物與動漫造型及 8 種配色', () => {
    const charKeys = Object.keys(CHARACTERS)
    const colorKeys = Object.keys(COLORS)
    expect(charKeys.length).toBe(316)
    expect(ANIME_CHARACTERS).toHaveLength(136)
    expect(new Set(ANIME_CHARACTERS.map(c => c.id)).size).toBe(136)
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
      let meshes = 0
      ch.root.traverse(o => { if (o instanceof THREE.Mesh) meshes++ })
      expect(meshes).toBeGreaterThan(10)
      ch.root.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(ch.root)
      expect(bounds.isEmpty()).toBe(false)
      expect(Number.isFinite(bounds.max.y)).toBe(true)
      expect(ch.currentAnim).toBe('idle')
      for (const anim of CHARACTER_ANIMS) {
        ch.setAnimation(anim)
        ch.update(1 / 60)
      }
    })
  })

  it('creature skins have distinct geometry instead of a default animal fallback', () => {
    const ids = ['pikachu','charmander','squirtle','bulbasaur','gengar','hello-kitty','agumon','tentomon']
    const signatures = ids.map(id => {
      const ch = new PartyCharacter({id, name:id, avatar:'', color:'red', hex:'#ff4d6d', character:id, emoji:''},0)
      const meshes:string[]=[]
      ch.root.traverse(o => { if(o instanceof THREE.Mesh) meshes.push(o.geometry.type+':'+o.position.toArray().join(',')+':'+o.scale.toArray().join(',')) })
      return meshes.join('|')
    })
    expect(new Set(signatures).size).toBe(ids.length)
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

  it('頒獎台前收起手上的道具；沒有動捕骨架的角色沿用遊戲擺的位置', () => {
    const ch = new PartyCharacter({ id: 'p', name: 'p', avatar: '', color: 'red', hex: '#f00', character: Object.keys(CHARACTERS)[0], emoji: '' }, 0)
    const bat = new THREE.Group(), flag = new THREE.Group()
    ch.root.add(bat, flag); bat.position.set(1, 2, 3)
    ch.hold(bat); ch.hold(flag, { hand: 'left' })
    ch.update(1 / 60)
    expect(bat.position.toArray()).toEqual([1, 2, 3])
    ch.stow()
    expect(bat.visible).toBe(false); expect(flag.visible).toBe(false)
  })

  it('掛在 gear 上的裝備跟著角色轉身', () => {
    const ch = new PartyCharacter({ id: 'p', name: 'p', avatar: '', color: 'red', hex: '#f00', character: Object.keys(CHARACTERS)[0], emoji: '' }, 0)
    ch.gear.add(new THREE.Group())
    ch.setFacing(1.2)
    ch.update(1 / 60)
    expect(ch.gear.rotation.y).toBeCloseTo(1.2)
  })

  it('上頒獎台時收起遊戲掛在身上的物件，角色本體與名牌留著', () => {
    // Use an unregistered procedural character because registered GLB characters (including bunny) stay hidden until their GLB finishes loading.
    const ch = new PartyCharacter({ id: 'p', name: 'p', avatar: '', color: 'red', hex: '#f00', character: 'sasuke', emoji: '' }, 0)
    const own = [...ch.root.children], board = new THREE.Group()
    ch.root.add(board)
    ch.undress()
    expect(board.visible).toBe(false)
    expect(own.length).toBeGreaterThan(0)
    expect(own.every(o => o.visible)).toBe(true)
  })
})
