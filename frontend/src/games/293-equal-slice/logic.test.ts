import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('293-equal-slice',()=>{
 it('由房主設定輪數後，完成指定輪數即結算',()=>{
  const g=new Logic(['a','b'],()=>.42,30,1)
  g.step(.05,9.95)
  expect(g.over()).toBe(false)
  g.step(.05,10)
  g.step(.05,20)
  expect(g.over()).toBe(true)
  expect(g.results).toHaveLength(1)
 })
 it('核心規則',()=>{const g=make();g.ends[0]=[0,0];expect(g.error(0)<.05).toBe(true)})
 it.each([2,3,5,8])('%i 人結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
