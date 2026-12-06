import type { RosterPlayer } from './types'
export const SUNSHINE_ID='vroid-sunshine'
export const SUNSHINE_GAME='001-mash-sprint'
// Fail closed on unknown/new games. This is our application's choice of uses,
// not an additional restriction on recipients' rights under the source license.
export function characterForGame(character:string,gameId:string):string{
 return character===SUNSHINE_ID&&gameId!==SUNSHINE_GAME?'bunny':character
}
export function gameRoster(players:RosterPlayer[],gameId:string):RosterPlayer[]{
 return players.map(p=>characterForGame(p.character,gameId)===p.character?p:{...p,character:'bunny',emoji:'🐰',avatar:'🐰'})
}
