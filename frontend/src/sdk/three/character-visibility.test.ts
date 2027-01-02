import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { PartyCharacter } from './characters'
import { AnimatedCharacterModel, hasPlayableModel, loadCharacterModel, REQUIRED_CLIPS } from './character-model'
import { PLAYABLE_CHARACTER_MODELS } from './playable-character-models'

vi.mock('./character-model', async importOriginal => ({
  ...await importOriginal<typeof import('./character-model')>(),
  loadCharacterModel: vi.fn(),
}))
afterEach(() => { vi.mocked(loadCharacterModel).mockReset() })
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
  it('兩次重試後仍失敗，保留名牌和色圈且不顯示替身', async () => {
    vi.mocked(loadCharacterModel).mockRejectedValue(new Error('network error'))
    const { character, body } = actor(registered)
    for (const dt of [.016,.5,1]) {
      await frame(character,dt)
      expect(body.visible).toBe(false)
      expect(character.labelBox()).not.toBeNull()
      expect(ringOf(character)).toBeDefined()
    }
    expect(character.modelQuality).toBe('fallback')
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

async function frame(character: PartyCharacter, dt: number) {
  character.update(dt)
  await new Promise<void>(resolve => setTimeout(resolve, 0))
}

const ringOf = (ch: PartyCharacter) => ch.root.getObjectByName('model-fallback-ring') as
  THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | undefined

it('八人長名載入持續失敗，最多各試三次，仍有對應色圈與名牌', async () => {
  const load = vi.mocked(loadCharacterModel).mockClear()
  const scene = new THREE.Scene()
  for (let i=0; i<8; i++) {
    const hex = '#ff4d6'+i
    const ch = new PartyCharacter({id:'p'+i,name:'無敵的大和（狼形態）',avatar:'',color:'red',hex,character:registered,emoji:''}, i)
    scene.add(ch.root)
    for(let n=0;n<3;n++) load.mockRejectedValueOnce(new Error('offline'))
    await frame(ch,.016)
    const ring = ringOf(ch)
    expect(ring?.material.color.getHexString()).toBe(hex.slice(1))
    await frame(ch,.375)
    expect(load).toHaveBeenCalledTimes(i*3+1)
    await frame(ch,.125)
    await frame(ch,.875)
    expect(load).toHaveBeenCalledTimes(i*3+2)
    await frame(ch,.125)
    await frame(ch,5)
    expect(load).toHaveBeenCalledTimes(i*3+3)
    expect(ch.modelQuality).toBe('fallback')
    ch.undress()
    expect(ringOf(ch)?.visible).toBe(true)
    expect(ch.labelBox()).not.toBeNull()
    const geo = vi.spyOn(ring!.geometry,'dispose')
    const mat = vi.spyOn(ring!.material,'dispose')
    ch.disposeModel()
    expect(ringOf(ch)).toBeUndefined()
    expect(geo).toHaveBeenCalledOnce()
    expect(mat).toHaveBeenCalledOnce()
  }
})

it('空模型重試成功時只留下指定角色與名牌', async () => {
  const model = fixture()
  vi.mocked(loadCharacterModel).mockResolvedValueOnce(null).mockResolvedValueOnce(model)
  const {character,body} = actor(registered)
  character.setLabelVisible(false)
  await frame(character,0)
  character.setLabelVisible(false)
  expect(character.labelBox()).not.toBeNull()
  expect(ringOf(character)).toBeDefined()
  await frame(character,.5)
  expect(character.modelQuality).toBe('glb')
  expect(body.children.filter(c=>c.visible)).toEqual([model.root])
  expect(ringOf(character)).toBeUndefined()
  expect(character.labelBox()).toBeNull()
  character.disposeModel()
})

it('退場取消待重試，遲來的失敗也不建立色圈', async () => {
  const load = vi.mocked(loadCharacterModel).mockClear()
  for (const late of [false,true]) {
    const {character} = actor(registered)
    load.mockRejectedValueOnce(new Error('offline'))
    const pending = frame(character,0)
    if (!late) await pending
    character.disposeModel()
    await pending
    await frame(character,2)
    expect(ringOf(character)).toBeUndefined()
  }
  expect(load).toHaveBeenCalledTimes(2)
})
