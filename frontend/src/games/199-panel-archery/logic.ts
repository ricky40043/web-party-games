import {DuelRound,clamp} from '@/sdk/round-196-base'
export class Logic extends DuelRound{
 decoys:{x:number;phase:number;z:number}[]=[{x:-3,phase:0,z:1},{x:4.5,phase:Math.PI/2,z:2.1},{x:-4.5,phase:1.5*Math.PI,z:3}];arrows:{x:number;start:number;z:number;gone:boolean;blocked:boolean}[]=[];loaded=false
 constructor(ids:string[],random:()=>number,duration:number,readonly archerMoveSpeed=5.5){super(ids,random,duration);this.players[this.solo].x=0;this.players[this.solo].z=-4.2;this.crew.forEach((id,i)=>{const p=this.players[id];p.x=(i%4-(Math.min(4,this.crew.length)-1)/2)*2.25;p.z=2.8+Math.floor(i/4)*1.5})}
 get width(){return this.crew.length>4?.52:.67}
 press(id:string,now:number){if(id!==this.solo||!this.can(id,now,.28))return false;const p=this.players[id];p.last=now;if(!this.loaded){this.loaded=true;return true}this.loaded=false;this.arrows.push({x:p.x,start:now,z:-4.2,gone:false,blocked:false});return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const a=this.players[this.solo];a.x=clamp(a.x+a.dx*dt*this.archerMoveSpeed,-5.3,5.3);for(const id of this.crew){const p=this.players[id];if(p.out)continue;const x=clamp(p.x+p.dx*dt*3.8,-5.3,5.3);if(!this.crew.some(j=>j!==id&&!this.players[j].out&&this.players[j].z===p.z&&Math.abs(this.players[j].x-x)<this.width*2)&&!this.decoys.some(d=>Math.abs(d.z-p.z)<.7&&Math.abs(d.x-x)<.8))p.x=x}
 for(const q of this.arrows){
  if(q.gone) continue
  const previous=q.z
  q.z=-4.2+(now-q.start)*10
  const crossed=(z:number)=>previous<z&&z<=q.z
  const hit=this.crew.filter(id=>{
   const p=this.players[id]
   return !p.out&&crossed(p.z)&&Math.abs(p.x-q.x)<this.width
  }).sort((a,b)=>this.players[a].z-this.players[b].z)[0]
  if(this.decoys.some(d=>crossed(d.z)&&(!hit||d.z<=this.players[hit].z)&&Math.abs(q.x-d.x)<.55)){
   q.gone=true
   q.blocked=true
  }else if(hit){
   this.players[hit].out=true
   this.players[hit].hit=now
   q.gone=true
  }else if(q.z>5.5)q.gone=true
 }
 this.arrows=this.arrows.filter(q=>!q.gone);for(const d of this.decoys)d.x=4.5*Math.sin(now*.52+d.phase);if(this.crew.every(id=>this.players[id].out))this.win(0);else if(now>=this.duration)this.win(1)}
}
