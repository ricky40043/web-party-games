import {describe,it,expect} from 'vitest'
import {IslandLogic,TILES,tileAt,JUMP} from './logic'
describe('彩島求生賽',()=>{
 it('各島中心符合幾何，遠離場地為落水',()=>{TILES.forEach((p,i)=>expect(tileAt(p.x,p.y)).toBe(i));expect(tileAt(50,50)).toBe(-1)})
 it.each([2,3,8])('%i 人安全島與淘汰',n=>{const l=new IslandLogic(Array.from({length:n},(_,i)=>'p'+i),()=>0);const t=TILES[l.target];Object.assign(l.players.p0,t);l.step(.01,4.5);const e=l.step(.01,5);expect(e.falls).toHaveLength(n-1);expect(l.survivors).toEqual(['p0']);expect(l.scores().p0).toBe(1000)})
 it('空中二次操作可重踏暈眩，不能無限重踏',()=>{const l=new IslandLogic(['a','b'],()=>0);Object.assign(l.players.a,{x:0,y:0});Object.assign(l.players.b,{x:.8,y:0});expect(l.action('a',0)).toBe(true);expect(l.action('a',.2)).toBe(true);expect(l.action('a',.22)).toBe(false);expect(l.step(.01,.36).stuns).toContain('b');expect(l.players.b.stunUntil).toBeGreaterThan(.36);expect(l.action('b',.4)).toBe(false)})
 it('跳躍跨水域，落地才淘汰',()=>{const l=new IslandLogic(['a','b'],()=>0);l.action('a',0);l.players.a.x=40;expect(l.step(.01,.2).falls).toHaveLength(0);expect(l.step(.01,JUMP+.01).falls).toContain('a')})
 it('時間到存活者同分，斷線清除方向',()=>{const l=new IslandLogic(['a','b'],()=>0);l.setStick('a',1,0);l.clear('a');expect(l.sticks.get('a')).toEqual({x:0,y:0});expect(l.over(60)).toBe(true);expect(l.scores().a).toBe(l.scores().b)})
})
