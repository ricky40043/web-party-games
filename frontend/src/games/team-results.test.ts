import { expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import type { TeamsRound } from '@/sdk/round-206-base'
import { loadGame } from './registry'
import { Logic as G212 } from './212-sync-dungeon/logic'
import { Logic as G213 } from './213-crayon-rescue/logic'
import { Logic as G214 } from './214-clockwork-duos/logic'
import { Logic as G215 } from './215-ricochet-soccer/logic'
import { Logic as G219 } from './219-ice-sculpture/logic'
import { Logic as G220 } from './220-product-castle/logic'
import { Logic as G222 } from './222-cube-couplers/logic'
import { Logic as G223 } from './223-fruit-brackets/logic'
import { Logic as G231 } from './231-cream-pie-duel/logic'
import { Logic as G232 } from './232-crest-rendezvous/logic'

interface ResultStage {
  scores(): Record<string, number>
  details(): Record<string, string>
  teams(): Record<string, string>
}

// 用結算入口的原始分數，照後端 rankTeams 的名單順序加總。
function check<G extends TeamsRound>(
  gameId: string,
  Logic: new (ids: string[], random: () => number, duration: number) => G,
  arrange: (g: G, side: number, ahead: boolean) => string,
  scenario = '',
) {
  it(gameId + scenario + ' 兩隊各自領先或平手時，全隊文字與排名一致', async () => {
    const game = await loadGame(gameId)
    for (const n of [2, 3, 4, 5, 6, 7, 8]) {
      const ids = Array.from({ length: n }, (_, i) => String(i))
      for (const winner of [0, 1, -1]) {
        const g = new Logic(ids, () => 0.42, 60)
        const labels = [0, 1].map(s => arrange(g, s, s === winner))
        const stage = Object.assign(game.create({ gameId } as GameContext), { logic: g }) as unknown as ResultStage
        const before = stage.scores()
        const teams = stage.teams()
        const totals = [0, 0]
        const details = stage.details()
        for (const id of ids) {
          const s = Number(teams[id])
          totals[s] += before[id]
          expect(details[id]).toBe((s === 0 ? '紅隊 ' : '藍隊 ') + labels[s])
        }
        expect(Math.sign(totals[0] - totals[1])).toBe(winner === -1 ? 0 : winner === 0 ? 1 : -1)
        expect(stage.scores()).toEqual(before)
      }
    }
  })
}

check('212-sync-dungeon', G212, (g, s, ahead) => {
  g.teams[s].progress = ahead ? 29 : 21
  return ahead ? '29/30 步' : '21/30 步'
})

check('212-sync-dungeon', G212, (g, s, ahead) => {
  Object.assign(g.teams[s], { progress: 30, finish: ahead ? 30 : 45 })
  return ahead ? '30.000 秒通關' : '45.000 秒通關'
}, ' 通關')

check('214-clockwork-duos', G214, (g, s, ahead) => {
  Object.assign(g.teams[s], { stage: 4, count: g.pumpGoal, finish: ahead ? 30 : 45 })
  return ahead ? '30.000 秒通關' : '45.000 秒通關'
}, ' 通關')

check('213-crayon-rescue', G213, (g, s, ahead) => {
  g.teams[s].score = ahead ? 2 : 1
  return ahead ? "救出 2 枚印章" : "救出 1 枚印章"
})

check('214-clockwork-duos', G214, (g, s, ahead) => {
  Object.assign(g.teams[s], { stage: ahead ? 3 : 2, count: ahead ? 2 : 0 })
  return ahead ? '泵氣 2/12' : `找出口 0/${g.members[s].length} 人`
})

check('215-ricochet-soccer', G215, (g, s, ahead) => {
  g.teamScore[s] = ahead ? 2 : 1
  return ahead ? "擊倒 2 靶" : "擊倒 1 靶"
})

check('219-ice-sculpture', G219, (g, s, ahead) => {
  const team = g.members[s]
  for (const id of team) g.players[id].score = 1
  if (ahead) g.players[team[0]].score = 2
  return `塔高 ${ahead ? [0, 2, 1.5, 1.33, 1.25][team.length] : 1} 層`
})

check('220-product-castle', G220, (g, s, ahead) => {
  g.health[s] = ahead ? 41 : 32
  return ahead ? "城堡剩 41 點" : "城堡剩 32 點"
})

check('222-cube-couplers', G222, (g, s, ahead) => {
  g.puzzles[s].score = ahead ? 2 : 1
  return ahead ? "合體 2 對" : "合體 1 對"
})

check('223-fruit-brackets', G223, (g, s, ahead) => {
  g.points[s] = ahead ? 2 : 1
  return ahead ? "2 分" : "1 分"
})

check('231-cream-pie-duel', G231, (g, s, ahead) => {
  const team = g.members[s]
  for (const id of team) g.players[id].score = 1
  if (ahead) g.players[team[0]].score = 2
  return `平均命中 ${ahead ? [0, 2, 1.5, 1.33, 1.25][team.length] : 1} 次`
})

check('232-crest-rendezvous', G232, (g, s, ahead) => {
  g.points[s] = ahead ? 2 : 1
  return ahead ? "2 枚徽章" : "1 枚徽章"
})
