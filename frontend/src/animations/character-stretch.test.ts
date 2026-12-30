import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { PLAYABLE_CHARACTER_MODELS } from '@/sdk/three/playable-character-models'
import { clipMeta } from './catalog'
import { decodePack, type PackedClip } from './core/clip-pack'
import { bakeClip, buildHumanoidRig, detectBoneMap } from './core/humanoid'
import { REACH, restPose, restrainClip, restrainOwnClips } from './core/restraint'
import { StretchMeter, loadGlb } from './mesh-stretch'

const packs = new Map<string, Map<string, PackedClip>>()
function mocap(id: string) {
  const { pack } = clipMeta(id)!
  if (!packs.has(pack)) packs.set(pack, decodePack(JSON.parse(readFileSync(`public/animations/packs/${pack}.json`, 'utf8'))))
  return packs.get(pack)!.get(id)!
}
const load = async (id: string) => {
  const { root, clips } = await loadGlb('public/character-models/' + PLAYABLE_CHARACTER_MODELS[id].file)
  const map = detectBoneMap(root), rest = restPose(map), rig = buildHumanoidRig(root, map)
  return { root, clips, map, rest, rig, meter: new StretchMeter(root, 2, 5000) }
}
// 頒獎、待機、走跑跳、受擊、被淘汰、攻擊。
const CLIPS = ['superhero', 'cheer-open', 'wave-big', 'wave-hello', 'idle-pockets', 'idle-akimbo', 'walk-mocap', 'run-mocap', 'jump-air', 'hit-chest', 'knockback', 'sad-idle', 'punch-cross']

describe('single-picture characters keep their shape', () => {
  it('lists every model that was rebuilt from one picture', () => {
    const dir = 'public/character-models/'
    const welded = readdirSync(dir).filter(f => f.endsWith('.json') && /TripoSR|Single-image/.test(readFileSync(dir + f, 'utf8'))).map(f => f.slice(0, -5))
    expect(Object.keys(REACH).sort()).toEqual(welded.sort())
  })

  it.each(Object.keys(REACH))('%s', async id => {
    const { root, clips, map, rest, rig, meter } = await load(id)
    for (const c of CLIPS) {
      const { torn } = meter.clip(restrainClip(bakeClip(mocap(c), rig), root, map, rest, REACH[id]), 4)
      expect(torn, c).toBeLessThan(0.12)
    }
    for (const c of restrainOwnClips(id, root, clips, () => map)) expect(meter.clip(c, 4).torn, `own ${c.name}`).toBeLessThan(0.12)
  })

  it('the meter sees the fault it guards against, and leaves a sound character alone', async () => {
    const conan = await load('conan'), naruto = await load('naruto')
    expect(conan.meter.clip(bakeClip(mocap('cheer-open'), conan.rig), 4).torn).toBeGreaterThan(0.4)
    expect(naruto.meter.clip(bakeClip(mocap('cheer-open'), naruto.rig), 4).torn).toBeLessThan(0.06)
    expect(restrainOwnClips('naruto', naruto.root, naruto.clips, () => naruto.map)).toBe(naruto.clips)
  })

  it('still moves, keeps its feet at the floor, and puts the skeleton back', async () => {
    const { root, map, rest, rig } = await load('conan')
    const at = (o: THREE.Object3D) => { root.updateMatrixWorld(true); return o.getWorldPosition(new THREE.Vector3()) }
    const low = () => Math.min(at(map.leftFoot!).y, at(map.rightFoot!).y)
    const floor = low(), head = at(map.head!), before = Object.values(map).map(n => n!.quaternion.toArray())
    const clip = restrainClip(bakeClip(mocap('run-mocap'), rig), root, map, rest, REACH.conan)
    expect(Object.values(map).map(n => n!.quaternion.toArray())).toEqual(before)
    const mixer = new THREE.AnimationMixer(root); mixer.clipAction(clip).play()
    let lowest = Infinity, moved = 0
    for (let i = 0; i < 12; i++) { mixer.setTime(clip.duration * i / 12); lowest = Math.min(lowest, low()); moved = Math.max(moved, at(map.head!).distanceTo(head)) }
    expect(Math.abs(lowest - floor)).toBeLessThan(head.y * 0.06)
    expect(moved).toBeGreaterThan(head.y * 0.02)
  })

  it("does not pull Conan's shoes into strips when he walks or runs, and he still steps", async () => {
    const { root, clips, map, rest, rig, meter } = await load('conan')
    const own = restrainOwnClips('conan', root, clips, () => map).filter(c => /walk|run/i.test(c.name))
    const gaits = [...own, ...['walk-mocap', 'run-mocap'].map(c => restrainClip(bakeClip(mocap(c), rig), root, map, rest, REACH.conan))]
    const at = (o: THREE.Object3D) => { root.updateMatrixWorld(true); return o.getWorldPosition(new THREE.Vector3()) }
    const tall = at(map.head!).y
    for (const clip of gaits) {
      const mixer = new THREE.AnimationMixer(root); mixer.clipAction(clip).play()
      const gap: number[] = []
      for (let i = 0; i < 24; i++) { mixer.setTime(clip.duration * i / 24); gap.push(at(map.leftFoot!).z - at(map.rightFoot!).z) }
      mixer.stopAllAction()
      // The shoes tore at .093 before the legs were held closer; a stride much under a fifth of his height reads as gliding.
      expect(meter.clip(clip, 12).torn, clip.name).toBeLessThan(0.06)
      expect(Math.max(...gap) - Math.min(...gap), clip.name).toBeGreaterThan(tall * 0.15)
    }
  })
})
