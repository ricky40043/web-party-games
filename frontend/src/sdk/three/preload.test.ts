import fs from 'node:fs'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { DETAILED_READY_GAMES, hostArtStyle } from './art-style'
import { resolveAssetVariant } from './asset-system'
import { OWN_SCENE_ASSETS, preloadGameAssets, preloadIds, preloadUrls, resetPreloadCacheForTest } from './preload'

const THEMED = [...DETAILED_READY_GAMES].find((id) => !OWN_SCENE_ASSETS[id])!
const GAMES = path.resolve(__dirname, '../../games')
const source = (id: string) => fs.readdirSync(path.join(GAMES, id)).filter((f) => f.endsWith('.ts') && !f.includes('.test.')).map((f) => fs.readFileSync(path.join(GAMES, id, f), 'utf8')).join('\n')

it('每款精細版遊戲都有要預先下載的地面與天空，而且素材都存在', () => {
  for (const id of DETAILED_READY_GAMES) {
    const ids = preloadIds(id)
    if (!OWN_SCENE_ASSETS[id]) expect(ids.some((a) => a.startsWith('hdri.')), id).toBe(true)
    expect(ids.some((a) => a.startsWith('material.')), id).toBe(true)
    for (const a of ids) expect(resolveAssetVariant(a, 'detailed'), `${id} ${a}`).not.toBeNull()
  }
})

it('自己搭場景的遊戲：清單與程式實際載入的素材一致', () => {
  for (const id of fs.readdirSync(GAMES).filter((d) => /^\d{3}-/.test(d))) {
    const src = source(id)
    if (OWN_SCENE_ASSETS[id]) for (const a of OWN_SCENE_ASSETS[id]) expect(src, `${id} 不再使用 ${a}`).toContain(`'${a}'`)
    else expect(src.includes("detailedScene = 'loading'"), `${id} 自己搭場景，請加進 OWN_SCENE_ASSETS`).toBe(false)
  }
})

it('同一個檔案只下載一次，失敗的下次再試', async () => {
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  const get = vi.fn(async (url: string) => { if (url.includes('hdri')) throw new Error('offline') })
  await preloadGameAssets(THEMED, get)
  const first = get.mock.calls.map(([u]) => u)
  expect(new Set(first).size).toBe(first.length)
  expect(first.length).toBeGreaterThan(3)
  get.mockClear()
  await preloadGameAssets(THEMED, get)
  expect(get.mock.calls.map(([u]) => u).every((u) => u.includes('hdri'))).toBe(true)
  vi.restoreAllMocks()
})

