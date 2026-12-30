import { expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { loadGame } from './registry'
import { Logic as Delivery } from './192-drone-parcels/logic'
import { Logic as Racket } from './195-bomb-racket/logic'
import { Logic as Reveal } from './196-tilt-reveal/logic'
import { Logic as Tanks } from './197-tank-crossfire/logic'

async function labels(gameId: string, logic: { ids: string[]; scores(): Record<string, number> }) {
  const game = await loadGame(gameId)
  const ctx = { gameId, players: logic.ids.map(id => ({ id })) } as GameContext
  const stage = Object.assign(game.create(ctx), { logic }) as unknown as { details(): Record<string, string> }
  const scores = logic.scores()
  const result = stage.details()
  expect(logic.scores()).toEqual(scores)
  return result
}

for (const [id, Game, solo, crew, unit] of [
  ['192-drone-parcels', Delivery, '紅隊', '藍隊', '件'],
  ['195-bomb-racket', Racket, '大拍隊', '小拍隊', '分'],
] as const) {
  it(id + ' 單人與多人對抗都列隊伍總成績，包含平手', async () => {
    const g = new Game(['a','b','c','d','e','f','g','h'], () => 0, 30)
    for (const player of g.crew) g.players[player].score = 2
    for (const n of [8, 14, 20]) {
      g.players[g.solo].score = n
      const result = await labels(id, g)
      expect(result[g.solo]).toBe(solo + ' ' + n + ' ' + unit)
      for (const player of g.crew) expect(result[player]).toBe(crew + ' 14 ' + unit)
    }
  })
}

it('196 翻完看用時，未完成看格數，不把時間加成當格數', async () => {
  const g = new Reveal(['a','b'], () => 0, 30)
  g.boards.a.finish = 12.345
  g.players.a.score = 16.5885
  g.players.b.score = 15
  expect(await labels('196-tilt-reveal', g)).toEqual({ a: '完成 12.345 秒', b: '15/16 格' })
})

it('197 存活顯示剩餘生命，出局顯示存活時間', async () => {
  const g = new Tanks(['a','b'], () => 0, 60)
  Object.assign(g.players.b, { out: true, score: 0.125, hit: 7.5 })
  expect(await labels('197-tank-crossfire', g)).toEqual({ a: '剩 2 命', b: '存活 7.500 秒' })
})
