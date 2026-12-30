import {describe,it,expect} from 'vitest'
import {seededRandom} from '@/sdk/random'
import {FIRST_ROLL,Logic,TOUCH,WARN} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('266-ice-spike-dodge',()=>{
 it('核心規則',()=>{const g=make();const p=g.players.a,q=g.spikes[0];g.step(0,FIRST_ROLL);p.x=q.x;p.z=q.z;g.step(0,FIRST_ROLL+.1);expect(p.out).toBe(true)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it.each([2,3,4,5,6,7,8])('%i 人都不動，最早也要約 2.8 秒才被碰到；第一個中的座位不固定',n=>{const ids=Array.from({length:n},(_,i)=>'p'+i),first:number[]=[],seats=ids.map(()=>0)
  for(let seed=0;seed<400;seed++){const g=new Logic(ids,seededRandom(`266-${seed}`),30);for(let i=1;!g.over()&&!ids.some(id=>g.players[id].out);i++)g.step(1/60,i/60);const hit=ids.findIndex(id=>g.players[id].out);if(hit>=0){first.push(g.now);seats[hit]++}}
  if(process.env.SIM)console.log(`SIM266 ${n}人 最早 ${Math.min(...first).toFixed(2)} 中位 ${first.sort((a,b)=>a-b)[first.length>>1].toFixed(2)} 座位 ${seats.join('/')}`)
  expect(Math.min(...first)).toBeGreaterThan(2.8);expect(Math.max(...seats)/first.length).toBeLessThan(1/n+.12)})
 it('預警期間碰到不會淘汰；後兩顆照樣在 10、20 秒開始滾，位置避開場上的人',()=>{for(let seed=0;seed<200;seed++){const ids=Array.from({length:8},(_,i)=>'p'+i),g=new Logic(ids,seededRandom('w'+seed),30),p=g.players.p0
  expect(g.spikes.map(q=>q.at)).toEqual([FIRST_ROLL,10,20]);p.x=p.z=0;g.step(.05,FIRST_ROLL-.1);expect(p.out).toBe(false)
  g.spikes[0].x=99;for(const q of g.spikes.slice(1)){g.spikes[0].vx=g.spikes[0].vz=0;for(const id of ids){g.players[id].x=(seed*7+ids.indexOf(id)*3)%9-4;g.players[id].z=(seed*5+ids.indexOf(id)*5)%9-4}
   g.spikes[0].at=99;g.step(.05,q.warnAt);expect(q.at-q.warnAt).toBe(WARN);for(const id of ids)if(!g.players[id].out)expect(Math.hypot(g.players[id].x-q.x,g.players[id].z-q.z)).toBeGreaterThan(TOUCH+.5)}}})
 it('開始滾動時剛好站在上面的人先放過，離開後再碰到才淘汰',()=>{const g=make(),p=g.players.a,q=g.spikes[0];p.x=p.z=0;g.step(.05,FIRST_ROLL);expect(p.out).toBe(false);q.vx=q.vz=0;p.x=3;g.step(0,3);p.x=q.x;p.z=q.z;g.step(0,3.1);expect(p.out).toBe(true)})
})
