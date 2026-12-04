import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,35)
describe('182-heart-compass',()=>{
 it('核心規則與計分',()=>{const g=make();g.step(0,.7);const target=g.target;expect(g.answer('a',target,.7)).toBe(true);expect(g.scores().a).toBe(5);expect(g.answer('a',target,.8)).toBe(false);g.answer('b',(target+1)%4,.8);expect(g.scores().b).toBe(0)})
 it.each([2,3,5,8])('%i 人時限、有限分數與完整名單',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),35);for(let i=0;i<35*20+1&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法 ID 與非有限輸入不影響分數',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);g.axis('a',NaN,Infinity);expect(g.scores()).toEqual(before);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('斷線會清除連續移動，重連前保持停止',()=>{const g=make();g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.disconnect('missing')})
})
