import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,45)
describe('245-crystal-cart',()=>{
 it('核心規則',()=>{const g=make();g.axis('a',0,-1);g.axis('b',0,-1);g.step(.1,1);expect(g.cart.z<5).toBe(true)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),45);for(let i=0;i<=45*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it('機械鉗伸出時能攔截走中線的礦車，縮回後可以通行',()=>{
 const g=make()
 g.claws[0].phase=0
 g.cart.z=g.claws[0].z
 g.step(.05,.2)
 expect(g.stunUntil).toBeGreaterThan(.2)
 g.axis('a',0,-1);g.axis('b',0,-1);g.step(.05,1.4)
 expect(g.cart.z).toBeLessThan(g.claws[0].z)
})
