import {describe,it,expect} from 'vitest'
import {BeatTimeline,chooseTrack,extendTimeline,type MusicTrack} from './rhythm-timeline'
const track=(bpm:number,offset:number):MusicTrack=>({id:'A01',file:'A01.mp3',duration:40,bpm,offset,beats:Array.from({length:Math.ceil((40-offset)*bpm/60)},(_,i)=>offset+i*60/bpm).filter(t=>t<40)})
describe('rhythm timeline',()=>{
 it.each([[105,.14],[120,.08],[134,.2]])('tempo and offset %s',(bpm,offset)=>{const t=track(bpm,offset),m=new BeatTimeline(t.beats,bpm);expect(m.beatAt(0)).toBeCloseTo(offset);expect(m.beatAt(.5)).toBeCloseTo(offset+30/bpm);expect(m.beatAt(0,2)).toBeGreaterThanOrEqual(2);const p=extendTimeline(t,45);expect(p.beats.at(-1)).toBeGreaterThan(44.5);expect(p.beats.every((v,i,a)=>i===0||Math.abs(v-a[i-1]-60/bpm)<1e-7)).toBe(true)})
 it('same round selects the same track for all players',()=>{const c={version:1,tracks:[track(120,.1),{...track(105,.2),id:'A02',file:'A02.mp3'}],gamePools:{'018':['A01','A02']}};expect(chooseTrack(c,'018-beat-drummer','r1')).toEqual(chooseTrack(c,'018-beat-drummer','r1'));expect(chooseTrack(c,'018-beat-drummer','r1',1)?.id).toBe('A02')})
 it('aligns distinct events',()=>{const t=track(120,.08),m=new BeatTimeline(t.beats,t.bpm),a=m.align([.5,1.35,2.2,3.05]);expect(new Set(a).size).toBe(4);expect(a.every(v=>t.beats.includes(v))).toBe(true)})
})
