import { nearest } from '@/sdk/nearest'
import {RivalRound,dist} from '@/sdk/round-186-base'
export class Logic extends RivalRound {
 parcels:{x:number;z:number;owner:string|null;gone:boolean}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly extraParcels=24){super(ids,random,duration);for(let i=0;i<this.extraParcels+ids.length*2;i++){const a=i*2.399963,r=3.9*Math.sqrt((i+.5)/(this.extraParcels+ids.length*2));this.parcels.push({x:Math.cos(a)*r,z:Math.sin(a)*r,owner:null,gone:false})}this.players[this.solo].x=-5;this.crew.forEach((id,i)=>{this.players[id].x=5;this.players[id].z=(i-(this.crew.length-1)/2)*1.1})}
 held(id:string){return this.parcels.filter(q=>!q.gone&&q.owner===id)}
 deliver(id:string){const p=this.players[id],held=this.held(id);for(const q of held){q.gone=true;p.score++}return held.length>0}
 press(id:string,now:number){if(id!==this.solo||!this.can(id,now,.35))return false;const p=this.players[id];if(p.x<=-4.5){if(!this.deliver(id))return false;p.last=now;return true}if(this.held(id).length>=2)return false;const candidates=this.parcels.filter(q=>!q.gone&&q.owner!==id&&dist(q.owner?this.players[q.owner]:q,p)<=1.15).sort((a,b)=>dist(a.owner?this.players[a.owner]:a,p)-dist(b.owner?this.players[b.owner]:b,p));if(!candidates.length)return false;candidates[0].owner=id;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids)this.move(this.players[id],dt,id===this.solo?Math.min(7,5.5+.22*this.crew.length):4.2,6);for(const id of this.crew){const p=this.players[id];if(p.x>=4.5)this.deliver(id)}
 const picked=new Set<string>()
 for(const q of this.parcels){
  if(q.gone||q.owner)continue
  const id=nearest(this.crew,id=>{
   if(picked.has(id)||this.players[id].x>=4.5||this.held(id).length>=2)return
   const d=dist(q,this.players[id])
   if(d<.6)return d
  },this.random)
  if(id){q.owner=id;picked.add(id)}
 }}
 over(){return super.over()||this.parcels.length>0&&this.parcels.every(q=>q.gone)}
}
