import { nearest } from '@/sdk/nearest'
import {PartyRound,dist} from '@/sdk/round-196-base'
type Shot={x:number;z:number;vx:number;vz:number;owner:string;lob:boolean;age:number;gone:boolean}
export class Logic extends PartyRound{
 pillars:{x:number;z:number}[]=[{x:0,z:0},{x:-2.5,z:0},{x:2.5,z:0}];shots:Shot[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly startingHealth=2){super(ids,random,duration);for(const id of ids){const p=this.players[id];p.x*=1.7;p.z*=1.7;p.hp=this.startingHealth;p.score=2}}
 press(id:string,now:number){if(!this.can(id,now,.55))return false;const p=this.players[id],lob=Math.hypot(p.dx,p.dz)<.12;this.shots.push({x:p.x+p.fx*.52,z:p.z+p.fz*.52,vx:p.fx*(lob?5:10),vz:p.fz*(lob?5:10),owner:id,lob,age:0,gone:false});p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.out)continue;const old={x:p.x,z:p.z};this.move(p,dt,3.8,5.8);if(this.pillars.some(q=>dist(p,q)<.83)||this.ids.some(j=>j!==id&&!this.players[j].out&&dist(p,this.players[j])<.65)){p.x=old.x;p.z=old.z}}
 for(const q of this.shots){q.age+=dt;q.x+=q.vx*dt;q.z+=q.vz*dt;if(Math.abs(q.x)>6.4||Math.abs(q.z)>6.4||q.age>2.2||(!q.lob&&this.pillars.some(p=>dist(q,p)<.5)))q.gone=true}
 for(let i=0;i<this.shots.length;i++)for(let j=i+1;j<this.shots.length;j++){const a=this.shots[i],b=this.shots[j];if(!a.gone&&!b.gone&&!a.lob&&!b.lob&&a.owner!==b.owner&&dist(a,b)<.32)a.gone=b.gone=true}
 for(const q of this.shots){if(q.gone||q.lob&&q.age<.8)continue;const id=nearest(this.ids,id=>{
   if(id===q.owner||this.players[id].out)return
   const d=dist(q,this.players[id])
   if(d<.61)return d
  },this.random)
  if(id){const p=this.players[id];p.hp--;p.hit=now;p.out=p.hp<=0;p.score=p.out?now/this.duration:2+p.hp*.1;q.gone=true}if(q.lob)q.gone=true}this.shots=this.shots.filter(q=>!q.gone)}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
 scores(){const remaining=this.ids.filter(id=>!this.players[id].out);return Object.fromEntries(this.ids.map(id=>[id,this.players[id].out?this.players[id].score:remaining.length===1?10:2+this.players[id].hp*.1]))}
}
