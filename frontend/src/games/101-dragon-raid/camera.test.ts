import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { ARENA, WEAK_POINTS, RANGE, FIRE_ZONES } from './logic'
import { configureDragonCamera, isForegroundPillar } from './camera'

function project(camera: THREE.PerspectiveCamera, x: number, y: number, z: number) {
  return new THREE.Vector3(x, y, z).project(camera)
}
function height(camera: THREE.PerspectiveCamera) {
  return project(camera, 0, 6, 0).y - project(camera, 0, 0, 0).y
}

describe('101 close camera composition', () => {
  const camera = new THREE.PerspectiveCamera(43, 16 / 9, .2, 400)
  configureDragonCamera(camera)
  it('increases the projected center boss height by at least 25 percent vs original PR framing', () => {
    const old = new THREE.PerspectiveCamera(46, 16 / 9, .2, 400)
    old.position.set(0, 17.5, 28)
    old.lookAt(0, 1.8, -.4)
    old.updateMatrixWorld(true)
    expect(height(camera) / height(old)).toBeGreaterThan(1.25)
  })
  it('keeps the entire arena plus character margin inside the safe host viewport', () => {
    for (const x of [-ARENA - .5, ARENA + .5])
      for (const z of [-ARENA - .5, ARENA + .5])
        for (const y of [0, 2.6]) {
          const p = project(camera, x, y, z)
          expect(Math.abs(p.x)).toBeLessThan(.92)
          expect(p.y).toBeGreaterThan(-.83)
          expect(p.y).toBeLessThan(.74)
        }
  })
  it('keeps all weak point rings and fire zone corners inside the gameplay view', () => {
    const check = (x: number, z: number) => {
      const p = project(camera, x, .05, z)
      expect(Math.abs(p.x)).toBeLessThan(.96)
      expect(p.y).toBeGreaterThan(-.83)
      expect(p.y).toBeLessThan(.74)
    }
    for (const q of WEAK_POINTS)
      for (let i = 0; i < 32; i++) {
        const a = i * Math.PI / 16
        check(q.x + Math.cos(a) * RANGE, q.z + Math.sin(a) * RANGE)
      }
    for (const q of FIRE_ZONES)
      for (const x of [q.x - q.w / 2, q.x + q.w / 2])
        for (const z of [q.z - q.d / 2, q.z + q.d / 2]) check(x, z)
  })
  it('retains rear and side columns but excludes the five near-side pillars', () => {
    const positions = Array.from({ length: 12 }, (_, i) => 13.2 * Math.sin(i * Math.PI / 6))
    expect(positions.filter(isForegroundPillar)).toHaveLength(5)
    expect(positions.filter(z => !isForegroundPillar(z))).toHaveLength(7)
  })
})
