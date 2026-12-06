import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { PartyCharacter } from './characters'
import { AnimatedCharacterModel, hasPlayableModel, loadCharacterModel, REQUIRED_CLIPS } from './character-model'
import { PLAYABLE_CHARACTER_MODELS } from './playable-character-models'

vi.mock('./character-model', async importOriginal => ({
  ...await importOriginal<typeof import('./character-model')>(),
  loadCharacterModel: vi.fn(),
}))
const registered = Object.keys(PLAYABLE_CHARACTER_MODELS)[0]
function actor(id: string) {
  const character = new PartyCharacter({id:'p',name:'QA',avatar:'',color:'red',hex:'#ff4d6d',character:id,emoji:''})
  const body = character.root.children.find(o => o instanceof THREE.Group)!
  const scene = new THREE.Scene()
  scene.add(character.root)
  return { character, body, scene }
}
function fixture() {
  const root = new THREE.Group(), model = new THREE.Group()
  root.add(model)
  const clips = REQUIRED_CLIPS.map(name => new THREE.AnimationClip(name, 1, [new THREE.NumberKeyframeTrack('.position[y]', [0,1], [0,1])]))
  return new AnimatedCharacterModel(root, model, clips)
}

describe('registered characters never render the procedural stand-in', () => {
  it('hides from construction through a delayed load, then reveals only the selected model', async () => {
    let resolve!: (value: AnimatedCharacterModel) => void
    vi.mocked(loadCharacterModel).mockImplementationOnce(() => new Promise(r => { resolve = r }))
    const { character, body } = actor(registered)
    expect(body.visible).toBe(false)
    character.update(.016)
    expect(character.modelQuality).toBe('loading')
    expect(body.visible).toBe(false)
    const model = fixture()
    resolve(model)
    await vi.waitFor(() => expect(character.modelQuality).toBe('glb'))
    expect(body.visible).toBe(true)
    expect(body.children.filter(o => o.visible)).toEqual([model.root])
    character.disposeModel()
    expect(body.visible).toBe(false)
  })
  it('keeps failed registered model hidden rather than showing a different character', async () => {
    vi.mocked(loadCharacterModel).mockRejectedValueOnce(new Error('network error'))
    const { character, body } = actor(registered)
    character.update(.016)
    await vi.waitFor(() => expect(character.modelQuality).toBe('fallback'))
    expect(body.visible).toBe(false)
  })
  it('discarded load cannot reveal a stale actor after switching', async () => {
    let resolve!: (value: AnimatedCharacterModel) => void
    vi.mocked(loadCharacterModel).mockImplementationOnce(() => new Promise(r => { resolve = r }))
    const { character, body } = actor(registered)
    character.update(.016)
    character.disposeModel()
    const model = fixture()
    const dispose = vi.spyOn(model,'dispose')
    resolve(model)
    await vi.waitFor(() => expect(dispose).toHaveBeenCalledOnce())
    expect(body.visible).toBe(false)
  })
  it('preserves intentionally selected legacy characters without registered GLB', () => {
    const id = '__legacy_test__'
    expect(hasPlayableModel(id)).toBe(false)
    const { character, body } = actor(id)
    character.update(.016)
    expect(body.visible).toBe(true)
  })
})
