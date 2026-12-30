import { expect, it } from 'vitest'
import type { GameContext } from '@/sdk'
import { loadGame } from './registry'
import { Logic as G166 } from './166-mushroom-mayhem/logic'
import { Logic as G167 } from './167-speed-hockey/logic'
import { Logic as G168 } from './168-tunnel-racers/logic'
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

// 個人賽：分數不同，結算文字就必須看得出差別；同分者文字相同。
const logics = import.meta.glob<Record<string, new (ids: string[], random: () => number, duration: number) => SoloLogic>>('./*/logic.ts')
async function logicOf(id: string) {
  const module = await logics[`./${id}/logic.ts`]()
  return module[Object.keys(module).find(name => name.endsWith('Logic'))!]
}
interface SoloLogic {
  ids: string[]
  duration: number
  now: number
  players: Record<string, Record<string, number | boolean | null>>
  scores(): Record<string, number>
}
async function solo(id: string, states: Record<string, number | boolean | null>[], extra: Record<string, unknown> = {}) {
  const Logic = await logicOf(id)
  const g = new Logic(states.map((_, i) => 'p' + i), () => 0.3, 30)
  states.forEach((state, i) => Object.assign(g.players['p' + i], state))
  Object.assign(g, extra)
  const scores = g.scores()
  const result = await labels(id, g)
  for (const a of g.ids) for (const b of g.ids) {
    expect(result[a] === result[b], id + ' ' + result[a] + ' / ' + result[b]).toBe(scores[a] === scores[b])
  }
  return g.ids.map(player => result[player])
}

const SURVIVAL = ['存活 2.60 秒', '存活 2.90 秒', '存活到最後', '存活到最後']
for (const id of ['140-tilting-island', '159-night-dragon']) {
  it(id + ' 存活時間不四捨五入成同一個整數', async () => {
    expect(await solo(id, [{ outAt: 2.6 }, { outAt: 2.9 }, { outAt: null }, { outAt: null }])).toEqual(SURVIVAL)
  })
}
for (const [id, alive] of [
  ['180-grid-charge', 30], ['181-fountain-duel', 30], ['198-countdown-deck', 30], ['228-tunnel-gliders', 31],
  ['246-forked-corridor', 31], ['266-ice-spike-dodge', 31], ['267-bounce-spin-isles', 31],
  ['280-clock-hand-hop', 31], ['291-fireball-rows', 31],
] as const) {
  it(id + ' 存活時間不四捨五入成同一個整數', async () => {
    const out = (t: number) => ({ out: true, score: t, hit: t })
    const live = { out: false, score: alive }
    expect(await solo(id, [out(2.6), out(2.9), live, live])).toEqual(SURVIVAL)
  })
}
it('285 出局看存活時間，存活看剩餘生命', async () => {
  const out = (t: number) => ({ out: true, hp: 0, hit: t, score: t / 30 })
  expect(await solo('285-pulse-ring-duel', [out(2.6), out(2.9), { hp: 2, score: 3 }, { hp: 1, score: 2 }]))
    .toEqual(['存活 2.60 秒', '存活 2.90 秒', '剩 2 命', '剩 1 命'])
})

for (const [id, field, values, text] of [
  ['158-canyon-paths', 'checkpoint', [12, 0], ['通過中繼點', '未過中繼點']],
  ['148-door-manor', 'floor', [3, 2], ['通過 3/4 層', '通過 2/4 層']],
  ['160-vine-swing', 'index', [7, 6], ['第 7/10 段', '第 6/10 段']],
  ['161-rotating-bridges', 'row', [5, 4], ['通過 5/8 關', '通過 4/8 關']],
  ['162-ice-laps', 'angle', [12.6, 12.5], ['2.01/5 圈', '1.99/5 圈']],
  ['163-asteroid-float', 'y', [18.1, 18.2], ['前進 18.1 m', '前進 18.2 m']],
] as const) {
  it(id + ' 完成者顯示時間、其他人顯示進度，無人完成則平手', async () => {
    const states = [{ finishAt: 21.34 }, ...values.map(v => ({ finishAt: null, [field]: v }))]
    expect(await solo(id, states)).toEqual(['完成 21.34 秒', ...text])
    expect(await solo(id, states.slice(1))).toEqual(['無人完成，平手', '無人完成，平手'])
  })
}

