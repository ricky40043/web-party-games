import {describe,it,expect} from 'vitest'
import {PizzaLogic} from './logic'
import type {Team} from '../../sdk/teams'
const groups=(n:number):Team[]=>[{id:'red',name:'紅隊',color:'#f00',members:Array.from({length:Math.ceil(n/2)},(_,i)=>'r'+i)},{id:'blue',name:'藍隊',color:'#00f',members:Array.from({length:Math.floor(n/2)},(_,i)=>'b'+i)}]
describe('巨型披薩吃吃樂',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new PizzaLogic(groups(n));expect(Object.keys(l.players)).toHaveLength(n)})
it('兩隊等量披薩、餅皮較耐咬',()=>{const l=new PizzaLogic(groups(3));expect(l.boards.red).toEqual(l.boards.blue);expect(l.boards.red[0]).toBe(3);expect(l.boards.red[12]).toBeGreaterThan(0)})
it('共用冷卻、吃完不可重複計分',()=>{const l=new PizzaLogic(groups(3));l.players.r0.cell=0;l.players.r1.cell=0;expect(l.bite('r0',1)).toBe(true);expect(l.bite('r1',1.01)).toBe(false);l.bite('r1',1.3);l.bite('r0',1.6);expect(l.boards.red[0]).toBe(0);expect(l.bite('r0',2)).toBe(false);expect(l.teamScore('red')).toBe(1)})
it('隊伍原始分不受隊員數影響',()=>{const l=new PizzaLogic(groups(5));l.boards.red[0]=0;l.boards.blue[0]=0;const s=l.scores();expect(groups(5)[0].members.reduce((a,id)=>a+s[id],0)).toBe(groups(5)[1].members.reduce((a,id)=>a+s[id],0))})
})
