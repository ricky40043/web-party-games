import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,40)
describe('278-charge-ball-teams',()=>{
 it('核心規則',()=>{const g=make();expect(g.press('a',1)).toBe(true);expect(Math.hypot(g.players.a.vx,g.players.a.vz)>5).toBe(true)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),40);for(let i=0;i<=40*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([2,3,4,5,6,7,8])('%i 人的每個出生位都可安全點一下衝撞', n=>{
 const ids=Array.from({length:n},(_,i)=>String(i))
 for(const id of ids)for(const dir of ['neutral','outward']){
  const g=new Logic(ids,()=>.42,40)
  const p=g.players[id]
  if(dir==='outward')g.axis(id,p.x/3,p.z/3)
  expect(g.press(id,0)).toBe(true)
  expect(g.press(id,.01)).toBe(false)
  if(dir==='neutral')expect(p.x*p.vx+p.z*p.vz).toBeLessThan(0)
  g.axis(id,0,0)
  for(let j=1;j<=180;j++)g.step(1/60,j/60)
  expect(p.out).toBe(false)
 }
})
it('有意朝外持續推動仍會墜落',()=>{
 const g=make()
 g.axis('a',0,1);g.press('a',0)
 for(let j=1;j<=60;j++)g.step(1/60,j/60)
 expect(g.players.a.out).toBe(true)
})
