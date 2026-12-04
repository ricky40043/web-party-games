import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,30)
describe('171-hill-boulders',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<30*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('滾石沿坡向下且碰撞使攀登者滑退',()=>{const l=make();const p=l.players.b;p.x=0;p.y=8;l.rocks.push({x:0,y:8.4,vx:0});l.step(.05,1);expect(p.y).toBeLessThan(8);expect(p.stun).toBeGreaterThan(1)})
it('任一人抵達山頂即團隊勝',()=>{const l=make();l.players.b.y=19.95;l.axis('b',0,1);l.step(.05,1);expect(l.reached).toBe(true);expect(l.over()).toBe(true)})
})
