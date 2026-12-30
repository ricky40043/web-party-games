import {describe,it,expect} from 'vitest'
import {SneakLogic,SWITCH,HIDE} from './logic'
describe('偷偷逃出警衛室',()=>{
 it.each([2,3,8])('%i 人獨立開關且初始躲藏',n=>{const l=new SneakLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.5);expect(l.active).toHaveLength(n);expect(l.hidden(l.players.p0,0)).toBe(true)})
 it('放手須等待藏好',()=>{const l=new SneakLogic(['a','b'],()=>0);l.set('a',1,0);l.set('a',0,1);expect(l.hidden(l.players.a,1)).toBe(false);expect(l.hidden(l.players.a,1+HIDE+.01)).toBe(true)})
 it('醒來只抓未躲藏玩家',()=>{const l=new SneakLogic(['a','b'],()=>0);l.set('a',1,0);l.step(0,1.8);expect(l.step(.02,2.55).caught).toEqual(['a']);expect(l.active).toEqual(['b'])})
 it('啟動開關才可逃出',()=>{const l=new SneakLogic(['a','b'],()=>.5);l.set('a',-1,0);expect(l.step(.02,.1).escaped).toHaveLength(0);l.players.a.pos=SWITCH;l.set('a',1,.2);expect(l.step(.02,.2).opened).toEqual(['a']);l.players.a.pos=0;l.set('a',-1,.3);expect(l.step(.02,.3).escaped).toEqual(['a']);expect(l.scores().a).toBeGreaterThan(l.scores().b)})
 it('斷線開始躲藏',()=>{const l=new SneakLogic(['a','b'],()=>0);l.set('a',1,0);l.clear('a',1);expect(l.players.a.axis).toBe(0);expect(l.players.a.hideAt).toBeCloseTo(1+HIDE)})
 it.each([.25,.42,.55,.7])('躲藏需 %s 秒時，看到警告後 0.3 秒內放手都來得及',hide=>{const l=new SneakLogic(['a','b'],()=>0,60,hide);l.set('a',1,0);let warned=-1,release=false
  for(let i=1;i<600&&l.phase!=='awake';i++){const t=i/100;l.step(.01,t);if(warned<0&&l.phase==='warning')warned=t;if(warned>=0&&!release&&t>=warned+.3){release=true;l.clear('a',t)}}
  expect(l.phase).toBe('awake');expect(l.players.a.outAt).toBeNull()})
})
