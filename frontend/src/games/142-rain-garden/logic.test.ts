import {describe,it,expect} from 'vitest'
import {GardenLogic} from './logic'
describe('追雨雲種花',()=>{
 it.each([2,3,8])('%i 人雨區尺寸',n=>{const l=new GardenLogic(Array.from({length:n},(_,i)=>'p'+i),()=>0);expect(Object.keys(l.players)).toHaveLength(n);expect(l.rainRadius).toBeGreaterThan(1.5)})
 it('雨區才累計，兩人可同時澆水',()=>{const l=new GardenLogic(['a','b'],()=>0);l.step(0,1);Object.assign(l.players.a,{x:l.cloud.x-.5,y:l.cloud.y});Object.assign(l.players.b,{x:l.cloud.x+.5,y:l.cloud.y});l.step(.1,1);expect(l.scores()).toEqual({a:1,b:1});l.players.a.x=-l.w;l.players.a.y=-l.h;l.step(.1,1);expect(l.scores().a).toBe(1)})
 it('冒出前不傷害，冒出後暈眩',()=>{const l=new GardenLogic(['a','b'],()=>0);const p=l.players.a;l.hazards=[{id:0,x:p.x,y:p.y,at:2,until:3}];expect(l.step(0,1)).toHaveLength(0);expect(l.step(0,2)).toContain('a');expect(p.stunUntil).toBeGreaterThan(2)})
 it('斷線歸零、邊界限制',()=>{const l=new GardenLogic(['a','b'],()=>0);l.set('a',1,0);l.clear('a');expect(l.sticks.get('a')).toEqual({x:0,y:0});l.players.a.x=100;l.step(.02,1);expect(l.players.a.x).toBeLessThan(l.w)})
})
