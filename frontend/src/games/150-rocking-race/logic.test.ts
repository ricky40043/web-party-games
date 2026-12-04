import {describe,it,expect} from 'vitest'
import {RockLogic} from './logic'
describe('木馬耐力競速',()=>{
 it.each([2,3,5,8])('%i 人支援獨立狀態',n=>{const l=new RockLogic(Array.from({length:n},(_,i)=>'p'+i));expect(Object.keys(l.players)).toHaveLength(n)})
it('左右交替消耗體力，同鍵無效',()=>{const l=new RockLogic(['a','b']);expect(l.press('a','left',0)).toBe(true);expect(l.press('a','left',.2)).toBe(false);expect(l.press('a','right',.3)).toBe(true);expect(l.players.a.stamina).toBeLessThan(100)})
it('耗盡後停按恢復，不能繼續衝刺',()=>{const l=new RockLogic(['a','b']);l.players.a.stamina=1;l.press('a','left',0);expect(l.players.a.exhausted).toBe(true);expect(l.press('a','right',.2)).toBe(false);for(let i=1;i<=40;i++)l.step(.1,i*.1);expect(l.players.a.exhausted).toBe(false)})
it('加減速板作用不同，完賽排名',()=>{const l=new RockLogic(['a','b']);l.players.a.distance=24.99;l.players.a.speed=5;l.step(.1,1);expect(l.players.a.speed).toBeGreaterThan(5);l.players.a.distance=54.99;l.players.a.speed=5;l.step(.1,2);expect(l.players.a.speed).toBeLessThan(5);l.players.a.distance=119.99;l.players.a.speed=5;l.step(.1,3);expect(l.over(3)).toBe(true);expect(l.scores().a).toBe(1000)})
})
