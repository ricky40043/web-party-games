import { expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { loadGame } from './registry'
import { Logic as G167 } from './167-speed-hockey/logic'
import { Logic as G169 } from './169-cube-chase/logic'
import { Logic as G170 } from './170-wave-boat/logic'
import { Logic as G171 } from './171-hill-boulders/logic'
import { Logic as G172 } from './172-wing-pilots/logic'
import { Logic as G174 } from './174-paint-robots/logic'
import { Logic as G175 } from './175-sky-catapult/logic'
import { Logic as G199 } from './199-panel-archery/logic'
import { Logic as G201 } from './201-searchlight-pool/logic'
import { Logic as G202 } from './202-goal-barrage/logic'
import { Logic as G203 } from './203-pogo-carousel/logic'
import { Logic as G206 } from './206-storm-skate/logic'
import { Logic as G207 } from './207-secret-glance/logic'
import { Logic as G208 } from './208-coconut-barrel/logic'
import { Logic as G209 } from './209-snow-tube-chase/logic'
import { Logic as G210 } from './210-touchdown-rush/logic'
import { Logic as G211 } from './211-spike-shelter/logic'
import { Logic as G218 } from './218-trap-quiz/logic'
import { Logic as G225 } from './225-fence-racket/logic'
import { Logic as G190 } from './190-crab-hammers/logic'
import { Logic as Delivery } from './192-drone-parcels/logic'
import { Logic as G193 } from './193-cannon-towers/logic'
import { Logic as G194 } from './194-glow-ring/logic'
import { Logic as Racket } from './195-bomb-racket/logic'
import { Logic as Reveal } from './196-tilt-reveal/logic'
import { Logic as Tanks } from './197-tank-crossfire/logic'
import { Logic as G221 } from './221-acorn-crates/logic'
import { Logic as G230 } from './230-clockwork-bull/logic'
import { Logic as G239 } from './239-balloon-guard/logic'
import { Logic as G247 } from './247-suction-darts/logic'
import { Logic as G254 } from './254-cliff-tug/logic'
import { Logic as G255 } from './255-towed-river/logic'
import { Logic as G260 } from './260-curtain-hide/logic'
import { Logic as G283 } from './283-three-role-cage/logic'
import { Logic as G288 } from './288-spike-drop-ship/logic'
import { Logic as G289 } from './289-carousel-claw/logic'
import { Logic as G295 } from './295-waterway-scooters/logic'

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

it('200 顯示淘金隊共同平均值而非個人分攤值', async () => {
  const { Logic } = await import('./200-sand-vortex/logic')
  const g = new Logic(['a', 'b', 'c', 'd'], () => 0, 30)
  g.players.a.score = 3
  g.players.b.score = 10
  const result = await labels('200-sand-vortex', g)
  expect(result.a).toBe('漩渦 3 幣')
  for (const id of g.crew) expect(result[id]).toBe('淘金隊平均 3.33 幣')
})

it('191 多管隊合計 38 團，與單人大吸嘴比較勝、平、負', async () => {
  const { Logic } = await import('./191-vacuum-hoses/logic')
  const g = new Logic(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], () => 0.4, 30)
  g.crew.forEach((id, i) => { g.players[id].score = [3, 4, 5, 5, 6, 7, 8][i] })
  for (const n of [32, 38, 40]) {
    g.players[g.solo].score = n
    const result = await labels('191-vacuum-hoses', g)
    expect(result[g.solo]).toBe('大吸嘴 ' + n + ' 團')
    for (const id of g.crew) expect(result[id]).toBe('多管隊 38 團')
  }
})

for (const [id, Game, single, team] of [
  ['199-panel-archery', G199, '弓手', '靶牌隊'],
  ['201-searchlight-pool', G201, '泳者', '燈手隊'],
  ['202-goal-barrage', G202, '守門員', '射手隊'],
  ['203-pogo-carousel', G203, '轉盤手', '彈跳隊'],
  ['206-storm-skate', G206, '滑板手', '雲隊'],
  ['207-secret-glance', G207, '單人', '隊伍'],
  ['208-coconut-barrel', G208, '木桶手', '攻方'],
  ['209-snow-tube-chase', G209, '刺輪', '逃生隊'],
  ['210-touchdown-rush', G210, '持球手', '防守隊'],
  ['211-spike-shelter', G211, '機關手', '逃生隊'],
  ['218-trap-quiz', G218, '出題者', '答題隊'],
  ['225-fence-racket', G225, '揮拍手', '逃生隊'],
  ['190-crab-hammers', G190, '守方', '攻方'],
  ['230-clockwork-bull', G230, '機獸手', '逃生隊'],
  ['247-suction-darts', G247, '膠囊手', '攻方'],
  ['254-cliff-tug', G254, '單人隊', '多人隊'],
  ['260-curtain-hide', G260, '找方', '藏方'],
  ['283-three-role-cage', G283, '泳者', '攻方'],
  ['288-spike-drop-ship', G288, '攻方', '逃生方'],
  ['289-carousel-claw', G289, '攻方', '逃生方'],
] as const) {
  it(id + ' 依勝方顯示全隊勝負，不把分攤值四捨五入為零', async () => {
    const g = new Game(['a', 'b', 'c', 'd'], () => 0.3, 30)
    for (const side of [1, 0]) {
      g.winner = side
      const result = await labels(id, g)
      expect(result[g.solo]).toBe(single + (side === 0 ? '勝' : '敗'))
      for (const player of g.crew) expect(result[player]).toBe(team + (side === 1 ? '勝' : '敗'))
    }
    if (g instanceof G254) {
      g.winner = null
      expect(Object.values(await labels(id, g))).toEqual(g.ids.map(() => '平手'))
    }
  })
}

