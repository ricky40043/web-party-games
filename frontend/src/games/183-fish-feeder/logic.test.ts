import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('183-fish-feeder',()=>{
 it('核心規則與計分',()=>{const g=make();const p=g.players.a;g.step(0,.1);g.axis('a',0,1);expect(g.press('a',.1)).toBe(true);expect(p.shot).not.toBeNull();g.step(.8,.9);expect(g.scores().a).toBeGreaterThan(0)})
 it.each([2,3,5,8])('%i 人時限、有限分數與完整名單',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<30*20+1&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法 ID 與非有限輸入不影響分數',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);g.axis('a',NaN,Infinity);expect(g.scores()).toEqual(before);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('斷線會清除連續移動，重連前保持停止',()=>{const g=make();g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.disconnect('missing')})
})

it.each([.25,.35,.45,.6])('投球間隔 %s 生效，每球按到達時間和發射時的高低位置獨立計分', interval => {
 const g=new Logic(['a','b'],()=>.42,30,interval)
 expect(g.press('a',0)).toBe(true)
 expect(g.press('a',interval-.01)).toBe(false)
 g.axis('a',0,-1)
 expect(g.press('a',interval)).toBe(true)
 g.step(.05,.66)
 expect(g.players.a.score).toBe(1)
 expect(g.players.a.shot?.high).toBe(true)
 g.step(.05,1.3)
 expect(g.players.a.score).toBe(1+g.mouth(true,interval+.65))
 expect(g.players.a.shot).toBeNull()
})
