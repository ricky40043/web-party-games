import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { LimbPins } from '@/animations/core/limb-pin'
import { Helm } from './helm'

function body(scale: number) {
  const root = new THREE.Group(), put = (x: number, y: number, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z).multiplyScalar(scale); root.add(o); return o }
  return { root, bones: { hips: put(0, 0.9), leftUpperArm: put(0.2, 1.4), rightUpperArm: put(-0.2, 1.4), leftLowerArm: put(0.2, 1.12), leftHand: put(0.2, 0.86) } }
}
const wheel = (h: Helm) => h.group.children[1]

describe('steering wheel for drivers', () => {
  it('puts a wheel in front of the chest and both fists on its rim', () => {
    const { root, bones } = body(1), limbs = { pins: null } as unknown as LimbPins, h = new Helm(root, 'red')
    h.update(true, limbs, bones, 0.016)
    const at = wheel(h).getWorldPosition(new THREE.Vector3()), r = wheel(h).getWorldScale(new THREE.Vector3()).x
    expect(at.z).toBeGreaterThan(0.25)
    for (const hand of ['leftHand', 'rightHand'] as const) expect(limbs.pins![hand]!.at.distanceTo(at)).toBeCloseTo(r)
    expect(limbs.pins!.leftHand!.at.x).toBeGreaterThan(limbs.pins!.rightHand!.at.x)
  })
  it('fits the wheel to the body', () => {
    const y = [0.6, 1.4].map(s => { const { root, bones } = body(s), h = new Helm(root, 'red'); h.update(true, { pins: null } as unknown as LimbPins, bones, 0.016); return wheel(h).position.y })
    expect(y[0]).toBeLessThan(y[1] * 0.6)
  })
  it('leaves hands the game has pinned alone, and lets go when the ride is over', () => {
    const { root, bones } = body(1), own = { hips: new THREE.Vector3() }, limbs = { pins: own } as unknown as LimbPins, h = new Helm(root, 'red')
    h.update(true, limbs, bones, 0.016)
    expect(limbs.pins).toBe(own); expect(h.group.visible).toBe(false)
    limbs.pins = null
    h.update(true, limbs, bones, 0.016); expect(limbs.pins).not.toBeNull()
    h.update(false, limbs, bones, 0.016); expect(limbs.pins).toBeNull(); expect(h.group.visible).toBe(false)
  })
})