it('176 179 229 259 小數差距看得見', async () => {
  expect(await solo('176-barrel-rally', [{ finish: 20.5, score: 81.5 }, { z: 51.75, score: 51.75 }, { z: 51.51, score: 51.51 }]))
    .toEqual(['完成 20.50 秒', '前進 51.75 m', '前進 51.51 m'])
  expect(await solo('179-nesting-shuffle', [{ answered: 1, score: 109.4 }, { answered: 1, score: 109.2 }]))
    .toEqual(['答對・剩 9.40 秒', '答對・剩 9.20 秒'])
  expect(await labels('179-nesting-shuffle', Object.assign(Object.create({ scores: () => ({}) }), {
    ids: ['a', 'b'], players: { a: { answered: 2, score: 0 }, b: { answered: -1, score: 0 } },
  }))).toEqual({ a: '答錯', b: '沒有作答' })
  expect(await solo('229-slippery-crossing', [{ finish: 12, score: 118 }, { score: 5.76 }, { score: 5.53 }]))
    .toEqual(['完成 12.00 秒', '離終點 4.24 m', '離終點 4.47 m'])
  expect(await solo('259-cloud-leap', [{ score: 0.725 }, { score: 1.26 }])).toEqual(['高度 0.72 m', '高度 1.26 m'])
})

it('233 234 242～245 合作遊戲顯示全隊成果，不顯示平均後的 0 分', async () => {
  for (const [id, extra, text] of [
    ['233-river-net-sync', { total: 7 }, '全隊 7 分'],
    ['234-shuffle-suits', { good: 2 }, /^全隊成功 2\/\d+$/],
    ['242-penguin-herd', {}, '全隊歸巢 0/12 隻'],
    ['243-firework-relay', { segment: 2 }, /^全隊完成 2\/\d+ 段$/],
    ['244-fan-balloon-route', { total: 6 }, '全隊 6 分'],
    ['245-crystal-cart', { cart: { x: 0, z: 5 } }, '全隊運送 0%'],
  ] as const) {
    for (const line of await solo(id, [{}, {}, {}], extra)) {
      if (typeof text === 'string') expect(line).toBe(text)
      else expect(line).toMatch(text)
    }
  }
})

it('115 133 134 137 出局或未完成時寫出決勝的時間與熟度', async () => {
  const run = async (id: string, field: string, states: unknown[]) => {
    const ids = states.map((_, i) => 'p' + i)
    const Logic = await logicOf(id) as unknown as new (ids: string[]) => SoloLogic
    const g = new Logic(ids)
    const target = (g as unknown as Record<string, Record<string, object>>)[field]
    states.forEach((state, i) => Object.assign(target['p' + i], state))
    return Object.values(await labels(id, Object.assign(g, { ids })))
  }
  const heat = (n: number) => ({ heat: [n, 0, 0, 0, 0, 0] })
  const grill = await run('115-six-face-grill', 'cooks', [heat(0.2), heat(0.6)])
  expect(grill[0]).toMatch(/^0\/6 面熟・總熟度 [\d.]+%$/)
  expect(grill[0]).not.toBe(grill[1])
  const { OrchardLogic: Hive } = await import('./133-orchard-hive/logic')
  const hive = Object.assign(new Hive(['a', 'b', 'c'], () => 0.3, 30), { alive: ['c'], eliminated: { a: 25.2, b: 20.6 } })
  expect(await labels('133-orchard-hive', hive)).toEqual({ a: '存活 25.2 秒', b: '存活 20.6 秒', c: '存活到最後' })
  expect(await run('134-balloon-buggies', 'cars', [{ outAt: 16.9 }, { outAt: 26.6 }, {}]))
    .toEqual(['存活 16.90 秒', '存活 26.60 秒', '存活到最後'])
  expect(await run('137-spinner-blasters', 'turrets', [{ hp: 0, outAt: 24.1 }, { hp: 0, outAt: 26.6 }, { hp: 2 }]))
    .toEqual(['存活 24.10 秒', '存活 26.60 秒', '存活（2 / 3 生命）'])
})

