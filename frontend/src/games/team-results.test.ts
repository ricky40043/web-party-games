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
import { Logic as G236 } from './236-kitchen-orders/logic'
import { Logic as G237 } from './237-string-pattern/logic'
import { Logic as G238 } from './238-caboose-clash/logic'
import { Logic as G240 } from './240-quadrant-trap/logic'
import { Logic as G241 } from './241-roller-jump/logic'
import { Logic as G248 } from './248-canopy-fruit/logic'
import { Logic as G253 } from './253-open-goal/logic'
import { Logic as G261 } from './261-boulder-road/logic'
import { Logic as G262 } from './262-oasis-traps/logic'
import { Logic as G264 } from './264-duo-ice-sled/logic'
import { Logic as G269 } from './269-three-touch-volley/logic'
import { Logic as G270 } from './270-goalie-ice-hockey/logic'
import { Logic as G271 } from './271-volcanic-handcar/logic'
import { Logic as G272 } from './272-lava-team-turnstile/logic'
import { Logic as G275 } from './275-two-axis-portrait/logic'
import { Logic as G278 } from './278-charge-ball-teams/logic'
import { Logic as G282 } from './282-shadow-union/logic'
import { Logic as G290 } from './290-axis-track-race/logic'
import { Logic as G293 } from './293-equal-slice/logic'
import { Logic as G294 } from './294-cog-secret-turn/logic'

interface ResultStage {
  ranks(): { id: string; stat: string; rank: number; score: number }[]
  scores(): Record<string, number>
  details(): Record<string, string>
  teams(): Record<string, string>
}

// 用結算入口的原始分數，照後端 rankTeams 的名單順序加總。
function check<G extends TeamsRound>(
  gameId: string,
  Logic: new (ids: string[], random: () => number, duration: number) => G,
  arrange: (g: G, side: number, ahead: boolean, tied: boolean) => string,
  scenario = '',
) {
  it(gameId + scenario + ' 兩隊各自領先或平手時，全隊文字與排名一致', async () => {
    const game = await loadGame(gameId)
    for (const n of [2, 3, 4, 5, 6, 7, 8]) {
      const ids = Array.from({ length: n }, (_, i) => String(i))
      // 兩隊同時達標及同時未達標都應並列。
      for (const [red, blue] of [[1, 0], [0, 1], [0, 0], [1, 1]]) {
        const g = new Logic(ids, () => 0.42, 60)
        const labels = [red, blue].map((flag, s) => arrange(g, s, flag === 1, red === blue))
        const ctx = { gameId, players: ids.map(id => ({ id })) } as GameContext
        const stage = Object.assign(game.create(ctx), { logic: g }) as unknown as ResultStage
        const before = stage.scores()
        const teams = stage.teams()
        const totals = [0, 0]
        const details = stage.details()
        for (const id of ids) {
          const s = Number(teams[id])
          totals[s] += before[id]
          expect(details[id]).toBe((s === 0 ? '紅隊 ' : '藍隊 ') + labels[s])
        }
        expect(Math.sign(totals[0] - totals[1])).toBe(red - blue)
        const ranks = stage.ranks()
        expect(ranks).toHaveLength(n)
        for (const { id, rank, stat, score } of ranks) {
          expect(score).toBe(totals[Number(teams[id])])
          expect(stat).toBe(details[id])
          expect(rank).toBe(red === blue || [red, blue][Number(teams[id])] === 1 ? 1 : 2)
        }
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

check('219-ice-sculpture', G219, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].score = 1
  if (ahead && tied) for (const id of team) g.players[id].score = 2
  else if (ahead) g.players[team[0]].score = 2
  return `塔高 ${ahead && tied ? 2 : ahead ? [0, 2, 1.5, 1.33, 1.25][team.length] : 1} 層`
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

check('231-cream-pie-duel', G231, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].score = 1
  if (ahead && tied) for (const id of team) g.players[id].score = 2
  else if (ahead) g.players[team[0]].score = 2
  return `平均命中 ${ahead && tied ? 2 : ahead ? [0, 2, 1.5, 1.33, 1.25][team.length] : 1} 次`
})

check('232-crest-rendezvous', G232, (g, s, ahead) => {
  g.points[s] = ahead ? 2 : 1
  return ahead ? "2 枚徽章" : "1 枚徽章"
})

check('236-kitchen-orders', G236, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].score = 1
  if (ahead && tied) for (const id of team) g.players[id].score = 2
  else if (ahead) g.players[team[0]].score = 2
  return `平均交付 ${ahead && tied ? 2 : ahead ? [0, 2, 1.5, 1.33, 1.25][team.length] : 1} 單`
})

check('237-string-pattern', G237, (g, s, ahead) => {
  g.teams[s].score = ahead ? 2 : 1
  return ahead ? "完成 2 個造型" : "完成 1 個造型"
})

check('238-caboose-clash', G238, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].hp = 1
  if (ahead && tied) for (const id of team) g.players[id].hp = 2
  else if (ahead) g.players[team[0]].hp = 2
  return `平均剩 ${ahead && tied ? 2 : ahead ? [0, 2, 1.5, 1.33, 1.25][team.length] : 1} 節`
})

