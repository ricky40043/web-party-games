import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,60)
describe('232-crest-rendezvous',()=>{
 it('核心規則與計分',()=>{const g=make();const p=g.players.a;p.x=-4;p.z=-2;g.step(.01,1);expect(g.carry.a).toBe(0);p.x=0;p.z=0;g.step(.01,2);expect(g.banks[0][0][0]).toBe(1)})
 it.each([2,3,5,6,7,8])('%i 人開局不重疊，也不會一開始就碰到半片或電球',n=>{
  const ids=Array.from({length:n},(_,i)=>String(i)),g=new Logic(ids,()=>.42,60)
  for(const a of ids){
   for(const b of ids)if(a<b&&g.teamOf[a]===g.teamOf[b])expect(Math.hypot(g.players[a].x-g.players[b].x,g.players[a].z-g.players[b].z)).toBeGreaterThan(2)
  }
  g.step(.01,0)
  for(const id of ids){expect(g.carry[id]).toBe(-1);expect(g.stun[id]).toBe(0)}
 })
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),60);for(let i=0;i<=60*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('未知玩家、非法輸入及斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
