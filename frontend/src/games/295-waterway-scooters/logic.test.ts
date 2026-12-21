import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,45)
describe('295-waterway-scooters',()=>{
 it('核心規則',()=>{const g=make();const p=g.players[g.solo];p.x=4.8;g.step(0,1);expect(g.returnAt[g.solo]>1).toBe(true)})
 it.each([2,3,5,8])('%i 人結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),45);for(let i=0;i<=45*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([2,3,4,5,6,7,8])('%i 人開局各艇分開，不動不會直接互撞或落水',n=>{
 const ids=Array.from({length:n},(_,i)=>String(i))
 for(let i=0;i<n;i++){
  const g=new Logic(ids,()=>i/n,45)
  for(let j=1;j<=180;j++)g.step(1/60,j/60)
  for(const id of ids){
   expect(g.returnAt[id]).toBe(0)
   expect(g.players[id].hit).toBeLessThan(0)
  }
 }
})
