import {describe,it,expect} from 'vitest'
import {TrikeLogic,DISTANCE} from './logic'
describe('三輪車衝刺',()=>{
 it.each([2,3,8])('%i 人車道獨立，快速踩踏會完賽',n=>{const ids=Array.from({length:n},(_,i)=>'p'+i),l=new TrikeLogic(ids,30);for(let i=0;i<300;i++){if(i%5===0)l.pedal('p0',1,i*.05);l.step(.05,(i+1)*.05)}expect(l.riders.p0.finish).not.toBeNull();expect(l.riders.p0.x).toBe(DISTANCE);expect(l.riders.p1.x).toBe(0);expect(l.scores().p0).toBeGreaterThan(DISTANCE)})
 it('不動會減速，拒絕過密或非法輸入',()=>{const l=new TrikeLogic(['a','b'],30);expect(l.pedal('a',1,0)).toBe(true);const v=l.riders.a.v;expect(l.pedal('a',1,.05)).toBe(false);expect(l.pedal('x',1,1)).toBe(false);expect(l.pedal('a',NaN,1)).toBe(false);l.step(1,1);expect(l.riders.a.v).toBeLessThan(v)})
})
