import {describe,it,expect} from 'vitest'
import {FlagLogic} from './logic'
describe('雙旗反應',()=>{
 it.each([2,3,8])('%i 人答對存活、錯誤淘汰',n=>{const ids=Array.from({length:n},(_,i)=>'p'+i),l=new FlagLogic(ids,()=>0);l.step(1.3);expect(l.target).toBe('red');expect(l.answer('p0','red',1.4)).toBe(true);expect(l.answer('p0','white',1.5)).toBe(false);for(const id of ids.slice(1))l.answer(id,'white',1.4);l.step(4);l.step(5);expect(l.phase).toBe('over');expect(l.scores().p0).toBe(1001)})
 it('假動作及超時都淘汰',()=>{const l=new FlagLogic(['a','b','c'],()=>0);l.round=2;l.step(1.3);expect(l.phase).toBe('fake');l.answer('a','red',1.4);expect(l.alive.has('a')).toBe(false);l.step(2);l.answer('b','red',2.1);l.step(5);expect(l.alive.has('c')).toBe(false)})
})
