import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('228-tunnel-gliders',()=>{
 it('核心規則與計分',()=>{const g=make();const p=g.players.a,q=g.hazards[0];p.x=q.x;p.z=q.z;g.step(.01,q.at);expect(p.hp).toBe(2);g.step(.01,q.at+.01);expect(p.hp).toBe(2)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('未知玩家、非法輸入及斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it('正中與四隅都會受到威脅，每波仍保留移動可達的安全區',()=>{
 const g=make()
 for(const x of [-4.5,0,4.5])for(const z of [-2.8,0,2.8]){
  const impacts=new Set(g.hazards.filter(h=>Math.hypot(x-h.x,z-h.z)<h.r+.35).map(h=>h.at))
  expect(impacts.size).toBeGreaterThanOrEqual(3)
 }
 for(const at of new Set(g.hazards.map(h=>h.at))){
  const wave=g.hazards.filter(h=>h.at===at)
  expect([-2,2].some(x=>wave.every(h=>Math.abs(h.x-x)>h.r+.35))).toBe(true)
 }
})
