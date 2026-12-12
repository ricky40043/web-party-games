import {audioSettings} from './audio'
import {BeatTimeline,chooseTrack,extendTimeline,type MusicCatalog,type MusicTrack} from './rhythm-timeline'
import { rhythmGuide } from './rhythm-clock'
export class RhythmMusic extends BeatTimeline{
 private source:AudioBufferSourceNode|null=null
 private anchor=0
 private silent=false
 private offset=0
 private running=false
 private stopped=false
 private closed=false
 private button:HTMLButtonElement|null=null
 private finishUnlock:((ok:boolean)=>void)|null=null
 private unsub:()=>void
 private gain:GainNode
 constructor(readonly track:MusicTrack,beats:number[],private ac:AudioContext,private buffer:AudioBuffer,private rate:number,private level:number,readonly firstPlayableBeat:number|null=null){
  super(beats,track.bpm);this.gain=ac.createGain();this.gain.connect(ac.destination);this.unsub=audioSettings.subscribe(()=>this.sync());this.sync()
 }
 private sync(){this.gain.gain.value=audioSettings.effectiveVolume*this.level}
 /** Mix the brief guide into the decoded track so it shares the source sample clock. */
 addGuide(notes: readonly { t: number; lane: number }[]) {
  if (this.running || this.closed) return
  const rate = this.buffer.sampleRate
  for (const cue of rhythmGuide(notes)) {
   const at = Math.round(cue.t * rate / 1000)
   if (at < 0 || at >= this.buffer.length) continue
   const length = Math.min(Math.round(rate * cue.dur), this.buffer.length - at)
   const tone = Float32Array.from({ length }, (_, i) => {
    const envelope = Math.min(1, i / (rate * .003)) * (1 - i / length) ** 2
    return Math.sin(2 * Math.PI * cue.freq * i / rate) * cue.vol * envelope
   })
   for (let ch = 0; ch < this.buffer.numberOfChannels; ch++) {
    const samples = this.buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) samples[at + i] = Math.max(-1, Math.min(1, samples[at + i] + tone[i]))
   }
  }
 }
 useSilentClock() { this.silent = true }
 private clock() { return this.silent ? performance.now() / 1000 : this.ac.currentTime }
 static async load(game:string,round:string,duration:number,timeScale:number,selected?:number){
  // Staged assets must not change production gameplay without explicit opt-in.
  if(!game.startsWith('296-')&&!game.startsWith('297-')&&import.meta.env.VITE_ENABLE_GEMINI_RHYTHM!=='true')return
  // 034's original 90→120 BPM progression needs its own synchronized tempo map.
  if(!['018','019','020','033','035','036','250','251','265','296','297'].includes(game.slice(0,3)))return
  const Ctor=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
  if(!Ctor)return
  let ac:AudioContext|undefined
  try{
   const base=import.meta.env.BASE_URL+'media/music/',r=await fetch(base+'catalog.json');if(!r.ok)return
   const t=chooseTrack(await r.json() as MusicCatalog,game,round,selected);if(!t)return
   const f=await fetch(base+t.file);if(!f.ok)return
   ac=new Ctor();const decoded=await ac.decodeAudioData(await f.arrayBuffer())
   if(Math.abs(decoded.duration-t.duration)>.12)throw Error('Music duration mismatch')
   const plan=extendTimeline(t,duration);let buffer=decoded
   if(plan.splice){
    const sr=decoded.sampleRate,n=Math.ceil(duration*sr),seam=Math.round(plan.splice.seam*sr),from=Math.round(plan.splice.source*sr),fade=Math.min(Math.round(sr*.025),from,seam)
    if(seam>decoded.length||from+n-seam>decoded.length)throw Error('Decoded audio too short for extension')
    buffer=ac.createBuffer(decoded.numberOfChannels,n,sr)
    for(let ch=0;ch<decoded.numberOfChannels;ch++){const input=decoded.getChannelData(ch),out=buffer.getChannelData(ch);out.set(input.subarray(0,seam));out.set(input.subarray(from,from+n-seam),seam);for(let i=0;i<fade;i++){const f=(i+1)/fade;out[seam-fade+i]=out[seam-fade+i]*(1-f)+input[from-fade+i]*f}}
   }
   return new RhythmMusic(t,plan.beats,ac,buffer,1/timeScale,game.startsWith('020-')?.10:.62,plan.firstPlayableBeat)
  }catch(e){if(ac)void ac.close().catch(()=>{});console.warn('Rhythm audio unavailable; original soundtrack retained',e);return}
 }
 async unlock(stage:HTMLElement,allowSkip=false):Promise<boolean>{
  if(this.closed)return false;if(this.ac.state==='running')return true
  await Promise.race([this.ac.resume().catch(()=>{}),new Promise<void>(r=>setTimeout(r,200))])
  if(this.closed)return false;if((this.ac.state as string)==='running')return true
  return new Promise(resolve=>{
   const panel=document.createElement('div');panel.style.cssText='position:absolute;z-index:100;left:50%;top:50%;transform:translate(-50%,-50%);display:grid;gap:12px;padding:20px;background:#334155;color:white;border-radius:12px'
   const b=document.createElement('button');this.button=b;b.textContent='點擊啟用音樂並開始遊戲';b.dataset.testid='rhythm-unlock'
   const skip=document.createElement('button');skip.textContent='靜音開始遊戲';skip.dataset.testid='rhythm-skip'
   const finish=(ok:boolean)=>{panel.remove();this.button=null;this.finishUnlock=null;resolve(ok)}
   this.finishUnlock=finish
   b.onclick=()=>{void this.ac.resume().then(()=>{if(!this.closed&&this.ac.state==='running')this.finishUnlock?.(true)}).catch(()=>{})}
   skip.onclick=()=>this.finishUnlock?.(false)
   panel.append(b);if(allowSkip)panel.append(skip);stage.appendChild(panel)
  })
 }
 private stopSource(){if(this.source){try{this.source.stop()}catch{/* already stopped */}this.source.disconnect();this.source=null}}
 private outputDelay() {
  if (this.silent) return 0
  const ac = this.ac as AudioContext & { outputLatency?: number; baseLatency?: number }
  const out = Number.isFinite(ac.outputLatency) ? Math.max(0, ac.outputLatency!) : 0
  const base = Number.isFinite(ac.baseLatency) ? Math.max(0, ac.baseLatency!) : 0
  return Math.min(0.25, out + base)
 }
 start(){if(this.closed)return;this.stopSource();this.running=false;this.offset=0;this.stopped=false;this.resume()}
 position(){return Math.max(0,this.offset+(this.running?Math.max(0,this.clock()-this.anchor-this.outputDelay())*this.rate:0))}
 pause(){if(!this.running)return;this.offset=this.position();this.running=false;this.stopSource()}
 resume(){if(this.running||this.closed)return;this.anchor=this.clock();this.running=true;if(!this.silent&&!this.stopped&&this.offset<this.buffer.duration){const s=this.ac.createBufferSource();s.buffer=this.buffer;s.playbackRate.value=this.rate;s.connect(this.gain);s.start(this.anchor,this.offset);this.source=s}}
 stop(){this.stopped=true;this.stopSource()}
 close(){if(this.closed)return;this.closed=true;this.finishUnlock?.(false);this.button?.remove();this.pause();this.stop();this.gain.disconnect();this.unsub();void this.ac.close().catch(()=>{})}
}
