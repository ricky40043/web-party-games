import { expect, it } from 'vitest'
import * as THREE from 'three'
import { Oni } from './oni'

it('蓄力時下沉、出掌前伸、重心回正，腳底維持貼地', () => {
  const model = new THREE.Group()
  for (const name of ['ArmL', 'ArmR', 'Belt', 'LegL', 'LegR', 'Mantle', 'Mask', 'PalmL', 'PalmR']) {
    const node = new THREE.Group()
    node.name = name
    model.add(node)
  }
  const rig = new Oni(model)
  const point = (name: string, v: THREE.Vector3) => model.getObjectByName(name)!.localToWorld(v)
  const palm = () => point('PalmL', new THREE.Vector3(1.75, 1.92, 1.59))
  const idle = palm()
  rig.update('windup', 0.8, 0.8, 0)
  expect(palm().y).toBeLessThan(idle.y)
  expect(point('LegL', new THREE.Vector3(1.08, 0, 0.1)).y).toBeCloseTo(0)
  rig.update('charge', 0.2, 0.55, 0)
  expect(palm().z).toBeGreaterThan(idle.z)
  rig.update('idle', 0, 1, 0)
  expect(palm().distanceTo(idle)).toBeLessThan(0.001)
})
