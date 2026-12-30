import { nearest } from '@/sdk/nearest'
import { expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { Logic as Vacuum } from './191-vacuum-hoses/logic'
import { Logic as Game215 } from './215-ricochet-soccer/logic'
import { Logic as Game253 } from './253-open-goal/logic'
import { Logic as Game257 } from './257-sky-column-coins/logic'
import { Logic as Game262 } from './262-oasis-traps/logic'
import { Logic as Game270 } from './270-goalie-ice-hockey/logic'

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
