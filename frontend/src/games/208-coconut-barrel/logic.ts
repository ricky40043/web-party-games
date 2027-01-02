import {SoloRound,clamp,dist} from '@/sdk/round-206-base'
export class Logic extends SoloRound{
 fallProgress(q: {start:number; at:number}, now:number) {
   return clamp((now - q.start) / (q.at - q.start), 0, 1)
 }
 trees:{x:number;z:number;ox:number;oz:number;ready:number}[]=[];drops:{x:number;z:number;at:number;start:number}[]=[];stunned:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly warningMs=0.7){super(ids,random,duration);for(let i=0;i<6;i++){const a=i*Math.PI/3;this.trees.push({x:Math.cos(a)*3.6,z:Math.sin(a)*3.6,ox:-Math.cos(a)*1.1,oz:-Math.sin(a)*1.1,ready:0})}for(const id of ids)this.stunned[id]=0;this.players[this.solo].x=this.players[this.solo].z=0}
 press(id:string,now:number){if(id===this.solo||!this.can(id,now,.8)||now<this.stunned[id])return false;const p=this.players[id],t=this.trees.filter(q=>q.ready<=now&&dist(q,p)<1.15).sort((a,b)=>dist(a,p)-dist(b,p))[0];if(!t)return false;t.ready=now+1.25;p.last=now;this.drops.push({x:t.x+t.ox,z:t.z+t.oz,start:now,at:now+this.warningMs});for(const j of this.crew)if(j!==id&&dist(this.players[j],p)<.75)this.stunned[j]=now+.6;return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const p=this.players[this.solo];p.vx=(p.vx+p.dx*dt*8)*Math.exp(-dt*2.1);p.vz=(p.vz+p.dz*dt*8)*Math.exp(-dt*2.1);p.x=clamp(p.x+p.vx*dt,-5.6,5.6);p.z=clamp(p.z+p.vz*dt,-5.6,5.6);for(const id of this.crew)if(now>=this.stunned[id])this.move(this.players[id],dt,4.5,5.7);for(const q of this.drops)if(q.at<=now&&dist(q,p)<.85){p.out=true;p.hit=now;this.win(1);break}this.drops=this.drops.filter(q=>q.at>now);if(now>=this.duration&&this.winner===null)this.win(0)}
}
