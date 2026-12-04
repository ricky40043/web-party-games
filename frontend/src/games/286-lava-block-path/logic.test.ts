import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,70)
describe('286-lava-block-path',()=>{
 it('同選同一橋塊均不前進',()=>{const g=make();g.players.a.cursor=0;g.players.b.cursor=0;g.edge.a=g.edge.b=g.options[0].from;g.press('a',1);g.press('b',1);g.step(0,10);expect(g.progress.a).toBe(0);expect(g.progress.b).toBe(0)})
 it('核心規則',()=>{const g=make();g.players.a.cursor=0;g.edge.a=g.options[0].from;expect(g.press('a',1)).toBe(true);g.step(0,10);expect(g.progress.a>0).toBe(true)})
 it.each([2,3,5,8])('%i 人結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),70);for(let i=0;i<=70*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
