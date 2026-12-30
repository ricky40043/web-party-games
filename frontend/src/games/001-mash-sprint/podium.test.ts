import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { PODIUM_RIG_SAFE_NDC as SAFE, projectPointsToNdc } from '@/sdk/three/award-framing'
import { layoutSprintPodium, sprintPodiumPose } from './podium'
import { buildStadium } from './stadium'

describe('001 頒獎台取景', () => {
  it.each([2, 4, 8])('%i 人都在畫面內，且不會被右側完整排名擋住', (n) => {
    const { podiumGroup, podiumSpots } = buildStadium(n, () => 0.5)
    const base = podiumGroup.position
    const chars = ['owl', 'bear', undefined, 'owl', undefined, 'penguin', undefined, 'dino']
    const podium = layoutSprintPodium(Array.from({ length: n }, (_, i) => ({ rank: i + 1, character: chars[i] })), podiumSpots, base)
    podium.places.slice(0, 3).forEach((p, i) => expect(p.position.distanceTo(podiumSpots[i])).toBeLessThan(1e-6))

    const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 400)
    const framing = podium.frame(camera.aspect, camera.fov)
    for (let t = 0; t < 9; t += 0.5) {
      const pose = sprintPodiumPose(framing, base, t)
      camera.position.copy(pose.position)
      camera.lookAt(pose.look)
      for (const p of projectPointsToNdc(camera, podium.points)) {
        expect(p.x).toBeGreaterThanOrEqual(SAFE.left - 0.02)
        expect(p.x).toBeLessThanOrEqual(SAFE.right + 0.02)
        expect(p.y).toBeGreaterThanOrEqual(SAFE.bottom - 0.02)
        expect(p.y).toBeLessThanOrEqual(SAFE.top + 0.02)
      }
    }
  })
})
