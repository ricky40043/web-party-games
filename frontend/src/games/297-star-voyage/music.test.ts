import { it, expect } from 'vitest'
import { makeRhythmScore } from '../../sdk/rhythm-score'
import { makeChart } from './logic'

it('renders a stereo score with a transient on each gesture and tail, without clipping', () => {
  const channels: Float32Array[] = []
  const ac = {createBuffer: (count:number,length:number,rate:number) => {
    expect(count).toBe(2)
    for(let i=0;i<count;i++) channels.push(new Float32Array(length))
    return {getChannelData:(i:number)=>channels[i], sampleRate:rate, length}
  }} as unknown as AudioContext
  const {buffer,track}=makeRhythmScore(ac,'297-star-voyage','test',43)
  const [l,r]=channels
  expect(l.some((v,i)=>Math.abs(v-r[i])>.05)).toBe(true)
  for(const ch of channels) {
    expect(ch.every(v=>Number.isFinite(v)&&Math.abs(v)<1)).toBe(true)
    for(const n of makeChart(track.beats).flatMap(n=>n.end?[n.t,n.end]:[n.t])) {
      const i=Math.round(n*buffer.sampleRate/1000)
      const hit=ch.subarray(i,i+Math.round(buffer.sampleRate*.012))
      expect(Math.max(...hit)-Math.min(...hit)).toBeGreaterThan(.36)
    }
    expect(ch.subarray(buffer.sampleRate*41).every(v=>v===0)).toBe(true)
  }
})
