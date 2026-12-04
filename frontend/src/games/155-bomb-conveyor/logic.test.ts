import {describe,it,expect} from 'vitest'
import {ConveyorLogic} from './logic'
import type {Team} from '../../sdk/teams'
const groups=(n:number):Team[]=>[{id:'red',name:'紅隊',color:'#f00',members:Array.from({length:Math.ceil(n/2)},(_,i)=>'r'+i)},{id:'blue',name:'藍隊',color:'#00f',members:Array.from({length:Math.floor(n/2)},(_,i)=>'b'+i)}]
describe('炸彈輸送帶攻防',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new ConveyorLogic(groups(n));expect(Object.keys(l.players)).toHaveLength(n)})
it('只能反轉本側接近的炸彈',()=>{const l=new ConveyorLogic(groups(4));const p=l.players.r0,b=l.bombs[p.lane];b.x=0;b.dir=-1;expect(l.press('r0',1)).toBe(false);b.x=-4;expect(l.press('r0',1)).toBe(true);expect(b.dir).toBe(1)})
it('爆炸記分、附近玩家暈眩並重生',()=>{const l=new ConveyorLogic(groups(4));const p=l.players.r0,b=l.bombs[p.lane];b.x=-5.99;b.dir=-1;l.step(.1,1);expect(l.hits.red).toBe(1);expect(p.stunUntil).toBeGreaterThan(1);expect(b.x).toBe(0)})
it('十次受擊提前結束，較少受擊隊勝',()=>{const l=new ConveyorLogic(groups(3));l.hits.red=10;l.hits.blue=2;expect(l.over(10)).toBe(true);const s=l.scores();expect(s.b0).toBeGreaterThan(s.r0);expect(l.over(30)).toBe(true)})
})
