import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,45)
describe('204-orbit-five',()=>{
 it('核心規則與計分',()=>{const g=make();const b=g.boards.a;b.cells[0][0]=0;b.cells[1][0]=0;b.cells[2][0]=0;b.cells[3][0]=0;b.cursor=4;b.next=0;expect(g.press('a',1)).toBe(true);expect(g.scores().a).toBe(5);expect(b.cells.flat().every(v=>v===-1)).toBe(true)})
 it.each([2,3,5,8])('%i 人可在時限內結算，名單與分數有效',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),45);for(let i=0;i<=45*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('拒絕未知玩家，斷線歸零，異常輸入不產生 NaN',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
