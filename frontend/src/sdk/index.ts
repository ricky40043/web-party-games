import { catalogById } from '@/catalog'
import type { GameDefinition, ResolvedGame, RoundInstructions } from './types'

export * from './types'
export { seededRandom, shuffle, pick } from './random'
export * as draw from './draw'
export * as physics from './physics'
export * as teams from './teams'
export * as three from './three'

/** 每款遊戲的 index.ts 用這個匯出；目錄資料（名稱、人數、秒數…）會從 games.json 合併進來 */
export function defineGame(def: Omit<GameDefinition, 'instructions'> & { instructions: string[] | RoundInstructions }): ResolvedGame {
  const meta = catalogById[def.gameId]
  if (!meta) throw new Error(`games.json 找不到 ${def.gameId}`)
  const { instructions } = def
  if (typeof instructions === 'function') {
    return { ...def, meta, instructions: instructions({}), instructionsForOptions: instructions }
  }
  return { ...def, meta, instructions }
}
