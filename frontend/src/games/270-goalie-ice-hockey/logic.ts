import { teamResultText } from '../team-result-text'
import { nearest } from '@/sdk/nearest'
import {TeamsRound,clamp,dist} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 puck={x:0,z:0,vx:0,vz:0};owner:string|null=null;goalies=[0,0];points=[0,0];lastKick=-99
 constructor(ids:string[],random:()=>number,duration:number, readonly shotPower = 14){super(ids,random,duration);for(const id of ids){const p=this.players[id],s=this.teamOf[id];p.z=s===0?3:-3;p.x=(this.members[s].indexOf(id)-(this.members[s].length-1)/2)*1.2;p.fz=s===0?-1:1}}
 press(id:string,now:number){if(!this.can(id,now,.42))return false;const p=this.players[id],s=this.teamOf[id];if(this.owner===id){const ally=Math.abs(p.dx)>.8&&Math.abs(p.dz)<.35?nearest(this.members[s],j=>j===id?undefined:dist(this.players[j],p),this.random):undefined;let x=p.fx,z=p.fz,speed=p.dz*(s===0?-1:1)>.6?this.shotPower:8;if(ally){const q=this.players[ally],d=Math.max(.1,dist(q,p));x=(q.x-p.x)/d;z=(q.z-p.z)/d;speed=9}this.owner=null;this.puck={x:p.x+x*.6,z:p.z+z*.6,vx:x*speed,vz:z*speed};this.lastKick=now}else if(this.owner&&this.teamOf[this.owner]!==s&&dist(p,this.players[this.owner])<1){this.owner=id}else return false;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id],k=Math.min(1,dt*2.5);p.vx+=(p.dx*5.8-p.vx)*k;p.vz+=(p.dz*5.8-p.vz)*k;p.x=clamp(p.x+p.vx*dt,-5.6,5.6);p.z=clamp(p.z+p.vz*dt,-5.5,5.5)}const b=this.puck;if(this.owner){const p=this.players[this.owner];b.x=p.x+p.fx*.5;b.z=p.z+p.fz*.5}else{b.x+=b.vx*dt;b.z+=b.vz*dt;b.vx*=Math.exp(-dt*.25);b.vz*=Math.exp(-dt*.25)}for(let s=0;s<2;s++){this.goalies[s]+=clamp(clamp(b.x,-1.5,1.5)-this.goalies[s],-dt*3,dt*3);const z=s===0?-5.45:5.45;if(!this.owner&&Math.abs(b.z-z)<.5&&Math.abs(b.x-this.goalies[s])<.55&&b.vz*(s===0?-1:1)>0){b.vz*=-.88;this.lastKick=now}}if(Math.abs(b.z)>=6&&Math.abs(b.x)<1.9){this.points[b.z<0?0:1]++;this.puck={x:0,z:0,vx:0,vz:0};this.owner=null;this.lastKick=now;return}if(Math.abs(b.x)>6){b.x=clamp(b.x,-6,6);b.vx*=-.85}if(Math.abs(b.z)>6){b.z=clamp(b.z,-6,6);b.vz*=-.85}if(!this.owner&&now-this.lastKick>.28)this.owner=nearest(this.ids,id=>{const d=dist(this.players[id],b);if(d<.65)return d},this.random)??null;for(const id of this.ids)this.players[id].score=this.points[this.teamOf[id]]}
  details() {
    return teamResultText(this, s => {
      return `進 ${this.points[s]} 球`
    })
  }
 scores(){return this.teamScores(this.points)}
}
