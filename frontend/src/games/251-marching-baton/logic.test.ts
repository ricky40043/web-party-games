import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.42,36)
describe('251-marching-baton',()=>{
 it('核心規則',()=>{const g=make();g.axis('a',0,-1);expect(g.press('a',.5)).toBe(true);expect(g.players.a.score).toBe(3)})
 it.each([2,3,5,8])('%i 人有效結算',n=>{const ids=Array.from({length:n},(_,i)=>String(i));let seed=17;const g=new Logic(ids,()=>((seed=seed*16807%2147483647)/2147483647),36);for(let i=0;i<=36*20&&!g.over();i++){const t=i/20;for(const id of ids){g.axis(id,Math.sin(t+Number(id)),Math.cos(t));if(i%13===0)g.press(id,t)}g.step(.05,t)}expect(g.over()).toBe(true);expect(Object.keys(g.scores())).toEqual(ids);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
 it('非法輸入與斷線',()=>{const g=make(),before=g.scores();g.axis('missing',Infinity,NaN);g.press('missing',0);expect(g.scores()).toEqual(before);g.axis('a',1,-1);g.disconnect('a');expect(g.players.a.dx).toBe(0);expect(g.players.a.dz).toBe(0);g.axis('b',NaN,Infinity);g.step(.05,.05);expect(Object.values(g.scores()).every(Number.isFinite)).toBe(true)})
})

import { buildCustomTrackBeats, CUSTOM_MP3_TRACKS } from '@/sdk/custom-tracks'
import { playableBeat } from '@/sdk/beat-evidence'

it.each([...CUSTOM_MP3_TRACKS, null])('保留主拍，連拍須有敲擊 %s', spec => {
  const grid = spec ? buildCustomTrackBeats(spec, 36) : Array.from({length:72}, (_,i) => i/2)
  const g = new Logic(['a'], () => .42, 36, grid)
  const times = g.beats.map(b => b.at)
  const ms = grid.map(t => Math.round(t*1000))
  const actual = times.map(t => Math.round(t*1000))
  ms.forEach((t,i) => {
    if (i%2===0 && t>=1200 && t<=35550) expect(actual).toContain(t)
  })
  for (const t of actual) expect(playableBeat(grid, ms.indexOf(t))).toBe(true)
})
