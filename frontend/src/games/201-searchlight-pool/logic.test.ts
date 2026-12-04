import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('201-searchlight-pool',()=>{
 it('核心規則與計分',()=>{const g=make();const p=g.players[g.solo];for(const id of g.crew)Object.assign(g.players[id],{x:p.x,z:p.z});expect(g.press(g.solo,1)).toBe(true);g.step(.4,1.4);expect(g.winner).toBe(null);g.step(.4,3.5);expect(g.winner).toBe(1)})
 it.each([2,3,5,8])('%i 人可在時限內結算，名單與分數有效',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('拒絕未知玩家，斷線歸零，異常輸入不產生 NaN',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
