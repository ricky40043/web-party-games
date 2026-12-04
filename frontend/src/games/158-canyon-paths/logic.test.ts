import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,60)
describe('峽谷窄橋競走',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('橋外跌落回到檢查點',()=>{const l=make(),p=l.players.a;p.x=8;p.y=0;l.step(0,1);expect(p.falls).toBe(1);expect(p.x).toBe(0);expect(p.stunUntil).toBeGreaterThan(1)})
it('終點先到勝，時間到無人抵達平手',()=>{const l=make();expect(l.scores()).toEqual({a:0,b:0});Object.assign(l.players.a,{x:0,y:24});l.step(0,2);expect(l.over(2)).toBe(true);expect(l.scores().a).toBe(1000)})
})
