import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {describe,it,expect} from 'vitest'
import {BeatTimeline,chooseTrack,extendTimeline,type MusicTrack,type MusicCatalog} from './rhythm-timeline'
import { generateChart as drumChart, LEAD_MS as drumLead } from '@/games/018-beat-drummer/logic'
import { generateChart as kitchenChart, LEAD_MS as kitchenLead } from '@/games/019-kitchen-rhythm/logic'
import { generateChart as danceChart, LEAD_MS as danceLead } from '@/games/033-dance-copy/logic'
import { generateChart as hotdogChart } from '@/games/035-hotdog-catch/logic'
import { generateChart as sandwichChart } from '@/games/036-sandwich-stack/logic'
import { Logic as Tablecloth } from '@/games/250-tablecloth-pull/logic'
import { Logic as March } from '@/games/251-marching-baton/logic'
import { Logic as Skewer } from '@/games/265-fruit-skewer-beat/logic'
const track=(bpm:number,offset:number):MusicTrack=>({id:'A01',file:'A01.mp3',duration:40,bpm,offset,beats:Array.from({length:Math.ceil((40-offset)*bpm/60)},(_,i)=>offset+i*60/bpm).filter(t=>t<40)})
describe('rhythm timeline',()=>{
 it.each([[105,.14],[120,.08],[134,.2]])('tempo and offset %s',(bpm,offset)=>{const t=track(bpm,offset),m=new BeatTimeline(t.beats,bpm);expect(m.beatAt(0)).toBeCloseTo(offset);expect(m.beatAt(.5)).toBeCloseTo(offset+30/bpm);expect(m.beatAt(0,2)).toBeGreaterThanOrEqual(2);const p=extendTimeline(t,45);expect(p.beats.at(-1)).toBeGreaterThan(44.5);expect(p.beats.every((v,i,a)=>i===0||Math.abs(v-a[i-1]-60/bpm)<1e-7)).toBe(true)})
 it('same round selects the same track for all players',()=>{const c={version:1,tracks:[track(120,.1),{...track(105,.2),id:'A02',file:'A02.mp3'}],gamePools:{'018':['A01','A02']}};expect(chooseTrack(c,'018-beat-drummer','r1')).toEqual(chooseTrack(c,'018-beat-drummer','r1'));expect(chooseTrack(c,'018-beat-drummer','r1',1)?.id).toBe('A02')})
 it('aligns distinct events',()=>{const t=track(120,.08),m=new BeatTimeline(t.beats,t.bpm),a=m.align([.5,1.35,2.2,3.05]);expect(new Set(a).size).toBe(4);expect(a.every(v=>t.beats.includes(v))).toBe(true)})
})

const catalog=JSON.parse(readFileSync(resolve('public/media/music/catalog.json'),'utf8')) as MusicCatalog
const measured=(id:string)=>catalog.tracks.find(t=>t.id===id)!
const random = () => .42
const pair = ['p1', 'p2']
const gameplayCharts: Record<string, { duration: number; targets: (grid: BeatTimeline) => number[] }> = {
 '018': { duration: 40, targets: grid => drumChart(random, undefined, b => grid.beatAt(b, drumLead / 1000) * 1000).map(n => n.t / 1000) },
 '019': { duration: 40, targets: grid => kitchenChart(random, undefined, b => grid.beatAt(b, kitchenLead / 1000) * 1000).map(n => n.t / 1000) },
 '033': { duration: 45, targets: grid => danceChart(random, undefined, b => grid.beatAt(b, danceLead / 1000) * 1000).map(n => n.t / 1000) },
 '035': { duration: 40, targets: grid => hotdogChart(random, 40, b => grid.beatAt(b) * 1000).map(n => n.t / 1000) },
 '036': { duration: 40, targets: grid => sandwichChart(random, 40, b => grid.beatAt(b) * 1000).map(n => n.t / 1000) },
 '250': { duration: 36, targets: grid => {
   const game = new Tablecloth(pair, random, 36, t => grid.nearest(t))
   return Array.from({ length: 12 }, (_, i) => game.target(i))
  } },
 '251': { duration: 36, targets: grid => new March(pair, random, 36, t => grid.align(t)).beats.map(b => b.at) },
 '265': { duration: 36, targets: grid => new Skewer(pair, random, 36, t => grid.align(t)).beats },
}
describe('complete MP3 chart pools',()=>{
 it.each(Object.entries(gameplayCharts).flatMap(([id, game]) => catalog.gamePools[id].map(track => [id, track, game] as const)))(
  '%s with %s uses available audio beats or subdivisions for every target',(_id,track,game)=>{
   const source = measured(track)
   const { beats } = extendTimeline(source, game.duration)
   const grid = new BeatTimeline(beats, source.bpm)
   const subdivisions = beats.flatMap((beat, i) => i + 1 < beats.length ? [beat, (beat + beats[i + 1]) / 2] : [beat])
   const targets = game.targets(grid)
   expect(targets.length).toBeGreaterThan(10)
   expect(targets.every(t => t >= beats[0] - .001 && t < game.duration)).toBe(true)
   expect(targets.every(t => subdivisions.some(beat => Math.abs(t - beat) <= .001))).toBe(true)
  },
 )
})
describe('measured track corrections (opt-in only)',()=>{
 it.each([['A03',4,1.9758],['A05',1,.5338]])('uses the audible portion of %s without changing the measured grid',(id,skip,first)=>{
  const source=measured(id), original=source.beats.slice()
  for(const duration of [40,45]){
   const plan=extendTimeline(source,duration), timeline=new BeatTimeline(plan.beats,source.bpm)
   expect(plan.firstPlayableBeat).toBe(first)
   expect(timeline.beatAt(0)).toBe(first)
   expect(timeline.indexAt(first-.001)).toBe(-1)
   expect(timeline.pulse(first-.001)).toBe(0)
   expect(plan.beats.slice(0,8)).toEqual(original.slice(skip,skip+8))
  }
  expect(source.beats).toEqual(original)
 })
 it.each([['D03',60,24],['D05',64,20]])('preserves phase, time and one seam beat in the provisional %s extension',(id,end,from)=>{
  const source=measured(id), b=source.beats, seam=b[end], entry=b[from]
  expect(extendTimeline(source,40).splice).toBeNull()
  const plan=extendTimeline(source,45)
  expect(plan.splice).toEqual({seam,source:entry})
  expect(from%4).toBe(end%4)
  expect(entry+45-seam).toBeLessThan(40)
  expect(plan.beats.filter(t=>t===seam)).toHaveLength(1)
  expect(plan.beats.slice(0,end)).toEqual(b.slice(0,end))
  expect(plan.beats[end+1]-seam).toBeCloseTo(b[from+1]-entry,9)
  expect(plan.beats.at(-1)).toBeGreaterThan(44.5)
  expect(plan.beats.every((v,i,a)=>i===0||v>a[i-1])).toBe(true)
  expect(()=>extendTimeline(source,80)).toThrow('Insufficient audio')
 })
})
