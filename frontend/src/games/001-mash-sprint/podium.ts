import * as THREE from 'three'
import {
  buildEnvelopePoints, fitAwardCamera, layoutAwardPlacements, PODIUM_RIG_SAFE_NDC, type AwardCameraFraming,
} from '@/sdk/three/award-framing'

/** 共用頒獎排位面向 +Z；本關的頒獎台面向 -X，整組轉 90 度 */
const toWorld = (v: THREE.Vector3, base: THREE.Vector3) => new THREE.Vector3(base.x - v.z, base.y + v.y, base.z + v.x)

/**
 * 頒獎站位與取景：第 4 名以後站兩翼，鏡頭退到全員都在左側安全區，不會被右側完整排名擋住。
 * spots 是三個台面的世界座標，base 是頒獎台中心。
 */
export function layoutSprintPodium(
  entries: readonly { rank: number; character?: string }[],
  spots: readonly THREE.Vector3[],
  base: THREE.Vector3,
) {
  const placed = layoutAwardPlacements(entries, spots.map((s) => ({ x: s.z - base.z, y: s.y - base.y, z: base.x - s.x })))
  const points = buildEnvelopePoints(placed, entries.map((e, i) => ({ ...e, labelVisible: i < 3 })))
  return {
    places: placed.map((p) => ({ position: toWorld(p.position, base), facing: p.facingYaw - Math.PI / 2, onPodium: p.onPodium })),
    points: points.map((p) => toWorld(p, base)),
    frame: (aspect: number, fovDeg: number) => fitAwardCamera({
      points, count: entries.length, aspect, fovDeg, safeNdc: PODIUM_RIG_SAFE_NDC,
      defaultDist: 10.5, defaultDistBreath: 0, defaultOrbitMax: 0.28,
      defaultLookAt: new THREE.Vector3(0, 2.35, 0), defaultCamY: 4.4,
    }),
  }
}

/** 某一刻的鏡頭位置與注視點（左右緩慢擺動） */
export function sprintPodiumPose(framing: AwardCameraFraming, base: THREE.Vector3, elapsed: number) {
  const orbit = Math.sin(elapsed * 0.7) * framing.orbitMax
  const local = new THREE.Vector3(Math.sin(orbit) * framing.baseDist, framing.elevationY, Math.cos(orbit) * framing.baseDist)
  return { position: toWorld(local, base), look: toWorld(framing.lookAt, base) }
}
