import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { FAR, NEAR, fitTaxiShot, placeTaxiCamera } from './camera'
import { MAP_H, MAP_W, ROAD_XS, ROAD_YS } from './logic'

const at = (x: number, y: number) => ({ x: (x - MAP_W / 2) * 0.02, z: (y - MAP_H / 2) * 0.02 })
const spots = ROAD_XS.flatMap((x) => ROAD_YS.map((y) => at(x, y)))

describe('085 鏡頭', () => {
  it.each([1.12, 0.75, 1.7, 2.3])('面板比例 %f：車與目標在任何路口都看得到', (aspect) => {
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 180)
    for (const cab of spots)
      for (const target of spots) {
        placeTaxiCamera(camera, fitTaxiShot(camera, cab, target))
        for (const o of [cab, target]) {
          const p = new THREE.Vector3(o.x, 1, o.z).project(camera)
          expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(1)
        }
      }
  })

  it('車接近目標時拉到最近，離得遠才拉開', () => {
    const camera = new THREE.PerspectiveCamera(42, 1.12, 0.1, 180)
    expect(fitTaxiShot(camera, at(500, 300), at(540, 300)).k).toBe(NEAR)
    const far = fitTaxiShot(camera, at(42, 42), at(958, 558)).k
    expect(far).toBeGreaterThan(0.8)
    expect(far).toBeLessThanOrEqual(FAR)
  })
})
