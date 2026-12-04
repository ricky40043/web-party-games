import {describe,it,expect} from 'vitest'
import {PopcornLogic,RADIUS} from './logic'
describe('爆米花搶接',()=>{
 it.each([2,3,8])('%i 人出生獨立且受邊界限制',n=>{const l=new PopcornLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.5);expect(Object.keys(l.players)).toHaveLength(n);l.players.p0.x=20;l.step(.05,.05);expect(Math.hypot(l.players.p0.x,l.players.p0.y)).toBeLessThan(RADIUS)})
 it('一顆只由最近的人取得，落石減半及暈眩',()=>{
  const l=new PopcornLogic(['a','b'],()=>.5)
  l.schedule.splice(0);l.active=[{id:0,x:0,y:0,land:1,rock:false}]
  Object.assign(l.players.a,{x:0,y:0,score:8});Object.assign(l.players.b,{x:.95,y:0})
  l.step(0,1);expect(l.scores()).toEqual({a:9,b:0})
  l.active=[{id:1,x:l.players.a.x,y:l.players.a.y,land:2,rock:true}]
  l.step(0,2);expect(l.scores().a).toBe(4);expect(l.players.a.stunUntil).toBe(3)
  l.active=[{id:2,x:l.players.a.x,y:l.players.a.y,land:2.5,rock:false}]
  l.step(0,2.5);expect(l.scores().a).toBe(4)
 })
 it('地面預警先於落下，尚未落地不加分',()=>{const l=new PopcornLogic(['a','b'],()=>.5);l.step(0,1);expect(l.active.length).toBeGreaterThan(0);expect(l.scores().a+l.scores().b).toBe(0)})
})