it('.gltf 佈景連同它外部的網格與貼圖一起下載，而且檔案都存在', async () => {
  vi.resetModules()
  const fresh = await import('./preload'), style = await import('./art-style')
  vi.spyOn(style.hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  const got: string[] = []
  await fresh.preloadGameAssets('229-slippery-crossing', async (url) => {
    got.push(url)
    const file = fs.readFileSync(path.resolve(__dirname, '../../../public', url.replace(/^\/+/, '')))
    const body = new ArrayBuffer(file.length)
    new Uint8Array(body).set(file)
    return body
  })
  expect(got.some((u) => u.endsWith('.gltf'))).toBe(true)
  expect(got.some((u) => u.endsWith('.bin'))).toBe(true)
  vi.restoreAllMocks()
})

it('伺服器回 503 時不算下載完成，下一回合會再試，成功後就不再重抓', async () => {
  vi.resetModules()
  const fresh = await import('./preload'), style = await import('./art-style')
  vi.spyOn(style.hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  let broken = true
  const fetchMock = vi.fn(async (url: string) => new Response('{}', { status: broken && url.endsWith('.jpg') ? 503 : 200 }))
  vi.stubGlobal('fetch', fetchMock)
  await fresh.preloadGameAssets(THEMED)
  const failed = fetchMock.mock.calls.map(([u]) => u).filter((u) => u.endsWith('.jpg'))
  expect(failed.length).toBeGreaterThan(0)
  broken = false
  fetchMock.mockClear()
  await fresh.preloadGameAssets(THEMED)
  expect(fetchMock.mock.calls.map(([u]) => u).sort()).toEqual([...failed].sort())
  fetchMock.mockClear()
  await fresh.preloadGameAssets(THEMED)
  expect(fetchMock).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('低畫質只預載底圖、自發光圖與天空，切換回中畫質時只補下載略過的貼圖', async () => {
  resetPreloadCacheForTest()
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')

  const low085 = preloadUrls('085-two-axis-taxi', 'low')
  expect(low085.some((u) => u.includes('asphalt_033/map.jpg'))).toBe(true)
  expect(low085.some((u) => u.includes('tiles_141/map.jpg'))).toBe(true)
  expect(low085.some((u) => u.endsWith('.hdr'))).toBe(true)
  expect(low085.some((u) => u.includes('normalMap.jpg') || u.includes('roughnessMap.jpg'))).toBe(false)

  const low101 = preloadUrls('101-dragon-raid', 'low')
  expect(low101.some((u) => u.includes('lava_004/emissiveMap.jpg'))).toBe(true)
  expect(low101.some((u) => u.includes('normalMap.jpg') || u.includes('roughnessMap.jpg'))).toBe(false)

  const get = vi.fn(async (_url: string) => undefined)
  await preloadGameAssets('085-two-axis-taxi', { get, tier: 'low' })
  const firstUrls = get.mock.calls.map(([u]) => u)
  expect(firstUrls.sort()).toEqual([...low085].sort())

  get.mockClear()
  await preloadGameAssets('085-two-axis-taxi', { get, tier: 'medium' })
  const restUrls = get.mock.calls.map(([u]) => u)
  expect(restUrls.length).toBeGreaterThan(0)
  expect(restUrls.every((u) => u.includes('normalMap.jpg') || u.includes('roughnessMap.jpg'))).toBe(true)
  vi.restoreAllMocks()
})

it('取消預載會立即停止未開始佇列、傳遞 abort signal 且不汙染共用快取', async () => {
  resetPreloadCacheForTest()
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  const controller = new AbortController()
  const started: { url: string; signal?: AbortSignal; resolve: () => void; reject: (err: unknown) => void }[] = []

  const get = vi.fn((url: string, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    started.push({ url, signal, resolve, reject })
  }))

  const job = preloadGameAssets('090-turntable', { get, signal: controller.signal, tier: 'medium' })
  expect(started.length).toBe(3)
  controller.abort()

  expect(started.every((item) => item.signal?.aborted)).toBe(true)
  // 第 1 個模擬標準 AbortError，第 2 個故意忽略 signal 在 abort 後才 resolve，第 3 個在 abort 後 reject
  started[0].reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
  started[1].resolve()
  started[2].reject(new Error('late network error'))
  await job

  // 取消後未開始的 URL 絕不被發起下載
  expect(get).toHaveBeenCalledTimes(3)

  // 下次重進同款，被中止與未開始的檔案都能完整重新下載
  const expectedAll = preloadUrls('090-turntable', 'medium')
  const get2 = vi.fn(async (_url: string) => undefined)
  await preloadGameAssets('090-turntable', { get: get2, tier: 'medium' })
  expect(get2.mock.calls.map(([u]) => u).sort()).toEqual([...expectedAll].sort())
  vi.restoreAllMocks()
})

it('換款時舊款中止後的晚到 reject 不會刪掉新款的共用貼圖快取', async () => {
  resetPreloadCacheForTest()
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  const sharedUrl = '/game-assets/materials/asphalt_033/map.jpg'
  const aController = new AbortController()
  const bController = new AbortController()
  const resolversA = new Map<string, { resolve: () => void; reject: (e: unknown) => void }>()
  const resolversB = new Map<string, { resolve: () => void; reject: (e: unknown) => void }>()

  const getA = vi.fn((url: string) => new Promise<void>((resolve, reject) => {
    resolversA.set(url, { resolve, reject })
  }))
  const getB = vi.fn((url: string) => new Promise<void>((resolve, reject) => {
    if (url === sharedUrl) resolversB.set(url, { resolve, reject })
    else resolve()
  }))

  const jobA = preloadGameAssets('085-two-axis-taxi', { get: getA, signal: aController.signal, tier: 'low' })
  expect(resolversA.has(sharedUrl)).toBe(true)

  // 先讓 A 完成其中一個非共用檔案，確保 abort 發生在它已完成之後
  const tilesMapUrl = '/game-assets/materials/tiles_141/map.jpg'
  expect(resolversA.has(tilesMapUrl)).toBe(true)
  resolversA.get(tilesMapUrl)?.resolve()
  await new Promise((r) => setTimeout(r, 0))

  aController.abort()
  const jobB = preloadGameAssets('068-obstacle-run', { get: getB, signal: bController.signal, tier: 'low' })
  // A 中止後，共用檔案 B 必須能重新發起下載
  expect(resolversB.has(sharedUrl)).toBe(true)

  // 先讓 B 成功完成共用檔案，再讓 A 的舊請求延遲 reject
  resolversB.get(sharedUrl)?.resolve()
  await jobB
  resolversA.forEach(({ reject }) => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
  await jobA

  // 再進一次 085：已完成且未受汙染的 sharedUrl 不應重抓，tilesMapUrl 也已下載完成不重抓
  const getCheck = vi.fn(async (_url: string) => undefined)
  await preloadGameAssets('085-two-axis-taxi', { get: getCheck, tier: 'low' })
  expect(getCheck.mock.calls.map(([u]) => u)).not.toContain(sharedUrl)
  expect(getCheck.mock.calls.map(([u]) => u)).not.toContain(tilesMapUrl)
  vi.restoreAllMocks()
})

it('帶 AbortSignal 與低畫質時，遇 HTTP 404 或 503 仍會在下次重試', async () => {
  resetPreloadCacheForTest()
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  let broken = true
  const fetchMock = vi.fn(async (url: string) => {
    const status = broken ? (url.endsWith('.hdr') ? 404 : 503) : 200
    return new Response('{}', { status })
  })
  vi.stubGlobal('fetch', fetchMock)

  const controller = new AbortController()
  await preloadGameAssets('085-two-axis-taxi', { signal: controller.signal, tier: 'low' })
  const failed = fetchMock.mock.calls.map(([u]) => u)
  expect(failed.length).toBeGreaterThan(0)
  expect(failed.some((u) => u.includes('normalMap.jpg') || u.includes('roughnessMap.jpg'))).toBe(false)

  broken = false
  fetchMock.mockClear()
  await preloadGameAssets('085-two-axis-taxi', { signal: controller.signal, tier: 'low' })
  expect(fetchMock.mock.calls.map(([u]) => u).sort()).toEqual([...failed].sort())

  fetchMock.mockClear()
  await preloadGameAssets('085-two-axis-taxi', { signal: controller.signal, tier: 'low' })
  expect(fetchMock).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function readPublicArrayBuffer(url: string): ArrayBuffer {
  const file = fs.readFileSync(path.resolve(__dirname, '../../../public', url.replace(/^\/+/, '')))
  const body = new ArrayBuffer(file.length)
  new Uint8Array(body).set(file)
  return body
}

function readGltfLinkedUrls(gameId: string, tier: 'low' | 'medium'): string[] {
  const urls = preloadUrls(gameId, tier).filter((u) => u.endsWith('.gltf'))
  const linked = new Set<string>()
  for (const url of urls) {
    const body = readPublicArrayBuffer(url)
    const { buffers = [], images = [] } = JSON.parse(new TextDecoder().decode(body)) as Record<'buffers' | 'images', { uri?: string }[] | undefined>
    const dir = url.slice(0, url.lastIndexOf('/') + 1)
    for (const item of [...buffers, ...images]) {
      if (item.uri && !item.uri.startsWith('data:')) linked.add(dir + item.uri)
    }
  }
  return [...linked]
}

it('.gltf 下載完成後立刻 abort，再次預載不重抓 .gltf 但會補抓所有附帶檔', async () => {
  resetPreloadCacheForTest()
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  const gameId = '229-slippery-crossing'
  const gltfUrls = preloadUrls(gameId, 'low').filter((u) => u.endsWith('.gltf'))
  const linkedUrls = readGltfLinkedUrls(gameId, 'low')
  expect(gltfUrls.length).toBeGreaterThan(0)
  expect(linkedUrls.length).toBeGreaterThan(0)

  const controller = new AbortController()
  const linkedSet = new Set(linkedUrls)
  const completedGltfs = new Set<string>()
  let abortedLinkedCount = 0
  const get1 = vi.fn(async (url: string) => {
    if (url.endsWith('.gltf')) {
      completedGltfs.add(url)
      return readPublicArrayBuffer(url)
    }
    if (linkedSet.has(url)) {
      if (completedGltfs.size < gltfUrls.length) {
        throw new Error('defer linked until all gltf done')
      }
      // 讓同一批已回傳的 .gltf 先完成 completed.add 與 linkedByUrl.set，再精準模擬此刻發生 abort
      await new Promise((resolve) => setTimeout(resolve, 0))
      abortedLinkedCount++
      controller.abort()
      throw Object.assign(new Error('aborted'), { name: 'AbortError' })
    }
    return undefined
  })

  await preloadGameAssets(gameId, { get: get1, signal: controller.signal, tier: 'low' })
  expect(completedGltfs.size).toBe(gltfUrls.length)
  expect(abortedLinkedCount).toBeGreaterThan(0)

  const get2 = vi.fn(async (url: string) => (url.endsWith('.gltf') ? readPublicArrayBuffer(url) : undefined))
  await preloadGameAssets(gameId, { get: get2, tier: 'low' })
  const secondUrls = get2.mock.calls.map(([u]) => u)
  for (const u of gltfUrls) expect(secondUrls).not.toContain(u)
  for (const u of linkedUrls) expect(secondUrls).toContain(u)
  vi.restoreAllMocks()
})

it('附帶檔第一次回 503，再次預載只重試失敗的附帶檔且不重抓已完成檔', async () => {
  resetPreloadCacheForTest()
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  const gameId = '229-slippery-crossing'
  const linkedUrls = readGltfLinkedUrls(gameId, 'low')
  const binUrls = linkedUrls.filter((u) => u.endsWith('.bin'))
  expect(binUrls.length).toBeGreaterThan(0)

  let broken = true
  const fetchMock = vi.fn(async (url: string) => {
    if (broken && url.endsWith('.bin')) return new Response('unavailable', { status: 503 })
    if (url.endsWith('.gltf')) return new Response(readPublicArrayBuffer(url), { status: 200 })
    return new Response('ok', { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)

  await preloadGameAssets(gameId, { tier: 'low' })
  const firstUrls = fetchMock.mock.calls.map(([u]) => u)
  expect(firstUrls.filter((u) => u.endsWith('.bin')).sort()).toEqual([...binUrls].sort())

  broken = false
  fetchMock.mockClear()
  await preloadGameAssets(gameId, { tier: 'low' })
  expect(fetchMock.mock.calls.map(([u]) => u).sort()).toEqual([...binUrls].sort())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('全部完成後（含 .gltf 附帶檔）再次預載不發任何請求', async () => {
  resetPreloadCacheForTest()
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  const gameId = '229-slippery-crossing'
  const linkedUrls = readGltfLinkedUrls(gameId, 'low')
  expect(linkedUrls.length).toBeGreaterThan(0)

  const get = vi.fn(async (url: string) => (url.endsWith('.gltf') ? readPublicArrayBuffer(url) : undefined))
  await preloadGameAssets(gameId, { get, tier: 'low' })
  const firstUrls = get.mock.calls.map(([u]) => u)
  for (const u of linkedUrls) expect(firstUrls).toContain(u)

  get.mockClear()
  await preloadGameAssets(gameId, { get, tier: 'low' })
  expect(get).not.toHaveBeenCalled()
  vi.restoreAllMocks()
})

it('停止派發時傳輸中請求可完成且佇列不再派發，尚未完成前若觸發硬中止仍可取消', async () => {
  resetPreloadCacheForTest()
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  const abortCtrl = new AbortController()
  const stopCtrl = new AbortController()
  const started: { url: string; signal?: AbortSignal; resolve: () => void; reject: (err: unknown) => void }[] = []

  const get = vi.fn((url: string, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    started.push({ url, signal, resolve, reject })
  }))

  const job = preloadGameAssets('090-turntable', {
    get,
    signal: abortCtrl.signal,
    stopDispatchSignal: stopCtrl.signal,
    tier: 'medium',
  })
  expect(started).toHaveLength(3)

  stopCtrl.abort()
  expect(started.every((item) => item.signal?.aborted === false)).toBe(true)

  // 前 2 個傳輸中請求順利完成，不可再派發佇列中第 4 個之後的檔案
  started[0].resolve()
  started[1].resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(get).toHaveBeenCalledTimes(3)

  // 第 3 個尚未完成前觸發硬中止仍可取消
  abortCtrl.abort()
  expect(started[2].signal?.aborted).toBe(true)
  started[2].reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
  await job

  const expectedAll = preloadUrls('090-turntable', 'medium')
  const doneUrls = [started[0].url, started[1].url]
  const expectedRemaining = expectedAll.filter((u) => !doneUrls.includes(u))
  const get2 = vi.fn(async (_url: string) => undefined)
  await preloadGameAssets('090-turntable', { get: get2, tier: 'medium' })
  const secondUrls = get2.mock.calls.map(([u]) => u)
  for (const u of doneUrls) expect(secondUrls).not.toContain(u)
  expect(secondUrls.sort()).toEqual([...expectedRemaining].sort())
  vi.restoreAllMocks()
})

it('停止派發後傳輸中的 .gltf 完成會保留 linkedByUrl 但不派發附帶檔，下次預載會補抓附帶檔', async () => {
  resetPreloadCacheForTest()
  vi.spyOn(hostArtStyle, 'resolveEffective').mockReturnValue('detailed')
  const gameId = '229-slippery-crossing'
  const gltfUrls = preloadUrls(gameId, 'low').filter((u) => u.endsWith('.gltf'))
  const linkedUrls = readGltfLinkedUrls(gameId, 'low')
  expect(gltfUrls.length).toBeGreaterThan(0)
  expect(linkedUrls.length).toBeGreaterThan(0)

  const abortCtrl = new AbortController()
  const stopCtrl = new AbortController()
  const pending: { url: string; resolve: (body: unknown) => void }[] = []
  let activeGltfUrl = ''

  const get1 = vi.fn((url: string) => new Promise<unknown>((resolve) => {
    if (url.endsWith('.gltf')) {
      activeGltfUrl = url
      pending.push({ url, resolve })
      return
    }
    if (!activeGltfUrl) {
      resolve(undefined)
      return
    }
    pending.push({ url, resolve })
  }))

  const job = preloadGameAssets(gameId, {
    get: get1,
    signal: abortCtrl.signal,
    stopDispatchSignal: stopCtrl.signal,
    tier: 'low',
  })

  // 等待第一個 .gltf 真正進入傳輸中後再觸發停止派發
  for (let i = 0; i < 20 && !activeGltfUrl; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  expect(activeGltfUrl).toBeTruthy()
  stopCtrl.abort()

  const firstCallCount = get1.mock.calls.length
  const completedGltfs: string[] = []
  for (const item of pending) {
    if (item.url.endsWith('.gltf')) {
      completedGltfs.push(item.url)
      item.resolve(readPublicArrayBuffer(item.url))
    } else {
      item.resolve(undefined)
    }
  }
  await job

  expect(get1).toHaveBeenCalledTimes(firstCallCount)
  const firstUrls = get1.mock.calls.map(([u]) => u)
  for (const u of linkedUrls) expect(firstUrls).not.toContain(u)

  const expectedFromCompletedGltf = completedGltfs.flatMap((url) => {
    const body = readPublicArrayBuffer(url)
    const { buffers = [], images = [] } = JSON.parse(new TextDecoder().decode(body)) as Record<'buffers' | 'images', { uri?: string }[] | undefined>
    const dir = url.slice(0, url.lastIndexOf('/') + 1)
    return [...buffers, ...images].flatMap(({ uri }) => (uri && !uri.startsWith('data:') ? [dir + uri] : []))
  })
  expect(expectedFromCompletedGltf.length).toBeGreaterThan(0)

  const get2 = vi.fn(async (url: string) => (url.endsWith('.gltf') ? readPublicArrayBuffer(url) : undefined))
  await preloadGameAssets(gameId, { get: get2, tier: 'low' })
  const secondUrls = get2.mock.calls.map(([u]) => u)
  for (const u of completedGltfs) expect(secondUrls).not.toContain(u)
  for (const u of expectedFromCompletedGltf) expect(secondUrls).toContain(u)
  vi.restoreAllMocks()
})
