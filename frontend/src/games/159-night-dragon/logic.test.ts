import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,30)
describe('暗夜火龍求生',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('落坑淘汰，存活者較高分',()=>{const l=make();l.players.a.x=20;l.step(0,1);expect(l.players.a.outAt).toBe(1);expect(l.over(1)).toBe(true);expect(l.scores().b).toBe(1000)})
it('噴火區淘汰，背後安全',()=>{const l=new Logic(['a','b','c'],()=>.4,30);Object.assign(l.boss,{x:0,y:0,angle:0,phase:'fire',until:3});Object.assign(l.players.a,{x:3,y:0});Object.assign(l.players.b,{x:-3,y:0});Object.assign(l.players.c,{x:-4,y:1});l.step(0,2);expect(l.players.a.outAt).toBe(2);expect(l.players.b.outAt).toBeNull()})
})
