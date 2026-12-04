import {describe,it,expect} from 'vitest'
import {OrchardLogic,TURN,REVEAL} from './logic'
describe('果園蜂巢陷阱',()=>{
 it.each([2,3,8])('%i 人輪流，非當前玩家不得取',n=>{const ids=Array.from({length:n},(_,i)=>'p'+i),l=new OrchardLogic(ids,()=>0);expect(l.choose(ids[1],0)).toBe(false);expect(l.choose(ids[0],0)).toBe(true);expect(l.choose(ids[0],.1)).toBe(false);expect(l.pick?.items).toHaveLength(1);l.step(REVEAL+.01);expect(l.current).toBe(ids[1])})
 it('擲出2取兩個且遇蜂巢淘汰，下一個存活玩家接續',()=>{const l=new OrchardLogic(['a','b','c'],()=>0);l.queue=[0,4];expect(l.die(.6)).toBe(2);expect(l.choose('a',.6)).toBe(true);expect(l.pick?.out).toBe(true);expect(l.alive).toEqual(['b','c']);l.step(.6+REVEAL+.01);expect(l.current).toBe('b');expect(l.queue[l.queue.length-1]).toBe(4);expect(l.scores().a).toBe(.6)})
 it('無操作逾時會自動取，遊戲不會卡住',()=>{const l=new OrchardLogic(['a','b'],()=>0);expect(l.step(TURN)).toBe(true);expect(l.pick?.id).toBe('a');l.step(TURN+REVEAL+.01);expect(l.current).toBe('b')})
 it('最後一人獲勝，時間到存活者平手',()=>{const l=new OrchardLogic(['a','b'],()=>0);l.queue=[4];l.choose('a',0);l.step(REVEAL+.01);expect(l.phase).toBe('over');expect(l.scores().b).toBe(1000);const t=new OrchardLogic(['a','b','c'],()=>0);t.step(100);expect(t.phase).toBe('over');expect(t.scores().a).toBe(t.scores().c)})
})
