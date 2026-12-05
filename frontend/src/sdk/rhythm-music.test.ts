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
