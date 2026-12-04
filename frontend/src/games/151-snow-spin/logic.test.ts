import {describe,it,expect} from 'vitest'
import {SpinLogic} from './logic'
describe('滑雪空中旋轉王',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new SpinLogic(Array.from({length:n},(_,i)=>'p'+i));expect(Object.keys(l.players)).toHaveLength(n)})
it('只在空中依序旋轉，每正確鍵90度',()=>{const l=new SpinLogic(['a','b']);expect(l.press('a','a',.5)).toBe(false);expect(l.press('a','b',1.2)).toBe(false);expect(l.press('a','a',1.3)).toBe(true);expect(l.press('a','b',1.5)).toBe(true);expect(l.players.a.angle).toBe(180);expect(l.press('a','x',1.7)).toBe(false)})
it('三跳保留最佳，不累加舊跳',()=>{const l=new SpinLogic(['a','b']);l.press('a','a',1.2);l.press('a','b',1.4);l.step(6);expect(l.players.a.angle).toBe(0);expect(l.scores().a).toBe(180);l.press('a','a',7.2);expect(l.scores().a).toBe(180)})
it('落地及逾時不接受操作',()=>{const l=new SpinLogic(['a','b']);expect(l.press('a','a',5.2)).toBe(false);expect(l.press('a','a',18)).toBe(false)})
})
