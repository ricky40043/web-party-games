import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,60)
describe('271-volcanic-handcar',()=>{
 it('核心規則',()=>{const g=make();expect(g.press('a',1)).toBe(true);expect(g.cars[0].speed>0).toBe(true)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),60);for(let i=0;i<=60*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([60, 90, 120])('同幀越過 %i 公尺，先抵達者勝，不按超出距離算', distance => {
  const g = new Logic(['a','b'], () => .42, 60, distance)
  // 紅車較慢但只差 .1 m，藍車差 .4 m，整幀跑完藍車反而超出較多。
  Object.assign(g.cars[0], { distance: distance - .1, speed: 4 })
  Object.assign(g.cars[1], { distance: distance - .4, speed: 10 })
  g.step(.1, 2)
  expect(g.over()).toBe(true)
  expect(g.cars[0].distance).toBe(distance)
  expect(g.scores().a).toBeGreaterThan(g.scores().b)
})
it('同時到終點仍平手', () => {
  const g = make()
  for (const car of g.cars) Object.assign(car, {distance: 119.9, speed: 5})
  g.step(.1, 1)
  expect(g.scores()).toEqual({a:120,b:120})
})

it('藍隊先過線，紅隊也只前進到同一時刻', () => {
  const g = new Logic(['a','b','c','d'], () => .4, 60, 60)
  Object.assign(g.cars[0], {distance: 59.6, speed: 10})
  Object.assign(g.cars[1], {distance: 59.9, speed: 4})
  g.step(.1, 2)
  expect(g.cars[0].distance).toBeCloseTo(59.6 + (10 - .065) * .1 / (4 - .065))
  expect(g.cars[1].distance).toBe(60)
  expect(g.scores().b + g.scores().d).toBeGreaterThan(g.scores().a + g.scores().c)
})
