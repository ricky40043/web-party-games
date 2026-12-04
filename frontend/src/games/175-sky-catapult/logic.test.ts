import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,60)
describe('175-sky-catapult',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<60*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('只有當前飛行者能移動及取得金幣',()=>{const l=make(['a','b','c','d']);const p=l.teams.red;expect(l.active('red')).toBe('a');l.axis('c',1,0);expect(p.dx).toBe(0);l.axis('a',1,0);expect(p.dx).toBe(1);p.x=p.coins[0].x;p.y=p.coins[0].y;p.vy=0;l.axis('a',0,0);l.step(.01,1);expect(p.score).toBe(1)})
it('落地輪替，四次後停止發射',()=>{const l=make(['a','b','c','d']);const p=l.teams.red;for(let i=0;i<4;i++){p.y=.01;p.vy=-5;l.step(.05,i+1);if(i===0)expect(l.active('red')).toBe('c')}expect(p.launches).toBe(4);expect(l.active('red')).toBe(null)})
})
