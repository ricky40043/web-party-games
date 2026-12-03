import {describe,it,expect} from 'vitest'
import {JarLogic,COUNT} from './logic'
describe('糖罐搖搖樂',()=>{it('第一次開蓋不算糖果，之後逐顆穿過瓶頸',()=>{const l=new JarLogic(['a','b'],()=>.5);l.shake('a',1,0);expect(l.count('a')).toBe(0);expect(l.shake('a',1,.1)).toBe(false);for(let i=1;i<=COUNT*2;i++)l.shake('a',1,i*.2);expect(l.winner).toBe('a');expect(l.count('a')).toBe(COUNT);expect(l.count('b')).toBe(0)});it.each([2,3,8])('%i 人皆有獨立罐子',n=>{const l=new JarLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.5);expect(Object.keys(l.scores())).toHaveLength(n)})})
