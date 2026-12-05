import {audioSettings} from './audio'
import {BeatTimeline,chooseTrack,extendTimeline,type MusicCatalog,type MusicTrack} from './rhythm-timeline'
export class RhythmMusic extends BeatTimeline{
 private source:AudioBufferSourceNode|null=null
 private anchor=0
 private offset=0
 private running=false
 private stopped=false
 private closed=false
 private button:HTMLButtonElement|null=null
 private unsub:()=>void
 private gain:GainNode
 constructor(readonly track:MusicTrack,beats:number[],private ac:AudioContext,private buffer:AudioBuffer,private rate:number,private level:number,readonly firstPlayableBeat:number|null=null){
  super(beats,track.bpm);this.gain=ac.createGain();this.gain.connect(ac.destination);this.unsub=audioSettings.subscribe(()=>this.sync());this.sync()
 }
 private sync(){this.gain.gain.value=audioSettings.effectiveVolume*this.level}
 static async load(game:string,round:string,duration:number,timeScale:number,selected?:number){
  // Staged assets must not change production gameplay without explicit opt-in.
  if(import.meta.env.VITE_ENABLE_GEMINI_RHYTHM!=='true')return
  // 034's original 90→120 BPM progression needs its own synchronized tempo map.
  if(!['018','019','020','033','035','036','250','251','265'].includes(game.slice(0,3)))return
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
 async unlock(stage:HTMLElement):Promise<boolean>{
  if(this.closed)return false;if(this.ac.state==='running')return true
  await Promise.race([this.ac.resume().catch(()=>{}),new Promise<void>(r=>setTimeout(r,200))])
  if(this.closed)return false;if((this.ac.state as string)==='running')return true
  return new Promise(resolve=>{const b=document.createElement('button');this.button=b;b.textContent='點擊啟用音樂並開始遊戲';b.style.cssText='position:absolute;z-index:100;left:50%;top:50%;transform:translate(-50%,-50%);padding:20px 32px;font-size:24px;color:white;background:#334155;border:2px solid white;border-radius:12px';b.onclick=()=>{void this.ac.resume().then(()=>{if(this.ac.state==='running'){b.remove();this.button=null;resolve(!this.closed)}}).catch(()=>{})};stage.appendChild(b)})
 }
 private stopSource(){if(this.source){try{this.source.stop()}catch{/* already stopped */}this.source.disconnect();this.source=null}}
 start(){this.offset=0;this.stopped=false;this.resume()}
 position(){return this.offset+(this.running?Math.max(0,this.ac.currentTime-this.anchor)*this.rate:0)}
 pause(){if(!this.running)return;this.offset=this.position();this.running=false;this.stopSource()}
 resume(){if(this.running||this.closed)return;this.anchor=this.ac.currentTime;this.running=true;if(!this.stopped&&this.offset<this.buffer.duration){const s=this.ac.createBufferSource();s.buffer=this.buffer;s.playbackRate.value=this.rate;s.connect(this.gain);s.start(this.anchor,this.offset);this.source=s}}
 stop(){this.stopped=true;this.stopSource()}
 close(){this.closed=true;this.button?.remove();this.stop();this.unsub();void this.ac.close().catch(()=>{})}
}
