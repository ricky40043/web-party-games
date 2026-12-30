import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { PodiumRig, type RankItem } from './stage'
import type { PartyCharacter } from './characters'

// Minimal stand-in for PartyCharacter: only what placeCharacters touches.
function fakeChar() {
  const c = { root: new THREE.Group(), facing: 0, anim: '', setFacing(r: number) { c.facing = r }, setAnimation(a: string) { c.anim = a }, label: 0, setLabelNumber(n: number) { c.label = n }, setLabelVisible() {}, stow() {}, cutMotion() {}, setRole() {} }
  return c
}

describe('podium: laughing at a zero score', () => {
  const rank = (id: string, r: number, score: number): RankItem => ({ id, rank: r, score, stat: '' })

  it('others laugh towards the zero-score player, who plays the losing motion; the winner keeps celebrating', () => {
    const rig = new PodiumRig(new THREE.Vector3(0, 0, 80))
    const chars = new Map(['a', 'b', 'c', 'd'].map(id => [id, fakeChar()]))
    rig.placeCharacters([rank('a', 1, 9), rank('b', 2, 5), rank('c', 3, 2), rank('d', 4, 0)], chars as unknown as Map<string, PartyCharacter>)
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(id => chars.get(id)!)
    expect(a.anim).toBe('victory')
    expect(b.anim).toBe('laugh'); expect(c.anim).toBe('laugh')
    expect(d.anim).toBe('lose')
    // b faces d: rotating +Z by the facing angle points at d
    const pb = b.root.getWorldPosition(new THREE.Vector3()), pd = d.root.getWorldPosition(new THREE.Vector3())
    const dir = new THREE.Vector3(Math.sin(b.facing), 0, Math.cos(b.facing))
    expect(dir.dot(pd.sub(pb).setY(0).normalize())).toBeGreaterThan(0.99)
  })

  it('name plates carry the rank, shared by players with the same score', () => {
    const rig = new PodiumRig(new THREE.Vector3(0, 0, 80))
    const chars = new Map(['a', 'b', 'c', 'd'].map(id => [id, fakeChar()]))
    rig.placeCharacters([rank('d', 1, 9), rank('b', 2, 5), rank('c', 2, 5), rank('a', 4, 1)], chars as unknown as Map<string, PartyCharacter>)
    expect(['d', 'b', 'c', 'a'].map(id => chars.get(id)!.label)).toEqual([1, 2, 2, 4])
  })

  it('with only two players the winner laughs; nobody laughs when everyone has 0 or nobody has 0', () => {
    const rig = new PodiumRig(new THREE.Vector3(0, 0, 80))
    const two = new Map(['a', 'b'].map(id => [id, fakeChar()]))
    rig.placeCharacters([rank('a', 1, 3), rank('b', 2, 0)], two as unknown as Map<string, PartyCharacter>)
    expect(two.get('a')!.anim).toBe('laugh'); expect(two.get('b')!.anim).toBe('lose')
    const all0 = new Map(['a', 'b'].map(id => [id, fakeChar()]))
    rig.placeCharacters([rank('a', 1, 0), rank('b', 2, 0)], all0 as unknown as Map<string, PartyCharacter>)
    expect(all0.get('a')!.anim).toBe('victory'); expect(all0.get('b')!.anim).toBe('victory')
    const none0 = new Map(['a', 'b'].map(id => [id, fakeChar()]))
    rig.placeCharacters([rank('a', 1, 4), rank('b', 2, 1)], none0 as unknown as Map<string, PartyCharacter>)
    expect(none0.get('a')!.anim).toBe('victory'); expect(none0.get('b')!.anim).toBe('victory')
  })
})
