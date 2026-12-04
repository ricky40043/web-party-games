import {describe,it,expect} from 'vitest'
import {PhotoLogic,photoScores,SHOT,ROUND_SEC} from './logic'
describe('搶鏡頭大作戰',()=>{
 it.each([2,3,8])('%i 人七次拍照，每次只加一次分',n=>{const l=new PhotoLogic(Array.from({length:n},(_,i)=>'p'+i),()=>0);let t=0;for(let i=0;i<7;i++){expect(l.step(0,t+SHOT+.001)).toBe(true);const scores=l.scores();l.step(0,t+SHOT+.2);expect(l.scores()).toEqual(scores);l.step(0,t+ROUND_SEC);t+=ROUND_SEC}expect(l.phase).toBe('over');expect(Object.values(l.scores()).every(s=>s>=0&&s<=21)).toBe(true)})
 it('相機中心得高分、後方重疊角色被遮擋',()=>{const l=new PhotoLogic(['a','b','c'],()=>0);Object.assign(l.players.a,{x:0,y:4});Object.assign(l.players.b,{x:0,y:0});Object.assign(l.players.c,{x:6,y:6});expect(photoScores(Object.values(l.players),0)).toEqual({a:3,c:0,b:0})})
 it('只推正面近距離對手，冷卻及拍攝期間禁止攻擊',()=>{const l=new PhotoLogic(['a','b'],()=>0);Object.assign(l.players.a,{x:0,y:0,dirX:1,dirY:0});Object.assign(l.players.b,{x:1,y:0});expect(l.punch('a',1)).toEqual(['b']);expect(l.players.b.vx).toBeGreaterThan(0);expect(l.punch('a',1.1)).toEqual([]);l.step(0,SHOT);expect(l.punch('a',5)).toEqual([])})
})
