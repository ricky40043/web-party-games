import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,45)
describe('186-ripple-fishing',()=>{
 it('核心規則與計分',()=>{const g=make();const q=g.fish[0];g.players.a.x=q.x;g.players.a.z=q.z;expect(g.press('a',1)).toBe(true);expect(g.scores().a).toBe(q.length);expect(g.press('a',2)).toBe(false);expect(q.caught).toBe(true)})
 it.each([2,3,5,8])('%i 人時限、有效分數與完整名單',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),45);for(let i=0;i<=45*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('拒絕未知玩家並清除斷線的連續輸入',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
