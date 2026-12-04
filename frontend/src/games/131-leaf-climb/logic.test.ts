import {describe,it,expect} from 'vitest'
import {LeafLogic,makeLeaves,JUMP,FALL} from './logic'
describe('藤蔓登高賽',()=>{
 it.each([2,3,8])('%i 人獨立共用同一葉序',n=>{const ids=Array.from({length:n},(_,i)=>'p'+i),l=new LeafLogic(ids,[-1,1,-1,1]);expect(l.jump('p0',1,0)).toBe(true);expect(l.jump('p0',1,.1)).toBe(false);l.step(JUMP+.01);expect(l.scores().p0).toBe(2);expect(l.scores().p1).toBe(0)})
 it('跳錯掉至下方同側葉片',()=>{const l=new LeafLogic(['a','b'],[-1,1,1,-1]);l.jump('a',1,0);l.step(.4);l.jump('a',1,.5);l.step(.9);expect(l.climbers.a.level).toBe(2);l.jump('a',1,1);l.step(1+FALL+.01);expect(l.climbers.a.level).toBe(1)})
 it('同側最多三片，序列足夠',()=>{const a=makeLeaves(()=>0);expect(a).toHaveLength(100);for(let i=3;i<a.length;i++)expect(a.slice(i-3,i+1).every(v=>v===a[i])).toBe(false)})
 it('時間到尚未落地不計分',()=>{const l=new LeafLogic(['a','b'],[-1,1]);l.jump('a',1,29.9);l.step(30.5);expect(l.scores().a).toBe(0);expect(l.jump('b',1,30)).toBe(false)})
})
