import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,30)
describe('雙槳木筏淘金',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('按鍵推動共同木筏且依隊員數補正',()=>{const l=new Logic(['a','b','c'],()=>.4,30);l.axis('a',1,0);l.axis('c',1,0);l.axis('b',1,0);l.press('a',1);l.press('c',1);l.press('b',1);expect(l.rafts.red.vx).toBeCloseTo(l.rafts.blue.vx)})
it('金幣袋得5，槌子暈眩不計分',()=>{const l=make(),p=l.rafts.red;l.items=[{x:p.x,y:p.y,value:5,kind:'bag',at:1},{x:p.x,y:p.y,value:0,kind:'hammer',at:1}];l.step(0,1);expect(p.score).toBe(5);expect(p.stunUntil).toBeGreaterThan(1);expect(l.press('a',1.1)).toBe(false)})
})
