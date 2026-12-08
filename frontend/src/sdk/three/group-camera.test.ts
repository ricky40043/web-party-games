import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { GroupCameraController, type CameraTarget } from './group-camera'

describe('GroupCameraController (Dynamic Group Camera System)', () => {
  it('starts close when players are clustered, zooms out when spread, and contracts smoothly when regrouped', () => {
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200)
    const ctrl = new GroupCameraController('top-down-arena')

    const clustered: CameraTarget[] = [
      { id: 'p1', x: -1.0, z: 0 },
      { id: 'p2', x: 1.0, z: 0.5 },
      { id: 'p3', x: 0.2, z: -0.8 },
    ]
    const initial = ctrl.update(cam, clustered, 0.016, { snap: true })
    expect(initial.distance).toBeLessThan(15)

    // Players spread to opposite corners of arena
    const spread: CameraTarget[] = [
      { id: 'p1', x: -10, z: -8 },
      { id: 'p2', x: 10, z: 8 },
      { id: 'p3', x: -9, z: 7 },
      { id: 'p4', x: 9, z: -7 },
    ]
    let afterSpread = initial
    for (let i = 0; i < 60; i++) {
      afterSpread = ctrl.update(cam, spread, 1 / 60)
    }
    expect(afterSpread.distance).toBeGreaterThan(initial.distance + 5)
    expect(afterSpread.distance).toBeLessThanOrEqual(ctrl.config.maxDistance)

    // Players regroup: should hold briefly before smoothly contracting
    const holdCheck = ctrl.update(cam, clustered, 0.1)
    expect(holdCheck.state).toBe('holding')

    let afterRegroup = holdCheck
    for (let i = 0; i < 180; i++) {
      afterRegroup = ctrl.update(cam, clustered, 1 / 60)
    }
    expect(afterRegroup.distance).toBeLessThan(afterSpread.distance - 3)
  })

  it('ignores inactive / eliminated players so camera does not stretch for dead targets', () => {
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200)
    const ctrl = new GroupCameraController('boss-raid')

    const withEliminated: CameraTarget[] = [
      { id: 'p1', x: -1, z: 1, active: true },
      { id: 'p2', x: 1, z: 1, active: true },
      { id: 'dead', x: 40, z: -40, active: false },
    ]
    const diag = ctrl.update(cam, withEliminated, 0.016, { snap: true })
    expect(diag.activeTargetCount).toBe(2)
    expect(diag.distance).toBeLessThan(16)
  })
})
