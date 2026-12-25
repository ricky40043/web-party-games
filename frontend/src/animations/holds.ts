import type * as THREE from 'three'
import { pinOn, type LimbPin, type Pins } from './core/limb-pin'

type Holder = { pin(pins: Pins | null): void }
type XYZ = THREE.Vector3Like

/**
 * Seated driver. `seat` is the group the character sits in; `wheel` is the hub of the steering wheel and `hips` the
 * pelvis, both in the seat's space with the nose of the vehicle at `nose` (default +X).
 */
export function holdWheel(driver: Holder, seat: THREE.Object3D, wheel: XYZ, radius: number, hips: XYZ, nose: 'x' | 'z' = 'x') {
  const hand = (left: number): LimbPin => nose === 'x'
    ? pinOn(seat, { x: wheel.x, y: wheel.y, z: wheel.z - left * radius }, { fingers: { x: 1, y: 0.15, z: 0 }, palm: { x: 0, y: -0.7, z: left * 0.7 } })
    : pinOn(seat, { x: wheel.x + left * radius, y: wheel.y, z: wheel.z }, { fingers: { x: 0, y: 0.15, z: 1 }, palm: { x: -left * 0.7, y: -0.7, z: 0 } })
  driver.pin({ hips: pinOn(seat, hips).at, leftHand: hand(1), rightHand: hand(-1) })
}

/** Both fists round a bar lying along `bar`'s own X axis, the character standing on its -Z side (a pump, a lever, a cart). */
export function barPins(bar: THREE.Object3D, half: number, y = 0): Pins {
  const hand = (side: number) => pinOn(bar, { x: side * half, y, z: 0 }, { fingers: { x: 0, y: -0.2, z: 1 }, palm: { x: 0, y: -1, z: -0.2 } })
  return { leftHand: hand(1), rightHand: hand(-1) }
}

/** One fist round an upright handle along `stick`'s own Y axis, `y` up from its origin (a mallet, a flag). */
export function stickPin(stick: THREE.Object3D, y: number, hand: 'left' | 'right' = 'right'): LimbPin {
  return pinOn(stick, { x: 0, y, z: 0 }, { fingers: { x: 0, y: 0, z: 1 }, palm: { x: hand === 'right' ? 1 : -1, y: 0, z: 0 } })
}
