import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,60)
describe('238-caboose-clash',()=>{
 it('核心規則',()=>{const g=make();const p=g.players.a,q=g.players.b;p.x=0;p.z=2;p.fx=0;p.fz=-1;q.x=0;q.z=0;q.fx=0;q.fz=-1;expect(g.press('a',1)).toBe(true);expect(q.hp).toBe(2)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),60);for(let i=0;i<=60*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([2,3,4,5,6,7,8])('%i 人開場尚未移動，任何一方直接出拳都不會命中', n => {
 const ids = Array.from({length:n}, (_,i)=>String(i))
 for (const health of [2,3,4,5]) {
   for (const id of ids) {
     const g = new Logic(ids,()=>.5,60,health)
     expect(g.press(id,.01)).toBe(true)
     for (const other of ids) {
       expect(g.players[other].hp, [health,id,other].join('/')).toBe(health)
       expect(g.stun[other]).toBe(0)
     }
   }
 }
})
