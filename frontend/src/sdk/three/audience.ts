import * as THREE from 'three'

/**
 * The camera the host screen is rendered with, so celebrating characters can turn towards the
 * audience. Games often keep calling setFacing() with their gameplay heading (running away from
 * the camera) at game end, which made the winners cheer with their backs to the screen.
 */
let audience: { camera: THREE.Camera; scene: THREE.Object3D } | null = null
export function setAudienceCamera(camera: THREE.Camera, scene: THREE.Object3D) { audience = { camera, scene } }
export function clearAudienceCamera(scene: THREE.Object3D) { if (audience?.scene === scene) audience = null }

const _c = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _f = new THREE.Vector3()
/**
 * Local Y rotation that makes `pivot` (+Z forward) face the audience camera, or null when the
 * pivot is not in the rendered scene.
 */
export function audienceYaw(pivot: THREE.Object3D): number | null {
  if (!audience || !pivot.parent) return null
  let top: THREE.Object3D = pivot
  while (top.parent) top = top.parent
  if (top !== audience.scene) return null
  audience.camera.getWorldPosition(_c)
  pivot.getWorldPosition(_p)
  const dx = _c.x - _p.x, dz = _c.z - _p.z
  if (Math.hypot(dx, dz) < 1e-3) return null
  pivot.parent.getWorldQuaternion(_q)
  _f.set(0, 0, 1).applyQuaternion(_q)
  return Math.atan2(dx, dz) - Math.atan2(_f.x, _f.z)
}
