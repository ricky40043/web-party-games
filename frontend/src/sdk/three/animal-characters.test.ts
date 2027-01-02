import { createHash } from 'node:crypto'
import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { bodyTypeOf } from '@/animations/body-type'
import { detectBoneMap, giveBonesTheirNames, missingRequired } from '@/animations/core/humanoid'
import { REACH, restrainOwnClips } from '@/animations/core/restraint'
import { SELECTABLE_CHARACTERS, SELECTABLE_GROUPS, characterGroup, isSelectableCharacter } from '@/players'
import { ASSET_REGISTRY } from './asset-system'
import { APPROVED_CHARACTER_MODELS } from './approved-character-models'
import { AnimatedCharacterModel, MAX_BYTES, REQUIRED_CLIPS, UNLIT_OVERRIDE_CHARACTERS, hasPlayableModel, loadCharacterModel } from './character-model'
import { PartyCharacter } from './characters'
import { PLAYABLE_CHARACTER_MODELS } from './playable-character-models'

vi.mock('./character-model', async importOriginal => ({
  ...await importOriginal<typeof import('./character-model')>(),
  loadCharacterModel: vi.fn(),
}))

const DIR = 'public/character-models/'
const RELEASED_ANIMALS = ['bunny', 'bear', 'cat', 'frog', 'fox', 'penguin', 'panda', 'chick', 'otter', 'dino', 'owl', 'pig'] as const
const LEGACY_FALLBACK_IDS = ['sasuke'] as const

function parseGlb(file: string) {
  const buf = readFileSync(DIR + file)
  const jsonLen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  const joints = new Set<number>((gltf.skins ?? []).flatMap((s: any) => s.joints))
  const names = new Map<string, number>()
  const nodes: THREE.Object3D[] = gltf.nodes.map((n: any, i: number) => {
    const o = joints.has(i) ? new THREE.Bone() : n.mesh !== undefined ? new THREE.Mesh() : new THREE.Object3D()
    const raw = THREE.PropertyBinding.sanitizeNodeName(n.name ?? '')
    const k = names.get(raw)
    names.set(raw, (k ?? 0) + 1)
    o.name = k ? `${raw}_${k}` : raw
    if (n.matrix) o.applyMatrix4(new THREE.Matrix4().fromArray(n.matrix))
    if (n.translation) o.position.fromArray(n.translation)
    if (n.rotation) o.quaternion.fromArray(n.rotation)
    if (n.scale) o.scale.fromArray(n.scale)
    return o
  })
  gltf.nodes.forEach((n: any, i: number) => n.children?.forEach((c: number) => nodes[i].add(nodes[c])))
  const root = new THREE.Group()
  for (const i of gltf.scenes[gltf.scene ?? 0].nodes) root.add(nodes[i])
  root.updateMatrixWorld(true)
  return { buf, gltf, root }
}

function readWebpHeader(file: string) {
  const size = statSync(DIR + file).size
  const fd = openSync(DIR + file, 'r')
  const head = Buffer.alloc(12)
  try {
    readSync(fd, head, 0, 12, 0)
  } finally {
    closeSync(fd)
  }
  return { size, riff: head.toString('ascii', 0, 4), webp: head.toString('ascii', 8, 12) }
}

function mockAnimatedModel() {
  const root = new THREE.Group()
  const model = new THREE.Group()
  root.add(model)
  const clips = REQUIRED_CLIPS.map(name => new THREE.AnimationClip(name, 1, [new THREE.NumberKeyframeTrack('.position[y]', [0, 1], [0, 1])]))
  return new AnimatedCharacterModel(root, model, clips)
}

