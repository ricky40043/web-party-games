import {describe,it,expect} from 'vitest'
import {BuggyLogic,FRONT,REAR} from './logic'
describe('氣球碰碰車',()=>{
 it.each([2,3,8])('%i 人獨立氣球',n=>{const l=new BuggyLogic(Array.from({length:n},(_,i)=>'p'+i));expect(l.alive.length).toBe(n);expect(l.over(30)).toBe(true)})
 it('車頭接觸車尾氣球即淘汰',()=>{const l=new BuggyLogic(['a','b']);Object.assign(l.cars.a,{x:0,y:0,angle:0});Object.assign(l.cars.b,{x:0,y:FRONT+REAR,angle:0});l.set('a',0,1);expect(l.step(.01,1).popped).toEqual(['b']);expect(l.scores().a).toBe(1000)})
 it('正面碰撞不爆破氣球',()=>{const l=new BuggyLogic(['a','b']);Object.assign(l.cars.a,{x:0,y:0,angle:0});Object.assign(l.cars.b,{x:0,y:1.65,angle:Math.PI});l.set('a',0,1);l.set('b',0,1);expect(l.step(.02,1).popped).toHaveLength(0);expect(l.cars.a.stun).toBeGreaterThan(1)})
 it('撞牆、斷線清除方向',()=>{const l=new BuggyLogic(['a','b']);Object.assign(l.cars.a,{x:0,y:l.radius,angle:0});l.set('a',0,1);l.step(.02,1);expect(l.cars.a.stun).toBeGreaterThan(1);l.clear('a');expect(l.sticks.get('a')).toEqual({x:0,y:0})})
})
