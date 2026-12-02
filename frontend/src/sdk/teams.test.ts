import { describe, expect, it } from 'vitest'
import { seededRandom } from './random'
import { handicap, makeTeams, rotation, splitTeamScore, teamMap } from './teams'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)

describe('teams', () => {
  it.each([2, 3, 4, 5, 6, 7, 8])('%i 人分 2 隊：人數差最多 1、每人都在一隊', (n) => {
    const teams = makeTeams(ids(n), 2, seededRandom('r'))
    expect(teams).toHaveLength(2)
    const sizes = teams.map((t) => t.members.length)
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
    expect(Object.keys(teamMap(teams)).sort()).toEqual(ids(n).sort())
  })

  it('隊數不會超過人數，也不超過 4', () => {
    expect(makeTeams(ids(3), 4, seededRandom('x'))).toHaveLength(3)
    expect(makeTeams(ids(8), 6, seededRandom('x'))).toHaveLength(4)
  })

  it('同一個種子分隊結果相同', () => {
    expect(makeTeams(ids(6), 2, seededRandom('a'))).toEqual(makeTeams(ids(6), 2, seededRandom('a')))
  })

  it('人少的隊伍有補正', () => {
    const teams = makeTeams(ids(7), 2, seededRandom('h'))
    const h = handicap(teams)
    const small = teams.find((t) => t.members.length === 3)!
    expect(h[small.id]).toBeCloseTo(4 / 3)
  })

  it('隊伍分數平分給隊員', () => {
    const teams = makeTeams(ids(4), 2, seededRandom('s'))
    const s = splitTeamScore(teams, { [teams[0].id]: 10, [teams[1].id]: 4 })
    expect(s[teams[0].members[0]]).toBe(5)
  })

  it('輪替不重複，且不超過人數', () => {
    const r = rotation(ids(8), 4, seededRandom('z'))
    expect(new Set(r).size).toBe(4)
    expect(rotation(ids(3), 5, seededRandom('z'))).toHaveLength(3)
  })
})
