import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,30)
describe('暗夜火龍求生',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('落坑淘汰，存活者較高分',()=>{const l=make();l.players.a.x=20;l.step(0,1);expect(l.players.a.outAt).toBe(1);expect(l.over(1)).toBe(true);expect(l.scores().b).toBe(1000)})
it('噴火區淘汰，背後安全',()=>{const l=new Logic(['a','b','c'],()=>.4,30);Object.assign(l.boss,{x:0,y:0,angle:0,phase:'fire',until:3});Object.assign(l.players.a,{x:3,y:0});Object.assign(l.players.b,{x:-3,y:0});Object.assign(l.players.c,{x:-4,y:1});l.step(0,2);expect(l.players.a.outAt).toBe(2);expect(l.players.b.outAt).toBeNull()})
})

it('巡邏紅圈內淘汰，圈外安全', () => {
  const l = make()
  l.players.a.x = .94
  l.players.b.x = .96
  expect(l.step(0, .1)).toEqual(['a'])
})

it('預警時可逃離，噴火只命中扇形內的玩家', () => {
  const l = new Logic(['a','b','c','d'], () => .4, 30)
  Object.assign(l.boss, {phase:'warning', until:1, attack:'fire', angle:0})
  for (const [id, distance, angle] of [['a',5.49,0], ['b',5.51,0], ['c',4,.50], ['d',4,.53]] as const) {
    Object.assign(l.players[id], {x:distance*Math.cos(angle), y:distance*Math.sin(angle)})
  }
  expect(l.step(0, .9)).toEqual([])
  expect(l.step(0, 1)).toEqual(['a','c'])
})

it('起跑方向隨機落在玩家之間，第一擊多留 350 毫秒，之後使用設定值', () => {
  for (const n of [2,4,8]) {
    const ids = Array.from({length:n}, (_,i)=>String(i))
    for (const seed of [.001,.28,.52,.99]) {
      const l = new Logic(ids,()=>seed,30,.9)
      const a = l.boss.angle*n/(2*Math.PI)
      expect(a%1).toBeGreaterThan(.27)
      expect(a%1).toBeLessThan(.73)
      expect(Math.floor(a)).toBe(Math.floor(seed*n))
      l.step(0,1.5)
      expect(l.boss.until).toBeCloseTo(2.75)
      Object.assign(l.boss,{phase:'roam',until:4})
      l.step(0,4)
      expect(l.boss.until).toBeCloseTo(4.9)
    }
  }
})

it('衝撞只走預警的直線，到邊界停止，不折返撞到身後玩家', () => {
  const l = make()
  Object.assign(l.boss,{x:5,y:0,angle:0,phase:'warning',attack:'charge',until:1})
  const distance = l.chargeDistance()
  expect(distance).toBeCloseTo(1.45)
  for (let i=0;i<39;i++) {
    expect(l.step(1/60,1+i/60)).toEqual([])
    expect(l.boss.angle).toBe(0)
    expect(l.boss.x).toBeLessThanOrEqual(5+distance+.00001)
  }
  expect(l.boss.x).toBeCloseTo(5+distance)
})

it('優先瞄準射程內玩家，預警期間不追蹤橫移玩家', () => {
  const l = new Logic(['a','b'],()=>.95,30)
  l.players.b.x = -7
  l.step(0,1.5)
  expect(l.boss.angle).toBeCloseTo(0)
  l.axis('a',0,1)
  for (let i=1;i<64;i++) l.step(1/60,1.5+i/60)
  expect(l.boss.angle).toBeCloseTo(0)
  expect(l.alive()).toHaveLength(2)
})

it('時間到仍存活時並列最高分', () => {
  const l = make()
  expect(l.over(30)).toBe(true)
  expect(l.scores()).toEqual({a:1000,b:1000})
})
