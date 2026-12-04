import {describe,it,expect} from 'vitest'
import {TrapLogic,CAGE} from './logic'
describe('一鍵落籠',()=>{
 it.each([2,3,8])('%i 人各一個籠',n=>{const l=new TrapLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.5);expect(Object.keys(l.traps)).toHaveLength(n)})
 it('普通及金色加權，不能再次落籠',()=>{const l=new TrapLogic(['a','b'],()=>.5),p=l.traps.a;l.critters=[{id:0,x:p.x,y:p.y,dx:1,dy:0,value:3,captured:null},{id:1,x:p.x+CAGE-.1,y:p.y,dx:0,dy:1,value:1,captured:null}];expect(l.drop('a',1)).toBe(true);expect(l.scores().a).toBe(4);expect(l.drop('a',2)).toBe(false)})
 it('被捕獲不重複計分且停止移動',()=>{const l=new TrapLogic(['a','b'],()=>.5),p=l.traps.a;Object.assign(l.traps.b,{x:p.x,y:p.y});l.critters=[{id:0,x:p.x,y:p.y,dx:2,dy:1,value:3,captured:null}];l.drop('a',1);l.drop('b',1);l.step(.1,2);expect(l.scores()).toEqual({a:3,b:0});expect(l.critters[0].x).toBe(p.x)})
 it('逾時自動落籠，三輪累加',()=>{const l=new TrapLogic(['a','b'],()=>.5);l.traps.a.score=4;expect(l.step(0,8)).toEqual(['a','b']);l.step(0,10);expect(l.traps.a.droppedAt).toBeNull();expect(l.scores().a).toBeGreaterThanOrEqual(4);l.step(0,20);l.step(0,30);expect(l.over).toBe(true)})
})
