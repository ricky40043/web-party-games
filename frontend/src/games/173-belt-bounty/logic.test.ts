import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,30)
describe('173-belt-bounty',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<30*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('金幣只可拾取一次，錢袋值5分',()=>{const l=make();l.items=[{x:0,y:0,level:0,kind:5}];l.players.a.x=0;l.players.a.y=0;l.step(.05,1);expect(l.players.a.score).toBe(5);l.step(.05,1.1);expect(l.players.a.score).toBe(5)})
it('障礙推到帶外暫時出場，之後回到中間',()=>{const l=make();l.players.a.y=3.9;l.axis('a',0,1);l.step(.1,1);expect(l.players.a.outUntil).toBeGreaterThan(1);l.axis('a',0,0);l.step(.05,4);expect(l.players.a.outUntil).toBe(0)})
})
