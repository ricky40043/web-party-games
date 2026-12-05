export interface MusicTrack { id:string; file:string; bpm:number; offset:number; duration:number; beats:number[] }
export interface MusicCatalog { version:number; tracks:MusicTrack[]; gamePools:Record<string,string[]> }
export function chooseTrack(c:MusicCatalog, game:string, round:string, selected?:number){
 const pool=c.gamePools[game.slice(0,3)]; if(!pool?.length)return
 let hash=2166136261; for(const k of round)hash=Math.imul(hash^k.charCodeAt(0),16777619)
 const i=selected!==undefined&&Number.isInteger(selected)&&selected>=0&&selected<pool.length?selected:(hash>>>0)%pool.length
 const t=c.tracks.find(x=>x.id===pool[i])
 if(t&&/^[A-D]0[1-5]\.mp3$/.test(t.file)&&Number.isFinite(t.bpm)&&t.bpm>0&&Number.isFinite(t.duration)&&t.duration>0&&t.beats.length>=16&&t.beats.every((v,i,a)=>Number.isFinite(v)&&v>=0&&v<t.duration&&(i===0||v>a[i-1])))return t
}
export function extendTimeline(t:MusicTrack,duration:number){
 const beats=t.beats.slice()
 if(duration<=t.duration+.001)return {beats,splice:null}
 const end=Math.floor((beats.length-4)/4)*4,from=4,seam=beats[end],source=beats[from]
 if(source+duration-seam>t.duration)throw Error('Insufficient audio for extension')
 return {beats:[...beats.slice(0,end),...beats.slice(from).map(b=>seam+b-source).filter(b=>b<=duration+.5)],splice:{seam,source}}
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
