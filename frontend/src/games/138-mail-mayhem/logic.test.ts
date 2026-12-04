import {describe,it,expect} from 'vitest'
import {MailLogic} from './logic'
describe('郵差搶信',()=>{
 it.each([2,3,8])('%i 人初始信件',n=>{const l=new MailLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.5);expect(l.letters).toHaveLength(n+2)})
 it('落地才拾取、每人只帶一封、交付才得分',()=>{const l=new MailLogic(['a','b'],()=>.5);l.letters=[{id:1,x:4,y:0,value:3,landAt:1},{id:2,x:4,y:0,value:1,landAt:1}];Object.assign(l.players.a,{x:4,y:0});l.step(0,.5);expect(l.players.a.held).toBe(0);l.step(0,1);expect(l.players.a.held).toBe(3);expect(l.players.a.score).toBe(0);Object.assign(l.players.a,{x:Math.sin(2*.63)*l.halfW*.62,y:Math.sin(2*.91+.8)*4.1});expect(l.step(0,2).delivered).toEqual([{id:'a',value:3}]);expect(l.scores().a).toBe(3)})
 it('高分信最多兩封',()=>{const l=new MailLogic(['a','b'],()=>.1);for(const t of [8,9,20,21,22])l.step(0,t);expect(l.letters.filter(v=>v.value===3)).toHaveLength(2)})
 it('到期不再得分、斷線清除輸入',()=>{const l=new MailLogic(['a','b'],()=>.5);l.players.a.held=3;expect(l.step(.02,30).delivered).toHaveLength(0);l.set('a',1,0);l.clear('a');expect(l.sticks.get('a')).toEqual({x:0,y:0})})
})
