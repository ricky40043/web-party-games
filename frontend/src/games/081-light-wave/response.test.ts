import { expect, it } from 'vitest'
import { LightWaveLogic, CX, CY, START_R, SPAWN_R } from './logic'

function singleHit(fps:number, radius:number, lag=0) {
  const game=new LightWaveLogic(['a','b'],60)
  const a=game.players.get('a')!, b=game.players.get('b')!
  Object.assign(a,{x:CX-SPAWN_R,y:CY,dirX:1,dirY:0})
  Object.assign(b,{x:CX+radius,y:CY})
  game.fireWave('a',lag)
  let hits=0
  for(let i=1;i<=fps*3&&b.alive;i++) hits+=game.step(1/fps,i/fps).waveHits.length
  expect(hits).toBe(1)
  return {alive:b.alive,distance:Math.round(b.x-CX-radius)}
}

it.each([15,30,60,120])('one hit leaves recovery space at spawn at %i FPS, but can knock out at the rim',fps=>{
  const center=singleHit(fps,0)
  const spawn=singleHit(fps,SPAWN_R,.18)
  const edge=singleHit(fps,START_R-55)
  console.log(fps,{center,spawn,edge})
  expect(spawn.alive).toBe(true)
  expect(spawn.distance).toBeGreaterThan(80)
  expect(spawn.distance).toBeLessThan(160)
  expect(edge.alive).toBe(false)
})
