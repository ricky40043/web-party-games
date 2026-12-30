import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { ASSET_CATALOG, ASSET_REGISTRY, AssetManager, resolveAssetVariant, selectPbrMapSlots } from './asset-system'
import { QUALITY_PROFILES } from './quality'

const PUBLIC_ROOT = path.resolve(__dirname, '../../../public')
const ALLOWED_LICENSES = new Set(['CC0-1.0', 'CC-BY-4.0'])
// Recorded exceptions only: the owner decided on 2026-12-10 to use this CC BY-NC kunai (non-commercial use only;
// must be replaced before any commercial release). Every other asset must be CC0 or CC BY 4.0.
const LICENSE_EXCEPTIONS: Record<string, string> = { 'weapon.kunai.01': 'CC-BY-NC-4.0' }

describe('AssetRegistry integrity & license compliance', () => {
  it('has unique IDs, valid licenses, and real files matching recorded SHA256 & bytes', () => {
    expect(ASSET_CATALOG.length).toBeGreaterThanOrEqual(15)
    expect(ASSET_REGISTRY.size).toBe(ASSET_CATALOG.length)

    for (const entry of ASSET_CATALOG) {
      expect(entry.id).toBeTruthy()
      expect(entry.author).toBeTruthy()
      expect(entry.sourceUrl).toMatch(/^https:\/\//)
      expect(ALLOWED_LICENSES.has(entry.license) || LICENSE_EXCEPTIONS[entry.id] === entry.license).toBe(true)

      const detailed = resolveAssetVariant(entry.id, 'detailed')
      expect(detailed).not.toBeNull()

      if (detailed?.type === 'glb' || detailed?.type === 'hdri') {
        expect(detailed.url).toBeTruthy()
        const abs = path.join(PUBLIC_ROOT, detailed.url!.replace(/^\//, ''))
        expect(fs.existsSync(abs), `Missing file for ${entry.id}: ${abs}`).toBe(true)
        const buf = fs.readFileSync(abs)
        expect(buf.length).toBe(detailed.bytes)
        const sha = crypto.createHash('sha256').update(buf).digest('hex')
        expect(sha).toBe(detailed.sha256)
      } else if (detailed?.type === 'pbr' && detailed.maps) {
        expect(Object.keys(detailed.maps).length).toBeGreaterThanOrEqual(1)
        for (const mapRef of Object.values(detailed.maps)) {
          if (!mapRef) continue
          const abs = path.join(PUBLIC_ROOT, mapRef.url.replace(/^\//, ''))
          expect(fs.existsSync(abs), `Missing PBR texture for ${entry.id}: ${abs}`).toBe(true)
          const buf = fs.readFileSync(abs)
          expect(buf.length).toBe(mapRef.bytes)
          const sha = crypto.createHash('sha256').update(buf).digest('hex')
          expect(sha).toBe(mapRef.sha256)
        }
      } else if (detailed?.type === 'split-glb') {
        expect(detailed.parts?.length).toBeGreaterThan(0)
        for (const partUrl of detailed.parts ?? []) {
          const abs = path.join(PUBLIC_ROOT, partUrl.replace(/^\//, ''))
          expect(fs.existsSync(abs), `Missing split part for ${entry.id}: ${abs}`).toBe(true)
        }
      }
    }
  })
})

describe('AssetManager 材質貼圖', () => {
  it('同一張貼圖只載入一次，各材質保有自己的重複次數', async () => {
    const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => {
      const t = new THREE.Texture({ width: 4, height: 4 } as never)
      t.needsUpdate = true
      return t
    })
    const assets = new AssetManager('detailed')
    const [a, b] = await Promise.all([
      assets.loadPbrMaterial('material.ruins_wall.01', { repeat: [2, 3] }),
      assets.loadPbrMaterial('material.ruins_wall.01', { repeat: [5, 1] }),
    ])
    expect(load.mock.calls.length).toBe(new Set(load.mock.calls.map(([url]) => url)).size)
    expect(a.map!.source).toBe(b.map!.source)
    expect(a.map!.source.version).toBe(1)
    expect([a.map!.repeat.x, b.map!.repeat.x]).toEqual([2, 5])
    expect(a.map!.colorSpace).toBe(THREE.SRGBColorSpace)
    assets.dispose()
    load.mockRestore()
  })

  it('共用選圖規則在低畫質只保留底圖與自發光圖，略過法線與粗糙度圖', async () => {
    const tiles = resolveAssetVariant('material.tiles.01', 'detailed')!
    const lava = resolveAssetVariant('material.lava.01', 'detailed')!
    expect(Object.keys(selectPbrMapSlots(tiles.maps, 'low')).sort()).toEqual(['map'])
    expect(Object.keys(selectPbrMapSlots(lava.maps, 'low')).sort()).toEqual(['emissiveMap', 'map'])
    for (const tier of ['medium', 'high', 'ultra'] as const) {
      expect(Object.keys(selectPbrMapSlots(tiles.maps, tier)).sort()).toEqual(['map', 'normalMap', 'roughnessMap'])
      expect(Object.keys(selectPbrMapSlots(lava.maps, tier)).sort()).toEqual(['emissiveMap', 'map', 'normalMap', 'roughnessMap'])
    }

    const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => {
      const t = new THREE.Texture({ width: 4, height: 4 } as never)
      t.needsUpdate = true
      return t
    })
    const lowAssets = new AssetManager('detailed', () => QUALITY_PROFILES.low)
    await lowAssets.loadPbrMaterial('material.tiles.01')
    await lowAssets.loadPbrMaterial('material.lava.01')
    const lowUrls = load.mock.calls.map(([u]) => u)
    expect(lowUrls.some((u) => u.includes('tiles_141/map.jpg'))).toBe(true)
    expect(lowUrls.some((u) => u.includes('lava_004/map.jpg'))).toBe(true)
    expect(lowUrls.some((u) => u.includes('lava_004/emissiveMap.jpg'))).toBe(true)
    expect(lowUrls.some((u) => u.includes('normalMap.jpg') || u.includes('roughnessMap.jpg'))).toBe(false)
    lowAssets.dispose()

    load.mockClear()
    const medAssets = new AssetManager('detailed', () => QUALITY_PROFILES.medium)
    await medAssets.loadPbrMaterial('material.tiles.01')
    const medUrls = load.mock.calls.map(([u]) => u)
    expect(medUrls.some((u) => u.includes('tiles_141/normalMap.jpg'))).toBe(true)
    expect(medUrls.some((u) => u.includes('tiles_141/roughnessMap.jpg'))).toBe(true)
    medAssets.dispose()
    load.mockRestore()
  })
})
