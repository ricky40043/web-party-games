import {audioSettings} from '@/sdk/audio'
import type { Note } from './logic'

/** Short local confirmation. The music stays on the host, so several phones
 * in a room never play slightly different copies of the backing track. */
export class VoyageHits {
  private ac?: AudioContext
  private samples = new Map<number,AudioBuffer>()
  private last = -Infinity

  unlock() {
    try {
      this.ac ??= new AudioContext({ latencyHint:'interactive' })
      if (this.ac.state !== 'running') void this.ac.resume().catch(()=>{})
    } catch { /* Visual feedback still works without Web Audio. */ }
  }

  play(note:Note) {
    const ac=this.ac
    if (!ac || ac.state!=='running' || !audioSettings.effectiveVolume || ac.currentTime-this.last<.033) return
    this.last=ac.currentTime
    const pitch=note.kind==='rotate'?480:note.kind==='catch'?1120:note.kind==='tap'?810:970
    let buffer=this.samples.get(pitch)
    if (!buffer) {
      buffer=ac.createBuffer(1,Math.ceil(.075*ac.sampleRate),ac.sampleRate)
      const pcm=buffer.getChannelData(0)
      for(let i=0;i<pcm.length;i++){
        const t=i/ac.sampleRate
        const phase=2*Math.PI*pitch*t
        pcm[i]=Math.min(1,t*1200)*Math.exp(-90*t)*(Math.sin(phase)+.48*Math.sin(phase*2.32))
      }
      this.samples.set(pitch,buffer)
    }
    const source=ac.createBufferSource(), gain=ac.createGain()
    source.buffer=buffer
    gain.gain.value=.15*audioSettings.effectiveVolume
    source.connect(gain).connect(ac.destination)
    source.start()
  }

  dispose() {
    void this.ac?.close().catch(()=>{})
    this.ac=undefined
    this.samples.clear()
  }
}
