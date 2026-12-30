import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import type { GameContext } from '@/sdk'
import { PartyCharacter } from '@/sdk/three/characters'
import { PodiumRig, rankTeams } from '@/sdk/three/stage'
import { loadGame } from './registry'

interface Stage { ranks(): { id: string; rank: number; score: number }[] }

/** 伺服器 rankTeams 的規則：贏過自己的隊伍數＋1。 */
const official = (id: string, teams: Record<string, string>, total: (t: string) => number) =>
  1 + new Set(Object.values(teams).filter((t) => total(t) > total(teams[id]!))).size

async function ranksOf(gameId: string, teams: Record<string, string>, scores: Record<string, number>) {
  const game = await loadGame(gameId)
  const ctx = { gameId, players: Object.keys(teams).map((id) => ({ id })) } as GameContext
  return (Object.assign(game.create(ctx), { teams: () => teams, scores: () => scores, details: () => ({}) }) as unknown as Stage).ranks()
}

// 231 用隊伍平均分（交叉乘積），114 用隊伍總分
it.each(['231-cream-pie-duel', '114-returning-disc', '121-bomb-ring'])('%s 局內名次等於正式結算的隊伍名次（2～8 人、奇數分隊、並列）', async (gameId) => {
  for (let n = 2; n <= 8; n++) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`)
    const teams = Object.fromEntries(ids.map((id, i) => [id, String(i % 2)]))
    const size = (t: string) => ids.filter((id) => teams[id] === t).length
    for (const totals of [[3, 1], [1, 3], [2, 2], [0, 0]]) {
      const scores = Object.fromEntries(ids.map((id) => [id, totals[Number(teams[id])]! / size(teams[id]!)]))
      const ranks = await ranksOf(gameId, teams, scores)
      expect(ranks).toHaveLength(n)
      for (const { id, rank } of ranks) expect(rank, `${n} 人 ${totals} ${id}`).toBe(official(id, teams, (t) => totals[Number(t)]!))
    }
  }
})

it('三隊以上與沒分到隊的人：名次只數隊伍，並列後跳號', () => {
  const item = (id: string, rank: number) => ({ id, rank, score: 0, stat: '' })
  const ranks = [item('a', 1), item('b', 1), item('c', 1), item('d', 1), item('e', 5), item('f', 5), item('g', 7)]
  const teams = { a: 'x', b: 'y', c: 'x', d: 'y', e: 'z', f: 'z' }
  expect(rankTeams(ranks, teams).map((r) => r.rank)).toEqual([1, 1, 1, 1, 3, 3, 4])
})

it('頒獎台號碼寫台上那個人的名次；第二隊即使是第 2 名，前面已有三人以上就不擺勝利動作', () => {
  const rig = new PodiumRig(new THREE.Vector3())
  const chars = new Map<string, PartyCharacter>(), moves: string[] = []
  const ids = Array.from({ length: 8 }, (_, i) => `p${i}`)
  ids.forEach((id, i) => {
    const ch = new PartyCharacter({ id, name: id, avatar: '', color: 'red', hex: '#ff0000', character: 'fox', emoji: '🦊' }, i)
    vi.spyOn(ch, 'setAnimation').mockImplementation((name) => { moves[i] = name })
    chars.set(id, ch)
  })
  const badges = () => { const out: string[] = []; rig.group.traverse((o) => { if (o.userData.label) out.push(o.userData.label) }); return out }
  expect(badges()).toEqual(['1', '2', '3'])
  rig.placeCharacters(ids.map((id, i) => ({ id, rank: i < 4 ? 1 : 2, score: i < 4 ? 2 : 1, stat: '' })), chars)
  expect(badges()).toEqual(['1', '1', '1'])
  expect(moves.slice(0, 4)).toEqual(Array(4).fill('victory'))
  expect(moves.slice(4)).toEqual(Array(4).fill('lose'))
})

const sources = import.meta.glob<string>('./*/index.ts', { query: '?raw', import: 'default', eager: true })
it('分組的擴充遊戲一律用共用的隊伍名次，不自己用玩家名次排', () => {
  const teamed = Object.entries(sources).filter(([, s]) => /ExpansionRound|expansion-round|round-\d+-base/.test(s) && /\bteams *\(\)/.test(s))
  expect(teamed.length).toBeGreaterThan(50)
  expect(teamed.filter(([, s]) => /rankByScores|\branks *\(\) *\{/.test(s)).map(([f]) => f)).toEqual([])
})
