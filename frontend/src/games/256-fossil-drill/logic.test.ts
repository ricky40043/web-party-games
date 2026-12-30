import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,30)
describe('256-fossil-drill',()=>{
 it('核心規則',()=>{const g=make();const p=g.players.a,q=g.path[1];p.x=q.x;p.z=q.z;g.step(0,1);expect(g.progress.a).toBe(1)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),30);for(let i=0;i<=30*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

it.each([24, 48])('設定 %i 個取樣點後，依指定進度完成', count => {
  const game = new Logic(['a', 'b'], () => .42, 30, count)
  for (let point = 1; point <= count; point++) {
    for (const player of Object.values(game.players)) Object.assign(player, game.path[point])
    game.step(0, point / 10)
  }
  expect(game.path).toHaveLength(count + 1)
  expect(game.progress).toEqual({ a: count, b: count })
  expect(game.scores()).toEqual({ a: 100, b: 100 })
  expect(game.over()).toBe(true)
})

it.each([24,32,40,48])('%i 點輪廓：貼著走接近滿分，偏離越多分數越低', count => {
  const trace = (offset: number) => {
    const game = new Logic(['a','b'], () => .42, 30, count), p = game.players.a
    for (let frame=1; frame<1800 && game.progress.a<count; frame++) {
      const q = game.path[game.progress.a+1], k = 1+offset/Math.hypot(q.x,q.z)
      const dx = q.x*k-p.x, dz = q.z*k-p.z, d = Math.hypot(dx,dz)||1
      game.axis('a',dx/d,dz/d)
      game.step(1/60,frame/60)
    }
    expect(game.progress.a).toBe(count)
    return p.score
  }
  const [perfect,near,far] = [trace(0),trace(.15),trace(.3)]
  expect(perfect).toBeGreaterThanOrEqual(90)
  expect(near).toBeLessThan(perfect-4)
  expect(far).toBeLessThan(near-4)
})
