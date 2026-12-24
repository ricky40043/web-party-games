import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { LimbPins, reachWith } from './limb-pin'

const pos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
/** Pelvis with one straight leg (0.4 + 0.4), in a body turned and scaled like a character in a game. */
function leg() {
  const root = new THREE.Group(), hips = new THREE.Object3D(), up = new THREE.Object3D(), low = new THREE.Object3D(), foot = new THREE.Object3D()
  root.scale.setScalar(0.76); root.rotation.y = 1; root.position.set(3, 0, -2)
  hips.position.y = 0.9; up.position.set(0.1, 0, 0); low.position.y = -0.4; foot.position.y = -0.4
  root.add(hips); hips.add(up); up.add(low); low.add(foot); root.updateMatrixWorld(true)
  const rig = { bindings: [{ bone: 'leftFoot', node: foot, driver: null, parentInv: new THREE.Quaternion(), tpose: new THREE.Quaternion() }], facing: new THREE.Quaternion(), hipHeight: 0.9, ankleY: 0.08 } as any
  return { root, hips, up, low, foot, pins: new LimbPins({ hips, leftUpperLeg: up, leftLowerLeg: low, leftFoot: foot }, rig, null, root) }
}
const settle = (p: LimbPins) => { for (let i = 0; i < 90; i++) { p.restore(); p.apply(1 / 60) } }

describe('limb pins', () => {
  it('bends the knee toward the pole and lands exactly on the target', () => {
    const { root, up, low, foot } = leg(), fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion)
    const target = pos(up).add(new THREE.Vector3(0, -0.4, 0)).addScaledVector(fwd, 0.2)
    reachWith(up, low, foot, target, fwd)
    expect(pos(foot).distanceTo(target)).toBeLessThan(1e-4)
    expect(pos(low).sub(pos(up)).dot(fwd)).toBeGreaterThan(0.1)
    expect(pos(up).distanceTo(pos(low))).toBeCloseTo(0.4 * 0.76)
  })
  it('stretches toward a spot out of reach instead of breaking', () => {
    const { up, low, foot } = leg(), target = pos(up).add(new THREE.Vector3(5, 0, 0))
    reachWith(up, low, foot, target, new THREE.Vector3(0, 1, 0))
    expect(pos(foot).x - pos(up).x).toBeCloseTo(0.8 * 0.76, 2)
  })
  it('keeps the pelvis on the saddle and the sole on the pedal', () => {
    const { root, hips, foot, pins } = leg(), saddle = new THREE.Vector3(3.2, 0.7, -2), pedal = new THREE.Vector3(3.5, 0.25, -1.8)
    pins.pins = { hips: saddle, leftFoot: { at: pedal } }
    settle(pins)
    expect(pos(hips).distanceTo(saddle)).toBeLessThan(1e-3)
    const ankle = new THREE.Vector3(0, 0.08, -0.9 * 0.13).multiplyScalar(0.76).applyQuaternion(root.quaternion).add(pedal)
    expect(pos(foot).distanceTo(ankle)).toBeLessThan(2e-3)
  })
  it('puts the bones back exactly once released, at once when dropped', () => {
    const { hips, up, low, pins } = leg(), before = [hips.position.clone(), up.quaternion.clone(), low.quaternion.clone()] as const
    const same = () => { expect(hips.position.distanceTo(before[0])).toBeCloseTo(0); expect(up.quaternion.angleTo(before[1])).toBeCloseTo(0); expect(low.quaternion.angleTo(before[2])).toBeCloseTo(0) }
    pins.pins = { hips: new THREE.Vector3(3, 0.6, -2), leftFoot: { at: new THREE.Vector3(3.3, 0.2, -1.8) } }
    settle(pins); pins.pins = null; settle(pins); same()
    pins.pins = { hips: new THREE.Vector3(3, 0.6, -2) }; settle(pins); pins.drop(); pins.restore(); pins.apply(1 / 60); same()
    expect(pins.active).toBe(false)
  })
})
