import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CharacterMotion } from './character-motion'

/** A trunk of two bones carrying both palms, the left one ahead and lower: a rifle held 25° down. */
function rifleman() {
  const root = new THREE.Group(), spine = new THREE.Bone(), chest = new THREE.Bone(), right = new THREE.Object3D(), left = new THREE.Object3D()
  spine.position.y = 1; chest.position.y = 0.2; right.position.set(-0.1, 0.25, 0.1); left.position.set(0, 0.06, 0.5)
  root.add(spine); spine.add(chest); chest.add(right, left)
  const grip = (o: THREE.Object3D) => ({ position: (v: THREE.Vector3) => o.getWorldPosition(v), close() {} })
  const m = Object.create(CharacterMotion.prototype)
  Object.assign(m, {
    animator: { usable: true, has: () => true, mixer: { update() {} }, currentAction: null, entry: {} }, sceneRoot: root, trunk: [spine, chest], grips: { right: grip(right), left: grip(left) },
    aim: null, aimWeight: 0, aimed: [], queue: [], started: true, action: 'idle', spec: { clips: ['x'], mode: 'loop' }, clip: 'x', footBias: 0, time: 0, fists: null, closed: false,
    ensureProfile() {}, gaitFor: () => 'x',
  })
  /** Radians between the barrel and the line from the trigger hand to `to`. */
  const off = (to: THREE.Vector3) => { const r = right.getWorldPosition(new THREE.Vector3()), l = left.getWorldPosition(new THREE.Vector3()); return l.sub(r).angleTo(to.clone().sub(r)) }
  return { m, spine, chest, off, run: (n: number) => { for (let i = 0; i < n; i++) m.update('idle', 1, 1 / 60, 0) } }
}

describe('rifle aim', () => {
  for (const [name, at] of [['level ahead', [0, 1.3, 9]], ['up at a dragon to the side', [5, 3.5, 6]]] as const) it(`turns the trunk until the barrel points ${name}`, () => {
    const { m, off, run } = rifleman(), to = new THREE.Vector3(...at)
    expect(off(to)).toBeGreaterThan(0.2)
    m.aim = to; run(30)
    expect(off(to)).toBeLessThan(0.03)
  })
  it('does not wring the trunk round to a target behind', () => {
    const { m, spine, chest, run } = rifleman()
    m.aim = new THREE.Vector3(0.5, 1.3, -9); run(30)
    const none = new THREE.Quaternion()
    expect(spine.quaternion.angleTo(none) + chest.quaternion.angleTo(none)).toBeLessThan(1.4)
  })
  it('puts the bones back exactly when it stops aiming', () => {
    const { m, spine, chest, run } = rifleman()
    m.aim = new THREE.Vector3(5, 3, 6); run(20); m.aim = null; run(1)
    for (const b of [spine, chest]) expect(b.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0)
  })
})