it('130 時間到兩隊壓力不同仍是平手，文字要寫明', async () => {
  const { BalloonTeamLogic } = await import('./130-balloon-team-burst/logic')
  const groups = [{ id: 'red', name: '紅隊', members: ['a'] }, { id: 'blue', name: '藍隊', members: ['b'] }]
  const g = Object.assign(new BalloonTeamLogic(groups as ConstructorParameters<typeof BalloonTeamLogic>[0]), { ids: ['a', 'b'] })
  g.press('b', 0)
  g.release('b', 1)
  g.step(30)
  const result = await labels('130-balloon-team-burst', g)
  expect(result.a).toContain('紅隊平手')
  expect(result.b).toContain('藍隊平手')
})

it('119 132 139 144 149 150 名次用到百分位，文字也要看得到', async () => {
  for (const [id, field, states, text] of [
    ['119-trike-dash', 'riders', [{ x: 5.21 }, { x: 5.68 }, {}], ['5.21 m', '5.68 m']],
    ['132-pattern-islands', 'players', [{ outAt: 6.01 }, { outAt: 6.04 }, {}], ['6.01 秒', '6.04 秒']],
    ['139-fish-escape', 'players', [{ pos: 6.01 }, { pos: 6.04 }, { finishAt: 9 }], ['6.01 m', '6.04 m']],
    ['144-slot-speedway', 'players', [{ distance: 85.1 }, { distance: 85.4 }, { finishAt: 9 }], ['1.00 圈（85.10 m）', '1.00 圈（85.40 m）']],
    ['149-rapid-hovercraft', 'players', [{ distance: 6.01 }, { distance: 6.04 }, { finishAt: 9 }], ['6.01 m', '6.04 m']],
    ['150-rocking-race', 'players', [{ distance: 6.01 }, { distance: 6.04 }, { finishAt: 9 }], ['6.01 m', '6.04 m']],
  ] as const) {
    const ids = ['p0', 'p1', 'p2']
    const Logic = await logicOf(id) as unknown as new (ids: string[], random: () => number) => SoloLogic
    const g = new Logic(ids, () => 0.3)
    const target = (g as unknown as Record<string, Record<string, object>>)[field]
    states.forEach((state, i) => Object.assign(target['p' + i], state))
    const result = await labels(id, Object.assign(g, { ids }))
    expect([result.p0, result.p1], id).toEqual(text)
  }
})

it('296 297 潔淨度或準度相同時，結算仍寫出分數', () => {
  const sources = import.meta.glob<string>('./29[67]-*/index.ts', { query: '?raw', import: 'default', eager: true })
  expect(Object.keys(sources)).toHaveLength(2)
  for (const source of Object.values(sources)) expect(source).toMatch(/details\[id\] ?= ?'.*s\.score ?\+ ?' 分'/)
})

it('166 168 結算寫出存活／完賽，不只顯示 1 分或 0 分', async () => {
  const ids = ['a', 'b', 'c']
  const mush = new G166(ids, () => 0.3, 60)
  mush.players.b.out = true
  expect(await labels('166-mushroom-mayhem', mush)).toEqual({ a: '存活到最後', b: '已淘汰', c: '存活到最後' })

  const tunnel = new G168(ids, () => 0.3, 60)
  expect(await labels('168-tunnel-racers', tunnel)).toEqual({ a: '無人完成，平手', b: '無人完成，平手', c: '無人完成，平手' })
  tunnel.players.a.finishAt = 15.53
  expect(await labels('168-tunnel-racers', tunnel)).toEqual({ a: '完成 15.53 秒', b: '未完賽', c: '未完賽' })
})
