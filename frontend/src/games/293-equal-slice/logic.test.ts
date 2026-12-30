import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
import {seededRandom} from '@/sdk/random'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('293-equal-slice',()=>{
 it('由房主設定輪數後，完成指定輪數即結算',()=>{
  const g=new Logic(['a','b'],()=>.42,30,1)
  g.step(.05,9.95)
  expect(g.over()).toBe(false)
  g.step(.05,10)
  g.step(.05,20)
  expect(g.over()).toBe(true)
  expect(g.results).toHaveLength(1)
 })
 it('核心規則',()=>{const g=make();g.ends[0]=[0,0];expect(g.error(0)).toBeGreaterThan(.1)})
 it.each([2,3,5,8])('%i 人結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('每一輪都不對稱：不動刀誤差超過 10%，大的一側左右都會出現',()=>{
  const sides=new Set<number>()
  for(let seed=1;seed<=20;seed++){
   const g=new Logic(['a','b'],seededRandom('slice'+seed),30)
   for(g.round=0;g.round<3;g.round++){expect(g.error(0),`第 ${g.round+1} 輪`).toBeGreaterThan(.1);sides.add(Math.sign(g.shapes[g.round].reduce((n,q)=>n+q.x,0)))}
  }
  expect(sides.size).toBe(2)
 })
 it.each([2,3,4,5,6,7,8])('%i 人都能在 10 秒內切到誤差 1% 以內',n=>{
  const ids=Array.from({length:n},(_,i)=>'p'+i)
  for(let seed=1;seed<=6;seed++){
   const g=new Logic(ids,seededRandom('cut'+seed),30)
   let now=0
   for(let k=0;k<3;k++){
    // 先找出一組解，再只用搖桿把兩端推過去；單人隊用左右與上下各控一端
    let goal=[0,0],best=1
    for(let a=-1.5;a<=1.5;a+=.1)for(let b=-1.5;b<=1.5;b+=.1){g.ends[0]=[a,b];const e=g.error(0);if(e<best){best=e;goal=[a,b]}}
    g.ends[0]=[0,0]
    while(g.round===k){
     now+=.05
     for(const id of ids){
      const [x,z]=goal.map((v,e)=>Math.max(-1,Math.min(1,(v-g.ends[g.teamOf[id]][e])*4)))
      g.axis(id,g.role(id)===1?z:x,z)
     }
     g.step(.05,now)
    }
    expect(Math.max(...g.results[k]),`seed ${seed} 第 ${k+1} 輪`).toBeLessThanOrEqual(.01)
   }
  }
 })
})
