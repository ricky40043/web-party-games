import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('259-cloud-leap',()=>{
 it('核心規則',()=>{const g=make();g.players.a.x=g.platforms[0].x;g.height.a=0;g.grounded.a=true;expect(g.press('a',1)).toBe(true);g.step(.1,1);expect(g.height.a>0).toBe(true)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

describe('各種幀率都能登上第一層', () => {
  for (const power of [58, 68, 78, 88]) {
    it.each([30, 60, 120])('跳力 ' + power + '，%i Hz', hz => {
      const g = new Logic(['a'], () => .4, 30, power / 10)
      const target = g.platforms[1]
      expect(g.press('a', 0)).toBe(true)
      for (let frame = 1; frame <= 2 * hz && !g.grounded.a; frame++) {
        g.axis('a', Math.min(1, (target.x - g.players.a.x) * hz / 4.7), 0)
        g.step(1 / hz, frame / hz)
      }
      expect(g.grounded.a).toBe(true)
      expect(g.height.a).toBe(target.h)
      expect(g.scores().a).toBe(target.h)
    })
  }
  it('相同時間的跳高不因畫面更新頻率改變', () => {
    const heights = [30, 60, 120].map(hz => {
      const g = make()
      g.press('a', 0)
      for (let i = 1; i <= hz / 2; i++) g.step(1 / hz, i / hz)
      return g.height.a
    })
    for (const h of heights) expect(h).toBeCloseTo(heights[1], 8)
  })
})

it('一幀跨過最高點，仍按下降穿過平台的位置落地', () => {
  const g = new Logic(['a'], () => .4, 30, 5.8)
  g.press('a', 0)
  g.axis('a', 1, 0)
  g.step(.8, .8)
  expect(g.height.a).toBe(1.5)
  expect(g.grounded.a).toBe(true)
})
