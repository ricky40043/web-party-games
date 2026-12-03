import {describe,it,expect} from 'vitest'
import {RingLogic} from './logic'
describe('團隊炸彈攻防',()=>{
 it('八人起始六顆，持有者不同且不能傳給有炸彈者',()=>{const ids=Array.from({length:8},(_,i)=>'p'+i),l=new RingLogic(ids,Object.fromEntries(ids.map((id,i)=>[id,String(i%2)])),()=>0);l.begin(0);expect(l.bombs).toHaveLength(6);expect(new Set(l.bombs.map(b=>b.holder)).size).toBe(6);expect(l.pass('p0',1)).toBe(false);expect(l.pass('p5',1)).toBe(true);expect(l.pass('p6',1.1)).toBe(false);l.step(10);expect(l.alive.size).toBe(2)})
 it.each([2,3,5,8])('%i 人不會產生超過空位的炸彈',n=>{const ids=Array.from({length:n},(_,i)=>'p'+i),l=new RingLogic(ids,Object.fromEntries(ids.map((id,i)=>[id,String(i%2)])),()=>0);l.begin(0);expect(l.bombs.length).toBeLessThan(n);l.step(10);l.step(12);expect(l.round).toBeGreaterThanOrEqual(1);expect(Object.keys(l.scores())).toHaveLength(n)})
 it('奇數隊伍以存活比例排名',()=>{const l=new RingLogic(['a','b','c'],{a:'x',b:'y',c:'x'},()=>0);l.alive.delete('a');expect(l.teamScores()).toEqual({x:.5,y:1});expect(l.scores().a+l.scores().c).toBe(.5)})
})
