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
