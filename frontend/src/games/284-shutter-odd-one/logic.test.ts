import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,75)
describe('284-shutter-odd-one',()=>{
 it('核心規則',()=>{const g=make();g.players.a.cursor=g.odd[0];expect(g.press('a',2)).toBe(true);g.step(0,15);expect(g.players.a.score).toBe(5)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),75);for(let i=0;i<=75*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('同一瞬間答對的人同分，下一位從其後名次計',()=>{const g=new Logic(['a','b','c'],()=>.42,75);for(const id of g.ids)g.players[id].cursor=g.odd[0];g.press('c',2);g.press('b',2);g.press('a',3);g.step(.05,12);expect(g.scores()).toEqual({a:2,b:5,c:5})})
})
