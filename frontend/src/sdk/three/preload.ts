import { DETAILED_READY_GAMES, hostArtStyle } from './art-style'
import { resolveAssetVariant } from './asset-system'
import { DETAILED_THEMES, GAME_DETAILED_PROFILES } from './detailed-themes'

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

function urlsOf(id: string): string[] {
  const v = resolveAssetVariant(id, 'detailed')
  if (!v) return []
  const maps = v.maps ? [v.maps.map, v.maps.normalMap, v.maps.roughnessMap, v.maps.emissiveMap] : []
  return [v.url, ...maps.map((m) => m?.url)].filter((u): u is string => Boolean(u))
}

/** A .gltf is only an index; its mesh data and textures are separate files next to it. */
function linkedFiles(url: string, body: unknown): string[] {
  if (!url.endsWith('.gltf') || !(body instanceof ArrayBuffer)) return []
  const { buffers = [], images = [] } = JSON.parse(new TextDecoder().decode(body)) as Record<'buffers' | 'images', { uri?: string }[] | undefined>
  const dir = url.slice(0, url.lastIndexOf('/') + 1)
  return [...buffers, ...images].flatMap(({ uri }) => (uri && !uri.startsWith('data:') ? [dir + uri] : []))
}

const requested = new Set<string>()

/** fetch resolves on 404 and 503 too; an error page must not count as a downloaded asset. */
async function download(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url, { priority: 'low' } as RequestInit)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.arrayBuffer()
}

/**
 * Downloads a game's ground, sky and scenery into the browser cache while the instructions are on screen. They used to
 * start downloading at the countdown, so the first round of a game was played on flat colours for several seconds.
 */
export async function preloadGameAssets(gameId: string, get: (url: string) => Promise<unknown> = download) {
  if (hostArtStyle.resolveEffective(gameId) !== 'detailed') return
  const queue: string[] = []
  const add = (urls: string[]) => urls.forEach((url) => {
    if (requested.has(url)) return
    requested.add(url)
    queue.push(url)
  })
  add(preloadIds(gameId).flatMap(urlsOf))
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) await get(url).then((body) => add(linkedFiles(url!, body))).catch(() => requested.delete(url!))
  }
  await Promise.all([worker(), worker(), worker()])
}
