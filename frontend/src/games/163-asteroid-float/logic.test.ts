import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,45)
describe('太空隕石漂流',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('漂浮慣性、鬆開仍移動',()=>{const l=make();l.axis('a',1,1);l.step(.1,1);const x=l.players.a.x;l.axis('a',0,0);l.step(.1,1.1);expect(l.players.a.x).toBeGreaterThan(x)})
it('碰撞石頭移除並暈眩',()=>{const l=make(),p=l.players.a,o=p.rocks[0];Object.assign(p,{x:o.x,y:o.y});l.step(0,1);expect(o.hit).toBe(true);expect(p.stunUntil).toBeGreaterThan(1)})
it('抵達終點先勝',()=>{const l=make();l.players.a.y=45;l.step(0,1);expect(l.over(1)).toBe(true);expect(l.scores().a).toBe(1000)})
})
