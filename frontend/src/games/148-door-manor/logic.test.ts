import {describe,it,expect} from 'vitest'
import {ManorLogic} from './logic'
describe('鬼屋迷門逃生',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new ManorLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.42);expect(Object.keys(l.players)).toHaveLength(n)})
it('每樓唯一正確門、錯門傳送但不下降',()=>{const l=new ManorLogic(['a','b'],()=>.42);expect(l.correct).toHaveLength(4);const p=l.players.a;p.door=(l.correct[0]+1)%6;const prev=p.door;expect(l.enter('a',1)).toBe('wrong');expect(p.floor).toBe(0);expect(p.door).not.toBe(prev)})
it('四次正確門才能逃出，首位結束',()=>{const l=new ManorLogic(['a','b'],()=>.42);for(let i=0;i<4;i++){l.players.a.door=l.correct[i];expect(l.enter('a',i*2+1)).toBe('down')}expect(l.over(8)).toBe(true);expect(l.scores().a).toBe(1000)})
it('冷卻、逾時及無人逃出平手',()=>{const l=new ManorLogic(['a','b'],()=>.42);l.enter('a',1);expect(l.enter('a',1.1)).toBe(null);expect(l.over(45)).toBe(true);expect(l.scores()).toEqual({a:0,b:0})})
})