for (const [id, Game, a, b] of [
  ['193-cannon-towers', G193, '巨砲 6 塊', '小砲隊 8 塊'],
  ['194-glow-ring', G194, '內圈 6 分', '外圈 8 分'],
  ['255-towed-river', G255, '領航船 6 分', '拖曳隊折算 4 分'],
  ['295-waterway-scooters', G295, '重艇 6 幣', '小艇平均 2 幣'],
  ['221-acorn-crates', G221, '紅隊 9 顆橡果', '藍隊 5 顆橡果'],
  ['239-balloon-guard', G239, '紅隊剩 2/3 球', '藍隊剩 2/2 球'],
] as const) {
  it(id + ' 顯示各隊實際比較值，含人數不均', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e']
    const g = Game === G239 ? new G239(ids, () => 0, 30, 3) : new Game(ids, () => 0, 30)
    ids.forEach((id, i) => { g.players[id].score = [6, 4, 2, 1, 1][i] })
    if (g instanceof G239) g.balloon.a = false
    const result = await labels(id, g)
    for (const player of ids) {
      const side = 'side' in g ? g.side(player) : g.teamOf[player]
      expect(result[player]).toBe(side === 0 ? a : b)
    }
  })
}

it('169 170 171 單人對多人顯示全隊勝負', async () => {
  const ids = ['a', 'b', 'c', 'd']
  const check = async (id: string, g: G169 | G170 | G171, single: string, crew: string, soloWon: boolean) => {
    const result = await labels(id, g)
    for (const player of ids) {
      expect(result[player]).toBe(player === g.solo ? single + (soloWon ? '勝' : '敗') : crew + (soloWon ? '敗' : '勝'))
    }
  }
  for (const soloWon of [true, false]) {
    const cube = new G169(ids, () => 0, 30)
    cube.caught = !soloWon
    await check('169-cube-chase', cube, '小方塊', '巨方塊隊', soloWon)
    const boat = new G170(ids, () => 0, 30)
    for (const id of ids) if (id !== boat.solo) boat.players[id].out = soloWon
    await check('170-wave-boat', boat, '船手', '岸邊隊', soloWon)
    const rocks = new G171(ids, () => 0, 30)
    rocks.reached = !soloWon
    await check('171-hill-boulders', rocks, '山頂守衛', '攀登隊', soloWon)
  }
})

it('167 172 174 175 顯示兩隊實際比較值，不顯示個人分攤值', async () => {
  const ids = ['a', 'b', 'c', 'd', 'e']
  const both = (red: string, blue: string) => Object.fromEntries(ids.map((id, i) => [id, i % 2 ? blue : red]))
  const hockey = new G167(ids, () => 0, 60)
  hockey.goals = { red: 1, blue: 2 }
  expect(await labels('167-speed-hockey', hockey)).toEqual(both('紅隊 1 球', '藍隊 2 球'))
  const planes = new G172(ids, () => 0, 60)
  planes.planes.red.z = 80.126
  planes.planes.blue.z = 80.13
  expect(await labels('172-wing-pilots', planes)).toEqual(both('紅隊 80.13 m', '藍隊 80.13 m'))
  planes.planes.blue.z = 80.14
  expect((await labels('172-wing-pilots', planes)).b).toBe('藍隊 80.14 m')
  const paint = new G174(ids, () => 0, 30)
  paint.targets.forEach((t, i) => { t.team = i < 4 ? 'red' : i < 9 ? 'blue' : null })
  expect(await labels('174-paint-robots', paint)).toEqual(both('紅隊 4 個', '藍隊 5 個'))
  const coins = new G175(ids, () => 0, 60)
  coins.teams.red.score = 7
  coins.teams.blue.score = 9
  expect(await labels('175-sky-catapult', coins)).toEqual(both('紅隊 7 幣', '藍隊 9 幣'))
})
