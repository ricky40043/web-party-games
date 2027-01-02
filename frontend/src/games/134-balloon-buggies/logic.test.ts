import {describe,it,expect} from 'vitest'
import {BuggyLogic,FRONT,REAR} from './logic'
describe('氣球碰碰車',()=>{
 it.each([2,3,8])('%i 人獨立氣球',n=>{const l=new BuggyLogic(Array.from({length:n},(_,i)=>'p'+i));expect(l.alive.length).toBe(n);expect(l.over(30)).toBe(true)})
 it('車頭接觸車尾氣球即淘汰',()=>{const l=new BuggyLogic(['a','b']);Object.assign(l.cars.a,{x:0,y:0,angle:0});Object.assign(l.cars.b,{x:0,y:FRONT+REAR,angle:0});l.set('a',0,1);expect(l.step(.01,1).popped).toEqual(['b']);expect(l.scores().a).toBe(1000)})
 it('正面碰撞不爆破氣球',()=>{const l=new BuggyLogic(['a','b']);Object.assign(l.cars.a,{x:0,y:0,angle:0});Object.assign(l.cars.b,{x:0,y:1.65,angle:Math.PI});l.set('a',0,1);l.set('b',0,1);expect(l.step(.02,1).popped).toHaveLength(0);expect(l.cars.a.stun).toBeGreaterThan(1)})
 it('撞牆、斷線清除方向',()=>{const l=new BuggyLogic(['a','b']);Object.assign(l.cars.a,{x:0,y:l.radius,angle:0});l.set('a',0,1);l.step(.02,1);expect(l.cars.a.stun).toBeGreaterThan(1);l.clear('a');expect(l.sticks.get('a')).toEqual({x:0,y:0})})
 it('右推往車子右側轉、左推往左側轉',()=>{for(const x of [1,-1]){const l=new BuggyLogic(['a','b']);Object.assign(l.cars.a,{x:0,y:0,angle:Math.PI});Object.assign(l.cars.b,{x:5,y:5});l.set('a',x,.2);for(let i=1;i<=10;i++)l.step(.05,i*.05)
  // 車頭朝螢幕上方時，車子的右側就是螢幕右側。
  expect(Math.sign(Math.sin(l.cars.a.angle))).toBe(x);expect(Math.sign(l.cars.a.x)).toBe(x)}})
})
