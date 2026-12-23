import { afterEach, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { setActiveMotionGame, allClipsOf, profileFor } from './actions'
import { clipMeta } from './catalog'
import matrix from './catalog/game-animation-matrix.json'
import { characterActions, isNinja, LOADOUT_ACTIONS, NO_NINJA_RUN } from './loadout'
import { WeaponFx } from '@/sdk/three/weapons'

afterEach(() => setActiveMotionGame(null))
describe('character loadouts', () => {
  it('only use clips that exist', () => {
    for (const [name, acts] of Object.entries(LOADOUT_ACTIONS)) for (const [a, spec] of Object.entries(acts)) {
      for (const c of [...spec!.clips, spec!.gait?.walk, spec!.gait?.run].filter(Boolean) as string[]) expect(clipMeta(c), `${name}.${a}=${c}`).toBeTruthy()
      expect(allClipsOf(spec!).length).toBeGreaterThan(0)
    }
  })
  it('gives ninja characters the ninja run wherever the game has them run on foot', () => {
    const game = '001-mash-sprint'
    expect(isNinja('naruto')).toBe(true); expect(isNinja('drive-teal')).toBe(false)
    expect(characterActions('naruto', game, null)?.run?.clips).toEqual(['run-ninja-back'])
    expect(characterActions('drive-teal', game, null)).toBeNull()
    expect(characterActions('drive-teal', game, 'rifle')?.run?.clips).toEqual(['rifle-run'])
    // Not in the lobby profile, on top of a ball, or where the game moves another way (driving, swimming …).
    expect(characterActions('naruto', null, null)).toBeNull()
    for (const id of NO_NINJA_RUN) {
      expect(matrix.games.some(g => g.gameId === id), id).toBe(true)
      expect(characterActions('naruto', id, null)).toBeNull()
    }
    expect(profileFor('drive').actions.run?.clips).toEqual(['drive'])
    expect(characterActions('naruto', game, null, true)).toBeNull()
  })
  it('fires every round from where the muzzle is at that moment, then cleans up', () => {
    const scene = new THREE.Scene(), fx = new WeaponFx(scene), muzzle = new THREE.Vector3()
    fx.burst(o => o.copy(muzzle), new THREE.Vector3(0, 0, 9), 2, 0.1, 0)
    fx.update(0.01); muzzle.x = 5; fx.update(0.1)
    expect(scene.children.some(o => o.visible && o.position.x > 4)).toBe(true)
    for (let i = 0; i < 40; i++) fx.update(0.05)
    expect(scene.children.length).toBe(0)
  })
})
