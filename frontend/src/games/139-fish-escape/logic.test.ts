import {describe,it,expect} from 'vitest'
import {FishLogic,OBSTACLES,FINISH,DIVE} from './logic'
describe('巨魚追逐逃生',()=>{
 it.each([2,3,8])('%i 人共享障礙',n=>{const l=new FishLogic(Array.from({length:n},(_,i)=>'p'+i));expect(l.active).toHaveLength(n);expect(l.players.p0.pos).toBe(0)})
 it('連打加速有間隔與上限',()=>{const l=new FishLogic(['a','b']);expect(l.stroke('a',0)).toBe(true);expect(l.stroke('a',.01)).toBe(false);for(let i=1;i<20;i++)l.stroke('a',i*.12);expect(l.players.a.speed).toBe(6.5)})
 it('潛水避雷、未潛水暈眩',()=>{const l=new FishLogic(['a','b']);for(const id of l.ids)Object.assign(l.players[id],{pos:OBSTACLES[0]-.02,speed:3});expect(l.dive('a',1)).toBe(true);expect(l.stroke('a',1+DIVE/2)).toBe(false);expect(l.step(.02,1.1).hits).toEqual(['b']);expect(l.players.a.obstacle).toBe(1);expect(l.players.b.stunUntil).toBeGreaterThan(1.1)})
 it('巨魚追上淘汰，先到終點勝',()=>{const l=new FishLogic(['a','b','c']);l.fish=1;Object.assign(l.players.a,{pos:0});Object.assign(l.players.b,{pos:FINISH-.01,speed:3,obstacle:OBSTACLES.length});Object.assign(l.players.c,{pos:10});const e=l.step(.02,1);expect(e.caught).toEqual(['a']);expect(e.finished).toEqual(['b']);expect(l.scores().b).toBe(1000);expect(l.scores().c).toBe(10);expect(l.over(1)).toBe(true)})
 it('無人完成時平手',()=>{const l=new FishLogic(['a','b']);l.players.a.pos=20;expect(l.over(45)).toBe(true);expect(l.scores()).toEqual({a:0,b:0})})
})
