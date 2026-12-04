import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,60)
describe('281-salvage-breath',()=>{
 it('斷線放下未交付寶箱',()=>{const g=make();const q=g.chests[0],p=g.players.a;p.x=q.x;p.z=q.z;g.step(0,1);expect(g.carry.a).toBe(0);g.disconnect('a');expect(g.carry.a).toBe(-1);expect(q.owner).toBe(null);expect(p.score).toBe(0)})
 it('核心規則',()=>{const g=make();const q=g.chests[0],p=g.players.a;p.x=q.x;p.z=q.z;g.step(0,1);expect(g.carry.a).toBe(0);p.z=-4.7;g.step(0,2);expect(p.score).toBe(q.value)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),60);for(let i=0;i<=60*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
