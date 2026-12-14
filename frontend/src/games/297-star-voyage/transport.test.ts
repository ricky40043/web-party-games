import {expect, it} from 'vitest'
import { VoyageTransport } from './transport'

it('slews through clock jitter without a backwards step, preserves input time and pauses exactly',()=>{
  const clock = new VoyageTransport()
  const sample = { serverMs:10000,songMs:4000,timeScale:1,paused:false }
  expect(clock.frame(sample,10000,100)).toBe(4000)
  expect(clock.frame({...sample,songMs:3970},10016,116)).toBeGreaterThan(4014)
  expect(clock.event(105)).toBeCloseTo(4005, -1)
  expect(clock.frame({...sample,paused:true},10050,150)).toBe(4000)
  expect(clock.frame({...sample,paused:true},10600,700)).toBe(4000)
  expect(clock.frame({...sample,serverMs:10500,timeScale:2},10700,800)).toBe(4100)
  expect(clock.event(760)).toBe(4080)
})

it('follows local audible playback through a stalled audio device and never rewinds on a late network correction',()=>{
  const sample={serverMs:0,songMs:0,timeScale:1,paused:false}
  const local=new VoyageTransport()
  expect(local.frame(sample,24587,24587,0,24.587)).toBe(24587)
  expect(local.frame(sample,24976,24976,0,24.587)).toBe(24587)
  expect(local.frame(sample,24992,24992,0,24.603)).toBe(24603)
  const remote=new VoyageTransport()
  remote.frame(sample,25542,25542)
  expect(remote.frame({...sample,serverMs:370},25556,25556)).toBe(25542)
  expect(remote.frame({...sample,serverMs:370},25573,25573)).toBe(25542)
  expect(remote.frame({...sample,serverMs:370},25946,25946)).toBe(25576)
})
