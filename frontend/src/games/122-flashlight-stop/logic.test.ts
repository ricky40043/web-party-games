import {describe,it,expect} from 'vitest'
import {LightLogic,START,SAFE,ROUND_SEC} from './logic'
describe('極限照光',()=>{
 it.each([2,3,8])('%i 人各自計時，越近越高分',n=>{const ids=Array.from({length:n},(_,i)=>'p'+i),l=new LightLogic(ids,()=>0);expect(l.press('p0',0)).toBe(false);expect(l.press('p0',1)).toBe(true);expect(l.press('p1',4)).toBe(true);expect(l.scores().p1).toBeGreaterThan(l.scores().p0);expect(l.press('p0',5)).toBe(false)})
 it('碰撞零分，三輪保留累計分',()=>{const l=new LightLogic(['a','b'],()=>0);l.press('a',4);const score=l.scores().a;l.step(8);expect(l.states.b.hit).toBe(true);expect(l.scores().b).toBe(0);l.step(ROUND_SEC);expect(l.round).toBe(1);expect(l.scores().a).toBe(score);l.step(ROUND_SEC*2);l.step(ROUND_SEC*3);expect(l.done).toBe(true)})
 it('安全距離小於門檻不計分',()=>{const l=new LightLogic(['a','b'],()=>0),s=l.states.a;const t=s.offset+(START-SAFE/2)/s.speed;expect(l.press('a',t)).toBe(false);expect(l.states.a.hit).toBe(true)})
})
