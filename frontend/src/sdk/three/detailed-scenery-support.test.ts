import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { collectSupportSurfaces, findSupportSurfaceY, podiumKeepClear, shouldPlaceEnhancerBackdrop } from './detailed-enhancer'
import { blocksKeepClear, GAME_DETAILED_PROFILES } from './detailed-themes'

describe('detailed-enhancer 支撐面與懸空佈景防護', () => {
  it('113–295 有獨立 sceneryLayer 且非 flat 時，禁止在前景疊放 props 與 crowd', () => {
    expect(shouldPlaceEnhancerBackdrop({ hasSceneryLayer: () => true, flat: undefined })).toBe(false)
    expect(shouldPlaceEnhancerBackdrop({ hasSceneryLayer: () => false, flat: undefined })).toBe(true)
    expect(shouldPlaceEnhancerBackdrop({ hasSceneryLayer: () => true, flat: {} as never })).toBe(true)
  })

  it('069 長賽道的淨空範圍擋掉跑道上的石頭、樹和觀眾，遠景石頭照擺', () => {
    const area = GAME_DETAILED_PROFILES['069-mini-triathlon'].keepClear
    expect(blocksKeepClear(area, 80.6, -7, 11.6)).toBe(true) // 原本壓在跑步賽道上的大石頭
    expect(blocksKeepClear(area, 59, -12, 7)).toBe(true)
    expect(blocksKeepClear(area, 55.6, -1.3, 1)).toBe(true)
    expect(blocksKeepClear(area, 65, -43.6, 11.6)).toBe(false)
    expect(blocksKeepClear(undefined, 0, 0, 5)).toBe(false)
  })

  it('頒獎台四周不擺遠景石頭，沒有頒獎台的場景不受影響', () => {
    const scene = new THREE.Scene()
    expect(podiumKeepClear(scene)).toBeUndefined()
    const podium = new THREE.Group()
    podium.name = 'podium-rig'
    podium.position.set(0, 0, 90)
    scene.add(podium)
    const area = podiumKeepClear(scene)
    expect(blocksKeepClear(area, -6.7, 87, 12.8)).toBe(true) // 075 原本壓在台上的大石頭
    expect(blocksKeepClear(area, 0, 110, 7)).toBe(true)
    expect(blocksKeepClear(area, 0, 60, 7)).toBe(false)
    expect(blocksKeepClear(area, 40, 90, 7)).toBe(false)
  })

  it('BoxGeometry 地面與看台回傳真實頂面高度，落在地面外回傳 null', () => {
    const scene = new THREE.Scene()
    const ground = new THREE.Mesh(new THREE.BoxGeometry(20, 1, 20), new THREE.MeshStandardMaterial({ color: 0x4caf50 }))
    ground.position.set(0, -0.5, 0)
    scene.add(ground)

    const stand = new THREE.Mesh(new THREE.BoxGeometry(8, 2, 4), new THREE.MeshStandardMaterial({ color: 0x888888 }))
    stand.position.set(0, 1, -6)
    scene.add(stand)

    const surfaces = collectSupportSurfaces(scene, '001-mash-sprint')
    expect(findSupportSurfaceY(surfaces, 0, 0)).toBeCloseTo(0, 3)
    expect(findSupportSurfaceY(surfaces, 0, -6)).toBeCloseTo(2, 3)
    expect(findSupportSurfaceY(surfaces, 25, 25)).toBeNull()
  })

  it('水面、岩漿、高空棚頂與圓柱外四角不當成支撐面', () => {
    const waterScene = new THREE.Scene()
    const water = new THREE.Mesh(new THREE.BoxGeometry(40, 0.5, 40), new THREE.MeshStandardMaterial({ color: 0x167da9 }))
    water.position.set(0, -0.25, 0)
    waterScene.add(water)

    const roof = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, 12), new THREE.MeshStandardMaterial({ color: 0x999999 }))
    roof.position.set(0, 8, 0)
    waterScene.add(roof)

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 1, 24), new THREE.MeshStandardMaterial({ color: 0xcccccc }))
    disc.position.set(0, -0.5, 0)
    waterScene.add(disc)

    const waterSurfaces = collectSupportSurfaces(waterScene, '139-fish-escape')
    expect(findSupportSurfaceY(waterSurfaces, 15, 15)).toBeNull() // 僅剩圓柱地面，排除水面
    expect(findSupportSurfaceY(waterSurfaces, 8.5, 8.5)).toBeNull() // 圓柱外四角不可放置
    expect(findSupportSurfaceY(waterSurfaces, 0, 0)).toBeCloseTo(0, 3) // 圓盤內有效且未誤抓 y=8 棚頂

    const lavaScene = new THREE.Scene()
    const lava = new THREE.Mesh(new THREE.BoxGeometry(30, 0.5, 30), new THREE.MeshStandardMaterial({ color: 0xb82500 }))
    lava.position.set(0, -0.25, 0)
    lavaScene.add(lava)

    const lavaSurfaces = collectSupportSurfaces(lavaScene, '062-hot-floor')
    expect(findSupportSurfaceY(lavaSurfaces, 12, 12)).toBeNull()
  })

  it('InstancedMesh 地面也納入支撐面計算', () => {
    const scene = new THREE.Scene()
    const geo = new THREE.BoxGeometry(10, 1, 10)
    const mat = new THREE.MeshStandardMaterial({ color: 0x55aa55 })
    const inst = new THREE.InstancedMesh(geo, mat, 2)
    const m = new THREE.Matrix4()
    m.makeTranslation(-12, -0.5, 0)
    inst.setMatrixAt(0, m)
    m.makeTranslation(12, 1.0, 0)
    inst.setMatrixAt(1, m)
    inst.instanceMatrix.needsUpdate = true
    scene.add(inst)

    const surfaces = collectSupportSurfaces(scene, '001-mash-sprint')
    expect(findSupportSurfaceY(surfaces, -12, 0)).toBeCloseTo(0, 3)
    expect(findSupportSurfaceY(surfaces, 12, 0)).toBeCloseTo(1.5, 3)
    expect(findSupportSurfaceY(surfaces, 0, 0)).toBeNull()
  })

  it('山丘以實際坡面為準：不用外框最高點把樹或觀眾抬到半空', () => {
    const scene = new THREE.Scene()
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x6fcf6a }))
    ground.rotation.x = -Math.PI / 2
    scene.add(ground)
    const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(8, 1), new THREE.MeshStandardMaterial({ color: 0x4ade80 }))
    hill.position.set(0, -2, 0)
    scene.add(hill)

    const surfaces = collectSupportSurfaces(scene, '064-spin-dodge')
    expect(findSupportSurfaceY(surfaces, 0, 0)!).toBeGreaterThan(5) // 丘頂
    const slope = findSupportSurfaceY(surfaces, 6, 0)!
    expect(slope).toBeGreaterThan(1.5)
    expect(slope).toBeLessThan(3.4) // 圓球在此約 3.3
    expect(findSupportSurfaceY(surfaces, 7.3, 7.3)).toBeCloseTo(0, 3) // 外框角落其實是平地
  })
})
