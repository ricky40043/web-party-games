import * as THREE from 'three'
import type { Boss } from './logic'
import { bossMaterials } from '@/sdk/three/boss-regalia'

/** All parts of the GLB use the same bind space (+Z faces the audience). */
export class SunQueen {
  private head: THREE.Group
  private tail: THREE.Group
  private sides: { sign: number; feel: THREE.Group; front: THREE.Group; back: THREE.Group; legs: THREE.Group[] }[] = []
  private eyes: THREE.MeshStandardMaterial[]
  private hp?: number
  private rollTime = Infinity
  private wingPhase = 0
  private tuck = 0
  private rest = 0
  private aim = 0
  private tilt = 0

  constructor(readonly root: THREE.Group) {
    const pivot = (name: string, x: number, y: number, z: number, parent = root) => {
      const node = root.getObjectByName(name)
      if (!node) throw new Error('Missing queen part ' + name)
      const joint = new THREE.Group()
      parent.add(joint)
      joint.position.set(x, y, z)
      joint.attach(node)
      return joint
    }
    this.head = pivot('Queen', 0, 0.7, 0.77)
    this.tail = pivot('Abdomen', 0, 0, -0.38)
    for (const sign of [-1, 1]) {
      this.sides.push({
        sign,
        feel: pivot('Feel' + sign, 0.728 * sign, 0.65, 0.121, this.head),
        front: pivot('Forewing' + sign, 0.69 * sign, 0.37, -0.19),
        back: pivot('Hindwing' + sign, 0.69 * sign, 0.37, -0.19),
        legs: [0, 1, 2].map((i) => pivot('Leg' + sign + '_' + i, 0.77 * sign, 0.02, 0.56 - i * 0.78)),
      })
    }
    const materials = bossMaterials(root)
    this.eyes = materials.filter((m) => m.name === 'Iris')
    for (const m of materials)
      if (m.name === 'Glass') {
        m.side = THREE.DoubleSide
        m.depthWrite = false
      }
  }

  update(dt: number, now: number, b: Readonly<Boss>, enraged: boolean) {
    const { damp, smoothstep } = THREE.MathUtils
    const eased = smoothstep(b.t, 0, b.dur)
    const warning = b.state === 'warn' ? eased : 0
    const dive = b.state === 'dive' ? 1 : 0
    const asleep = b.state === 'rest' || b.state === 'defeated'
    const fallen = b.state === 'defeated' ? smoothstep(b.t, 0, 0.64) : 0
    // Each valid landing deducts HP. A new hit during a roll must not snap the model upright.
    if (b.state === 'rest' && this.hp !== undefined && this.hp > b.hp && this.rollTime >= 0.54) this.rollTime = 0
    this.hp = b.hp
    this.rollTime += dt
    const rolling = this.rollTime < 0.54
    const spin = rolling ? smoothstep(this.rollTime, 0, 0.54) : 0
    const bounce = Math.sin(Math.PI * spin)
    this.rest = damp(this.rest, asleep ? 1 : 0, 14, dt)
    this.tuck = damp(this.tuck, dive || 0.42 * warning, 22, dt)
    this.wingPhase += dt * (enraged ? 49 : 38) * (1 - 0.88 * this.rest) * (1 - fallen)
    const flap = Math.sin(this.wingPhase)
    const sway = Math.sin(now * 3.85)
    // Steer with the velocity while keeping a three-quarter view of the face.
    this.aim = damp(this.aim, b.state === 'hover' ? Math.cos(b.facing) * 0.96 : 0.18 * sway, 7, dt)
    this.tilt = damp(this.tilt, 0.38 * dive - 0.16 * warning + 0.09 * this.rest, 18, dt)
    this.root.position.y = 0.14 * sway * (1 - 0.57 * this.rest) + 1.32 * bounce
    this.root.rotation.set(
      this.tilt,
      this.aim,
      Math.PI * 2 * spin + 0.069 * sway - 0.135 * this.aim + fallen * 1.28,
      'YXZ',
    )
    const breath = 0.018 * Math.sin(now * (asleep ? 10 : 5))
    this.root.scale.set(1.09, 1.09 + breath - 0.13 * this.rest, 1.09)
    this.head.rotation.set(-0.43 + 0.08 * this.rest + 0.043 * sway, -0.21 * this.aim, -0.048 * sway)
    this.tail.rotation.set(0.09 + 0.25 * warning + 0.2 * this.tuck + 0.065 * sway, -0.18 * this.aim, 0)
    for (const { sign, feel, front, back, legs } of this.sides) {
      feel.rotation.z = sign * (0.125 * sway + 0.14 * flap - 0.22 * this.tuck)
      const amplitude = (1 - 0.86 * this.rest) * (1 - 0.74 * this.tuck)
      front.rotation.set(
        0.32 + 0.18 * this.rest,
        sign * (0.05 + 0.84 * this.tuck),
        sign * (0.13 + 0.49 * flap * amplitude - 0.18 * this.rest),
      )
      back.rotation.set(
        0.04,
        sign * (0.19 + 0.5 * this.tuck),
        sign * (-0.13 + 0.43 * Math.sin(this.wingPhase - 0.62) * amplitude),
      )
      legs.forEach((leg, i) => {
        leg.rotation.x = 0.18 * Math.sin(now * 6 + i * 0.74) + 0.65 * this.tuck - 0.32 * this.rest
        leg.rotation.z = sign * (0.15 * flap * amplitude + 0.23 * this.rest)
      })
    }
    for (const eye of this.eyes) {
      eye.color.setHex(enraged ? 0xff0922 : 0x33edff)
      eye.emissive.copy(eye.color)
      eye.emissiveIntensity = (enraged ? 2.1 : 0.65) + warning
    }
    return rolling ? 'roll' : b.state
  }
}
