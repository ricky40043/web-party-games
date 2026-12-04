import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('231-cream-pie-duel',()=>{
 it('核心規則與計分',()=>{const g=make();const p=g.players.a,q=g.players.b;p.x=-1;p.z=0;p.fx=1;p.fz=0;q.x=1;q.z=0;expect(g.press('a',1)).toBe(true);for(let i=1;i<=20;i++)g.step(.025,1+i*.025);expect(p.score).toBe(1)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('未知玩家、非法輸入及斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
