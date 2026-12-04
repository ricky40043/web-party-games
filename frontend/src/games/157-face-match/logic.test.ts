import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,30)
describe('搞怪表情複製賽',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('目標共用且玩家部位獨立',()=>{const l=make();expect(l.target).toHaveLength(5);l.players.a.parts[0].x=1;expect(l.players.b.parts[0].x).toBe(0)})
it('選定部位移動、有界且完全匹配100分',()=>{const l=make();l.press('a',0);expect(l.players.a.selected).toBe(1);l.axis('a',1,1);l.step(.1,1);expect(l.players.a.parts[1].x).toBeGreaterThan(0);expect(l.players.a.parts[0].x).toBe(0);l.players.a.parts=l.target.map(v=>({...v}));expect(l.scores().a).toBe(100);expect(l.scores().b).toBeLessThan(100)})
})
