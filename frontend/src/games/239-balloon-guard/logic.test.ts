import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('239-balloon-guard',()=>{
 it('核心規則',()=>{const g=make();const p=g.players.a,q=g.players.b;p.x=0;p.z=0;p.fx=1;p.fz=0;q.x=1;q.z=0;expect(g.press('a',1)).toBe(true);expect(g.balloon.b).toBe(false);expect(g.over()).toBe(true)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([2,3,4,5,6,7,8])('%i 人未掉球時各隊都保有全部氣球，逾時並列', n => {
 const ids = Array.from({length:n}, (_,i)=>String(i))
 for (const capacity of [1,2,3]) {
   const g = new Logic(ids,()=>.5,30,capacity)
   g.step(.05,30)
   expect(g.over()).toBe(true)
   for (const side of [0,1]) {
     const team = g.members[side]
     const total = () => team.reduce((sum,id)=>sum+g.scores()[id],0)
     const count = Math.min(capacity,team.length)
     expect(total()).toBeCloseTo(1)
     g.balloon[team[0]] = false
     expect(total()).toBeCloseTo((count-1)/count)
   }
 }
})
