import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,45)
describe('212-sync-dungeon',()=>{
 it('核心規則與計分',()=>{const g=make();const t=g.teamOf.a;g.axis('a',-1,0);expect(g.press('a',1)).toBe(true);expect(g.teams[t].progress).toBeGreaterThan(0);expect(g.teams[t].foot).toBe(1)})
 it.each([2,3,5,8])('%i 人結算及有效分數',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),45);for(let i=0;i<=45*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('未知玩家、非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it('最後一人超過同步時限，即使兩次渲染之間也不能補算成功', () => {
 const g=new Logic(['a','b','c','d'],()=>.42,45,.55)
 const [first,last]=g.members[0]
 g.axis(first,-1,0)
 g.axis(last,-1,0)
 expect(g.press(first,1)).toBe(true)
 g.step(.05,1.54)
 expect(g.press(last,1.56)).toBe(false)
 expect(g.teams[0].progress).toBe(0)
 expect(g.teams[0].pending).toEqual([])
})
