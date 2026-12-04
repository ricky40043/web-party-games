import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,30)
describe('盪繩櫻桃接力',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('抓傳接放四步才得分，非輪到者無效',()=>{const l=make();const t=l.kitchens.red;expect(l.press('a',0)).toBe(false);expect(l.press('a',.5)).toBe(true);expect(t.stage).toBe(1);expect(l.press('a',1.5)).toBe(true);expect(t.stage).toBe(2);expect(l.press('a',2.5)).toBe(true);expect(l.press('a',3.5)).toBe(true);expect(t.score).toBeGreaterThan(0)})
it('多人隊需傳給指定下一位',()=>{const l=new Logic(['a','b','c','d'],()=>.4,30);l.press('a',.5);l.press('a',1.5);expect(l.press('a',2.5)).toBe(false);expect(l.press('c',2.5)).toBe(true);expect(l.kitchens.red.stage).toBe(3)})
})
