import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { HandGrip } from './grip'
import type { HumanoidRig } from './humanoid'

/** T-posed right arm: fingers -X, palm down, index toward +Z. */
function rightArm(withFingers: boolean) {
  const elbow = new THREE.Bone(), hand = new THREE.Bone(); elbow.add(hand); hand.position.x = -0.25
  const joints: THREE.Bone[] = []
  if (withFingers) for (const [name, z] of [['Index', 0.03], ['Middle', 0.01], ['Ring', -0.01], ['Little', -0.03]] as const) {
    let parent: THREE.Bone = hand
    for (let k = 1; k <= 3; k++) { const b = new THREE.Bone(); b.name = `J_Bip_R_${name}${k}`; b.position.set(k === 1 ? -0.09 : -0.03, 0, k === 1 ? z : 0); parent.add(b); parent = b; joints.push(b) }
  }
  elbow.updateMatrixWorld(true)
  const rig = { map: { rightHand: hand, rightLowerArm: elbow }, facing: new THREE.Quaternion(), bindings: [{ bone: 'rightHand', tpose: new THREE.Quaternion() }] } as unknown as HumanoidRig
  return { rig, hand, joints }
}

describe('HandGrip', () => {
  for (const fingers of [true, false]) it(`points a held blade out of the thumb side, edge toward the knuckles (${fingers ? 'finger bones' : 'no finger bones'})`, () => {
    const { rig, hand } = rightArm(fingers), g = new HandGrip(rig, 'right')
    expect(g.hasFingers).toBe(fingers)
    const q = g.orientation(new THREE.Quaternion(), 0)
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(q).z).toBeCloseTo(1)
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(q).x).toBeCloseTo(-1)
    hand.rotation.y = Math.PI / 2; hand.updateMatrixWorld(true) // the blade follows the wrist
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(g.orientation(q, 0)).x).toBeCloseTo(1)
  })
  it('curls the fingertips toward the palm and reopens exactly', () => {
    const { rig, hand, joints } = rightArm(true), g = new HandGrip(rig, 'right'), tip = joints[2], v = new THREE.Vector3()
    g.close(1); hand.updateMatrixWorld(true)
    expect(tip.getWorldPosition(v).y).toBeLessThan(-0.02)
    g.close(0); hand.updateMatrixWorld(true)
    expect(tip.getWorldPosition(v).y).toBeCloseTo(0)
  })
})
