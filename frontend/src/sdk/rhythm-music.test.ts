import {afterEach,describe,expect,it,vi} from 'vitest'
import {RhythmMusic} from './rhythm-music'
import {CUSTOM_MP3_TRACKS,CUSTOM_TRACK_OFFSET,CUSTOM_TRACK_RANDOM,LEGACY_TRACK_DEFAULT,musicTrackLabel,pickCustomTrackIndex} from './custom-tracks'

afterEach(()=>{
 vi.unstubAllEnvs()
 vi.unstubAllGlobals()
})

describe('built-in rhythm scores',()=>{
 const prepare=()=>{
  const createBuffer=vi.fn((_channels:number,length:number,sampleRate:number)=>{
   const samples=new Float32Array(length)
   return {getChannelData:()=>samples,length,sampleRate}
  })
  const fetch=vi.fn()
  vi.stubGlobal('fetch',fetch)
  vi.stubGlobal('AudioContext',class {
   destination={}
   createBuffer=createBuffer
   createGain(){return {gain:{value:0},connect:vi.fn(),disconnect:vi.fn()}}
   async close(){}
  })
  return {createBuffer,fetch}
 }

 it('leaves other game soundtracks alone',async()=>{
  const {createBuffer,fetch}=prepare()
  await expect(RhythmMusic.load('017-red-light','test',40,1)).resolves.toBeUndefined()
  expect(createBuffer).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
 })

 it.each([['018-beat-drummer','B02'],['019-kitchen-rhythm','A01'],['033-dance-copy','B04'],
  ['036-sandwich-stack','D02'],['250-tablecloth-pull','D03'],
  ['251-marching-baton','C02'],['265-fruit-skewer-beat','B03'],['296-laundry-rhythm','A04'], ['297-star-voyage','D04']])
 ('attempts random custom MP3 by default for %s and falls back to built-in beat-grid score',async(game,id)=>{
  const {fetch}=prepare()
  const score=await RhythmMusic.load(game,'test',8,1)
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/media\/music\/custom\/.*\.mp3$/))
  expect(score?.track.id).toBe(id)
  expect(score!.beats.length).toBeGreaterThan(10)
  score!.close()
 })

 it('loads legacy built-in score directly without fetching when LEGACY_TRACK_DEFAULT is selected',async()=>{
  const {fetch}=prepare()
  const score=await RhythmMusic.load('018-beat-drummer','test',8,1,LEGACY_TRACK_DEFAULT)
  expect(score?.track.id).toBe('B02')
  expect(fetch).not.toHaveBeenCalled()
  score!.close()
 })

 it('formats track labels and picks deterministic custom track indices',()=>{
  expect(musicTrackLabel('018-beat-drummer',CUSTOM_TRACK_RANDOM)).toContain('隨機新歌')
  expect(musicTrackLabel('018-beat-drummer',LEGACY_TRACK_DEFAULT)).toContain('舊版預設合成曲')
  expect(musicTrackLabel('018-beat-drummer',CUSTOM_TRACK_OFFSET)).toContain('01 Neon Party')
  expect(musicTrackLabel('034-conductor',1)).toContain('歡樂頌')
  expect(musicTrackLabel('035-hotdog-catch',1)).toContain('陽光美式野餐')
  expect(musicTrackLabel('296-laundry-rhythm',0)).toContain('A01')
  const picks=new Set(Array.from({length:40},(_,i)=>pickCustomTrackIndex(`round-${i}`)))
  expect(picks.size).toBeGreaterThan(5)
  for(const p of picks)expect(p).toBeGreaterThanOrEqual(0)
  for(const p of picks)expect(p).toBeLessThan(CUSTOM_MP3_TRACKS.length)
 })

 it('uses the song selected by the host for a shared rhythm score',async()=>{
  prepare()
  const score=await RhythmMusic.load('297-star-voyage','test',8,1,4)
  expect(score?.track.id).toBe('A05')
  score!.close()
 })

 it('gives copy clap a live audio timeline for the call-and-response',async()=>{
  const {createBuffer,fetch}=prepare()
  const score=await RhythmMusic.load('020-copy-clap','test',45,1)
  expect(score?.track.id).toBe('左右拍手組曲')
  expect(score?.beats).toEqual([])
  expect(createBuffer).toHaveBeenCalledWith(1,45*24000,24000)
  expect(fetch).not.toHaveBeenCalled()
  score!.close()
 })
})

