import {describe,it,expect} from 'vitest'
import {DizzyLogic,JUMP} from './logic'
describe('暈眩音符',()=>{
 it.each([2,3,8])('%i 人按人數生成音符',n=>{const l=new DizzyLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.1);expect(l.notes.length).toBe(Math.ceil(n/2))})
 it('必須跳起才可取得音符',()=>{const l=new DizzyLogic(['a','b'],()=>.5);Object.assign(l.players.a,{x:0,y:0});l.notes=[{id:99,x:0,y:0}];expect(l.step(.01,.1).collected).toHaveLength(0);l.action('a',.2);expect(l.step(.01,.5).collected).toEqual(['a']);expect(l.scores().a).toBe(1)})
 it('重踏使對手暈眩',()=>{const l=new DizzyLogic(['a','b'],()=>.5);Object.assign(l.players.a,{x:0,y:0});Object.assign(l.players.b,{x:1,y:0});l.action('a',0);l.action('a',.2);expect(l.step(.01,.36).stuns).toContain('b');expect(l.action('b',.4)).toBe(false);expect(l.players.a.jumpAt).toBeNull()})
 it('方向會變化、斷線歸零',()=>{const l=new DizzyLogic(['a','b'],()=>.5);expect(l.angle(0)).not.toBe(l.angle(JUMP));l.set('a',1,0);l.clear('a');expect(l.sticks.get('a')).toEqual({x:0,y:0})})
})
