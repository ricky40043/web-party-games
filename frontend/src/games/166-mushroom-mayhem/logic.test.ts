import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,60)
describe('166-mushroom-mayhem',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<60*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('敲錯方塊不變大，找到道具後才能拾取',()=>{const l=make();const p=l.players.a;p.x=l.blocks[1].x;p.y=l.blocks[1].y;l.press('a',0);expect(l.blocks[1].broken).toBe(true);expect(l.giant).toBe(null);p.x=l.blocks[0].x;p.y=l.blocks[0].y;l.press('a',.4);expect(l.power).not.toBe(null);l.step(.05,.45);expect(l.giant).toBe('a')})
it('巨大化碰撞淘汰、最後存活結束',()=>{const l=make();l.giant='a';l.until=6;l.players.a.x=0;l.players.a.y=0;l.players.b.x=.3;l.players.b.y=0;l.axis('a',1,0);l.step(.05,1);expect(l.players.b.out).toBe(true);expect(l.over()).toBe(true)})
})
