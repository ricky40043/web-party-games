import {describe,it,expect} from 'vitest'
import {ParadeLogic,W,H} from './logic'
describe('企鵝大推擠',()=>{
 it.each([2,3,8])('%i 人共用冰台，三邊落水，右邊封閉',n=>{const l=new ParadeLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.5);l.players.p0.x=W+2;l.step(.02,.1);expect(l.players.p0.x).toBeLessThan(W);l.players.p0.y=H+.2;expect(l.step(.02,.2)).toContain('p0');expect(l.scores().p0).toBe(.2);expect(l.scores().p1).toBe(1000)})
 it('企鵝接觸會把玩家推向左方，不是碰到就淘汰',()=>{const l=new ParadeLogic(['a','b'],()=>.5);Object.assign(l.players.a,{x:0,y:0,vx:0,vy:0});l.penguins=[{id:1,x:.7,y:0,lane:0,r:.5,m:5,vx:-4,vy:0,speed:4,large:false}];l.step(.02,.2);expect(l.players.a.x).toBeLessThan(0);expect(l.players.a.outAt).toBeNull();expect(l.players.a.vx).toBeLessThan(0)})
 it('每波保留相鄰空道，時間到存活者同分',()=>{const l=new ParadeLogic(['a','b'],()=>.5);l.step(.05,1);expect(l.penguins.length).toBeGreaterThan(0);expect(l.penguins.length).toBeLessThanOrEqual(4);expect(l.over(30)).toBe(true);expect(l.scores().a).toBe(l.scores().b)})
})
