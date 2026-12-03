import {describe,it,expect} from 'vitest'
import {DiscLogic,trajectory,FLIGHT} from './logic'
describe('迴旋飛鏢',()=>{
 it.each([2,3,8])('%i 人有獨立飛鏢及貢獻',n=>{const l=new DiscLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.5);expect(l.targets.length).toBe(n+5);expect(l.fire('p0',0,.5)).toBe(true);expect(l.fire('p0',.2,.5)).toBe(false);expect(l.fire('x',0,.5)).toBe(false);l.step(0,FLIGHT);expect(l.flights).toHaveLength(0);expect(l.fire('p0',30,.5)).toBe(false)})
 it('依實際飛鏢位置命中頂端得三分，不能重複命中',()=>{const l=new DiscLogic(['a','b'],()=>.5);l.targets.splice(1);l.fire('a',0,.62);const f=l.flights[0],p=trajectory(f,.725);Object.assign(l.targets[0],{x:p.x,z:p.z,speed:0,parts:[false,false,true]});l.step(0,.725);expect(l.scores.a).toBe(3);l.step(0,.725);expect(l.scores.a).toBe(3)})
})
