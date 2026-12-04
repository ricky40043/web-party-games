import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,75)
describe('263-pair-block-crush',()=>{
 it('消除相鄰兩同色時破裂鄰磚',()=>{const h=make();h.boards.a[0][9]=1;h.boards.a[1][9]=1;h.boards.a[2][9]=5;h.clear('a');expect(h.boards.a[2][9]).toBe(0);expect(h.players.a.score).toBe(2)})
 it('核心規則',()=>{const g=make();g.boards.a[0][9]=1;g.boards.a[1][9]=1;g.clear('a');expect(g.players.a.score).toBe(2)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),75);for(let i=0;i<=75*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
