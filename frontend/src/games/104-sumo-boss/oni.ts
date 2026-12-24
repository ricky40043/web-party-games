import * as THREE from 'three'
import { bossMaterials } from '@/sdk/three/boss-regalia'
import type { BossState } from './logic'

/** The GLB has separate rigid armour sections, all in the same bind space. */
export class Oni {
  private waist = new THREE.Group()
  private chest = new THREE.Group()
  private head = new THREE.Group()
  private limbs: { side: number; shoulder: THREE.Group; elbow: THREE.Group; leg: THREE.Object3D }[] = []
  private stones: THREE.MeshStandardMaterial[]

  constructor(readonly root: THREE.Group) {
    const part = (name: string) => {
      const mesh = root.getObjectByName(name)
      if (!mesh) throw new Error('Missing oni part ' + name)
      return mesh
    }
    const pivot = (joint: THREE.Group, parent: THREE.Group, name: string, x: number, y: number, z: number) => {
      joint.position.set(x, y, z)
      parent.add(joint)
      joint.attach(part(name))
      return joint
    }
    pivot(this.waist, root, 'Belt', 0, 1, 0)
    pivot(this.chest, this.waist, 'Mantle', 0, 0.26, 0)
    pivot(this.head, this.chest, 'Mask', 0, 1.32, 0.15)
    for (const side of [-1, 1]) {
      const suffix = side === 1 ? 'L' : 'R'
      const shoulder = pivot(new THREE.Group(), this.chest, 'Arm' + suffix, 1.22 * side, 0.96, 0.05)
      const elbow = pivot(new THREE.Group(), shoulder, 'Palm' + suffix, 0.49 * side, -0.58, 0.57)
      this.limbs.push({ side, shoulder, elbow, leg: part('Leg' + suffix) })
    }
    this.stones = bossMaterials(root).filter((m) => m.name === 'Pulse')
  }

  update(state: BossState, t: number, duration: number, now: number) {
    const ease = THREE.MathUtils.smoothstep
    const prep = state === 'windup' ? ease(t, 0, duration) : 0
    const launch = state === 'charge' ? ease(t, 0, 0.115) : 0
    const crouch = prep + (state === 'charge' ? 1 - launch : 0)
    const recover = state === 'recover' ? 1 - ease(t, 0, duration) : 0
    const fall = state === 'out' ? ease(t, 0, 0.87) : 0
    const push = launch + (state === 'recover' ? 1 - ease(t, 0, 0.19) : 0)
    const stride = Math.sin(now * 23) * launch
    const breath = Math.sin(now * 3.2) * (1 - push) * (1 - fall)
    const drop = 0.27 * crouch + 0.12 * launch + 0.18 * recover + 0.53 * fall
    this.waist.position.y = 1 - drop
    this.waist.rotation.z = 0.69 * fall + 0.029 * stride
    this.chest.position.y = 0.26 + 0.025 * breath
    this.chest.rotation.x = 0.16 * crouch + 0.27 * push + 0.19 * recover - 0.44 * fall
    this.head.rotation.x = -0.15 * (crouch + push) + 0.24 * recover + 0.019 * breath
    for (const { side, shoulder, elbow, leg } of this.limbs) {
      leg.scale.y = 1 - drop
      leg.position.y = Math.max(0, side * stride) * 0.105
      leg.position.z = side * stride * 0.205
      shoulder.rotation.set(
        0.43 * crouch - 0.53 * push + 0.26 * recover,
        side * (0.25 * crouch - 0.17 * push),
        side * (0.58 * fall + 0.024 * breath),
      )
      elbow.rotation.x = -0.08 * breath - 0.37 * crouch + 0.26 * push - 0.42 * fall
    }
    for (const gem of this.stones) gem.emissiveIntensity = 1.2 + 2.6 * crouch + push
  }
}
