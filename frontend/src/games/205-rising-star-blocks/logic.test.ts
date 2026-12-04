import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,60)
describe('205-rising-star-blocks',()=>{
 it('核心規則與計分',()=>{const g=make();const b=g.boards.a;b.cols=Array.from({length:6},()=>[]);b.cols[0]=[{color:0,star:false}];b.cols[1]=Array.from({length:4},(_,i)=>({color:0,star:i===0}));b.cx=0;b.cy=0;expect(g.press('a',1)).toBe(true);b.cx=1;expect(g.press('a',2)).toBe(true);expect(g.scores().a).toBe(15);expect(b.cols[1].length).toBe(0)})
 it.each([2,3,5,8])('%i 人可在時限內結算，名單與分數有效',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),60);for(let i=0;i<=60*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('拒絕未知玩家，斷線歸零，異常輸入不產生 NaN',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
