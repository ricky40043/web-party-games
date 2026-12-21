import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('199-panel-archery',()=>{
 it('核心規則與計分',()=>{const g=make();const id=g.solo,p=g.players[id],q=g.players[g.crew[0]];p.x=0;q.x=0;g.decoys.forEach(d=>d.x=5);expect(g.press(id,1)).toBe(true);expect(g.press(id,1.4)).toBe(true);g.step(.01,2.3);expect(q.out).toBe(true);expect(g.scores()[id]).toBeGreaterThan(0)})
 it.each([2,3,5,8])('%i 人可在時限內結算，名單與分數有效',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('拒絕未知玩家，斷線歸零，異常輸入不產生 NaN',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it('已飛過的假牌不能回頭擋箭，真人走到已通過的位置也不會被補判', () => {
 const g=make(), id=g.solo, target=g.players[g.crew[0]]
 g.players[id].x=0
 g.decoys=[{x:4,z:1,phase:0}]
 target.x=2
 g.press(id,0)
 g.press(id,.3)
 g.step(.05,.9) // z=1.8
 g.decoys[0].x=0
 g.step(.05,1.02) // z=3
 expect(g.arrows).toHaveLength(1)
 target.x=0
 g.step(.05,1.06)
 expect(target.out).toBe(false)
})

it('同一幀跨越多排時先擊中前排真人，後排假牌不會搶先擋箭', () => {
 const g=make()
 g.decoys=[{x:0,z:3,phase:0}]
 g.players[g.solo].x=g.players[g.crew[0]].x=0
 g.press(g.solo,0)
 g.press(g.solo,.3)
 g.step(.05,1.1)
 expect(g.players[g.crew[0]].out).toBe(true)
})
