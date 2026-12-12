import {afterEach,describe,expect,it,vi} from 'vitest'
import {RhythmMusic} from './rhythm-music'

afterEach(()=>{
 vi.unstubAllEnvs()
 vi.unstubAllGlobals()
})

describe('optional Gemini rhythm music',()=>{
 const prepare=(flag:string)=>{
  vi.stubEnv('VITE_ENABLE_GEMINI_RHYTHM',flag)
  vi.stubGlobal('AudioContext',class {})
  const fetch=vi.fn().mockResolvedValue({ok:false})
  vi.stubGlobal('fetch',fetch)
  return fetch
 }

 it.each(['false','TRUE','1',''])('does not request assets without an exact opt-in: %s',async flag=>{
  const fetch=prepare(flag)
  await expect(RhythmMusic.load('018-beat-drummer','round',40,1)).resolves.toBeUndefined()
  expect(fetch).not.toHaveBeenCalled()
 })

 it('keeps conductor on the original tempo schedule even with opt-in',async()=>{
  const fetch=prepare('true')
  await expect(RhythmMusic.load('034-conductor','round',40,1)).resolves.toBeUndefined()
  expect(fetch).not.toHaveBeenCalled()
 })

 it.each(['018-beat-drummer','020-copy-clap'])('permits supported games after explicit opt-in: %s',async game=>{
  const fetch=prepare('true')
  await expect(RhythmMusic.load(game,'round',40,1)).resolves.toBeUndefined()
  expect(fetch).toHaveBeenCalledOnce()
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/media\/music\/catalog\.json$/))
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
