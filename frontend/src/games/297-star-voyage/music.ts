import { firstPlayableIndex, makeChart } from './logic'
import type { MusicTrack } from '../../sdk/rhythm-timeline'

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const wave = (cycles:number) => Math.sin(2 * Math.PI * cycles)
// Original minor-key synth theme. Each phrase starts at the first playable
// downbeat, so the count-in works for all twenty tempos and song choices.
const chords = [[0,3,7,14], [-4,0,3,7], [-9,-5,-2,3], [-2,2,5,10], [-5,-2,2,7]]
const changes = [
  [0,1,2,3, 0,1,4,3], [1,2,0,3, 1,4,0,3],
  [0,4,1,3, 2,3,1,4], [0,1,3,4, 1,3,2,0],
]
const hooks = [
  [7,10,12,15,14,12,10,7, 3,7,10,12,7,5,3,2],
  [12,14,15,19,17,15,14,10, 12,7,10,14,12,10,7,3],
  [3,5,7,10,12,10,7,5, 3,7,5,2,0,3,5,7],
  [12,19,17,15,14,12,10,7, 10,12,15,17,14,10,12,12],
]

export function renderVoyage(ac: AudioContext, track: MusicTrack, slot: number) {
  const rate = 32000
  const buffer = ac.createBuffer(2, Math.ceil(track.duration * rate), rate)
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1)
  const beats = track.beats.filter(t => t < 40)
  const step = 60 / track.bpm
  const first = firstPlayableIndex(beats)
  const root = 45 + slot % 5
  const family = Math.floor(slot/5)
  let seed = 0x4a2947
  const noise = () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  function mix(at:number, duration:number, pan:number, voice:(t:number)=>number) {
    const start = Math.round(at*rate)
    const len = Math.min(left.length-start, Math.round(duration*rate))
    for (let i=0; i<len; i++) {
      const s = voice(i/rate) * Math.min(1, i/(rate*.001), (len-i-1)/(rate*.008))
      left[start+i] += s * (1-pan)
      right[start+i] += s * (1+pan)
    }
  }
  const pluck = (at:number, pitch:number, level:number, pan:number) => {
    const f=hz(pitch)
    mix(at,step*1.18,pan,t=>{
      const x = f*t
      return level*Math.exp(-6*t)*(wave(x)+.37*wave(x*1.004)+.28*wave(2*x)*Math.exp(-9*t)+.16*wave(3*x))
    })
  }
  for (const [i,at] of beats.entries()) {
    const b=i-first
    const phase=Math.max(0,Math.floor(b/16))
    const bar=Math.max(0,Math.floor(b/4))
    const chord=chords[changes[family][bar%8]]
    const ending=at>38.5
    // Kick with a short upper transient that survives small phone speakers.
    mix(at,.29,0,t=>.43*Math.exp(-15*t)*wave(53*t+1.55*(1-Math.exp(-68*t)))
      + .14*Math.exp(-125*t)*(wave(960*t)+.7*noise()))
    if (ending) {
      if (beats[i-1]<=38.5) pluck(at,root+24,.18,0)
      continue
    }
    if (b%2!==0) {
      mix(at,.16,0,t=>Math.exp(-26*t)*(.14*wave(196*t)+.2*noise()))
      mix(at+.018,.14,.27,t=>.13*noise()*Math.exp(-25*t))
    }
    if (b < 0) {
      pluck(at,root+12+chord[i%4],.07,i%2 ? .3 : -.3)
      continue
    }
    mix(at+step*.5,.105,b%2 ? .4 : -.4,t=>.085*noise()*Math.exp(-45*t))
    if (b%4===0) {
      chord.forEach((interval,k)=>{
        const f=hz(root+12+interval)
        mix(at,step*4.1,(k-1.5)*.32,t=>.041*Math.min(1,t*9)*Math.exp(-.64*t)*
          (.55*wave(t*f)+.45*wave(t*f*1.006)+.22*wave(t*f*2)))
      })
    }
    const bass=hz(root+chord[0]-12+(b%4===3?7:0))
    mix(at,step*.93,0,t=>.16*Math.min(1,t*12)*Math.exp(-2.1*t)*
      (wave(bass*t)+.51*wave(2*bass*t)+.21*wave(3*bass*t)))
    const pitch = root+12+hooks[(phase+family)%4][b%16]
    pluck(at,pitch,b%4===0 ? .135 : .099,b%2 ? .14 : -.14)
    if (phase!==2 && (b%4===1 || b%4===3 || phase===3)) {
      pluck(at+step*.5,root+24+chord[(b+bar)%4],.054,b%4===1 ? -.44 : .44)
    }
    if (phase!==0 && b%4===3) pluck(at+step*.75,pitch+12,.032,.33)
  }
  // Directional sweeps land on the same sample as the kick. They indicate an
  // approaching action without playing a fake hit when the player misses.
  for (const note of makeChart(beats)) {
    if (note.kind!=='rotate' && note.kind!=='catch') continue
    const turn=note.kind==='rotate'
    const pan=turn ? note.dir!*.67 : Math.cos(note.angle*Math.PI/180)*.44
    const span=step*(turn ? .78 : .5)
    mix(note.t/1000-span,span,pan,t=>{
      const u=t/span
      return u*u*((turn ? .058 : .026)*noise()+.025*wave(t*(200+350*u)))
    })
    pluck(note.t/1000,root+(turn ? 31 : 24),.075,pan)
  }
  // A quiet dotted echo, high headroom and a clean decay before the results.
  for (let i=left.length-1, d=Math.round(step*.75*rate);i>=0;i--) {
    const fade=Math.min(1,Math.max(0,(40-i/rate)*2.5))
    const l=left[i]+(i>=d ? .087*right[i-d]:0)
    const r=right[i]+(i>=d ? .087*left[i-d]:0)
    left[i]=Math.tanh(l*1.32)*fade
    right[i]=Math.tanh(r*1.32)*fade
  }
  return buffer
}
