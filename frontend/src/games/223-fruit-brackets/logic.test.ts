import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,45)
describe('223-fruit-brackets',()=>{
 it('500個種子、2500個盤面恰有兩組答案',()=>{let seed=71;for(let i=0;i<500;i++){const g=new Logic(['a','b'],()=>((seed=seed*16807%2147483647)/2147483647),45);for(let r=0;r<5;r++)expect(g.matches(r)).toHaveLength(2)}})
 it('核心規則與計分',()=>{const g=make();const at=g.matches(0)[0];g.players.a.cursor=at;expect(g.press('a',1)).toBe(true);g.players.a.cursor=at+7;expect(g.press('a',2)).toBe(true);expect(g.points[0]).toBe(1)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),45);for(let i=0;i<=45*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('未知玩家、非法輸入及斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
