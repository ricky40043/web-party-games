import * as THREE from 'three'
import type { HandGrip } from './grip'
import type { HumanoidRig } from './humanoid'

export type Limb = 'leftHand' | 'rightHand' | 'leftFoot' | 'rightFoot'
/** World-space spot a hand or foot must touch, whatever the clip does. */
export interface LimbPin {
  /** Hand: the middle of the palm / fist. Foot: the spot under the ball of the foot. */
  at: THREE.Vector3
  /** Hands: which way the fingers and the palm point (default: as the clip has the wrist). */
  fingers?: THREE.Vector3
  palm?: THREE.Vector3
  /** Hands: 1 = closed round a bar, 0 = flat. */
  fist?: number
}
/** `hips` puts the pelvis at a world position (a saddle); limbs left out keep following the clip. */
export type Pins = Partial<Record<Limb, LimbPin>> & { hips?: THREE.Vector3 }

/** A pin on something that moves: spot and directions are given in `holder`'s own space. */
export function pinOn(holder: THREE.Object3D, at: THREE.Vector3Like, hand?: { fingers: THREE.Vector3Like; palm: THREE.Vector3Like; fist?: number }): LimbPin {
  holder.updateWorldMatrix(true, false)
  const turn = holder.getWorldQuaternion(new THREE.Quaternion()), dir = (d: THREE.Vector3Like) => new THREE.Vector3().copy(d).applyQuaternion(turn)
  const pin: LimbPin = { at: holder.localToWorld(new THREE.Vector3().copy(at)) }
  return hand ? { ...pin, fingers: dir(hand.fingers), palm: dir(hand.palm), fist: hand.fist ?? 1 } : pin
}

/** Most a character bends forward (radians) to get its hands onto something. */
const MAX_LEAN = 0.6
const LIMBS: Limb[] = ['leftHand', 'rightHand', 'leftFoot', 'rightFoot']
const wp = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
const wq = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion())
function setWorldQuaternion(node: THREE.Object3D, q: THREE.Quaternion) {
  node.quaternion.copy(wq(node.parent!).invert().multiply(q))
  node.updateWorldMatrix(false, true)
}
function swing(node: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  setWorldQuaternion(node, new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()).multiply(wq(node)))
}

/** Bends the two bones above `end` so that it reaches `target`, the joint between them pointing toward `pole`. */
export function reachWith(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  const a = wp(upper), b = wp(lower), c = wp(end), la = a.distanceTo(b), lb = b.distanceTo(c)
  const dir = target.clone().sub(a), d = THREE.MathUtils.clamp(dir.length(), Math.abs(la - lb) + 1e-4, (la + lb) * 0.998)
  dir.normalize()
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize()
  const cos = THREE.MathUtils.clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1)
  const joint = a.clone().addScaledVector(dir, la * cos).addScaledVector(side, la * Math.sqrt(1 - cos * cos))
  swing(upper, b.sub(a), joint.sub(a))
  const b2 = wp(lower)
  swing(lower, wp(end).sub(b2), a.clone().addScaledVector(dir, d).sub(b2))
}

/** Holds hands, feet and pelvis on given spots on top of the playing clip, easing in and out. Call after the mixer. */
export class LimbPins {
  pins: Pins | null = null
  private lean = 0
  private readonly weight = new Map<Limb | 'hips', { w: number; last: LimbPin }>()
  private readonly saved: { node: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }[] = []

  constructor(
    private readonly bones: Partial<Record<string, THREE.Object3D>>,
    private readonly rig: Pick<HumanoidRig, 'bindings' | 'facing' | 'hipHeight' | 'ankleY'>,
    private readonly grips: { right: HandGrip; left: HandGrip } | null,
    private readonly sceneRoot: THREE.Object3D,
  ) {}

  get active() { return this.weight.size > 0 || !!this.pins }
  /** The mixer skips bones whose value did not change: take last frame's pins off before it runs. */
  restore() {
    for (const s of this.saved) { s.node.quaternion.copy(s.q); s.node.position.copy(s.p) }
    this.saved.length = 0
  }
  /** Lets go at once instead of easing out (the character was moved elsewhere). */
  drop() { this.pins = null; this.weight.clear() }
  /** How far a pinned hand is closed (undefined = not pinned). */
  fist(side: 'left' | 'right') { return this.pins?.[`${side}Hand`]?.fist }

