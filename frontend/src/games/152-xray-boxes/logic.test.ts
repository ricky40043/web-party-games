import {describe,it,expect} from 'vitest'
import {XrayLogic} from './logic'
describe('X 光開箱淘金',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new XrayLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.42);expect(Object.keys(l.players)).toHaveLength(n)})
it('同一序列、提前三箱提示且總幣20',()=>{const l=new XrayLogic(['a','b'],()=>.42);expect(l.boxes.filter(v=>v==='coin').length+5*l.boxes.filter(v=>v==='bag').length).toBe(20);expect(l.peek(0)).toBe(l.boxes[3])})
it('普通1、錢袋5、同箱只開一次',()=>{const l=new XrayLogic(['a','b'],()=>.42);l.boxes[0]='coin';l.boxes[1]='bag';expect(l.open('a',.5)).toBe('coin');expect(l.open('a',.8)).toBeNull();expect(l.open('a',1.7)).toBe('bag');expect(l.scores().a).toBe(6)})
it('拳套跳過一箱、炸彈跳過兩箱',()=>{const l=new XrayLogic(['a','b'],()=>.42);l.boxes[0]='glove';l.boxes[2]='bomb';l.boxes[5]='coin';l.open('a',.3);expect(l.open('a',1.7)).toBeNull();l.open('a',3.3);expect(l.open('a',4.8)).toBeNull();expect(l.open('a',6.3)).toBeNull();expect(l.open('a',7.8)).toBe('coin')})
})
