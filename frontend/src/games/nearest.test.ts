import { nearest } from '@/sdk/nearest'
import { expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { Logic as Vacuum } from './191-vacuum-hoses/logic'
import { Logic as Game215 } from './215-ricochet-soccer/logic'
import { Logic as Game253 } from './253-open-goal/logic'
import { Logic as Game257 } from './257-sky-column-coins/logic'
import { Logic as Game262 } from './262-oasis-traps/logic'
import { Logic as Game270 } from './270-goalie-ice-hockey/logic'
import { Logic as Mushroom } from './166-mushroom-mayhem/logic'
import { Logic as Belt } from './173-belt-bounty/logic'
import { Logic as Paint } from './174-paint-robots/logic'
import { Logic as Magnet } from './177-magnet-haul/logic'
import { Logic as Parcels } from './192-drone-parcels/logic'
import { Logic as Tank } from './197-tank-crossfire/logic'
import { Logic as Vortex } from './200-sand-vortex/logic'
import { Logic as Pie } from './231-cream-pie-duel/logic'
import { Logic as Guard } from './239-balloon-guard/logic'
import { Logic as Boulder } from './261-boulder-road/logic'
import { Logic as Storm } from './279-spark-coin-storm/logic'

const games = [Vacuum,Game215,Game253,Game257,Game262,Game270]
function contest(Game: typeof games[number], ids:string[], seed:number) {
  const g = new Game(ids,seededRandom(seed),30)
  for (const id of ids) Object.assign(g.players[id],{x:0,z:0})
  const item = {x:0,z:0,at:.1,value:1}
  if (g instanceof Vacuum) g.dust = [{x:0,z:0,gone:false}]
  if (g instanceof Game257) g.drops = [item]
  if (g instanceof Game262) g.items = [item]
  g.step(0,.1)
  return 'owner' in g ? g.owner : ids.find(id=>g.players[id].score===1)
}

it.each(games.map((Game,i)=>({Game,n:[191,215,253,257,262,270][i]})))('$n 同距不偏袒名單首位，重播結果一致', ({Game}) => {
  const draw = (ids:string[]) => Array.from({length:256},(_,seed)=>contest(Game,ids,seed))
  const results = draw(['a','b'])
  expect(draw(['a','b'])).toEqual(results)
  expect(draw(['b','a'])).toEqual(results)
  for (const id of ['a','b']) {
    const count = results.filter(w=>w===id).length
    expect(count).toBeGreaterThan(95)
    expect(count).toBeLessThan(161)
  }
})

it('空集合、無合格者、極接近但不相同的距離都不抽籤', () => {
  const unexpected = ():number => { throw new Error('不應抽籤') }
  expect(nearest([],()=>0,unexpected)).toBeUndefined()
  expect(nearest(['a','b'],()=>undefined,unexpected)).toBeUndefined()
  expect(nearest(['a','b'],id=>id==='a'?1+Number.EPSILON:1,unexpected)).toBe('b')
})

it('八人抽籤各籤號等寬，排除較遠與無資格者，不修改原清單', () => {
  const all = 'hgfedcba'.split('').map(id=>({id}))
  for (let i=0;i<8;i++) {
    expect(nearest(all,()=>1,()=>i/8)?.id).toBe('abcdefgh'[i])
  }
  expect(nearest(all,p=>p.id==='a'?undefined:p.id==='b'?2:1,()=>0)?.id).toBe('c')
  expect(all.map(p=>p.id).join('')).toBe('hgfedcba')
})
it('262 刺球先排除跳過、暈眩和陷阱中的玩家，金幣仍能跳接', () => {
  const g = new Game262(['a','b','c','d'],seededRandom(7),30)
  for (const p of Object.values(g.players)) Object.assign(p,{x:0,z:0})
  g.players.d.x=.4
  g.jump.a=0
  g.stun.b=1
  g.returnAt.c=1
  g.items=[0,1].map(value=>({x:0,z:0,at:.3,value}))
  g.step(0,.3)
  expect(g.stun.d).toBeCloseTo(1.2)
  expect(g.players.a.score).toBe(1)
})

// 名單首位 a 刻意站得比較遠，合格者中較近的人才該拿到或被擊中。
const rng = () => .99
const contests: [string, () => string | undefined, string][] = [
  ['166 強化道具', () => {
    const g = new Mushroom(['a','b','c'],rng,60)
    Object.assign(g.players.a,{x:.6,y:0}); Object.assign(g.players.b,{x:.2,y:0})
    g.power = {x:0,y:0,dx:0,dy:0}
    g.step(0,.1)
    return g.giant ?? undefined
  }, 'b'],
  ['173 輸送帶金幣', () => {
    const g = new Belt(['a','b','c'],rng,30)
    g.next = 99
    Object.assign(g.players.b,{x:.5,y:0}); Object.assign(g.players.c,{x:.1,y:0})
    g.items = [{x:0,y:0,level:1,kind:1}]
    g.step(0,.1)
    return g.ids.find(id=>g.players[id].score===1)
  }, 'c'],
  ['177 空中磁鐵球', () => {
    const g = new Magnet(['a','b'],rng,30)
    Object.assign(g.players.a,{x:.5,z:0}); Object.assign(g.players.b,{x:.1,z:0})
    g.balls = [{x:0,z:0,y:1,value:1,owner:null,gone:false}]
    g.step(0,.1)
    return g.balls[0].owner ?? undefined
  }, 'b'],
  ['192 地面隊包裹', () => {
    const g = new Parcels(['a','b','c'],rng,30)
    Object.assign(g.players.a,{x:.5,z:0}); Object.assign(g.players.b,{x:.1,z:0})
    g.parcels = [{x:0,z:0,owner:null,gone:false}]
    g.step(0,.1)
    return g.parcels[0].owner ?? undefined
  }, 'b'],
  ['200 流沙金幣', () => {
    const g = new Vortex(['a','b','c'],rng,30)
    Object.assign(g.players.a,{x:3.5,z:0}); Object.assign(g.players.b,{x:3.1,z:0})
    g.coins = [{x:3,z:0,value:1,gone:false}]
    g.step(0,.1)
    return g.crew.find(id=>g.players[id].score===1)
  }, 'b'],
  ['279 電塔金幣', () => {
    const g = new Storm(['a','b'],rng,30)
    Object.assign(g.players.a,{x:.5,z:0}); Object.assign(g.players.b,{x:.1,z:0})
    g.coins = [{x:0,z:0}]
    g.step(0,.1)
    return g.ids.find(id=>g.players[id].score===1)
  }, 'b'],
  ['174 漆彈命中', () => {
    const g = new Paint(['a','b','c'],rng,30)
    g.players.a.y = .45; g.players.c.y = .05; g.players.a.x = g.players.c.x = -6.4
    g.targets = []
    g.shots = [{x:-6.2,y:0,vx:-12,team:'blue'}]
    g.step(.05,1)
    return g.ids.find(id=>g.players[id].stun>1)
  }, 'c'],
  ['197 砲彈命中', () => {
    const g = new Tank(['a','b','c'],rng,30)
    Object.assign(g.players.a,{x:.55,z:3}); Object.assign(g.players.b,{x:-.1,z:3}); Object.assign(g.players.c,{x:0,z:-4})
    g.shots = [{x:0,z:3,vx:0,vz:0,owner:'c',lob:false,age:0,gone:false}]
    g.step(0,.1)
    return g.ids.find(id=>g.players[id].hp<g.startingHealth)
  }, 'b'],
  ['231 奶油派命中', () => {
    const g = new Pie(['a','b','c'],rng,30)
    Object.assign(g.players.a,{x:-2,z:.5}); Object.assign(g.players.c,{x:-2,z:.1})
    g.shots = [{x:-2,z:0,vx:0,vz:0,owner:'b',age:0}]
    g.step(0,1)
    return g.ids.find(id=>g.players[id].hit===1)
  }, 'c'],
  ['239 木槌命中', () => {
    const g = new Guard(['a','b','c'],rng,30)
    Object.assign(g.players.a,{x:.8,z:.6}); Object.assign(g.players.c,{x:.8,z:.1})
    Object.assign(g.players.b,{x:0,z:0,fx:1,fz:0})
    g.press('b',1)
    return ['a','c'].find(id=>!g.balloon[id])
  }, 'c'],
  ['261 誤擊隊友', () => {
    const g = new Boulder(['a','b','c','d','e'],rng,30)
    g.rocks[0] = []
    Object.assign(g.players.a,{x:.75,z:.6}); Object.assign(g.players.c,{x:.75,z:.1})
    Object.assign(g.players.e,{x:0,z:0,fx:1,fz:0})
    g.press('e',1)
    return ['a','c'].find(id=>g.stun[id]>1)
  }, 'c'],
]
it.each(contests)('%s 以距離決定，不依名單順序', (_name, run, winner) => {
  expect(run()).toBe(winner)
})

it('279 同一步每人最多撿一枚，被火花擊中者不能撿', () => {
  const g = new Storm(['a','b','c'],rng,30)
  Object.assign(g.players.a,{x:0,z:0}); Object.assign(g.players.b,{x:.3,z:0}); Object.assign(g.players.c,{x:-4,z:-4})
  g.coins = [{x:.05,z:0},{x:.05,z:0}]
  g.step(0,.1)
  expect([g.players.a.score,g.players.b.score]).toEqual([1,1])
  g.coins = [{x:0,z:0}]
  g.sparks = [{x:0,z:-.4,vx:0,vz:0}]
  g.step(0,.2)
  expect(g.players.a.hit).toBe(.2)
  expect(g.players.a.score).toBe(0)
})
