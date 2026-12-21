import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('198-countdown-deck',()=>{
 it('核心規則與計分',()=>{const g=make();const p=g.players.a;Object.assign(p,{x:0,z:0});g.tiles[4].count=1;g.step(.01,1);expect(p.out).toBe(true);expect(g.tiles[4].openUntil).toBeGreaterThan(1)})
 it.each([2,3,5,8])('%i 人可在時限內結算，名單與分數有效',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('拒絕未知玩家，斷線歸零，異常輸入不產生 NaN',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

describe('推力在不同畫面更新頻率下保持一致',()=>{
 function push(start:number,hz:number){
  const g=make()
  Object.assign(g.players.a,{x:0,z:start-1,fx:0,fz:1})
  Object.assign(g.players.b,{x:0,z:start})
  expect(g.press('a',0)).toBe(true)
  expect(g.press('a',.05)).toBe(false)
  for(let i=1;i<=hz&&!g.over();i++)g.step(1/hz,i/hz)
  return g.players.b
 }
 it.each([10,30,60,120])('%i Hz 單擊能逼退出生點玩家，但只有靠邊才會直接出局',hz=>{
  const q=push(3.45,hz)
  expect(q.z-3.45).toBeCloseTo(0.95*(1-Math.exp(-4)),6)
  expect(q.out).toBe(false)
  expect(push(4,hz).out).toBe(true)
 })
})
