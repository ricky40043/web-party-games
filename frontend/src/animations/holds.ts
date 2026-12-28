import * as THREE from 'three'
import { pinOn, type LimbPin, type Pins } from './core/limb-pin'

type Holder = { pin(pins: Pins | null): void }
type Pusher = Holder & { root: THREE.Object3D; shoulderHeight: number | null }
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

/** Both palms flat against something round in front of the character: a snowball, a barrel, a bottle. `radius` is measured at `height` (world). */
export function palmsOn(who: Pusher, centre: THREE.Vector3, radius: number, height: number, spread = 0.45, fist = 0) {
  const back = who.root.getWorldPosition(new THREE.Vector3()).sub(centre).setY(0).normalize(), up = new THREE.Vector3(0, 1, 0)
  const hand = (side: number): LimbPin => {
    const out = back.clone().applyAxisAngle(up, side * spread), palm = out.clone().negate()
    return { at: out.clone().multiplyScalar(radius + 0.02).add(centre).setY(height), palm, fingers: up.clone().addScaledVector(palm, 0.5).normalize(), fist }
  }
  who.pin({ leftHand: hand(-1), rightHand: hand(1) })
}

/** One hand in front of the other on a rope that runs from `at` towards `to`. */
export function ropePins(at: THREE.Vector3, to: THREE.Vector3): Pins {
  const along = to.clone().sub(at).normalize(), left = new THREE.Vector3(0, 1, 0).cross(along).normalize(), down = left.clone().cross(along).negate()
  if (down.y > 0) down.negate()
  const hand = (reach: number, palm: THREE.Vector3): LimbPin => ({ at: at.clone().addScaledVector(along, reach), palm, fingers: down, fist: 1 })
  return { leftHand: hand(0.2, left.clone().negate()), rightHand: hand(0, left) }
}

/** Both hands on the near edge of a tilting board; `edge` is the middle of that edge and `across` runs along it, in the board's space. */
export function edgePins(board: THREE.Object3D, edge: XYZ, half: number, facing: 'x' | 'z' = 'z'): Pins {
  const hand = (side: number) => facing === 'z'
    ? pinOn(board, { x: edge.x + side * half, y: edge.y, z: edge.z }, { fingers: { x: 0, y: -0.15, z: 1 }, palm: { x: 0, y: -1, z: 0 }, fist: 0.35 })
    : pinOn(board, { x: edge.x, y: edge.y, z: edge.z - side * half }, { fingers: { x: 1, y: -0.15, z: 0 }, palm: { x: 0, y: -1, z: 0 }, fist: 0.35 })
  return { leftHand: hand(1), rightHand: hand(-1) }
}

/** Sitting in an inflatable ring centred on `who`: hips in the hole, a hand on either side, feet over the front. `radius` / `top` in the root's own space. */
export function tubePins(who: Holder & { root: THREE.Object3D; bodyWorldQuaternion(out: THREE.Quaternion): THREE.Quaternion }, radius: number, top: number) {
  who.root.updateWorldMatrix(true, false)
  const scale = who.root.getWorldScale(new THREE.Vector3()).x, turn = who.bodyWorldQuaternion(new THREE.Quaternion()), base = who.root.getWorldPosition(new THREE.Vector3())
  const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(turn), at = (x: number, y: number, z: number) => dir(x * scale, y * scale, z * scale).add(base)
  const hand = (left: number): LimbPin => ({ at: at(left * radius * 0.95, top + 0.05, radius * 0.3), fingers: dir(left * 0.5, -0.3, 0.8), palm: dir(0, -1, -0.2), fist: 0.4 })
  who.pin({ hips: at(0, top + 0.08, -radius * 0.35), leftHand: hand(1), rightHand: hand(-1), leftFoot: { at: at(radius * 0.35, top + 0.02, radius * 1.15) }, rightFoot: { at: at(-radius * 0.35, top + 0.02, radius * 1.15) } })
}

/** One fist above the other on something hanging or standing in front of the character: a rope, a vine, a pole. Spots are along `line`'s own Y axis. */
export function gripPins(who: { bodyWorldQuaternion(out: THREE.Quaternion): THREE.Quaternion }, line: THREE.Object3D, right: number, left: number): Pins {
  line.updateWorldMatrix(true, false)
  const turn = who.bodyWorldQuaternion(new THREE.Quaternion()), dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(turn)
  const hand = (y: number, side: number): LimbPin => ({ at: line.localToWorld(new THREE.Vector3(0, y, 0)), fingers: dir(0, 0, 1), palm: dir(side, 0, 0), fist: 1 })
  return { rightHand: hand(right, 1), leftHand: hand(left, -1) }
}
