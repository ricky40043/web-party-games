import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('213-crayon-rescue',()=>{
 it('核心規則與計分',()=>{const g=make();const t=g.teamOf.a,s=g.teams[t];s.target.x=s.target.z=0;for(let i=0;i<16;i++)s.marks[i]={at:1,id:'a'};g.step(0,1.1);expect(s.score).toBe(1)})
 it.each([2,3,5,8])('%i 人結算及有效分數',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('未知玩家、非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
it('看得到的筆跡和規則一樣保留 2.8 秒', () => {
  const game = new Logic(['a','b'], () => .4, 30)
  for (let frame=1; frame<=300; frame++) {
    game.axis('a',Math.cos(frame/40),Math.sin(frame/40))
    game.step(1/60,frame/60)
  }
  expect(5-game.trail.a[0].at).toBeGreaterThan(2.6)
  expect(game.trail.a.length).toBeLessThanOrEqual(90)
})
