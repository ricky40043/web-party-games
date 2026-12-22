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
  Object.assign(l.boss, {phase:'warning', until:1, attack:'fire'})
  for (const [id, distance, angle] of [['a',5.49,0], ['b',5.51,0], ['c',4,.50], ['d',4,.53]] as const) {
    Object.assign(l.players[id], {x:distance*Math.cos(angle), y:distance*Math.sin(angle)})
  }
  expect(l.step(0, .9)).toEqual([])
  expect(l.step(0, 1)).toEqual(['a','c'])
})
