import {describe,it,expect} from 'vitest'
import {BurrowLogic} from './logic'
describe('地洞反擊',()=>{
 it.each([2,3,8])('%i 人洞位不重疊',n=>{const l=new BurrowLogic(Array.from({length:n},(_,i)=>'p'+i),()=>0);expect(new Set(Object.values(l.players).map(p=>p.hole)).size).toBe(n);expect(l.holes.length).toBeGreaterThan(n)})
 it('探頭計時、縮回不計',()=>{const l=new BurrowLogic(['a','b'],()=>0);l.toggle('a',0);l.step(.1,.1);expect(l.scores().a).toBe(.1);l.toggle('a',.3);l.step(.1,.4);expect(l.scores().a).toBe(.1)})
 it('落槌暈眩且不能立即探頭',()=>{const l=new BurrowLogic(['a','b'],()=>0);l.toggle('a',0);const h=l.holes[0];Object.assign(l.hunters[0],{...h,target:0,impact:1});expect(l.step(.1,1)).toContain('a');expect(l.players.a.shown).toBe(false);expect(l.toggle('a',1.1)).toBe(false)})
 it('移動縮回、斷線縮回',()=>{const l=new BurrowLogic(['a','b'],()=>0);l.toggle('a',0);expect(l.move('a',0,-1,.3)).toBe(true);expect(l.players.a.shown).toBe(false);l.toggle('a',.4);l.hide('a');expect(l.players.a.shown).toBe(false)})
})
