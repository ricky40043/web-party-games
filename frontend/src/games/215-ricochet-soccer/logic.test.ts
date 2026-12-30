import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,60)
describe('215-ricochet-soccer',()=>{
 it('核心規則與計分',()=>{const g=make();const p=g.players.a,t=g.teamOf.a;g.owner='a';p.x=0;p.z=t===0?-3:3;p.fx=0;p.fz=t===0?-1:1;expect(g.press('a',1)).toBe(true);for(let i=1;i<=40;i++)g.step(.025,1+i*.025);expect(g.teamScore[t]).toBeGreaterThan(0)})
 it.each([2,3,5,8])('%i 人結算及有效分數',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),60);for(let i=0;i<=60*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('未知玩家、非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([3,5,7])('設定每側 %i 個球靶時，最後一靶被擊中立即結算',targetCount=>{
 const g=new Logic(['a','b'],()=>.42,60,targetCount)
 const targets=g.targets.filter(target=>target.side!==g.teamOf.a)
 expect(targets).toHaveLength(targetCount)
 for(const [index,target] of targets.entries()){
  expect(g.over()).toBe(false)
  // Isolate each shot from the next kickoff.
  g.owner='a'
  Object.assign(g.players.a,{x:target.x,z:-3,fx:0,fz:-1})
  expect(g.press('a',index+1)).toBe(true)
  for(let frame=1;frame<=30&&!target.gone;frame++){
   g.step(1/60,index+1+frame/60)
  }
  expect(target.gone).toBe(true)
 }
 expect(g.scores().a).toBe(targetCount)
 expect(g.over()).toBe(true)
})

it('同距離用本局亂數選持球者，換名單順序不影響同一抽籤結果', () => {
 for (const ids of [['a','b'],['b','a']]) {
   const winners = [0,.99].map(draw=>{
     const g = new Logic(ids,()=>draw,60)
     for (const id of ids) Object.assign(g.players[id],{x:id==='a'?.3:-.3,z:0})
     g.step(.01,1)
     return g.owner
   })
   expect(new Set(winners)).toEqual(new Set(ids))
   expect(winners).toEqual(['a','b'])
 }
})
it('最近者及限定發球隊優先，不消耗抽籤亂數', () => {
 const g = new Logic(['a','b'],()=>{ throw Error('無需抽籤') },60)
 Object.assign(g.players.a,{x:.3,z:0})
 Object.assign(g.players.b,{x:.2,z:0})
 g.step(.01,1)
 expect(g.owner).toBe('b')
 g.owner=null
 g.serve=0
 g.step(.01,2)
 expect(g.owner).toBe('a')
})
