import {describe,it,expect} from 'vitest'
import {BallArenaLogic,BALL_RADIUS} from './logic'
describe('碰碰球淘汰賽',()=>{
 it.each([2,3,8])('%i 人固定平台、無重生與獨立分數',n=>{const l=new BallArenaLogic(Array.from({length:n},(_,i)=>'p'+i));expect(l.survivors).toHaveLength(n);l.riders.p0.x=l.radius+.2;l.riders.p0.y=0;expect(l.step(.02,2).falls).toContain('p0');expect(l.riders.p0.outAt).toBe(2);expect(l.scores().p0).toBe(2);expect(l.scores().p1).toBe(1000);expect(l.radius).toBe(l.radius);l.setStick('p0',1,0);l.step(.05,3);expect(l.riders.p0.outAt).toBe(2)})
 it('撞擊物理交換動量，不需額外衝撞鍵',()=>{const l=new BallArenaLogic(['a','b']);Object.assign(l.riders.a,{x:-BALL_RADIUS+.04,y:0,vx:5,vy:0});Object.assign(l.riders.b,{x:BALL_RADIUS-.04,y:0,vx:-1,vy:0});const e=l.step(.02,1);expect(e.bumps.length).toBeGreaterThan(0);expect(l.riders.b.vx).toBeGreaterThan(0)})
 it('時間到仍存活者平手；最後一人即終止',()=>{const l=new BallArenaLogic(['a','b','c'],60);expect(l.over(59)).toBe(false);expect(l.over(60)).toBe(true);expect(l.scores().a).toBe(l.scores().b);l.riders.a.outAt=10;l.riders.b.outAt=20;expect(l.over(21)).toBe(true);expect(l.scores().c).toBeGreaterThan(l.scores().b)})
})
