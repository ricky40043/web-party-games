import { closeSync, openSync, readSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { SELECTABLE_CHARACTERS } from '@/players'
import { PLAYABLE_CHARACTER_MODELS } from '@/sdk/three/playable-character-models'
import { KEEP_OWN_ANIMATION } from './core/animator'
import { BONE_OVERRIDES } from './core/bone-overrides'
import { buildHumanoidRig, detectBoneMap, giveBonesTheirNames, missingRequired } from './core/humanoid'

/** Skeleton of a real character file, built the way GLTFLoader does it. */
function skeleton(file: string) {
  const fd = openSync('public/character-models/' + file, 'r'), head = Buffer.alloc(20); readSync(fd, head, 0, 20, 0)
  const json = Buffer.alloc(head.readUInt32LE(12)); readSync(fd, json, 0, json.length, 20); closeSync(fd)
  const gltf = JSON.parse(json.toString('utf8')), joints = new Set<number>((gltf.skins ?? []).flatMap((s: any) => s.joints)), names = new Map<string, number>()
  const nodes: THREE.Object3D[] = gltf.nodes.map((n: any, i: number) => {
    const o = joints.has(i) ? new THREE.Bone() : n.mesh !== undefined ? new THREE.Mesh() : new THREE.Object3D(), name = THREE.PropertyBinding.sanitizeNodeName(n.name ?? '')
    const k = names.get(name); names.set(name, (k ?? 0) + 1); o.name = k ? `${name}_${k}` : name
    if (n.matrix) o.applyMatrix4(new THREE.Matrix4().fromArray(n.matrix))
    if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale)
    return o
  })
  gltf.nodes.forEach((n: any, i: number) => n.children?.forEach((c: number) => nodes[i].add(nodes[c])))
  const root = new THREE.Group(); for (const i of gltf.scenes[gltf.scene ?? 0].nodes) root.add(nodes[i]); root.updateMatrixWorld(true)
  return root
}

// 認不出骨架的角色會默默退回舊的僵硬動作：曾有 11 個角色在每一款遊戲都這樣。
describe('every selectable character can use the motion-capture clips', () => {
  it.each(SELECTABLE_CHARACTERS.filter(id => !KEEP_OWN_ANIMATION.has(id)))('%s', id => {
    const root = skeleton(PLAYABLE_CHARACTER_MODELS[id].file); giveBonesTheirNames(root)
    const map = detectBoneMap(root, BONE_OVERRIDES[id])
    expect(missingRequired(map)).toEqual([])
    for (const name of Object.values(BONE_OVERRIDES[id] ?? {})) expect(Object.values(map).some(b => b!.name === name), name).toBe(true)
    const rig = buildHumanoidRig(root, map), y = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()).y
    expect(rig.hipHeight).toBeGreaterThan(0)
    expect(y(map.head!)).toBeGreaterThan(y(map.hips!)); expect(y(map.hips!)).toBeGreaterThan(y(map.leftFoot!))
  })
})
