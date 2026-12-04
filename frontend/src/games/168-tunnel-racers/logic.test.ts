import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=(ids=['a','b'])=>new Logic(ids,()=>0,60)
describe('168-tunnel-racers',()=>{
it.each([2,3,5,8])('支援 %i 人且完整模擬分數有限',n=>{const ids=Array.from({length:n},(_,i)=>String.fromCharCode(97+i)),l=make(ids);for(let i=0;i<60*20;i++){const now=i/20;for(const [j,id] of ids.entries()){if(i%8===0){l.axis(id,Math.sin(i+j),Math.cos(i+j));l.press(id,now)}}l.step(.05,now)}const s=l.scores();expect(Object.keys(s).length).toBe(n);expect(Object.values(s).every(Number.isFinite)).toBe(true)})
it('加速板正確區段提升速度',()=>{const l=make();const p=l.players.a;p.z=9.9;p.angle=0;p.speed=4;l.step(.05,1);expect(p.speed).toBeGreaterThan(6)})
it('電擊區錯誤位置減速，安全區不暈眩',()=>{const l=make();for(const id of ['a','b']){l.players[id].z=19.9;l.players[id].speed=6}l.players.a.angle=0;l.players.b.angle=Math.PI/2;l.step(.05,1);expect(l.players.a.stun).toBeGreaterThan(1);expect(l.players.b.stun).toBe(0)})
})
