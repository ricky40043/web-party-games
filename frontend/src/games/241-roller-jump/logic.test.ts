import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,35)
describe('241-roller-jump',()=>{
 it('核心規則',()=>{const g=make();const p=g.players.a,q=g.rollers[0];p.x=q.from;g.step(.01,q.at);expect(p.out).toBe(true)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),35);for(let i=0;i<=35*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([6, 8, 10, 12])('第 %i 個滾輪離開所有玩家才結算', count => {
  const g = new Logic(['a', 'b'], () => 0, 35, count)
  const wheel = g.rollers[count - 1]
  const clear = wheel.at + (7 + .65 + .48) / wheel.speed
  g.step(.01, wheel.at - .1)
  expect(g.over()).toBe(false)
  g.step(.01, clear - .01)
  expect(g.players.b.out).toBe(true)
  // 另一局讓兩位都跳過最後一輪，保留平手。
  const both = new Logic(['a', 'b'], () => 0, 35, count)
  for (const id of both.ids) both.press(id, clear - .35)
  both.step(.01, clear - .01)
  expect(both.over()).toBe(false)
  both.step(.02, clear + .01)
  expect(both.over()).toBe(true)
  expect(both.scores()).toEqual({a:1,b:1})
})
