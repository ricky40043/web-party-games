import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,45)
describe('叢林藤蔓飛躍',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('錯誤時機回原藤蔓且暈眩',()=>{const l=make();expect(l.press('a',0)).toBe(false);expect(l.players.a.index).toBe(0);expect(l.players.a.stunUntil).toBeGreaterThan(0)})
it('正確時機前進，完賽最高分',()=>{const l=make();expect(l.press('a',.5)).toBe(true);expect(l.players.a.index).toBeGreaterThan(0);l.players.a.index=9;expect(l.press('a',4.5)).toBe(true);expect(l.over(4.5)).toBe(true);expect(l.scores().a).toBe(1000)})
})
