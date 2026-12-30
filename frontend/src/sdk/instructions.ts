import { optionDefault } from '@/catalog'
import type { ResolvedGame } from './types'

/**
 * 尚未收到本局設定時沿用靜態說明。收到設定後，只覆寫房主選過的欄位。
 * 不改動 registry 共用的遊戲物件，以免同一款連玩兩次沿用上局數字。
 */
export function instructionsFor(game: ResolvedGame | null, options?: Readonly<Record<string, number>> | null, players = 0): string[] {
  if (!game) return []
  if (!game.instructionsForOptions || !options) return game.instructions
  const selected: Record<string, number> = {}
  for (const option of game.meta.options ?? []) {
    selected[option.key] = options[option.key] ?? optionDefault(option, players)
  }
  return game.instructionsForOptions(selected)
}
