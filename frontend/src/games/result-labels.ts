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

/** 同 duelLabels，給沒有 side／winner 欄位的一對多遊戲。 */
export function soloLabels(
  game: { ids: string[]; solo: string },
  soloWon: boolean,
  single: string,
  crew: string,
): Record<string, string> {
  return duelLabels({ ids: game.ids, side: id => (id === game.solo ? 0 : 1), winner: soloWon ? 0 : 1 }, single, crew)
}

/** 紅藍對抗：整隊顯示同一個用來分勝負的數字。 */
export function redBlueLabels(
  teamOf: Record<string, string>,
  value: (team: 'red' | 'blue') => string,
): Record<string, string> {
  const text = { red: '紅隊' + value('red'), blue: '藍隊' + value('blue') }
  return Object.fromEntries(Object.entries(teamOf).map(([id, team]) => [id, text[team as 'red' | 'blue']]))
}

/** 存活賽：小數秒是決勝依據，不能四捨五入成整數分。 */
export const survivalLabel = (outAt: number | null) =>
  outAt === null ? '存活到最後' : `存活 ${outAt.toFixed(2)} 秒`

/** 競速：先看是否抵達，無人抵達時依規則全員平手。 */
export function raceLabels<P extends { finishAt: number | null }>(
  players: Record<string, P>,
  progress: (player: P) => string,
): Record<string, string> {
  const won = Object.values(players).some(p => p.finishAt !== null)
  return Object.fromEntries(Object.entries(players).map(([id, p]) => [
    id, p.finishAt !== null ? `完成 ${p.finishAt.toFixed(2)} 秒` : won ? progress(p) : '無人完成，平手',
  ]))
}
