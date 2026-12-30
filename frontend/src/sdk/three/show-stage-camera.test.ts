import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { showStageCameraZ } from './stage'

describe('showStageCameraZ', () => {
  it.each([2, 4, 5, 6, 7, 8])('%i 人時最外側名牌完整留在畫面內', (n) => {
    // 與 buildShowStage 的站位相同
    const x = Math.min(13.5, Math.max(3.6, (n - 1) * 2.15)) / 2
    for (const sway of [-0.22, 0.22]) {
      const cam = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 200)
      cam.position.set(sway, 4.85, showStageCameraZ(n))
      cam.lookAt(0, 4.4, -3.2)
      cam.updateMatrixWorld()
      for (const side of [-1, 1]) {
        const edge = new THREE.Vector3(side * (x + 1.02), 2.9, 2.3).project(cam)
        expect(Math.abs(edge.x)).toBeLessThan(0.99)
      }
    }
  })
})
