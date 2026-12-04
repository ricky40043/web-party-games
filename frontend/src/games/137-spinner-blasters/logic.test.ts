import {describe,it,expect} from 'vitest'
import {BlasterLogic,RELOAD} from './logic'
describe('旋轉砲台',()=>{
 it.each([2,3,8])('%i 人各3生命',n=>{const l=new BlasterLogic(Array.from({length:n},(_,i)=>'p'+i));expect(l.alive).toHaveLength(n);expect(l.turrets.p0.hp).toBe(3)})
 it('發射後冷卻且暫停旋轉',()=>{const l=new BlasterLogic(['a','b']);const a=l.turrets.a.angle;expect(l.fire('a',0)).toBe(true);expect(l.fire('a',.2)).toBe(false);l.step(.01,.1);expect(l.turrets.a.angle).toBe(a);expect(l.fire('a',RELOAD)).toBe(true)})
 it('雙方射彈抵消',()=>{const l=new BlasterLogic(['a','b']);l.bolts=[{id:0,owner:'a',x:0,y:0,dx:1,dy:0,born:0},{id:1,owner:'b',x:.4,y:0,dx:-1,dy:0,born:0}];expect(l.step(.01,.1).clashes).toHaveLength(1);expect(l.bolts).toHaveLength(0)})
 it('命中砲管不扣血',()=>{const l=new BlasterLogic(['a','b']);Object.assign(l.turrets.b,{x:2,y:0,angle:Math.PI/2,stopUntil:5});l.bolts=[{id:0,owner:'a',x:2.82,y:0,dx:0,dy:0,born:0}];expect(l.step(.01,.1).blocked).toEqual([0]);expect(l.turrets.b.hp).toBe(3)})
 it('第三次受擊淘汰',()=>{const l=new BlasterLogic(['a','b']);Object.assign(l.turrets.b,{x:2,y:0,angle:0,hp:1,stopUntil:5});l.bolts=[{id:0,owner:'a',x:2,y:0,dx:0,dy:0,born:0}];expect(l.step(.01,.1).hits).toEqual(['b']);expect(l.alive).toEqual(['a']);expect(l.over(.1)).toBe(true)})
})
