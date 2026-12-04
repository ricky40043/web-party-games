import {describe,it,expect} from 'vitest'
import {BalloonTeamLogic,AIR_PER_STROKE,FULL_STROKE} from './logic'
import type {Team} from '../../sdk/teams'
const groups=(n:number):Team[]=>[{id:'red',name:'紅隊',color:'#f00',members:Array.from({length:Math.ceil(n/2)},(_,i)=>'r'+i)},{id:'blue',name:'藍隊',color:'#00f',members:Array.from({length:Math.floor(n/2)},(_,i)=>'b'+i)}]
describe('團隊氣球爆破競速',()=>{
 it.each([2,3,5,8])('%i 人、相同平均操作時奇數人分隊公平',n=>{const l=new BalloonTeamLogic(groups(n));for(const t of l.groups)for(const id of t.members){expect(l.press(id,0)).toBe(true);l.release(id,FULL_STROKE)}expect(l.pressure.red).toBeCloseTo(AIR_PER_STROKE);expect(l.pressure.blue).toBeCloseTo(AIR_PER_STROKE)})
 it('完整吸氣比過早放開有效、重複按住或空放無效',()=>{const l=new BalloonTeamLogic(groups(2));expect(l.release('r0',0)).toBe(0);expect(l.press('r0',0)).toBe(true);expect(l.press('r0',.1)).toBe(false);expect(l.release('r0',.05)).toBe(0);expect(l.press('r0',.08)).toBe(false);l.press('r0',.2);expect(l.gauge('r0',.55)).toBeCloseTo(.5);expect(l.release('r0',.55)).toBeCloseTo(AIR_PER_STROKE/2);l.press('r0',1);expect(l.release('r0',2)).toBeCloseTo(AIR_PER_STROKE)})
 it('先爆破的隊伍勝，停止接受輸入且分數依貢獻',()=>{const l=new BalloonTeamLogic(groups(4));for(let i=0;i<30&&!l.ended;i++)for(const id of l.groups[0].members){l.press(id,i*.95);l.release(id,i*.95+.8)}expect(l.winner).toBe('red');expect(l.pressure.red).toBe(100);expect(l.press('b0',28)).toBe(false);const s=l.scores();expect(s.r0+s.r1).toBe(120);expect(s.b0+s.b1).toBe(0)})
 it('時間到未爆破一律平手，隊伍總分不受人數影響',()=>{const l=new BalloonTeamLogic(groups(3));l.press('b0',0);l.release('b0',1);l.step(30);expect(l.winner).toBeNull();const s=l.scores();expect(s.r0+s.r1).toBe(s.b0);expect(l.press('r0',30)).toBe(false)})
 it('斷線取消未完成吸氣，不自動充氣',()=>{const l=new BalloonTeamLogic(groups(2));l.press('r0',0);l.disconnect('r0');expect(l.release('r0',1)).toBe(0);expect(l.pressure.red).toBe(0);expect(l.press('r0',2)).toBe(true)})
})