check('240-quadrant-trap', G240, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].out = true
  if (ahead && tied) for (const id of team) g.players[id].out = false
  else if (ahead) g.players[team[0]].out = false
  return `存活 ${ahead && tied ? team.length : ahead ? 1 : 0}/${team.length} 人`
})

check('240-quadrant-trap', G240, (g, s, ahead) => {
  const team = g.members[s]
  if (!ahead) for (const id of team) g.players[id].out = true
  return `存活 ${ahead ? team.length : 0}/${team.length} 人`
}, ' 全隊存活')

check('241-roller-jump', G241, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].out = true
  if (ahead && tied) for (const id of team) g.players[id].out = false
  else if (ahead) g.players[team[0]].out = false
  return `存活 ${ahead && tied ? team.length : ahead ? 1 : 0}/${team.length} 人`
})

check('241-roller-jump', G241, (g, s, ahead) => {
  const team = g.members[s]
  if (!ahead) for (const id of team) g.players[id].out = true
  return `存活 ${ahead ? team.length : 0}/${team.length} 人`
}, ' 全隊存活')

check('248-canopy-fruit', G248, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].score = 1
  if (ahead && tied) for (const id of team) g.players[id].score = 2
  else if (ahead) g.players[team[0]].score = 2
  return `平均 ${ahead && tied ? 2 : ahead ? [0, 2, 1.5, 1.33, 1.25][team.length] : 1} 分`
})

check('253-open-goal', G253, (g, s, ahead) => {
  g.goals[s] = ahead ? 2 : 1
  return ahead ? "進 2 球" : "進 1 球"
})

check('261-boulder-road', G261, (g, s, ahead) => {
  g.rocks[s][0].hp -= ahead ? 2 : 1
  return ahead ? '0 段・本段敲中 2 次' : '0 段・本段敲中 1 次'
})

check('261-boulder-road', G261, (g, s, ahead) => {
  g.sections[s] = ahead ? g.segments : 4
  g.rocks[s] = g.make(g.sections[s])
  return ahead ? '完成 5 段' : '4 段・本段敲中 0 次'
}, ' 路段')

check('262-oasis-traps', G262, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].score = 1
  if (ahead && tied) for (const id of team) g.players[id].score = 2
  else if (ahead) g.players[team[0]].score = 2
  return `平均 ${ahead && tied ? 2 : ahead ? [0, 2, 1.5, 1.33, 1.25][team.length] : 1} 分`
})

check('264-duo-ice-sled', G264, (g, s, ahead) => {
  g.sleds[s].distance = ahead ? g.finishDistance : g.finishDistance - 0.001
  return ahead ? `完賽 ${g.finishDistance} 米` : `${g.finishDistance - 1}.99 米`
})

check('264-duo-ice-sled', G264, (g, s, ahead) => {
  Object.assign(g.sleds[s], { distance: ahead ? 12.5 : 21, out: !ahead })
  return ahead ? '12.5 米' : '出界淘汰'
}, ' 淘汰')

check('269-three-touch-volley', G269, (g, s, ahead) => {
  g.points[s] = ahead ? 2 : 1
  return ahead ? "2 分" : "1 分"
})

check('270-goalie-ice-hockey', G270, (g, s, ahead) => {
  g.points[s] = ahead ? 2 : 1
  return ahead ? "進 2 球" : "進 1 球"
})

check('271-volcanic-handcar', G271, (g, s, ahead) => {
  g.cars[s].distance = ahead ? g.finishDistance : g.finishDistance - 0.001
  return ahead ? `完賽 ${g.finishDistance} 米` : `${g.finishDistance - 1}.99 米`
})

check('271-volcanic-handcar', G271, (g, s, ahead) => {
  Object.assign(g.cars[s], { distance: ahead ? 12.5 : 21, out: !ahead })
  return ahead ? '12.5 米' : '脫軌淘汰'
}, ' 淘汰')

check('272-lava-team-turnstile', G272, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].out = true
  if (ahead && tied) for (const id of team) g.players[id].out = false
  else if (ahead) g.players[team[0]].out = false
  return `存活 ${ahead && tied ? team.length : ahead ? 1 : 0}/${team.length} 人`
})

