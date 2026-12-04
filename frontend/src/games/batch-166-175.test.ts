import {describe,it,expect} from 'vitest'
import {Logic as G166} from './166-mushroom-mayhem/logic'
import {Logic as G167} from './167-speed-hockey/logic'
import {Logic as G168} from './168-tunnel-racers/logic'
import {Logic as G169} from './169-cube-chase/logic'
import {Logic as G170} from './170-wave-boat/logic'
import {Logic as G171} from './171-hill-boulders/logic'
import {Logic as G172} from './172-wing-pilots/logic'
import {Logic as G173} from './173-belt-bounty/logic'
import {Logic as G174} from './174-paint-robots/logic'
import {Logic as G175} from './175-sky-catapult/logic'
const games = [{ name: '166-mushroom-mayhem', Logic: G166, duration: 60 },
{ name: '167-speed-hockey', Logic: G167, duration: 60 },
{ name: '168-tunnel-racers', Logic: G168, duration: 60 },
{ name: '169-cube-chase', Logic: G169, duration: 30 },
{ name: '170-wave-boat', Logic: G170, duration: 30 },
{ name: '171-hill-boulders', Logic: G171, duration: 30 },
{ name: '172-wing-pilots', Logic: G172, duration: 60 },
{ name: '173-belt-bounty', Logic: G173, duration: 30 },
{ name: '174-paint-robots', Logic: G174, duration: 30 },
{ name: '175-sky-catapult', Logic: G175, duration: 60 }]
const rng=(seed:number)=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const finite=(v:unknown):boolean=>typeof v==='number'?Number.isFinite(v):v!==null&&typeof v==='object'?Object.values(v).every(finite):true
const cases=[2,3,5,8].flatMap(n=>[1,123,98765].map(seed=>({n,seed})))
describe.each(games)('$name 多人壓力模擬',({Logic,duration})=>{
  it.each(cases)('$n 人 / 亂數 $seed',({n,seed})=>{
    const rand=rng(seed),ids=Array.from({length:n},(_,i)=>'p'+i),l=new Logic(ids,rand,duration)
    for(let frame=0;frame<duration*20;frame++){
      const now=frame*.05
      if(frame%4===0)for(const id of ids){l.axis(id,rand()*2-1,rand()*2-1);if(rand()<.4)l.press(id,now)}
      l.step(.05,now)
      if(!finite(l))throw new Error('non-finite state frame '+frame)
      if('over' in l && l.over())break
    }
    const scores=l.scores()
    expect(Object.keys(scores).sort()).toEqual([...ids].sort())
    expect(finite(scores)).toBe(true)
  })
})
