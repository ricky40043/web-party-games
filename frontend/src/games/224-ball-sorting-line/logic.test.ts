import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('224-ball-sorting-line',()=>{
 it('核心規則與計分',()=>{const g=make();g.balls=[{kind:0,station:0,id:1}];g.players.a.cursor=0;g.axis('a',0,1);expect(g.press('a',1)).toBe(true);expect(g.total).toBe(1)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('未知玩家、非法輸入及斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it('右推回中選第二球，向下投籃不會誤投第一球',()=>{
 const g=make()
 g.balls=[{kind:1,station:0,id:1},{kind:0,station:0,id:2}]
 g.axis('a',1,0);g.axis('a',0,0);g.axis('a',0,1)
 expect(g.press('a',1)).toBe(true)
 expect(g.total).toBe(1)
 expect(g.balls[0].id).toBe(1)
})
it('同站成功後換手，隊友不動時可接手',()=>{
 const g=new Logic(['a','b','c','d','e'],()=>.4,30)
 g.balls=[1,2,3].map(id=>({id,station:0,kind:0}))
 for(const id of ['a','e'])g.axis(id,0,1)
 expect(g.press('e',.2)).toBe(false)
 expect(g.press('a',.3)).toBe(true)
 expect(g.press('a',.7)).toBe(false)
 expect(g.press('e',.7)).toBe(true)
 expect(g.press('e',4)).toBe(true)
})
it('向上推一次只切一站，不會按住就跳回原站',()=>{
 const g=new Logic(['a','b'],()=>.4,30)
 g.axis('a',0,-1)
 g.step(.1,.1)
 g.axis('a',0,-1)
 g.step(.5,.6)
 expect(g.players.a.cursor).toBe(2)
 g.axis('a',0,0)
 g.axis('a',0,-1)
 expect(g.players.a.cursor).toBe(0)
})
