import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,60)
describe('243-firework-relay',()=>{
 it('核心規則',()=>{const g=make();g.progress=9.99;g.players[g.carrier()].x=g.center(10);g.axis(g.carrier(),0,-1);g.step(.1,1);expect(g.segment).toBe(1)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),60);for(let i=0;i<=60*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([2,3,4])('設定 %i 段時，八位玩家都有持棒機會且不會提早結算', legs => {
 const ids=Array.from({length:8},(_,i)=>String(i))
 const g=new Logic(ids,()=>.42,60,legs)
 const seen=new Set<string>()
 for(let i=1;i<=600&&!g.over();i++){
  const id=g.carrier()
  seen.add(id)
  g.players[id].x=g.center()
  g.axis(id,0,-1)
  g.step(.05,i*.05)
 }
 expect(g.segment).toBe(legs)
 expect(seen).toEqual(new Set(ids))
 expect(Object.values(g.scores()).reduce((a,b)=>a+b,0)).toBe(legs*10)
})
