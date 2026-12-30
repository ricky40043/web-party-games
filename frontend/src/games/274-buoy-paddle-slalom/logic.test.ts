import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,60)
describe('274-buoy-paddle-slalom',()=>{
 it('核心規則',()=>{const g=make();expect(g.press('a',1)).toBe(true);expect(g.boats[0].speed>0).toBe(true)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),60);for(let i=0;i<=60*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([65,80,101])('超過 %i 米時隊伍與個人進度皆停在本局終點', finish => {
 const g = new Logic(['a','b','c'],()=>.42,60,finish)
 for (const boat of g.boats) boat.z=finish+.15
 g.step(0,30)
 expect(g.over()).toBe(true)
 for (const team of g.members) {
   expect(team.reduce((n,id)=>n+g.scores()[id],0)).toBe(finish)
   for (const id of team) expect(g.players[id].score).toBe(finish)
 }
})

it('結算說明顯示全隊距離：名次較前的隊不會看起來比較低，分數與名次不變', () => {
 for (const n of [2,3,5,7,8]) for (const lead of [0,1]) {
  const ids=Array.from({length:n},(_,i)=>'p'+i),g=new Logic(ids,()=>.42,60,101)
  g.boats[lead].z=101.2;g.boats[1-lead].z=54.37
  g.step(0,41.26)
  const shown=g.details()
  for (const id of ids) expect(shown[id]).toBe(g.teamOf[id]===lead ? `${lead?'藍隊':'紅隊'} 101 米・41.3 秒抵達` : `${lead?'紅隊':'藍隊'} 54.3 米`)
  const totals=g.members.map(m=>m.reduce((s,id)=>s+g.scores()[id],0))
  expect(totals[lead]).toBeCloseTo(101); expect(totals[1-lead]).toBeCloseTo(54.37)
 }
 const late=new Logic(['a','b','c'],()=>.42,60,101);late.boats[0].z=100.99;late.boats[1].z=30;late.step(0,60)
 expect(late.details().a).toBe('紅隊 100.9 米') // 沒到終點不會四捨五入成 101
})
