import {describe,it,expect} from 'vitest'
import {IslandLogic} from './logic'
describe('浮島求生',()=>{
 it.each([2,3,8])('%i 人公平出生',n=>{const l=new IslandLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.5);expect(l.alive).toHaveLength(n)})
 it('直接命中淘汰，遠處地面暈眩',()=>{const l=new IslandLogic(['a','b','c'],()=>.5);const p=l.players.a;l.shells=[{id:0,x:p.x,y:p.y,at:1}];const e=l.step(0,1);expect(e.hits).toContain('a');expect(e.shocks).toContain('b');expect(l.players.b.stunUntil).toBeGreaterThan(1)})
 it('跳起避震而非免疫直接命中',()=>{const l=new IslandLogic(['a','b'],()=>.5);l.jump('b',.7);l.shells=[{id:0,x:l.players.a.x,y:l.players.a.y,at:1}];expect(l.step(0,1).shocks).not.toContain('b')})
 it('落水淘汰，斷線清空方向',()=>{const l=new IslandLogic(['a','b'],()=>.5);l.players.a.x=100;l.set('a',1,0);expect(l.step(.02,1).falls).toContain('a');expect(l.sticks.get('a')).toEqual({x:0,y:0});expect(l.scores().b).toBe(1000)})
})
