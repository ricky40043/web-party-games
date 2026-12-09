import * as THREE from 'three'
import type { BoneMap } from './humanoid'

/**
 * Skirt follow. VRoid / VRM skirts are driven by "secondary" bones parented under each
 * THIGH (e.g. J_Sec_L_SkirtBack0 ← J_Bip_L_UpperLeg). In VRoid a spring-bone simulation
 * keeps them hanging; the game has no cloth physics, so they rotate rigidly with the thigh
 * and the whole skirt flips up when the character sits, lies down or kicks.
 *
 * After each animation update we re-orient every skirt root so it keeps its REST
 * orientation relative to the pelvis, blended with a little of the thigh's motion so the
 * fabric still drapes over the legs. Mesh weights are not modified; characters without
 * such bones (trousers, Mixamo rigs) are unaffected.
 */
export class SkirtFollow {
  private roots: { bone: THREE.Object3D; thigh: THREE.Object3D; restRel: THREE.Quaternion; restLocal: THREE.Quaternion }[] = []
  private hips: THREE.Object3D | null = null
  private readonly q = new THREE.Quaternion()
  private readonly hipsW = new THREE.Quaternion()
  private readonly thighW = new THREE.Quaternion()

  /** `map` may come from another instance of the same model; nodes are resolved by name. */
  constructor(root: THREE.Object3D, map: BoneMap, private readonly follow = 0.22) {
    const byName = (o?: THREE.Object3D) => (o ? root.getObjectByName(o.name) ?? null : null)
    this.hips = byName(map.hips)
    const pairs: [THREE.Object3D | null, THREE.Object3D | null][] = [[byName(map.leftUpperLeg), byName(map.leftLowerLeg)], [byName(map.rightUpperLeg), byName(map.rightLowerLeg)]]
    if (!this.hips) return
    root.updateMatrixWorld(true)
    const hipsRest = this.hips.getWorldQuaternion(new THREE.Quaternion())
    for (const [thigh, knee] of pairs) {
      if (!thigh) continue
      for (const child of thigh.children) {
        if (child === knee || !isBoneLike(child) || containsNode(child, knee)) continue
        // secondary chain hanging off the thigh (skirt, coat tails, belts)
        const restWorld = child.getWorldQuaternion(new THREE.Quaternion())
        this.roots.push({ bone: child, thigh, restRel: hipsRest.clone().invert().multiply(restWorld), restLocal: child.quaternion.clone() })
      }
    }
  }
  get count() { return this.roots.length }

  /** Call after the mixer updated the skeleton (and before rendering). */
  apply() {
    if (!this.hips || !this.roots.length) return
    this.hips.updateWorldMatrix(true, false)
    this.hips.getWorldQuaternion(this.hipsW)
    for (const r of this.roots) {
      r.thigh.updateWorldMatrix(false, false)
      r.thigh.getWorldQuaternion(this.thighW)
      // local that reproduces "rest pose relative to the pelvis": thighW^-1 · hipsW · restRel
      this.q.copy(this.thighW).invert().multiply(this.hipsW).multiply(r.restRel)
      // keep a little of the thigh-driven rest local so the skirt drapes with the leg
      r.bone.quaternion.copy(this.q).slerp(r.restLocal, this.follow)
      r.bone.updateMatrixWorld(true)
    }
  }
}

function isBoneLike(o: THREE.Object3D) { return (o as THREE.Bone).isBone || o.type === 'Bone' || o.type === 'Object3D' || o.type === 'Group' }
function containsNode(root: THREE.Object3D, target: THREE.Object3D | null) {
  if (!target) return false
  let hit = false
  root.traverse(o => { if (o === target) hit = true })
  return hit
}
