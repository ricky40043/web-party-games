import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,60)
describe('167-speed-hockey',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<60*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('擋板反彈並加速',()=>{const l=make();const p=l.players.a;l.puck.x=p.x+.25;l.puck.y=p.y;l.puck.vx=-5;l.puck.vy=0;l.step(.05,.1);expect(l.puck.vx).toBeGreaterThan(5)})
it('進三球即結束，重置球而非重複得分',()=>{const l=make();for(let i=0;i<3;i++){l.puck.x=8.9;l.puck.vx=10;l.step(.05,i+1)}expect(l.goals.red).toBe(3);expect(l.over()).toBe(true);l.step(.05,4);expect(l.goals.red).toBe(3)})
})
