import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,30)
describe('169-cube-chase',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<30*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('大方塊占四格且一次移動兩格',()=>{const l=make();const p=l.players.b;p.x=4;p.y=4;l.axis('b',1,0);l.step(.05,1);expect(p.x).toBe(6)})
it('大方塊壓住小方塊即多人勝',()=>{const l=make();l.players.a.x=6;l.players.a.y=4;l.players.b.x=4;l.players.b.y=4;l.axis('b',1,0);l.step(.05,1);expect(l.caught).toBe(true);expect(l.over()).toBe(true)})
})
