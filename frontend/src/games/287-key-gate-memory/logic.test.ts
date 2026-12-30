import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,90)
describe('287-key-gate-memory',()=>{
 it('核心規則',()=>{const g=make();const id=g.current();g.players[id].cursor=g.keys[0];expect(g.press(id,1)).toBe(true);g.players[id].cursor=0;expect(g.press(id,2)).toBe(true);expect(g.players[id].score>0).toBe(true)})
 it.each([2,3,5,8])('%i 人結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),90);for(let i=0;i<=90*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('先手由本局抽籤決定，不是永遠名單第一位',()=>{const ids=['a','b','c'],first=new Set<string>();let seed=5;for(let i=0;i<40;i++)first.add(new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),90).current());expect([...first].sort()).toEqual(ids)})
})
