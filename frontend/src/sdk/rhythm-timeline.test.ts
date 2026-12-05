import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {describe,it,expect} from 'vitest'
import {BeatTimeline,chooseTrack,extendTimeline,type MusicTrack,type MusicCatalog} from './rhythm-timeline'
const track=(bpm:number,offset:number):MusicTrack=>({id:'A01',file:'A01.mp3',duration:40,bpm,offset,beats:Array.from({length:Math.ceil((40-offset)*bpm/60)},(_,i)=>offset+i*60/bpm).filter(t=>t<40)})
describe('rhythm timeline',()=>{
 it.each([[105,.14],[120,.08],[134,.2]])('tempo and offset %s',(bpm,offset)=>{const t=track(bpm,offset),m=new BeatTimeline(t.beats,bpm);expect(m.beatAt(0)).toBeCloseTo(offset);expect(m.beatAt(.5)).toBeCloseTo(offset+30/bpm);expect(m.beatAt(0,2)).toBeGreaterThanOrEqual(2);const p=extendTimeline(t,45);expect(p.beats.at(-1)).toBeGreaterThan(44.5);expect(p.beats.every((v,i,a)=>i===0||Math.abs(v-a[i-1]-60/bpm)<1e-7)).toBe(true)})
 it('same round selects the same track for all players',()=>{const c={version:1,tracks:[track(120,.1),{...track(105,.2),id:'A02',file:'A02.mp3'}],gamePools:{'018':['A01','A02']}};expect(chooseTrack(c,'018-beat-drummer','r1')).toEqual(chooseTrack(c,'018-beat-drummer','r1'));expect(chooseTrack(c,'018-beat-drummer','r1',1)?.id).toBe('A02')})
 it('aligns distinct events',()=>{const t=track(120,.08),m=new BeatTimeline(t.beats,t.bpm),a=m.align([.5,1.35,2.2,3.05]);expect(new Set(a).size).toBe(4);expect(a.every(v=>t.beats.includes(v))).toBe(true)})
})

const catalog=JSON.parse(readFileSync(resolve('public/media/music/catalog.json'),'utf8')) as MusicCatalog
const measured=(id:string)=>catalog.tracks.find(t=>t.id===id)!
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
