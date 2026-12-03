import {describe,it,expect} from 'vitest'
import {SleepLogic} from './logic'
describe('別吵醒睡熊',()=>{
 it.each([2,3,8])('%i 人依序輪替、不能偷分',n=>{const ids=Array.from({length:n},(_,i)=>'p'+i),l=new SleepLogic(ids,()=>0);expect(l.current).toBe('p0');expect(l.pet('p1',0)).toBe(false);expect(l.pet('p0',0)).toBe(true);expect(l.pet('p0',.1)).toBe(false);expect(l.step(5)).toBe(true);expect(l.current).toBe('p1');expect(l.points.p0).toBe(1)})
 it('門檻前警告，吵醒者歸零、他人保留得分',()=>{const l=new SleepLogic(['a','b'],()=>0);let t=0;while(!l.wokenBy){l.step(t);l.pet(l.current,t);t+=.41}expect(l.total).toBe(25);expect(l.points[l.wokenBy!]).toBe(0);expect(Object.values(l.points).some(n=>n>0)).toBe(true);expect(l.pet(l.current,t)).toBe(false)})
 it('未動作自動換人，不阻塞整局',()=>{const l=new SleepLogic(['a','b'],()=>0);expect(l.step(2.9)).toBe(false);expect(l.step(3)).toBe(true);expect(l.current).toBe('b')})
})
