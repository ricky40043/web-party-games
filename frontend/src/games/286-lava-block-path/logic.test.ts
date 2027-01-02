import {describe,it,expect} from 'vitest'
import {seededRandom} from '@/sdk/random'
import {Logic,optionLayout,tileCount,TILE_TURN} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,70)
describe('286-lava-block-path',()=>{
 it('同選同一橋塊均不前進',()=>{const g=make();g.players.a.cursor=0;g.players.b.cursor=0;g.edge.a=g.edge.b=g.options[0].from;g.press('a',1);g.press('b',1);g.step(0,10);expect(g.progress.a).toBe(0);expect(g.progress.b).toBe(0)})
 it('核心規則',()=>{const g=make();g.players.a.cursor=0;g.edge.a=g.options[0].from;expect(g.press('a',1)).toBe(true);g.step(0,10);expect(g.progress.a>0).toBe(true)})
 it.each([2,3,5,8])('%i 人結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),70);for(let i=0;i<=70*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('人越多橋塊越多，左右入口各半；搖桿選得到每一塊',()=>{expect([2,3,4,5,6,7,8].map(tileCount)).toEqual([4,4,4,6,6,8,8]);for(const n of [2,4,5,8]){const g=new Logic(Array.from({length:n},(_,i)=>'p'+i),seededRandom('t'+n),70);expect(g.options).toHaveLength(tileCount(n));expect(g.options.filter(q=>q.from===0)).toHaveLength(tileCount(n)/2)
  const seen=new Set<number>();for(let t=0;t<2.5;t+=.05){g.axis('p0',1,0);g.step(.05,t);seen.add(g.players.p0.cursor)}expect(seen.size).toBe(tileCount(n))
  const before=g.players.p1.cursor;g.axis('p1',0,1);g.step(.05,3);expect(g.players.p1.cursor).toBe(n>4?(before+tileCount(n)/2)%tileCount(n):before)}})
 it('橋塊轉到最斜也不重疊，放得進場地，也不碰到後排平台',()=>{for(const n of [2,4,5,6,7,8]){const l=optionLayout(n),halfX=(t:typeof l[0])=>(t.width*Math.cos(TILE_TURN)+t.depth*Math.sin(TILE_TURN))/2,halfZ=(t:typeof l[0])=>(t.depth*Math.cos(TILE_TURN)+t.width*Math.sin(TILE_TURN))/2
  for(let i=1;i<l.length;i++)expect(l[i].x-l[i-1].x).toBeGreaterThan(halfX(l[i])+halfX(l[i-1]))
  // 平台寬 4.8、每排最多 4 個；兩排時後排平台到 z=-6.8，單排到 -3.3
  const back=n>4?-6.8:-3.3;for(const t of l){expect(Math.abs(t.x)+halfX(t)).toBeLessThan(Math.max(4.8,Math.min(4,n)*2.4)+.01);expect(t.z+halfZ(t)).toBeLessThan(back)}}})
 // 策略：random 任選一塊；entry 記得自己的位置，只在入口相符的橋塊中隨機選
 const simulate=(n:number,entry:boolean,tiles?:number)=>{const ids=Array.from({length:n},(_,i)=>'p'+i),rnd=seededRandom(`286-${n}-${entry}-${tiles}`);let tries=0,ok=0,win=0;const games=1500
  for(let k=0;k<games;k++){const g=new Logic(ids,rnd,70,12,tiles);while(!g.over()){const old={...g.progress};for(const id of ids){const can=g.options.map((q,i)=>!entry||q.from===g.edge[id]?i:-1).filter(i=>i>=0);g.choices[id]=can[Math.floor(rnd()*can.length)]}g.step(0,(g.round+1)*10);for(const id of ids){tries++;if(g.progress[id]>old[id])ok++}}if(ids.some(id=>g.progress[id]>=g.goal))win++}
  return {rate:ok/tries,win:win/games}}
 it.each([2,3,4,5,6,7,8])('%i 人隨機選與會記位置的成功率',n=>{const r=simulate(n,false),e=simulate(n,true),was=simulate(n,true,4)
  expect(e.rate).toBeGreaterThan(r.rate);if(n>4)expect(e.rate).toBeGreaterThan(was.rate+.08)})
})
