import * as THREE from 'three'

/** Closer fixed party camera, composed for the 16:9 shared host stage.
 * Keep the whole playable square visible, rather than following one player. */
export function configureDragonCamera(camera: THREE.PerspectiveCamera) {
  camera.position.set(0, 13.5, 25)
  camera.lookAt(0, 1.4, 2)
  camera.fov = 43
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
}

/** Near-side temple pillars are decorative and must not obscure the players. */
export function isForegroundPillar(z: number) {
  return z > 6
}
