import {describe,it,expect} from 'vitest'
import {SwitchLogic,REVEAL} from './logic'
describe('爆破開關',()=>{
 it.each([2,3,8])('%i 人選開關、危險者淘汰、存活者勝',n=>{const ids=Array.from({length:n},(_,i)=>'p'+i),l=new SwitchLogic(ids,()=>0);let t=0;while(!l.over){expect(l.choose(l.current,l.bad,t)).toBe(true);l.step(t+REVEAL+.01);t+=2}expect(l.alive).toEqual([ids[n-1]]);expect(l.scores()[ids[n-1]]).toBe(n)})
 it('已選安全開關不能重選，非當前玩家無效',()=>{const l=new SwitchLogic(['a','b','c'],()=>0);expect(l.choose('b',1,0)).toBe(false);expect(l.choose('a',1,0)).toBe(true);l.step(2);expect(l.current).toBe('b');expect(l.choose('b',1,2)).toBe(false);expect(l.choose('b',2,2)).toBe(true)})
 it('超時代選，不會卡在離線玩家',()=>{const l=new SwitchLogic(['a','b'],()=>0);expect(l.step(4)).toBe(true);expect(l.victim).toBe('a');l.step(6);expect(l.over).toBe(true)})
})
