import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('247-suction-darts',()=>{
 it('核心規則',()=>{const g=make();const p=g.players[g.solo],q=g.players[g.crew[0]];p.x=q.x=0;p.z=q.z=0;expect(g.press(g.crew[0],1)).toBe(true);g.step(.01,1.7);expect(p.hp).toBe(2)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it('八人同時命中只扣一命，分次再命中才會出局',()=>{
 const g=new Logic('abcdefgh'.split(''),()=>.42,30)
 const p=g.players[g.solo]
 for(const id of g.crew)expect(g.press(id,0)).toBe(true)
 g.step(.01,.61)
 expect(p.hp).toBe(2)
 expect(g.winner).toBe(null)
 expect(g.darts).toHaveLength(0)
 expect(g.stuck).toHaveLength(0)
 for(const t of [1,2]){
  expect(g.press(g.crew[0],t)).toBe(true)
  g.step(.01,t+.61)
  expect(p.hp).toBe(2-t)
 }
 expect(g.winner).toBe(1)
})
