import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { audienceYaw, clearAudienceCamera, setAudienceCamera } from './audience'

describe('audience facing', () => {
  it('turns a pivot towards the camera, accounting for the parent rotation', () => {
    const scene = new THREE.Scene(), root = new THREE.Group(), pivot = new THREE.Group()
    scene.add(root); root.add(pivot)
    root.position.set(0, 0, 0); root.rotation.y = Math.PI / 2
    const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 4, 10); scene.add(cam)
    scene.updateMatrixWorld(true)
    setAudienceCamera(cam, scene)
    const yaw = audienceYaw(pivot)!
    pivot.rotation.y = yaw; scene.updateMatrixWorld(true)
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(pivot.getWorldQuaternion(new THREE.Quaternion()))
    expect(f.z).toBeCloseTo(1, 5)
    clearAudienceCamera(scene)
    expect(audienceYaw(pivot)).toBeNull()
  })
  it('ignores characters in another scene (e.g. the character picker preview)', () => {
    const a = new THREE.Scene(), b = new THREE.Scene(), pivot = new THREE.Group(); b.add(pivot)
    setAudienceCamera(new THREE.PerspectiveCamera(), a)
    expect(audienceYaw(pivot)).toBeNull()
  })
})
