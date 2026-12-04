import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,60)
describe('冰上五圈競速',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('向前加速且逆時針進度不倒退',()=>{const l=make();l.axis('a',0,1);l.step(.1,1);expect(l.players.a.speed).toBeGreaterThan(0);const a=l.players.a.angle;l.axis('a',0,-1);l.step(.1,2);expect(l.players.a.angle).toBeGreaterThanOrEqual(a)})
it('外壁減速，五圈完賽',()=>{const l=make(),p=l.players.a;Object.assign(p,{radius:6.2,speed:6,radial:2});l.step(.1,1);expect(p.radius).toBeLessThanOrEqual(6.2);expect(p.speed).toBeLessThan(6);Object.assign(p,{angle:Math.PI*10-.01,speed:6,radius:4.8});l.axis('a',0,1);l.step(.1,2);expect(l.over(2)).toBe(true)})
})
