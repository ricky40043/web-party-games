// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GAME_DETAILED_PROFILES } from '@/sdk/three/detailed-themes'
import { enhanceEngineScene } from '@/sdk/three/detailed-enhancer'
import { AssetManager } from '@/sdk/three/asset-system'
import { hostArtStyle } from '@/sdk/three/art-style'

describe('076-ice-skate-coins detailed scenery', () => {
  it('停用背景觀眾以免右上角露出半隻身子', async () => {
    expect(GAME_DETAILED_PROFILES['076-ice-skate-coins'].skipCrowd).toBe(true)

    hostArtStyle.setGlobalStyle('detailed')
    const placed: string[] = []
    const spy = vi.spyOn(AssetManager.prototype, 'placeModel').mockImplementation(async (id: string) => {
      placed.push(id)
      return new THREE.Group()
    })
    vi.spyOn(AssetManager.prototype, 'applyHdri').mockResolvedValue(new THREE.Texture())
    vi.spyOn(AssetManager.prototype, 'loadPbrMaterial').mockResolvedValue(new THREE.MeshStandardMaterial())

    const scene = new THREE.Scene()
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), new THREE.MeshStandardMaterial({ color: 0xf4f9ff }))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.3
    scene.add(ground)
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 300)
    camera.position.set(0, 22.5, 22)
    camera.lookAt(0, 0, 2.2)

    const engine = {
      scene,
      camera,
      canvas: document.createElement('canvas'),
      renderer: {},
      hasSceneryLayer: () => false,
      hideSkyDome: () => {},
    } as any

    const assets = enhanceEngineScene(engine, '076-ice-skate-coins')
    await new Promise((r) => setTimeout(r, 20))
    expect(placed.filter((id) => id.startsWith('crowd.'))).toEqual([])
    assets?.dispose()
    spy.mockRestore()
  })
})
