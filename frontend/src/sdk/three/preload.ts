import { DETAILED_READY_GAMES, hostArtStyle } from './art-style'
import { resolveAssetVariant, selectPbrMapSlots } from './asset-system'
import { DETAILED_THEMES, GAME_DETAILED_PROFILES } from './detailed-themes'
import { hostQuality, type QualityTier } from './quality'

/** Games that build their own detailed scene; everything else uses its theme's sky, ground and scenery. */
export const OWN_SCENE_ASSETS: Readonly<Record<string, readonly string[]>> = {
  '067-kart-dash': ['material.grass.01', 'material.asphalt.01', 'hdri.day.01', 'vehicle.kart.01', 'nature.tree.oak.01', 'material.bricks.01'],
  '068-obstacle-run': ['material.grass.01', 'material.asphalt.01', 'hdri.day.01', 'nature.tree.oak.01', 'nature.rock.volcanic_face.01'],
  '085-two-axis-taxi': ['material.asphalt.01', 'material.tiles.01', 'hdri.day.01'],
  '090-turntable': ['material.grass.01', 'material.tiles.01', 'material.planks.01', 'hdri.day.01', 'nature.tree.oak.01', 'nature.rock.volcanic_face.01'],
  '091-coin-corral': ['material.grass.01', 'hdri.day.01', 'nature.tree.oak.01', 'nature.rock.volcanic_face.01'],
  '094-cookie-cutter': ['material.planks.01', 'material.sand.01', 'hdri.day.01'],
  '095-ufo-catch': ['material.volcanic_tiles.01', 'material.grass.01', 'hdri.dusk.01', 'scenery.space.module_a.01', 'nature.tree.oak.01'],
  '099-snow-brawl': ['material.snow.01', 'hdri.snow.01', 'animal.polar_bear.01', 'nature.tree.oak.01', 'nature.rock.volcanic_face.01'],
  '100-cage-catch': ['material.volcanic_tiles.01', 'material.marble.01', 'hdri.dusk.01'],
  '101-dragon-raid': ['material.volcanic_tiles.01', 'material.lava.01', 'material.ruins_wall.01', 'hdri.dusk.01', 'nature.rock.volcanic_face.01'],
  '102-stinger-stomp': ['material.ruins_wall.01', 'material.volcanic_tiles.01', 'hdri.dusk.01', 'boss.sun.queen.01', 'scenery.honey.palace.01'],
  '104-sumo-boss': ['material.planks.01', 'material.sand.01', 'material.wood.01', 'hdri.dusk.01', 'boss.oni.regalia.01', 'nature.tree.oak.01'],
  '105-castle-crash': ['material.ruins_wall.01', 'material.volcanic_tiles.01', 'material.planks.01', 'hdri.dusk.01', 'boss.skeleton.mage.01', 'boss.lich.regalia.01'],
  '110-rescue-op': ['material.grass.01', 'material.asphalt.01', 'hdri.day.01', 'nature.tree.oak.01'],
  '112-mountain-relay': ['material.grass.01', 'hdri.day.01', 'nature.tree.oak.01', 'nature.rock.volcanic_face.01'],
  '159-night-dragon': ['material.volcanic_tiles.01'],
  '298-stage-star': ['material.planks.01', 'material.marble.01', 'hdri.studio.01'],
}

/** Whatever the theme, the detailed look gives green surfaces grass and brown ones planks (see pickPbrForSurface). */
const SHARED_SURFACES = ['material.grass.01', 'material.planks.01']

/** Asset ids a game's detailed scene needs, most visible first. */
export function preloadIds(gameId: string): string[] {
  if (!DETAILED_READY_GAMES.has(gameId)) return []
  const own = OWN_SCENE_ASSETS[gameId]
  if (own) return [...own]
  const profile = GAME_DETAILED_PROFILES[gameId], theme = DETAILED_THEMES[profile?.theme ?? 'meadow']
  return [...new Set([theme.groundPbr, theme.hdri, ...SHARED_SURFACES, ...(profile?.skipProps ? [] : theme.props.map((p) => p.id))])]
}

function urlsOf(id: string, tier: QualityTier): string[] {
  const v = resolveAssetVariant(id, 'detailed')
  if (!v) return []
  const selected = selectPbrMapSlots(v.maps, tier)
  const maps = [selected.map, selected.normalMap, selected.roughnessMap, selected.emissiveMap]
  return [v.url, ...maps.map((m) => m?.url)].filter((u): u is string => Boolean(u))
}

