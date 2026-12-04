import {describe,it,expect} from 'vitest'
import {BookLogic} from './logic'
describe('巨書躲躲樂',()=>{
 it.each([2,3,8])('%i 人洞口判定與壓扁淘汰',n=>{const l=new BookLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.5),h=l.holes[0];Object.assign(l.players.p0,{x:h.x,y:h.y});for(const id of l.ids.slice(1))Object.assign(l.players[id],{x:0,y:0});expect(l.safe(l.players.p0)).toBe(true);const falls=l.step(0,l.landAt);expect(falls).not.toContain('p0');expect(falls).toHaveLength(n-1);expect(l.players.p0.pages).toBe(1);l.step(0,l.landAt+1);expect(l.phase).toBe('over')})
 it('洞口需容納整個角色半徑，翻頁角度與落地同步',()=>{const l=new BookLogic(['a','b'],()=>.5),h=l.holes[0];Object.assign(l.players.a,{x:h.x+h.r-.1,y:h.y});expect(l.safe(l.players.a)).toBe(false);expect(l.angle(l.landAt)).toBeCloseTo(-Math.PI/2);expect(l.angle(l.landAt-1)).toBeCloseTo(0)})
 it('共享洞口與下一頁只判一次',()=>{const l=new BookLogic(['a','b'],()=>.5),h=l.holes[0];Object.assign(l.players.a,{x:h.x-.5,y:h.y});Object.assign(l.players.b,{x:h.x+.5,y:h.y});l.step(0,l.landAt);expect(l.alive).toHaveLength(2);l.step(0,l.landAt+.1);expect(l.players.a.pages).toBe(1);l.step(0,l.landAt+1);expect(l.page).toBe(2)})
})
