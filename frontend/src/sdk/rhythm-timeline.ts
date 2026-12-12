export interface MusicTrack { id:string; file:string; bpm:number; offset:number; duration:number; beats:number[] }
export interface MusicCatalog { version:number; tracks:MusicTrack[]; gamePools:Record<string,string[]> }
export function chooseTrack(c:MusicCatalog, game:string, round:string, selected?:number){
 const pool=(game.startsWith('296-')||game.startsWith('297-'))?c.tracks.map(t=>t.id):c.gamePools[game.slice(0,3)]; if(!pool?.length)return
 let hash=2166136261; for(const k of round)hash=Math.imul(hash^k.charCodeAt(0),16777619)
 const i=selected!==undefined&&Number.isInteger(selected)&&selected>=0&&selected<pool.length?selected:(hash>>>0)%pool.length
 const t=c.tracks.find(x=>x.id===pool[i])
 if(t&&/^[A-D]0[1-5]\.mp3$/.test(t.file)&&Number.isFinite(t.bpm)&&t.bpm>0&&Number.isFinite(t.duration)&&t.duration>0&&t.beats.length>=16&&t.beats.every((v,i,a)=>Number.isFinite(v)&&v>=0&&v<t.duration&&(i===0||v>a[i-1])))return t
}
// Playback/chart corrections live apart from the measured source catalog.
// The loop choices are candidates for the opt-in QA build, not release approval.
const INTRO_BEATS_TO_SKIP: Readonly<Record<string,number>> = {A03:4,A05:1}
const QA_SPLICES: Readonly<Record<string,{end:number;from:number}>> = {
 D03:{end:60,from:24}, D05:{end:64,from:20},
}

export function extendTimeline(t:MusicTrack,duration:number){
 const sourceBeats=t.beats
 const skip=INTRO_BEATS_TO_SKIP[t.id]??0
 const beats=sourceBeats.slice(skip)
 if(beats.length<2)throw Error('Insufficient playable chart beats')
 const firstPlayableBeat=skip>0?beats[0]:null
 if(duration<=t.duration+.001)return {beats,splice:null,firstPlayableBeat}
 const {end,from}=QA_SPLICES[t.id]??{end:Math.floor((sourceBeats.length-4)/4)*4,from:4}
 if(!Number.isInteger(end)||!Number.isInteger(from)||from<skip||end<=from||end>=sourceBeats.length||end%4!==from%4)throw Error('Invalid rhythm splice')
 const seam=sourceBeats[end],source=sourceBeats[from]
 if(source+duration-seam>t.duration)throw Error('Insufficient audio for extension')
 // Keep the destination seam once, exactly at the shared audio/cue boundary.
 const loop=sourceBeats.slice(from+1).map(b=>seam+(b-source)).filter(b=>b<=duration+.5)
 return {beats:[...sourceBeats.slice(skip,end),seam,...loop],splice:{seam,source},firstPlayableBeat}
}
export class BeatTimeline{
 constructor(readonly beats:readonly number[],readonly bpm:number){}
 indexAt(t:number){let l=0,h=this.beats.length;while(l<h){const m=(l+h)>>>1;if(this.beats[m]<=t)l=m+1;else h=m}return l-1}
 beatAt(i:number,lead=0){const p=Math.max(0,this.indexAt(lead-1e-7)+1)+i,l=Math.floor(p);const v=(j:number)=>this.beats[j]??(j<0?this.beats[0]+j*60/this.bpm:this.beats[this.beats.length-1]+(j-this.beats.length+1)*60/this.bpm);return v(l)+(v(l+1)-v(l))*(p-l)}
 phase(t:number){const i=this.indexAt(t);if(i<0)return 0;const a=this.beats[i],b=this.beats[i+1]??a+60/this.bpm;return Math.max(0,Math.min(1,(t-a)/(b-a)))}
 pulse(t:number,width=.18){const i=this.indexAt(t);return i<0?0:Math.max(0,1-(t-this.beats[i])/width)}
 nearest(t:number){const i=this.indexAt(t);if(i<0)return this.beats[0];const n=this.beats[i+1];return n!==undefined&&n-t<t-this.beats[i]?n:this.beats[i]}
 align(events:readonly number[]){let prev=-1;return events.map(t=>{let i=Math.max(prev+1,this.indexAt(t));if(i+1<this.beats.length&&Math.abs(this.beats[i+1]-t)<Math.abs(this.beats[i]-t))i++;if(i>=this.beats.length)throw Error('Insufficient chart beats');prev=i;return this.beats[i]})}
}
