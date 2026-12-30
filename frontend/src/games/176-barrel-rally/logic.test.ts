import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
import type { GameContext } from '@/sdk'
import type { Group, Mesh, BoxGeometry } from 'three'
import game from './index'
const make=()=>new Logic(['a','b'],()=>.42,40)
describe('176-barrel-rally',()=>{
 it('核心規則與計分',()=>{const g=make();const p=g.players.a;p.x=-3;p.z=12;g.axis('a',0,-1);g.step(1,1);const mud=p.z-12;p.x=0;p.z=12;g.step(1,2);expect(p.z-12).toBeGreaterThan(mud);p.z=59;g.step(1,3);expect(p.finish).toBeGreaterThan(0)})
 it.each([2,3,5,8])('%i 人時限、有限分數與完整名單',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),40);for(let i=0;i<40*20+1&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法 ID 與非有限輸入不影響分數',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);g.axis('a',NaN,Infinity);expect(g.scores()).toEqual(before);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('斷線會清除連續移動，重連前保持停止',()=>{const g=make();g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.disconnect('missing')})
})

it.each([30, 45, 60])('%i 公尺的黑白終點和跑道長度對齊', finishDistance => {
  const stage = game.create({ players: [], options: { finishDistance } } as unknown as GameContext) as unknown as {
    setup(): void; field: Group
  }
  stage.setup()
  const meshes = stage.field.children as Mesh<BoxGeometry>[]
  const finish = meshes.filter(m => m.geometry.parameters.width === 1 && m.geometry.parameters.depth === .6)
  expect(finish).toHaveLength(12)
  for (const tile of finish) expect(tile.position.z).toBeCloseTo(-finishDistance * .42)
  const floor = meshes.find(m => m.geometry.parameters.width === 13)!
  expect(floor.position.z - floor.geometry.parameters.depth / 2).toBeCloseTo(-finishDistance * .42 - .3)
  expect(meshes.filter(m => m.geometry.parameters.width === 12)).toHaveLength(Math.ceil(finishDistance / 10))
})
