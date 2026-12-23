import * as THREE from 'three'
import type { HumanoidRig } from './humanoid'

type Side = 'left' | 'right'
const FINGERS: [name: string, re: RegExp][] = [['index', /index/i], ['middle', /middle/i], ['ring', /ring/i], ['little', /little|pinky/i], ['thumb', /thumb/i]]
/** Curl per joint (root → tip) in degrees for a closed fist round a handle. */
const FIST = [62, 78, 45]
const THUMB = [18, 28, 30]

/**
 * A character's hand as something that can hold a handle. Works out the palm from the rest pose (knuckles when the
 * model has finger bones, the derived T-pose otherwise), so a held item follows the wrist instead of guessing from the forearm.
 */
export class HandGrip {
  /** Hand-bone-local unit axes: along the fingers, out of the palm, and out of the thumb side of the fist. */
  readonly fingers = new THREE.Vector3()
  readonly palm = new THREE.Vector3()
  readonly thumbSide = new THREE.Vector3()
  /** Hand-bone-local centre of the closed fist. */
  readonly centre = new THREE.Vector3()
  readonly hasFingers: boolean
  private readonly joints: { node: THREE.Object3D; rest: THREE.Quaternion; axis: THREE.Vector3; angle: number }[] = []
  private readonly q = new THREE.Quaternion()

  /** `sceneRoot` must be in the pose `rig` was built from only for the bones below the hand (clips never drive those). */
  constructor(rig: HumanoidRig, side: Side) {
    const hand = rig.map[`${side}Hand`]!
    this.hand = hand
    hand.updateWorldMatrix(true, true)
    const inv = new THREE.Matrix4().copy(hand.matrixWorld).invert()
    const local = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv)
    const chains = new Map<string, THREE.Object3D[]>()
    for (const [name, re] of FINGERS) {
      const chain: THREE.Object3D[] = []
      hand.traverse(o => { if (o !== hand && (o as THREE.Bone).isBone && re.test(o.name) && !/(end|tip|nub|meta|_0|0)$/i.test(o.name) && chain.length < 3) chain.push(o) })
      if (chain.length) chains.set(name, chain)
    }
    const index = chains.get('index')?.[0], little = (chains.get('little') ?? chains.get('ring'))?.[0]
    const sign = side === 'right' ? 1 : -1
    this.hasFingers = !!index && !!little && local(index).distanceTo(local(little)) > 1e-6
    if (this.hasFingers) {
      const a = local(index!), b = local(little!), knuckles = a.clone().add(b).multiplyScalar(0.5)
      const across = b.clone().sub(a).normalize()
      this.fingers.copy(knuckles).addScaledVector(across, -knuckles.dot(across)).normalize()
      this.palm.crossVectors(this.fingers, across).multiplyScalar(sign).normalize()
      this.thumbSide.copy(across).negate()
      const len = knuckles.length()
      this.centre.copy(knuckles).multiplyScalar(0.9).addScaledVector(this.palm, len * 0.3)
    } else {
      const bind = rig.bindings.find(b => b.bone === `${side}Hand`)!
      const toHand = bind.tpose.clone().invert().multiply(rig.facing)
      this.fingers.set(-sign, 0, 0).applyQuaternion(toHand)
      this.palm.set(0, -1, 0).applyQuaternion(toHand)
      this.thumbSide.set(0, 0, 1).applyQuaternion(toHand)
      const elbow = rig.map[`${side}LowerArm`]!
      this.centre.copy(this.fingers).multiplyScalar(local(elbow).length() * 0.3)
    }
    const curl = new THREE.Vector3().crossVectors(this.fingers, this.palm).normalize()
    const handQ = hand.getWorldQuaternion(new THREE.Quaternion())
    for (const [name, chain] of chains) chain.forEach((node, i) => {
      // One shared axis for the whole chain, so it can be fixed in each joint's parent frame once.
      const axis = curl.clone().applyQuaternion(handQ).applyQuaternion(node.parent!.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize()
      this.joints.push({ node, rest: node.quaternion.clone(), axis, angle: THREE.MathUtils.degToRad((name === 'thumb' ? THUMB : FIST)[i]) })
    })
  }
  readonly hand: THREE.Object3D

  /** Closes (1) or relaxes (0) the fingers. Call after the mixer update. */
  close(amount = 1) {
    for (const j of this.joints) j.node.quaternion.setFromAxisAngle(j.axis, j.angle * amount).multiply(j.rest)
  }
  /** World position of the fist centre. */
  position(out: THREE.Vector3) { return this.hand.localToWorld(out.copy(this.centre)) }
  /**
   * World orientation for an item whose tip is +Z and cutting edge is +Y, standing out of the thumb side of the fist.
   * `lean` (radians) tips it toward the knuckles, as a relaxed sword grip does.
   */
  orientation(out: THREE.Quaternion, lean = 0.45) {
    const z = this.thumbSide.clone().multiplyScalar(Math.cos(lean)).addScaledVector(this.fingers, Math.sin(lean)).normalize()
    const y = this.fingers.clone().addScaledVector(z, -this.fingers.dot(z)).normalize()
    out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z))
    return out.premultiply(this.hand.getWorldQuaternion(this.q))
  }
}