check('272-lava-team-turnstile', G272, (g, s, ahead) => {
  const team = g.members[s]
  if (!ahead) for (const id of team) g.players[id].out = true
  return `存活 ${ahead ? team.length : 0}/${team.length} 人`
}, ' 全隊存活')

check('275-two-axis-portrait', G275, (g, s, ahead) => {
  g.points[s] = ahead ? 217 : 186
  return ahead ? "精度 217 分" : "精度 186 分"
})

check('278-charge-ball-teams', G278, (g, s, ahead, tied) => {
  const team = g.members[s]
  for (const id of team) g.players[id].out = true
  if (ahead && tied) for (const id of team) g.players[id].out = false
  else if (ahead) g.players[team[0]].out = false
  return `存活 ${ahead && tied ? team.length : ahead ? 1 : 0}/${team.length} 人`
})

check('278-charge-ball-teams', G278, (g, s, ahead) => {
  const team = g.members[s]
  if (!ahead) for (const id of team) g.players[id].out = true
  return `存活 ${ahead ? team.length : 0}/${team.length} 人`
}, ' 全隊存活')

check('282-shadow-union', G282, (g, s, ahead) => {
  g.points[s] = ahead ? 2 : 1
  return ahead ? "2 分" : "1 分"
})

check('290-axis-track-race', G290, (g, s, ahead) => {
  g.cars[s].next = ahead ? 7 : 6
  return ahead ? '檢查點 6/8' : '檢查點 5/8'
})

check('290-axis-track-race', G290, (g, s, ahead) => {
  Object.assign(g.cars[s], { next: ahead ? 9 : 8, finish: ahead ? 32 : 0 })
  return ahead ? '完賽 8/8' : '檢查點 7/8'
}, ' 完賽')

check('293-equal-slice', G293, (g, s, ahead) => {
  g.points[s] = ahead ? 2 : 1
  return ahead ? "2 分" : "1 分"
})

check('294-cog-secret-turn', G294, (g, s, ahead) => {
  g.points[s] = ahead ? 12 : 7
  return ahead ? "12 分" : "7 分"
})

for (const [gameId, Logic] of [
  ['240-quadrant-trap', G240],
  ['241-roller-jump', G241],
  ['272-lava-team-turnstile', G272],
  ['278-charge-ball-teams', G278],
] as const) {
  it(gameId + ' 同剩一人時，1/2 領先 1/3', async () => {
    const game = await loadGame(gameId)
    const ids = ['a', 'b', 'c', 'd', 'e']
    const logic = new Logic(ids, () => 0.42, 60)
    for (const id of ['c', 'd', 'e']) logic.players[id].out = true
    const ctx = { gameId, players: ids.map(id => ({ id })) } as GameContext
    const stage = Object.assign(game.create(ctx), { logic }) as unknown as ResultStage
    for (const { id, rank, stat } of stage.ranks()) {
      const blue = logic.teamOf[id] === 1
      expect(rank === 1).toBe(blue)
      expect(stat).toBe(blue ? '藍隊 存活 1/2 人' : '紅隊 存活 1/3 人')
    }
  })
}

for (const gameId of [
  '200-sand-vortex', '219-ice-sculpture', '231-cream-pie-duel', '236-kitchen-orders',
  '238-caboose-clash', '248-canopy-fruit', '262-oasis-traps', '295-waterway-scooters',
]) {
  it(gameId + ' 平均分相同時不受除法誤差影響，多一分仍勝出', async () => {
    const game = await loadGame(gameId)
    const solo = gameId.startsWith('200') || gameId.startsWith('295')
    const ids = solo ? ['a','b','c','d'] : ['a','b','c','d','e']
    const ctx = { gameId, players: ids.map(id => ({ id })) } as GameContext
    const { Logic } = await import(`./${gameId}/logic.ts`)
    const logic = new Logic(ids, () => 0, 60)
    const stage = Object.assign(game.create(ctx), { logic }) as unknown as ResultStage
    const trio: string[] = solo ? logic.crew : logic.members[0]
    const key = gameId.startsWith('238') ? 'hp' : 'score'
    for (const id of ids) logic.players[id][key] = 2
    trio.forEach((id, i) => { logic.players[id][key] = [1, 4, 1][i] })
    expect(stage.ranks().map(p => p.rank)).toEqual(ids.map(() => 1))
    logic.players[trio[0]][key]++
    for (const p of stage.ranks()) expect(p.rank === 1).toBe(trio.includes(p.id))
  })
}

it('264、271 的距離文字夠短，大螢幕下方名單放得下單位', () => {
  for (const make of [G264, G271]) {
    const g = new make(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], () => 0.5, 60) as any
    for (const car of g.sleds ?? g.cars) car.distance = 100.789
    for (const text of Object.values(g.details())) expect(text).toMatch(/^[紅藍]隊 100\.78 米$/)
  }
})
