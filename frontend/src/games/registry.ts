import { catalog, catalogById, type CatalogEntry } from '@/catalog'
import type { ResolvedGame } from '@/sdk/types'

/**
 * 每款遊戲在 games/<gameId>/index.ts，lazy load 成獨立 chunk。
 * 只有 games.json 標成 done 而且有 index.ts 的遊戲會出現在選單。
 */
const modules = import.meta.glob<{ default: ResolvedGame }>('./*/index.ts')

const loaders: Record<string, () => Promise<{ default: ResolvedGame }>> = {}
for (const [path, loader] of Object.entries(modules)) {
  const id = path.split('/')[1]
  loaders[id] = loader
}

export const hasModule = (gameId: string) => gameId in loaders

/** 選單上可以選的遊戲 */
export const playableGames: CatalogEntry[] = catalog.filter((g) => g.implementationStatus === 'done' && hasModule(g.gameId))

const cache = new Map<string, ResolvedGame>()

export async function loadGame(gameId: string): Promise<ResolvedGame> {
  const hit = cache.get(gameId)
  if (hit) return hit
  const loader = loaders[gameId]
  if (!loader) throw new Error(`找不到遊戲模組 ${gameId}`)
  const mod = (await loader()).default
  cache.set(gameId, mod)
  return mod
}

export const gameName = (gameId: string) => catalogById[gameId]?.name ?? gameId
