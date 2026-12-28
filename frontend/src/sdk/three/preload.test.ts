import fs from 'node:fs'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { DETAILED_READY_GAMES, hostArtStyle } from './art-style'
import { resolveAssetVariant } from './asset-system'
import { OWN_SCENE_ASSETS, preloadGameAssets, preloadIds } from './preload'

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