describe('rhythm transport lifecycle',()=>{
 it('places guides on the decoded soundtrack sample grid, including subdivisions',()=>{
  const rate = 8000
  const stereo = [new Float32Array(rate * 2), new Float32Array(rate * 2)]
  const ac = { destination: {}, createGain: () => ({ gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }),
   close: vi.fn().mockResolvedValue(undefined) }
  const buffer = { sampleRate: rate, duration: 2, length: rate * 2, numberOfChannels: 2,
   getChannelData: (channel: number) => stereo[channel] }
  const track = { id: 'A01', file: 'A01.mp3', bpm: 120, offset: .1, duration: 2, beats: [.1, .6, 1.1] }
  const music = new RhythmMusic(track, track.beats, ac as unknown as AudioContext, buffer as AudioBuffer, 1, .6)
  music.addGuide([{ t: 350, lane: 0 }, { t: 350, lane: 1 }, { t: 600, lane: 2 }])
  for (const channel of stereo) {
   expect(channel.slice(0, 2800).every(sample => sample === 0)).toBe(true)
   expect(channel.slice(2810, 2920).some(sample => Math.abs(sample) > .03)).toBe(true)
   expect(channel.slice(3400, 4800).every(sample => sample === 0)).toBe(true)
   expect(channel.slice(4810, 4920).some(sample => Math.abs(sample) > .03)).toBe(true)
  }
  music.close()
 })

 it('pauses, resumes, restarts without overlapping sources and closes once',()=>{
  const sources: {stop:ReturnType<typeof vi.fn>;disconnect:ReturnType<typeof vi.fn>;start:ReturnType<typeof vi.fn>;connect:ReturnType<typeof vi.fn>;playbackRate:{value:number}}[]=[]
  const ac={currentTime:0,destination:{},createGain:()=>({gain:{value:0},connect:vi.fn(),disconnect:vi.fn()}),
   createBufferSource:()=>{const s={stop:vi.fn(),disconnect:vi.fn(),start:vi.fn(),connect:vi.fn(),playbackRate:{value:1}};sources.push(s);return s},
   close:vi.fn().mockResolvedValue(undefined)}
  const track={id:'D01',file:'D01.mp3',bpm:120,offset:0,duration:40,beats:[0,.5,1]}
  const music=new RhythmMusic(track,track.beats,ac as unknown as AudioContext,{duration:40} as AudioBuffer,1,.1)
  music.start();ac.currentTime=3;music.pause();expect(music.position()).toBe(3)
  ac.currentTime=10;music.resume();expect(sources[1].start).toHaveBeenCalledWith(10,3)
  music.start();expect(sources[1].stop).toHaveBeenCalledOnce();expect(sources[2].start).toHaveBeenCalledWith(10,0)
  music.close();music.close();expect(sources[2].stop).toHaveBeenCalledOnce();expect(ac.close).toHaveBeenCalledOnce()
 })
})

describe('sample-aligned music for the two phone rhythm games', () => {
 it('renders all selectable scores and both charts on the same ordered beat grid', async () => {
  const { makeRhythmScore } = await import('./rhythm-score')
  const { makeChart: laundryChart } = await import('../games/296-laundry-rhythm/logic')
  const { makeChart: voyageChart } = await import('../games/297-star-voyage/logic')
  let pcm: Float32Array
  const ac = { createBuffer: (_channels: number, length: number) => {
   pcm = new Float32Array(length)
   return { getChannelData: () => pcm, length }
  }} as unknown as AudioContext
  const ids = new Set()
  for (let slot = 0; slot < 20; slot++) {
   const { track } = makeRhythmScore(ac, '296-laundry-rhythm', 'test', 40, slot)
   ids.add(track.id)
   expect(pcm!.length).toBe(960000)
   const grid = new Set(track.beats.map(t => t * 1000).map(Math.round))
   const hasBeat = (t: number) => grid.has(t)
   expect(laundryChart(track.beats, 2).every(n => hasBeat(n.t) && hasBeat(n.end))).toBe(true)
   expect(voyageChart(track.beats, 2).every(n => hasBeat(n.t))).toBe(true)
   for (const at of track.beats.filter(t => t < 39.95)) {
    const start = Math.round(at * 24000)
    const onset = pcm!.subarray(start + 30, start + 216)
    expect(Math.max(...onset) - Math.min(...onset)).toBeGreaterThan(.28)
   }
  }
  expect(ids.size).toBe(20)
 })

 it('uses the speaker output timestamp and preserves the position across pauses', () => {
  let perf = 1000
  const spy = vi.spyOn(performance, 'now').mockImplementation(() => perf)
  const ac = {
   state: 'running', currentTime: 1, destination: {},
   getOutputTimestamp: () => ({ contextTime: ac.currentTime - .09, performanceTime: perf - 10 }),
   createGain: () => ({ gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }),
   createBufferSource: () => ({ stop: vi.fn(), disconnect: vi.fn(), start: vi.fn(), connect: vi.fn(), playbackRate: { value: 1 } }),
   close: vi.fn().mockResolvedValue(undefined)
  }
  const track = { id: 'A01', file: '', bpm: 120, offset: 0, duration: 40, beats: [0, .5, 1] }
  const music = new RhythmMusic(track, track.beats, ac as unknown as AudioContext, { duration: 40 } as AudioBuffer, 1, 1, null, true)
  try {
   music.start()
   expect(music.position()).toBe(0)
   perf = 1400; ac.currentTime = 1.4
   expect(music.position()).toBeCloseTo(.32)
   music.pause()
   perf = 2000; ac.currentTime = 2
   expect(music.position()).toBeCloseTo(.32)
   music.resume()
   perf = 2180; ac.currentTime = 2.18
   expect(music.position()).toBeCloseTo(.42)
  } finally {
   music.close()
   spy.mockRestore()
  }
 })
})
