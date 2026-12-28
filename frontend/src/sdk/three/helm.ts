import * as THREE from 'three'
import type { LimbPins, Pins } from '@/animations/core/limb-pin'
import { pinOn } from '@/animations/core/limb-pin'

const SETTLE = 0.6 // seconds the wheel keeps adapting while the character sits down
const UP = new THREE.Vector3(0, 1, 0), AHEAD = new THREE.Vector3(), Q = new THREE.Quaternion()
type Bones = Partial<Record<string, THREE.Object3D>>

/**
 * A steering wheel on a column, sized to whoever sits behind it, for characters that drive something without
 * controls of its own. Both fists hold the rim and the wheel turns as the vehicle does.
 */
export class Helm {
  readonly group = new THREE.Group()
  private readonly wheel = new THREE.Group()
  private readonly column: THREE.Mesh
  private pins: Pins | null = null
  private age = 0
  private yaw = NaN
  private steer = 0

  constructor(private readonly body: THREE.Object3D, color: THREE.ColorRepresentation) {
    const rubber = new THREE.MeshStandardMaterial({ color: 0x20242e, roughness: 0.55 }), metal = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.35, metalness: 0.7 })
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { const o = new THREE.Mesh(g, m); o.castShadow = true; to.add(o); return o }
    mesh(new THREE.TorusGeometry(1, 0.13, 10, 28), rubber, this.wheel)
    for (const turn of [0, 1, 2]) {
      const spoke = mesh(new THREE.BoxGeometry(0.94, 0.16, 0.08), metal, this.wheel), a = turn * Math.PI / 2 - Math.PI
      spoke.position.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0)
      spoke.rotation.z = a
    }
    mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 18), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }), this.wheel).rotation.x = Math.PI / 2
    this.column = mesh(new THREE.CylinderGeometry(0.1, 0.14, 1, 10), metal, this.group)
    this.group.add(this.wheel)
    body.add(this.group)
  }

  /** Before the character's motion update. `on` = seated at the wheel. */
  update(on: boolean, limbs: LimbPins, bones: Bones, dt: number) {
    const free = !limbs.pins || limbs.pins === this.pins
    this.group.visible = on && free
    if (!this.group.visible) {
      if (free && this.pins) limbs.pins = null
      this.pins = null; this.age = 0; this.yaw = NaN; this.steer = 0
      return
    }
    if (this.age < SETTLE && !this.fit(bones)) { this.group.visible = false; return }
    this.age += dt
    AHEAD.set(0, 0, 1).applyQuaternion(this.body.getWorldQuaternion(Q))
    const yaw = Math.atan2(AHEAD.x, AHEAD.z)
    if (Number.isFinite(this.yaw) && dt > 0) {
      const rate = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) / dt
      this.steer += (THREE.MathUtils.clamp(rate * 0.35, -0.8, 0.8) - this.steer) * Math.min(1, dt * 8)
    }
    this.yaw = yaw
    this.wheel.rotation.z = -this.steer
    const hand = (left: number) => pinOn(this.wheel, { x: left, y: 0, z: 0 }, { fingers: { x: 0, y: 0.15, z: 1 }, palm: { x: -left * 0.7, y: -0.7, z: 0 } })
    limbs.pins = this.pins = { leftHand: hand(1), rightHand: hand(-1) }
  }

  private fit(bones: Bones): boolean {
    const at = (name: string) => bones[name] ? this.body.worldToLocal(bones[name]!.getWorldPosition(new THREE.Vector3())) : null
    const l = at('leftUpperArm'), r = at('rightUpperArm'), elbow = at('leftLowerArm'), wrist = at('leftHand'), hips = at('hips')
    if (!l || !r || !elbow || !wrist || !hips) return false
    const arm = l.distanceTo(elbow) + elbow.distanceTo(wrist), half = l.distanceTo(r) / 2, radius = Math.max(0.18, arm * 0.34)
    const centre = l.add(r).multiplyScalar(0.5)
    centre.y = THREE.MathUtils.lerp(hips.y, centre.y, 0.5)
    centre.z += Math.max(arm * 0.78, half + 0.24) // clear of a stout chest with short arms
    this.wheel.position.copy(centre)
    this.wheel.rotation.x = -0.45
    this.wheel.scale.setScalar(radius)
    const foot = new THREE.Vector3(centre.x, Math.min(0, hips.y - arm), centre.z + arm * 0.45), run = centre.clone().sub(foot), length = run.length()
    this.column.position.copy(foot).addScaledVector(run, 0.5)
    this.column.quaternion.setFromUnitVectors(UP, run.normalize())
    this.column.scale.set(radius, length, radius)
    return true
  }
}
