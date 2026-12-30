import {describe,it,expect} from 'vitest'
import catalog from '@catalog/games.json'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,35)
describe('272-lava-team-turnstile',()=>{
 it('核心規則',()=>{const g=make();g.players.a.x=0;g.players.a.z=0;g.step(0,1);expect(g.players.a.out).toBe(true)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),35);for(let i=0;i<=35*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 // 站著不動，第一個被掃到的時間：不能一開局就淘汰，兩隊也要一樣久
 const firstHits=(n:number,percent?:number)=>{const g=new Logic(Array.from({length:n},(_,i)=>String(i)),()=>.42,35,percent),hit=[Infinity,Infinity];for(let t=0;t<12;t+=1/60){g.step(t?1/60:0,t);for(const id of g.ids)if(g.players[id].out)hit[g.teamOf[id]]=Math.min(hit[g.teamOf[id]],t);if(hit.every(Number.isFinite))break}return hit}
 const speeds=catalog.games.find(g=>g.gameId==='272-lava-team-turnstile')!.options!.find(o=>o.key==='rotationPercent')!.values
 it('選單的轉速都有測到',()=>expect(speeds).toEqual(expect.arrayContaining([75,100,120])))
 describe.each([2,3,4,5,6,7,8])('%i 人開局',n=>{
  it.each(speeds)('轉速 %i%% 每人都有足夠反應時間，兩隊差不多久',percent=>{
   const hit=firstHits(n,percent),fastest=Math.min(...hit)
   // 預設轉速至少 2.7 秒；其他轉速依比例換算
   expect(fastest).toBeGreaterThan(percent>100?2.7*100/percent:2.7)
   expect(Math.abs(hit[0]-hit[1])).toBeLessThan(n%2?.3:.02)
  })
  it('人不重疊，也站在自己的半邊',()=>{const g=new Logic(Array.from({length:n},(_,i)=>String(i)),()=>.42,35);for(const id of g.ids){const p=g.players[id];expect(Math.sign(p.z)).toBe(g.teamOf[id]===0?1:-1);for(const other of g.ids)if(other!==id)expect(Math.hypot(p.x-g.players[other].x,p.z-g.players[other].z)).toBeGreaterThan(.7)}})
 })
 it('倒數時畫的旋臂角度就是開局判定的角度',()=>{const g=make(),shown=g.angle;g.step(0,0);expect(g.angle).toBe(shown)})
})
