/**
 * P3 團隊與非對稱遊戲共用的分組工具。純函式。
 */
import { shuffle } from './random'

export interface Team {
  id: string
  name: string
  color: string
  members: string[]
}

const TEAM_STYLE = [
  { id: 'red', name: '紅隊', color: '#ff4d6d' },
  { id: 'blue', name: '藍隊', color: '#3a86ff' },
  { id: 'green', name: '綠隊', color: '#2ec27e' },
  { id: 'yellow', name: '黃隊', color: '#ffd23f' },
]

/**
 * 把玩家平均分成 teamCount 隊（人數差最多 1），順序用回合亂數打亂，同一回合重建結果相同。
 * teamCount 會被限制在 2..min(4, 人數)。
 */
export function makeTeams(playerIds: string[], teamCount: number, random: () => number): Team[] {
  const n = Math.max(2, Math.min(4, teamCount, playerIds.length))
  const order = shuffle(playerIds, random)
  const teams: Team[] = TEAM_STYLE.slice(0, n).map((s) => ({ ...s, members: [] }))
  order.forEach((id, i) => teams[i % n].members.push(id))
  return teams
}

/**
 * 人數較少的隊伍的補正係數：讓「每人平均表現相同」的兩隊拿到相同的隊伍總分。
 * 例如 4 人隊對 3 人隊，3 人隊的總分 × 4/3。用在「隊伍總分 = 隊員分數相加」的遊戲。
 */
export function handicap(teams: Team[]): Record<string, number> {
  const max = Math.max(...teams.map((t) => t.members.length))
  return Object.fromEntries(teams.map((t) => [t.id, t.members.length ? max / t.members.length : 1]))
}

/** playerId → teamId，直接放進 GameResult.teams */
export function teamMap(teams: Team[]): Record<string, string> {
  const out: Record<string, string> = {}
  teams.forEach((t) => t.members.forEach((id) => (out[id] = t.id)))
  return out
}

/**
 * 隊伍分數平分給隊員當原始分數（伺服器以 teams 依隊伍總分排名，再依個人占比給貢獻分）。
 * 若遊戲有個人貢獻，請直接回報個人分數，不要用這個。
 */
export function splitTeamScore(teams: Team[], teamScore: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  teams.forEach((t) => t.members.forEach((id) => (out[id] = (teamScore[t.id] ?? 0) / Math.max(1, t.members.length))))
  return out
}

/**
 * 一對多的角色輪替：把回合切成 turns 段，每段一位「主角」，盡量每人輪到一次。
 * 人多時（例如 8 人但時間只夠 4 段）用亂數挑誰當主角，保證不重複。
 */
export function rotation(playerIds: string[], turns: number, random: () => number): string[] {
  const order = shuffle(playerIds, random)
  const t = Math.max(1, Math.min(turns, playerIds.length))
  return order.slice(0, t)
}