/** 依畫質層級列出某款精細版遊戲需要預載的檔案網址（去重、保留優先順序）。 */
export function preloadUrls(gameId: string, tier: QualityTier = hostQuality.profile.tier): string[] {
  return [...new Set(preloadIds(gameId).flatMap((id) => urlsOf(id, tier)))]
}

/** A .gltf is only an index; its mesh data and textures are separate files next to it. */
function linkedFiles(url: string, body: unknown): string[] {
  if (!url.endsWith('.gltf') || !(body instanceof ArrayBuffer)) return []
  const { buffers = [], images = [] } = JSON.parse(new TextDecoder().decode(body)) as Record<'buffers' | 'images', { uri?: string }[] | undefined>
  const dir = url.slice(0, url.lastIndexOf('/') + 1)
  return [...buffers, ...images].flatMap(({ uri }) => (uri && !uri.startsWith('data:') ? [dir + uri] : []))
}

export type PreloadFetcher = (url: string, signal?: AbortSignal) => Promise<unknown>

export interface PreloadOptions {
  get?: PreloadFetcher
  signal?: AbortSignal
  /** 停止派發佇列中尚未開始的下載（含新展開的 .gltf 附帶檔），但不中止已在傳輸中的請求。 */
  stopDispatchSignal?: AbortSignal
  tier?: QualityTier
}

const completed = new Set<string>()
const inFlight = new Map<string, symbol>()
const linkedByUrl = new Map<string, string[]>()

/** 供測試重置模組級預載快取狀態。 */
export function resetPreloadCacheForTest(): void {
  completed.clear()
  inFlight.clear()
  linkedByUrl.clear()
}

/** fetch resolves on 404 and 503 too; an error page must not count as a downloaded asset. */
async function download(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(url, { priority: 'low', signal } as RequestInit)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.arrayBuffer()
}

/**
 * Downloads a game's ground, sky and scenery into the browser cache while the instructions are on screen. They used to
 * start downloading at the countdown, so the first round of a game was played on flat colours for several seconds.
 */
export async function preloadGameAssets(gameId: string, getOrOptions: PreloadFetcher | PreloadOptions = download) {
  const opts: PreloadOptions = typeof getOrOptions === 'function' ? { get: getOrOptions } : getOrOptions
  const get = opts.get ?? download
  const signal = opts.signal
  const stopDispatchSignal = opts.stopDispatchSignal
  const tier = opts.tier ?? hostQuality.profile.tier
  if (signal?.aborted || stopDispatchSignal?.aborted) return
  if (hostArtStyle.resolveEffective(gameId) !== 'detailed') return

  const token = Symbol('preload-job')
  const queue: string[] = []
  const queued = new Set<string>()
  const expanded = new Set<string>()
  const add = (urls: string[]) => {
    if (signal?.aborted || stopDispatchSignal?.aborted) return
    const pending = [...urls]
    while (pending.length > 0) {
      const url = pending.shift()!
      if (completed.has(url)) {
        if (!expanded.has(url)) {
          expanded.add(url)
          const linked = linkedByUrl.get(url)
          if (linked?.length) pending.push(...linked)
        }
        continue
      }
      if (inFlight.has(url) || queued.has(url)) continue
      queued.add(url)
      queue.push(url)
    }
  }
  const onStopDispatch = () => {
    queue.length = 0
    queued.clear()
  }
  const onAbort = () => {
    queue.length = 0
    queued.clear()
    for (const [url, owner] of inFlight) {
      if (owner === token) inFlight.delete(url)
    }
  }
  signal?.addEventListener('abort', onAbort, { once: true })
  stopDispatchSignal?.addEventListener('abort', onStopDispatch, { once: true })

  add(preloadUrls(gameId, tier))
  const worker = async () => {
    while (!signal?.aborted && !stopDispatchSignal?.aborted && queue.length > 0) {
      const url = queue.shift()!
      queued.delete(url)
      if (completed.has(url) || inFlight.has(url)) continue
      inFlight.set(url, token)
      try {
        const body = await get(url, signal)
        const linked = linkedFiles(url, body)
        if (!signal?.aborted) {
          if (linked.length > 0) linkedByUrl.set(url, linked)
          completed.add(url)
          if (!stopDispatchSignal?.aborted) add(linked)
        }
      } catch {
        // 失敗或中止皆不標記為完成，避免共用快取留下壞項目或永久略過
      } finally {
        if (inFlight.get(url) === token) inFlight.delete(url)
      }
    }
  }
  try {
    await Promise.all([worker(), worker(), worker()])
  } finally {
    signal?.removeEventListener('abort', onAbort)
    stopDispatchSignal?.removeEventListener('abort', onStopDispatch)
  }
}
