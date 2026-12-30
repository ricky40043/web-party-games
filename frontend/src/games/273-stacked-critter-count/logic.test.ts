import {describe,it,expect} from 'vitest'
import {seededRandom} from '@/sdk/random'
import {EDGE,Logic,STACK_WIDTH} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('273-stacked-critter-count',()=>{
 it('答題時不洩漏正解，結算才計誤差',()=>{const h=make();h.press('a',1);h.step(0,2);expect(h.players.a.score).toBe(1);h.step(0,30);expect(h.players.a.score).toBe(Math.max(0,100-Math.abs(1-h.total)))})
 it('核心規則',()=>{const g=make();expect(g.press('a',1)).toBe(true);expect(g.count.a).toBe(1);expect(g.press('a',1.2)).toBe(true);expect(g.count.a).toBe(2)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it.each([12,16,20,24])('出現到第 %i 秒：同一道的盤子全程不重疊',spawnSeconds=>{for(let seed=0;seed<300;seed++){const g=new Logic(['a','b'],seededRandom(`273-${seed}`),30,spawnSeconds);for(let lane=0;lane<3;lane++){const row=g.stacks.filter(s=>s.lane===lane);for(let i=1;i<row.length;i++)for(let j=0;j<i;j++){const a=row[j],b=row[i],leave=a.at+EDGE*2/a.speed;if(leave<=b.at)continue
  // 兩疊都等速，最近的時刻只會在後者進場或前者離場
  for(const t of [b.at,leave])expect((t-a.at)*a.speed-(t-b.at)*b.speed).toBeGreaterThan(STACK_WIDTH)}}expect(g.stacks.every(s=>s.speed>=4.8&&s.speed<=6)).toBe(true)}})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})
