import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,60)
describe('172-wing-pilots',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<60*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('正確上下交替才增加翼力',()=>{const l=make(['a','b','c','d']);l.axis('c',0,1);l.axis('c',0,-1);expect(l.planes.red.boost).toBeGreaterThan(0);const n=l.planes.red.boost;l.axis('c',0,-1);expect(l.planes.red.boost).toBe(n)})
it('撞障礙後退，通過彩圈加速',()=>{const l=make();const p=l.planes.red;p.z=9.95;p.x=0;p.y=0;l.step(.05,1);expect(p.boost).toBeGreaterThan(0);p.z=19.95;p.x=0;p.y=0;l.step(.05,2);expect(p.z).toBeLessThan(19.95)})
})