describe('original animal GLB characters (all 12)', () => {
  it('registers all 12 original animals as approved selectable models in 原創動物 and asset-registry.json', () => {
    expect(SELECTABLE_GROUPS).toContain('原創動物')
    for (const id of RELEASED_ANIMALS) {
      expect(Object.prototype.hasOwnProperty.call(APPROVED_CHARACTER_MODELS, id)).toBe(true)
      expect(Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, id)).toBe(true)
      expect(APPROVED_CHARACTER_MODELS[id]).toEqual({
        file: `${id}.glb`,
        front: '+Z',
        portrait: `${id}.webp`,
      })
      const meta = JSON.parse(readFileSync(`${DIR}${id}.json`, 'utf8'))
      const reg = ASSET_REGISTRY.get(`character.animal.${id}.01`)
      expect(reg, `asset-registry.json missing character.animal.${id}.01`).toBeDefined()
      expect(reg?.category).toBe('character')
      expect(reg?.license).toBe('CC0-1.0')
      expect(reg?.variants.classic).toEqual({ type: 'glb', url: `/character-models/${id}.glb`, bytes: meta.bytes, sha256: meta.sha256 })
      expect(reg?.variants.detailed).toEqual({ type: 'glb', url: `/character-models/${id}.glb`, bytes: meta.bytes, sha256: meta.sha256 })
      expect(isSelectableCharacter(id)).toBe(true)
      expect(SELECTABLE_CHARACTERS).toContain(id)
      expect(characterGroup(id)).toBe('原創動物')
      expect(bodyTypeOf(id)).toBe('neutral')
      expect(UNLIT_OVERRIDE_CHARACTERS.has(id)).toBe(false)
      expect(Object.prototype.hasOwnProperty.call(REACH, id)).toBe(false)
    }
  })

  it.each(RELEASED_ANIMALS)('%s matches metadata SHA256/bytes/triangles, valid WebP portraits, and 22/22 bones with zero overrides', id => {
    const meta = JSON.parse(readFileSync(`${DIR}${id}.json`, 'utf8'))
    const { buf, gltf, root } = parseGlb(`${id}.glb`)
    expect(meta.reviewed).toBe(true)
    expect(meta.front).toBe('+Z')
    expect(meta.source).not.toMatch(/TripoSR|Single-image/)
    expect(buf.length).toBeLessThanOrEqual(MAX_BYTES)
    expect(buf.length).toBe(meta.bytes)
    expect(createHash('sha256').update(buf).digest('hex')).toBe(meta.sha256)

    let triangles = 0
    for (const mesh of gltf.meshes) {
      for (const p of mesh.primitives) {
        triangles += gltf.accessors[p.indices ?? p.attributes.POSITION].count / 3
      }
    }
    expect(triangles).toBe(meta.triangles)
    expect(triangles).toBeLessThanOrEqual(20000)

    const clipNames = (gltf.animations ?? []).map((a: any) => a.name)
    expect(clipNames).toEqual(expect.arrayContaining([...REQUIRED_CLIPS]))

    giveBonesTheirNames(root)
    const map = detectBoneMap(root)
    expect(missingRequired(map)).toEqual([])
    expect(Object.keys(map).length).toBe(22)

    const dummyClips = REQUIRED_CLIPS.map(name => new THREE.AnimationClip(name, 1, []))
    expect(restrainOwnClips(id, root, dummyClips, () => map)).toBe(dummyClips)

    for (const file of [`${id}.webp`, `${id}-full.webp`]) {
      const h = readWebpHeader(file)
      expect(h.riff).toBe('RIFF')
      expect(h.webp).toBe('WEBP')
      expect(h.size).toBeGreaterThan(1500)
      expect(h.size).toBeLessThanOrEqual(200 * 1024)
    }
  })

  it('loads GLB models cleanly and keeps failed registered models hidden while leaving unregistered roles on procedural fallback', async () => {
    for (const id of RELEASED_ANIMALS) {
      const model = mockAnimatedModel()
      vi.mocked(loadCharacterModel).mockResolvedValueOnce(model)
      const ch = new PartyCharacter({ id: `ok-${id}`, name: id, avatar: '', color: 'blue', hex: '#3a86ff', character: id, emoji: '' })
      const body = ch.root.children.find(o => o instanceof THREE.Group)!
      new THREE.Scene().add(ch.root)
      expect(body.visible).toBe(false)
      ch.update(0.016)
      await vi.waitFor(() => expect(ch.modelQuality).toBe('glb'))
      expect(body.visible).toBe(true)
      expect(body.children.filter(o => o.visible)).toEqual([model.root])
      ch.disposeModel()

      for(let n=0;n<3;n++) vi.mocked(loadCharacterModel).mockRejectedValueOnce(new Error('network error'))
      const failed = new PartyCharacter({ id: `fail-${id}`, name: id, avatar: '', color: 'red', hex: '#ff4d6d', character: id, emoji: '' })
      const failedBody = failed.root.children.find(o => o instanceof THREE.Group)!
      new THREE.Scene().add(failed.root)
      for (const dt of [.016,.5,1]) {
        failed.update(dt)
        await new Promise<void>(resolve => setTimeout(resolve, 0))
        expect(failedBody.visible).toBe(false)
        expect(failed.labelBox()).not.toBeNull()
        expect(failed.root.getObjectByName('model-fallback-ring')).toBeDefined()
      }
      await vi.waitFor(() => expect(failed.modelQuality).toBe('fallback'))
      expect(failedBody.visible).toBe(false)
      failed.disposeModel()
    }

    for (const id of LEGACY_FALLBACK_IDS) {
      expect(hasPlayableModel(id)).toBe(false)
      expect(isSelectableCharacter(id)).toBe(false)
      const ch = new PartyCharacter({ id: `legacy-${id}`, name: id, avatar: '', color: 'green', hex: '#2ec27e', character: id, emoji: '' })
      const body = ch.root.children.find(o => o instanceof THREE.Group)!
      new THREE.Scene().add(ch.root)
      ch.update(0.016)
      expect(body.visible).toBe(true)
    }
  })
})
