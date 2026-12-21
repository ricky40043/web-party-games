import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('257-sky-column-coins',()=>{
 it('核心規則',()=>{const g=make();g.players.a.x=6;g.step(0,1);expect(g.players.a.out).toBe(true);expect(g.scores().a).toBe(0)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([30,60,120])('%i fps 出生半徑被槌擊仍可救回，靠近邊緣則會飛出',fps=>{
 for(const radius of [3,4]){
  const g=make(),p=g.players.a
  p.z=radius;g.next=99
  g.drops=[{x:0,z:radius,value:0,at:1}]
  for(let j=1;j<=fps*3;j++)g.step(1/fps,j/fps)
  expect(p.z).toBeGreaterThan(radius+1)
  expect(p.out).toBe(radius===4)
 }
})
