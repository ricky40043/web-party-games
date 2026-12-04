import {describe,it,expect} from 'vitest'
import {MemoryLogic} from './logic'
describe('玩具歸位記憶賽',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new MemoryLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.42);expect(Object.keys(l.players)).toHaveLength(n)})
it('同題且移除五個物品，展示時不可改',()=>{const l=new MemoryLogic(['a','b'],()=>.42);expect(l.target).toHaveLength(10);expect(new Set(l.target).size).toBe(10);expect(l.players.a.board.filter(v=>v===null)).toHaveLength(5);expect(l.players.a.board).toEqual(l.players.b.board);expect(l.pick('a',1)).toBe(false)})
it('抓取掉落物再放到空格，不改他人',()=>{const l=new MemoryLogic(['a','b'],()=>.42),p=l.players.a;const i=p.board.findIndex(v=>v===null);p.cursor=10;const v=p.loose[0];expect(l.pick('a',7)).toBe(true);p.cursor=i;expect(l.pick('a',8)).toBe(true);expect(p.board[i]).toBe(v);expect(l.players.b.board[i]).toBeNull()})
it('可關簾阻止操作，再開簾；依正確格計分',()=>{const l=new MemoryLogic(['a','b'],()=>.42);l.curtain('a',7);expect(l.pick('a',8)).toBe(false);l.curtain('a',9);l.players.a.board=[...l.target];expect(l.scores().a).toBe(10);expect(l.scores().b).toBe(5)})
})
