import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'
import { afterEach, beforeEach, expect, it, vi, type MockInstance } from 'vitest'

interface Pending { url: string; tex: THREE.Texture; ok: () => void; fail: () => void }
let pending: Pending[]
let venues: typeof import('./lobby-venues')
let hdri: MockInstance<Parameters<RGBELoader['loadAsync']>, ReturnType<RGBELoader['loadAsync']>>
let glb: MockInstance<Parameters<GLTFLoader['loadAsync']>, ReturnType<GLTFLoader['loadAsync']>>

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  pending = []
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((url, onLoad, _p, onError) => {
    const tex = new THREE.Texture()
    pending.push({ url, tex, ok: () => onLoad?.(tex as never), fail: () => onError?.(new Error('offline')) })
    return tex as never
  })
  glb = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockRejectedValue(new Error('offline'))
  hdri = vi.spyOn(RGBELoader.prototype, 'loadAsync').mockRejectedValue(new Error('offline'))
  venues = await import('./lobby-venues')
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const enter = () => venues.buildLobbyVenue(new THREE.Scene(), 'sky_castle')
const take = (part: string) => { const hit = pending.filter((p) => p.url.includes(part)); pending = pending.filter((p) => !hit.includes(p)); return hit }
const materials = (v: { group: THREE.Group }) => {
  const out = new Set<THREE.MeshStandardMaterial>()
  v.group.traverse((o) => { if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) out.add(o.material) })
  return [...out]
}

it('底圖首次失敗後退回原色，再進場會重新下載', () => {
  const first = enter()
  const failed = take('marble_012/map.jpg')
  expect(failed.length).toBeGreaterThan(0)
  failed.forEach((p) => p.fail())
  expect(materials(first).some((m) => failed.some((p) => p.tex === m.map))).toBe(false)
  first.dispose()
  const second = enter()
  const again = take('marble_012/map.jpg')
  expect(again).toHaveLength(failed.length)
  again.forEach((p) => p.ok())
  expect(materials(second).some((m) => again.some((p) => p.tex === m.map))).toBe(true)
  second.dispose()
  enter()
  expect(take('marble_012/map.jpg')).toHaveLength(0) // 成功後共用同一張
})

it('法線圖失敗後，再進場也會重新下載', () => {
  const first = enter()
  take('/map.jpg').forEach((p) => p.ok())
  const failed = take('marble_012/normalMap.jpg')
  expect(failed.length).toBeGreaterThan(0)
  failed.forEach((p) => p.fail())
  first.dispose()
  enter()
  vi.advanceTimersByTime(200)
  expect(take('marble_012/normalMap.jpg')).toHaveLength(failed.length)
})

it('底圖還在下載時重新進場，要等底圖真的載完才載細節圖，已離開的場景不再動作', () => {
  const first = enter()
  const base = take('/map.jpg')
  first.dispose()
  enter()
  expect(take('/map.jpg')).toHaveLength(0)
  expect(take('normalMap.jpg')).toHaveLength(0)
  base.forEach((p) => p.ok())
  expect(take('normalMap.jpg').length).toBeGreaterThan(0)
  expect(materials(first).every((m) => !m.normalMap)).toBe(true)
})

it('環境光與模型失敗後，再進場會重試', async () => {
  enter().dispose()
  const lights = hdri.mock.calls.length, models = glb.mock.calls.length
  await vi.advanceTimersByTimeAsync(0)
  enter()
  expect(hdri.mock.calls.length).toBe(lights * 2)
  expect(glb.mock.calls.length).toBe(models * 2)
})
