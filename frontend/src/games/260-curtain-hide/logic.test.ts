import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,45)
describe('260-curtain-hide',()=>{
 it('未被揭開者存活且揭開道具移除',()=>{const h=new Logic(['a','b','c'],()=>.42,45);for(const id of h.crew){h.players[id].cursor=1;h.press(id,1)}h.players[h.solo].cursor=0;h.press(h.solo,6);h.step(0,13);expect(h.remaining.includes(0)).toBe(false);expect(h.crew.every(id=>!h.players[id].out)).toBe(true);expect(h.winner).toBe(null)})
 it('核心規則',()=>{const g=make();g.players[g.crew[0]].cursor=0;expect(g.press(g.crew[0],1)).toBe(true);g.players[g.solo].cursor=0;expect(g.press(g.solo,6)).toBe(true);g.step(0,13);expect(g.winner).toBe(0)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),45);for(let i=0;i<=45*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
