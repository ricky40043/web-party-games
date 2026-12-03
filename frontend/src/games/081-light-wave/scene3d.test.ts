import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { ARENA_R0, STAGE_TOP, buildWaveScene } from './scene3d'
import { MIN_R } from './logic'
import { S } from './scene3d'

describe('081 光波對決舞台可見性', () => {
  it('八人舞台的底部水晶在所有縮小半徑下都不穿過舞台', () => {
    const players = Array.from({ length: 8 }, (_, i) => ({ id: String(i), hex: '#00f5ff' }))
    const scene = buildWaveScene(players, () => 0.5)
    const crystal = scene.root.getObjectByName('arena-under-crystal')!
    for (const radius of [ARENA_R0, (ARENA_R0 + MIN_R * S) / 2, MIN_R * S]) {
      scene.setArenaRadius(radius, 10)
      scene.root.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(crystal)
      expect(bounds.max.y).toBeLessThanOrEqual(STAGE_TOP - 0.9 + 1e-6)
    }
    expect(scene.rigs.size).toBe(8)
    expect(scene.introPos.y).toBeGreaterThan(STAGE_TOP)
    expect(scene.cameraFor(ARENA_R0).pos.y).toBeGreaterThan(STAGE_TOP)
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    scene.root.traverse(o => {
      if (o instanceof THREE.Mesh) {
        geometries.add(o.geometry)
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m)
      } else if (o instanceof THREE.Sprite) materials.add(o.material)
    })
    for (const g of geometries) g.dispose()
    for (const m of materials) {
      const map = (m as THREE.MeshBasicMaterial).map
      map?.dispose()
      m.dispose()
    }
  })
})
