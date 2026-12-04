import {describe,it,expect} from 'vitest'
import {RiverLogic} from './logic'
describe('急流氣墊船競速',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new RiverLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.42);expect(Object.keys(l.players)).toHaveLength(n)})
it('加速最多六級，側移有限制',()=>{const l=new RiverLogic(['a','b'],()=>.42);for(let i=0;i<10;i++)l.boost('a',i*.25);expect(l.players.a.gear).toBe(6);l.move('a',1,3);l.move('a',1,4);expect(l.players.a.lane).toBe(2)})
it('撞擊降回一級並暈眩',()=>{const l=new RiverLogic(['a','b'],()=>.42);const p=l.players.a,o=l.obstacles[0];Object.assign(p,{distance:o.distance-.01,lane:o.lane,gear:6});expect(l.step(.1,1)).toContain('a');expect(p.gear).toBe(1);expect(l.boost('a',1.1)).toBe(false)})
it('首位完賽勝',()=>{const l=new RiverLogic(['a','b'],()=>.42);l.players.a.distance=139.99;l.step(.1,1);expect(l.over(1)).toBe(true);expect(l.scores().a).toBe(1000)})
})
