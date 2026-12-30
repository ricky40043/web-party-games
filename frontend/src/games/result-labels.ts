/** 一對多的勝負由整隊共享，不顯示用來加總排名的個人分攤值。 */
export function duelLabels(
  game: { ids: string[]; side(id: string): number; winner: number | null },
  single: string,
  crew: string,
): Record<string, string> {
  return Object.fromEntries(game.ids.map(id => {
    const side = game.side(id)
    const team = side === 0 ? single : crew
    return [id, game.winner === null ? '平手' : team + (side === game.winner ? '勝' : '敗')]
  }))
}
