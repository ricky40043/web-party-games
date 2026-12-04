import {describe,it,expect} from 'vitest'
import {MechaLogic} from './logic'
describe('發條飛行競賽',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new MechaLogic(Array.from({length:n},(_,i)=>'p'+i));expect(Object.keys(l.players)).toHaveLength(n)})
it('雙鍵配對才上發條，重複單鍵無效',()=>{const l=new MechaLogic(['a','b']);l.press('a','a',0);l.press('a','a',.05);expect(l.players.a.pairs).toBe(0);l.press('a','b',.1);expect(l.players.a.pairs).toBe(1);expect(l.players.a.pairs).toBeGreaterThan(l.players.b.pairs)})
it('逾時配對及飛行階段不接受輸入',()=>{const l=new MechaLogic(['a','b']);l.press('a','a',0);l.press('a','b',.5);expect(l.players.a.pairs).toBe(0);l.press('a','a',10);expect(l.players.a.pairs).toBe(0)})
it('飛行距離上限、最高距離勝',()=>{const l=new MechaLogic(['a','b']);l.players.a.pairs=300;l.players.b.pairs=5;expect(l.scores().a).toBe(70);expect(l.scores().b).toBeLessThan(70);expect(l.travel('a',10)).toBe(0);expect(l.travel('a',22)).toBe(70)})
})