  apply(dt: number) {
    const ease = (key: Limb | 'hips', pin: LimbPin | undefined) => {
      const s = this.weight.get(key) ?? { w: 0, last: pin! }
      if (pin) { s.last = pin; this.weight.set(key, s) } else if (!this.weight.has(key)) return null
      s.w += ((pin ? 1 : 0) - s.w) * Math.min(1, dt * 12)
      if (!pin && s.w < 0.02) { this.weight.delete(key); return null }
      return s
    }
    if (!this.active) return
    this.sceneRoot.updateWorldMatrix(true, true)
    const hip = ease('hips', this.pins?.hips && { at: this.pins.hips }), hips = this.bones.hips
    if (hip && hips) {
      this.save(hips)
      hips.position.copy(hips.parent!.worldToLocal(wp(hips).lerp(hip.last.at, hip.w)))
      hips.updateWorldMatrix(false, true)
    }
    const body = wq(this.sceneRoot).multiply(this.rig.facing), scale = this.sceneRoot.getWorldScale(new THREE.Vector3()).y
    const axis = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(body)
    this.leanIn(axis)
    for (const limb of LIMBS) {
      const s = ease(limb, this.pins?.[limb])
      if (!s) continue
      const side = limb.startsWith('left') ? 'left' : 'right', out = side === 'left' ? 1 : -1, hand = limb.endsWith('Hand')
      const [upper, lower] = (hand ? ['UpperArm', 'LowerArm'] : ['UpperLeg', 'LowerLeg']).map(n => this.bones[side + n]), end = this.bones[limb]
      if (!upper || !lower || !end) continue
      for (const n of [upper, lower, end]) this.save(n)
      const from = wp(end), turn = wq(end), at = s.last.at.clone()
      if (hand) {
        const g = this.grips?.[side]
        if (g && s.last.fingers && s.last.palm) turn.slerp(orient(g, s.last.fingers, s.last.palm), s.w)
        if (g) at.sub(g.centre.clone().multiply(end.getWorldScale(new THREE.Vector3())).applyQuaternion(turn))
        reachWith(upper, lower, end, from.lerp(at, s.w), axis(out * 0.7, -1, -0.35))
      } else {
        const bind = this.rig.bindings.find(b => b.bone === limb)
        if (bind) turn.slerp(wq(this.sceneRoot).multiply(bind.tpose), s.w)
        at.add(axis(0, this.rig.ankleY * scale, -this.rig.hipHeight * scale * 0.13))
        reachWith(upper, lower, end, from.lerp(at, s.w), axis(out * 0.22, 0.8, 1))
      }
      setWorldQuaternion(end, turn)
    }
  }
  /** Short arms: bend at the waist until the hands get there, as anyone would. */
  private leanIn(axis: (x: number, y: number, z: number) => THREE.Vector3) {
    const spine = this.bones.spine, ahead = axis(0, 0, 1)
    let short = 0
    for (const side of ['left', 'right'] as const) {
      const pin = this.pins?.[`${side}Hand`], [upper, lower, hand] = ['UpperArm', 'LowerArm', 'Hand'].map(n => this.bones[side + n])
      if (!pin || !upper || !lower || !hand) continue
      const from = wp(upper), to = pin.at.clone().sub(from), arm = from.distanceTo(wp(lower)) + wp(lower).distanceTo(wp(hand))
      if (to.dot(ahead) > 0) short = Math.max(short, to.length() - arm * 1.08)
    }
    const trunk = spine && this.bones.leftUpperArm ? wp(this.bones.leftUpperArm).distanceTo(wp(spine)) : 0
    const want = trunk ? Math.min(MAX_LEAN, Math.max(0, short) / trunk * 1.3) : 0
    this.lean += (want - this.lean) * 0.2
    if (!spine || this.lean < 0.01) return
    this.save(spine)
    setWorldQuaternion(spine, new THREE.Quaternion().setFromAxisAngle(axis(1, 0, 0), this.lean).multiply(wq(spine)))
    const neck = this.bones.neck ?? this.bones.head
    if (neck) { this.save(neck); setWorldQuaternion(neck, new THREE.Quaternion().setFromAxisAngle(axis(1, 0, 0), -this.lean * 0.7).multiply(wq(neck))) }
  }
  private save(node: THREE.Object3D) { this.saved.push({ node, q: node.quaternion.clone(), p: node.position.clone() }) }
}

/** World rotation of the hand bone that points its fingers and palm the given ways. */
function orient(g: HandGrip, fingers: THREE.Vector3, palm: THREE.Vector3) {
  const basis = (f: THREE.Vector3, p: THREE.Vector3) => {
    const y = f.clone().normalize(), z = p.clone().addScaledVector(y, -p.dot(y)).normalize()
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z))
  }
  return basis(fingers, palm).multiply(basis(g.fingers, g.palm).invert())
}
