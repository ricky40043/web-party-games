/**
 * Characters rebuilt from a single picture are one closed surface: arms, hands, jacket and legs are welded together in
 * the pose of the picture (Conan even has his hands in his pockets). Swinging a limb as far as a clip asks tears the
 * jacket along with it. These characters follow only part of the way with their arms and legs; the trunk, the head
 * and jumping stay as they are, which costs nothing because nothing is welded to them.
 */
import * as THREE from 'three'
import type { BoneMap, HumanoidBone } from './humanoid'

/** Share of a clip each part of the body follows: 1 = all of it, 0 = stays as modelled. */
export interface Reach { arms: number; legs: number; trunk: number }

/** Chosen by measurement, see character-stretch.test.ts. */
export const REACH: Readonly<Record<string, Reach>> = {
  conan: { arms: 0.12, legs: 0.35, trunk: 0.6 },
  rimuru: { arms: 0.2, legs: 0.4, trunk: 0.7 },
  anya: { arms: 0.35, legs: 0.5, trunk: 1 },
  tanjiro: { arms: 0.15, legs: 0.4, trunk: 0.6 },
  'cc-sakura': { arms: 0.2, legs: 0.5, trunk: 0.8 },
  usagi: { arms: 0.3, legs: 0.5, trunk: 1 },
  luffy: { arms: 0.6, legs: 0.35, trunk: 0.8 },
}
const reachOf = (bone: HumanoidBone, r: Reach) => /Shoulder|Arm|Hand/.test(bone) ? r.arms : /Leg|Foot|Toes/.test(bone) ? r.legs : bone === 'hips' ? 1 : r.trunk

export type RestPose = ReadonlyMap<string, { q: THREE.Quaternion; p: THREE.Vector3 }>
/** Call while the skeleton is still in the pose it was modelled in. */
export function restPose(map: BoneMap): RestPose {
  return new Map(Object.values(map).map(n => [n!.name, { q: n!.quaternion.clone(), p: n!.position.clone() }]))
}

const FPS = 30
/**
 * A copy of `clip` whose limbs stay near the rest pose. Straighter legs would leave a crouching body with its feet in
 * the floor, so the pelvis is moved to keep the lower foot at the height the original clip has it.
 */
export function restrainClip(clip: THREE.AnimationClip, root: THREE.Object3D, map: BoneMap, rest: RestPose, reach: Reach): THREE.AnimationClip {
  const hips = map.hips, feet = [map.leftFoot, map.rightFoot]
  if (!hips || !feet[0] || !feet[1]) return clip
  const bones = Object.entries(map) as [HumanoidBone, THREE.Object3D][]
  const limit = new Map(bones.map(([b, n]) => [n.name, reachOf(b, reach)]))
  const tracks = clip.tracks.map(t => {
    const dot = t.name.lastIndexOf('.'), name = t.name.slice(0, dot), k = limit.get(name) ?? 1, r = rest.get(name)
    if (k >= 1 || !r || t.name.slice(dot) !== '.quaternion') return t.clone()
    const out = t.clone(), q = new THREE.Quaternion()
    for (let i = 0; i < out.values.length; i += 4) r.q.clone().slerp(q.fromArray(out.values, i), k).toArray(out.values, i)
    return out
  })

  // Played on the real joints for a moment, then put back.
  const names = new Set([...clip.tracks.map(t => t.name.slice(0, t.name.lastIndexOf('.'))), ...rest.keys()])
  const nodes = new Map([...names].map(n => [n, root.getObjectByName(n)] as const))
  const before = [...nodes.values()].filter(n => !!n).map(n => ({ n: n!, q: n!.quaternion.clone(), p: n!.position.clone(), s: n!.scale.clone() }))
  const player = (from: THREE.KeyframeTrack[]) => from.map(t => {
    const dot = t.name.lastIndexOf('.')
    return { node: nodes.get(t.name.slice(0, dot)), prop: t.name.slice(dot + 1) as 'quaternion' | 'position' | 'scale', at: (t as any).createInterpolant() as THREE.Interpolant }
  })
  const pose = (tracks: ReturnType<typeof player>, time: number) => {
    for (const [name, r] of rest) { const n = nodes.get(name); if (n) { n.quaternion.copy(r.q); n.position.copy(r.p) } }
    for (const t of tracks) if (t.node) (t.node[t.prop] as THREE.Quaternion).fromArray(t.at.evaluate(time) as unknown as number[])
    root.updateMatrixWorld(true)
  }
  const inRoot = new THREE.Matrix4(), v = new THREE.Vector3()
  const lowerFoot = () => Math.min(...feet.map(f => v.setFromMatrixPosition(f!.matrixWorld).applyMatrix4(inRoot).y))
  root.updateMatrixWorld(true); inRoot.copy(root.matrixWorld).invert()
  const full = player(clip.tracks), held = player(tracks)
  for (const [name, r] of rest) { const n = nodes.get(name); if (n) { n.quaternion.copy(r.q); n.position.copy(r.p) } }
  root.updateMatrixWorld(true)
  const standing = lowerFoot()
  const n = Math.max(2, Math.ceil(clip.duration * FPS) + 1), times = new Float32Array(n), values = new Float32Array(n * 3)
  const at: { pelvis: THREE.Vector3; toParent: THREE.Matrix4 }[] = []
  let lowest = Infinity
  for (let i = 0; i < n; i++) {
    const time = times[i] = clip.duration * i / (n - 1)
    pose(full, time); const want = lowerFoot()
    pose(held, time)
    lowest = Math.min(lowest, want)
    // Move the pelvis straight up or down in the model's own space, whatever way its parent is turned.
    const lift = want - lowerFoot(), world = v.setFromMatrixPosition(hips.matrixWorld).applyMatrix4(inRoot)
    world.y += lift
    at.push({ pelvis: world.clone(), toParent: hips.parent!.matrixWorld.clone().invert().multiply(root.matrixWorld) })
  }
  // The feet no longer tilt with the clip, so its lowest moment must be exactly on the floor, neither floating nor sunk.
  const float = lowest - standing
  at.forEach((p, i) => { p.pelvis.y -= float; p.pelvis.applyMatrix4(p.toParent).toArray(values, i * 3) })
  for (const b of before) { b.n.quaternion.copy(b.q); b.n.position.copy(b.p); b.n.scale.copy(b.s) }
  root.updateMatrixWorld(true)
  const hipsTrack = `${hips.name}.position`
  return new THREE.AnimationClip(clip.name, clip.duration, [...tracks.filter(t => t.name !== hipsTrack), new THREE.VectorKeyframeTrack(hipsTrack, times, values)])
}

/** Applies the limits of the character `id` to clips made for its own skeleton; everyone else's are returned untouched. */
export function restrainOwnClips(id: string, root: THREE.Object3D, clips: THREE.AnimationClip[], findBones: () => BoneMap): THREE.AnimationClip[] {
  const reach = REACH[id]
  if (!reach) return clips
  const map = findBones(), rest = restPose(map)
  return clips.map(c => restrainClip(c, root, map, rest, reach))
}
