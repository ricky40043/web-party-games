import type { TeamsRound } from '@/sdk/round-206-base'

/** 各款提供判勝依據，每位隊員看到同一份隊伍成績。 */
export function teamResultText(game: TeamsRound, describe: (side: number) => string) {
  const labels = ['紅隊 ' + describe(0), '藍隊 ' + describe(1)]
  return Object.fromEntries(game.ids.map(id => [id, labels[game.teamOf[id]]]))
}
