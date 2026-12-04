import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,30)
describe('174-paint-robots',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<30*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('命中可重染，不累加歷史命中分',()=>{const l=make();l.targets[0].x=0;l.targets[0].y=0;l.shots=[{x:-.1,y:0,vx:6,team:'red'}];l.step(.05,1);expect(l.targets[0].team).toBe('red');l.shots=[{x:.1,y:l.targets[0].y,vx:-6,team:'blue'}];l.step(.05,1.1);expect(l.targets[0].team).toBe('blue');expect(l.count('red')).toBe(0)})
it('敵方命中暈眩，不能連射洗分',()=>{const l=make();l.press('a',1);l.press('a',1.01);expect(l.shots.length).toBe(1);l.shots=[{x:l.players.b.x-.1,y:l.players.b.y,vx:6,team:'red'}];l.step(.05,1.2);expect(l.players.b.stun).toBeGreaterThan(1.2)})
})
