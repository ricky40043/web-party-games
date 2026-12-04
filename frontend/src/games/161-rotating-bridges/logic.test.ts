import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,45)
describe('旋轉橋迷陣',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('旋轉出口不對齊不能前進',()=>{const l=make();expect(l.move('a',0,1,0)).toBe(false);expect(l.players.a.row).toBe(0)})
it('出口對齊才過關並完成',()=>{const l=make();expect(l.move('a',0,1,1)).toBe(true);expect(l.players.a.row).toBe(1);l.players.a.row=7;expect(l.move('a',0,1,1.2)).toBe(true);expect(l.over(1.2)).toBe(true);expect(l.scores().a).toBe(1000)})
})
