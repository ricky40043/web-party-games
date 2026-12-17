import { describe,it,expect } from 'vitest'
import {SnowLogic,range,reload,STUN,COVERS,SPAWN_GUARD} from './logic'
const make=(ids=['a','b','c'],size=5)=>new SnowLogic(ids,60,()=>.5,size)
describe('SnowCraft team battle',()=>{
 it('balances odd human rosters and fills both teams',()=>{for(let n=1;n<=8;n++){for(const size of [5,10]){const l=make(Array.from({length:n},(_,i)=>String(i)),size);expect(l.counts()).toEqual({red:size,blue:size});expect(l.fighters.filter(f=>!f.bot)).toHaveLength(n);expect(Math.abs(l.fighters.filter(f=>!f.bot&&f.team==='red').length-l.fighters.filter(f=>!f.bot&&f.team==='blue').length)).toBeLessThanOrEqual(1)}}})
 it('short range reloads faster and long range travels farther',()=>{expect(range(.2)).toBeLessThan(range(1));expect(reload(.2)).toBeLessThan(reload(1));const l=make();expect(l.throw('a',1,0,.2)).toBe(true);expect(l.throw('a',1,0,1)).toBe(false);expect(l.throw('b',1,0,NaN)).toBe(false)})
 it('three hits eliminate; stun blocks extra hits and action',()=>{const l=make(['a','b']);const a=l.fighter('a')!,b=l.fighter('b')!;a.x=0;a.y=0;b.x=2;b.y=0;for(const f of l.fighters)if(f.bot){f.x=f.team===a.team?-14:14;f.y=8;f.thinkAt=1000}
 l.advance(SPAWN_GUARD)
 const fire=()=>{a.readyAt=0;expect(l.throw(a.id,1,0,.1)).toBe(true);l.advance(l.now+.18)}
 fire();expect(b.hp).toBe(2);expect(l.throw(b.id,-1,0,.2)).toBe(false);l.axis(b.id,1,0);expect(b.vx).toBe(0);fire();expect(b.hp).toBe(2)
 l.advance(l.now+STUN);fire();expect(b.hp).toBe(1);l.advance(l.now+STUN);fire();expect(b.hp).toBe(0);expect(l.throw(b.id,-1,0,.2)).toBe(false);expect(a.hp).toBe(3)})
 it('two seconds of spawn protection for humans and bots, no stun or score on hit; normal damage resumes',()=>{
  const l=make(['a','b']);const a=l.fighter('a')!,b=l.fighter('b')!;const bot=l.fighters.find(f=>f.bot&&f.team===b.team)!
  for(const f of l.fighters)if(f.bot){f.thinkAt=1000;f.x=f.team===a.team?-14:14;f.y=8;f.bot=false}
  bot.bot=true;bot.stunUntil=0;bot.thinkAt=1000
  a.x=0;a.y=0;b.x=2;b.y=0;bot.x=14;bot.y=8
  expect(l.spawnGuardLeft).toBe(2);expect(l.isInvulnerable(a)).toBe(true);expect(l.isInvulnerable(bot)).toBe(true)
  expect(l.throw(a.id,1,0,.1)).toBe(true);expect(l.advance(.2)).toHaveLength(0)
  expect(b.hp).toBe(3);expect(b.stunUntil).toBe(0);expect(a.hits).toBe(0)
  l.axis(a.id,-1,0);l.advance(.4);expect(a.x).toBeLessThan(0);l.clear(a.id);a.x=0
  l.advance(1.9);expect(l.isInvulnerable(b)).toBe(true)
  l.advance(2);expect(l.spawnGuardLeft).toBeCloseTo(0);expect(l.isInvulnerable(b)).toBe(false);expect(l.isInvulnerable(bot)).toBe(false)
  a.readyAt=0;expect(l.throw(a.id,1,0,.1)).toBe(true);expect(l.advance(2.2)).toEqual(expect.arrayContaining([expect.objectContaining({id:b.id})]));expect(b.hp).toBe(2);expect(a.hits).toBe(1)
 })
 it('friendly fire does not damage teammates',()=>{const l=make(['a','b']);const a=l.fighter('a')!;a.x=0;a.y=0;const ally=l.fighters.find(f=>f.bot&&f.team===a.team)!;ally.bot=false;ally.x=2;ally.y=0;for(const f of l.fighters)if(f!==a&&f!==ally){f.x=-14;f.y=8;f.thinkAt=1000}expect(l.throw(a.id,1,0,.2)).toBe(true);l.advance(.4);expect(ally.hp).toBe(3)})
 it('bots actually move and throw during play',()=>{const l=make(['a']);const bot=l.fighters.find(f=>f.bot)!;const start=bot.x;l.advance(3);expect(bot.x).not.toBe(start);l.advance(6);expect(l.fighters.some(f=>f.bot&&f.thrownAt>=SPAWN_GUARD)).toBe(true)})
 it('expires stale movement and respects timer',()=>{const l=make();const a=l.fighter('a')!;a.x=0;a.y=0;l.axis(a.id,1,0);l.advance(1);expect(a.x).toBeLessThan(3);expect(a.vx).toBe(0);l.advance(60);expect(l.finished).toBe(true)})
 it('scores team survivors correctly despite unequal human counts',()=>{const l=make();l.fighters.find(f=>f.bot&&f.team==='blue')!.hp=0;const s=l.scores();const t=l.teams();const totals={red:0,blue:0};for(const f of l.fighters.filter(f=>!f.bot))totals[f.team]+=s[f.id];expect(totals).toEqual({red:60,blue:48});expect(Object.keys(t)).toHaveLength(3);expect(l.winner()).toBe('red')})
 it('all spawn positions are clear of symmetric cover',()=>{for(const size of [5,10]){const l=make(['a','b'],size);for(const f of l.fighters)for(const o of COVERS)expect(Math.hypot(f.x-o.x,f.y-o.y)).toBeGreaterThan(o.r+.48)}})
 it('rock blocks a snowball before it damages the sheltered player; the clear lane still works',()=>{
  const l=make(['a','b']);const a=l.fighter('a')!,b=l.fighter('b')!
  for(const f of l.fighters)if(f.bot){f.bot=false;f.x=f.team===a.team?-14:14;f.y=8}
  const o=COVERS[0];a.x=o.x-3;a.y=o.y;b.x=o.x+3;b.y=o.y
  expect(l.throw(a.id,1,0,.5)).toBe(true);l.advance(.6)
  expect(b.hp).toBe(3);expect(l.blockedShots).toBe(1);expect(l.shots).toHaveLength(0)
  a.x=-2;a.y=0;b.x=2;b.y=0;a.readyAt=0
  l.advance(SPAWN_GUARD)
  expect(l.throw(a.id,1,0,.25)).toBe(true);l.advance(SPAWN_GUARD+.6);expect(b.hp).toBe(2)
 })
 it('players cannot walk through a rock and can move around it',()=>{
  const l=make(['a','b']);const a=l.fighter('a')!,o=COVERS[0]
  for(const f of l.fighters)if(f.bot){f.bot=false;f.thinkAt=1000}
  a.x=o.x-3;a.y=o.y
  for(let i=0;i<10;i++){l.axis(a.id,1,0);l.advance(l.now+.1)}
  expect(a.x).toBeLessThanOrEqual(o.x-o.r-.48+1e-6)
  for(let i=0;i<8;i++){l.axis(a.id,0,-1);l.advance(l.now+.1)}
  expect(Math.abs(a.y-o.y)).toBeGreaterThan(o.r+.48)
  for(let i=0;i<12;i++){l.axis(a.id,1,0);l.advance(l.now+.1)}
  expect(a.x).toBeGreaterThan(o.x)
 })
 it('bots remain outside cover while moving',()=>{const l=make(['a'],10);for(let t=.1;t<20;t+=.1){l.advance(t);for(const f of l.fighters)if(f.hp)for(const o of COVERS)expect(Math.hypot(f.x-o.x,f.y-o.y)).toBeGreaterThanOrEqual(o.r+.48-1e-6)}})
 it('ends on full elimination and freezes results',()=>{const l=make();for(const f of l.fighters)if(f.team==='red')f.hp=0;l.advance(.1);expect(l.finished).toBe(true);expect(l.winner()).toBe('blue');const c=l.counts();l.advance(60);expect(l.counts()).toEqual(c)})
})
