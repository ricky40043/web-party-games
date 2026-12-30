import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,30)
describe('170-wave-boat',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<30*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('再次按鍵重踏，強波大於普通波',()=>{const l=make();l.press('a',0);l.press('a',.2);l.step(.05,.4);expect(l.waves.length).toBe(1);expect(l.waves[0].force).toBeGreaterThan(2)})
it('地面被波推，跳躍可跨過',()=>{const l=make(['a','b','c']);for(const id of ['b','c']){l.players[id].x=3;l.players[id].y=0}l.players.c.jumpUntil=2;l.waves.push({r:2.8,force:2.5,hit:[]});l.step(.05,1);expect(l.players.b.x).toBeGreaterThan(3);expect(l.players.c.x).toBeCloseTo(3)})
it('重踏後連打不可延後波浪，也不可在落地待處理時覆蓋波浪',()=>{const l=make();l.press('a',0);l.press('a',.2);expect(l.press('a',.28)).toBe(false);expect(l.press('a',.37)).toBe(false);l.step(.05,.4);expect(l.waves.length).toBe(1);expect(l.waves[0].force).toBeGreaterThan(2)})
})

it.each([450, 580, 700, 850])('岸邊跳躍 %i ms，離地、最高點及落地跟判定一致', ms => {
  const g = new Logic(['a', 'b'], () => 0, 30, ms / 1000)
  expect(g.press('b', 1)).toBe(true)
  expect(g.jumpHeight('b', 1)).toBeCloseTo(0)
  expect(g.jumpHeight('b', 1.05)).toBeGreaterThan(0)
  expect(g.jumpHeight('b', 1 + ms / 2000)).toBeCloseTo(.9)
  expect(g.jumpHeight('b', 1 + ms / 1000 - .01)).toBeGreaterThan(0)
  expect(g.jumpHeight('b', 1 + ms / 1000)).toBe(0)
})
