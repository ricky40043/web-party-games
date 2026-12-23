import { afterEach, expect, it, vi } from 'vitest'
import { bakedClip } from './core/animator'

afterEach(() => { vi.unstubAllGlobals() })

it('動作檔下載失敗後可以重新下載，不會整場都沒有動作', async () => {
  const fetch = vi.fn(async () => { throw new Error('offline') })
  vi.stubGlobal('fetch', fetch)
  const entry = { rig: {}, reason: '', clips: new Map() } as unknown as Parameters<typeof bakedClip>[0]
  expect(await bakedClip(entry, 'pickup')).toBeNull()
  expect(await bakedClip(entry, 'pickup')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(2)
})
