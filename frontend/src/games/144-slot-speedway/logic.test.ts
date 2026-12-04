import {describe,it,expect} from 'vitest'
import {SpeedwayLogic,LAP,MAX_SPEED,curved} from './logic'
describe('軌道飛車',()=>{
 it.each([2,3,8])('%i 人同一等效圈長',n=>{const l=new SpeedwayLogic(Array.from({length:n},(_,i)=>'p'+i));expect(l.active).toHaveLength(n);expect(l.players.p0.distance).toBe(0)})
 it('油門加速及放手減速',()=>{const l=new SpeedwayLogic(['a','b']);l.set('a',0,1);l.step(.1,1);expect(l.players.a.speed).toBeGreaterThan(0);l.clear('a');l.step(.1,1.1);expect(l.players.a.speed).toBe(0)})
 it('彎道超速打滑，低速通過',()=>{const l=new SpeedwayLogic(['a','b']);expect(curved(LAP*.25)).toBe(true);Object.assign(l.players.a,{distance:LAP*.24,speed:MAX_SPEED,throttle:1});Object.assign(l.players.b,{distance:LAP*.24,speed:5,throttle:.45});expect(l.step(.05,1).skids).toEqual(['a']);expect(l.players.a.skidUntil).toBeGreaterThan(1)})
 it('套圈淘汰、完成四圈勝',()=>{const l=new SpeedwayLogic(['a','b','c']);l.players.a.distance=LAP*1.1;l.players.c.distance=LAP*.7;expect(l.step(0,1).outs).toEqual(['b']);Object.assign(l.players.a,{distance:LAP*4-.1,speed:6,throttle:.5});expect(l.step(.1,2).finished).toEqual(['a']);expect(l.scores().a).toBe(1000)})
 it('無人完賽平手',()=>{const l=new SpeedwayLogic(['a','b']);l.players.a.distance=20;expect(l.over(60)).toBe(true);expect(l.scores()).toEqual({a:0,b:0})})
})
