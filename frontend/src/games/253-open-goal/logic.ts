import { teamResultText } from '../team-result-text'
import { nearest } from '@/sdk/nearest'
import {TeamsRound,clamp,dist} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 ball={x:0,z:0,vx:0,vz:0};owner:string|null=null;goals=[0,0];lastKick=-99
 constructor(ids:string[],random:()=>number,duration:number,readonly goalLimit=0){super(ids,random,duration);for(const id of ids){const p=this.players[id],s=this.teamOf[id],i=this.members[s].indexOf(id);p.x=(i-(this.members[s].length-1)/2)*1.4;p.z=s===0?2.5:-2.5;p.fz=s===0?-1:1}}
 press(id:string,now:number){if(!this.can(id,now,.4))return false;const p=this.players[id];if(this.owner===id){this.owner=null;this.ball={x:p.x+p.fx*.65,z:p.z+p.fz*.65,vx:p.fx*12,vz:p.fz*12};this.lastKick=now}else if(this.owner&&this.teamOf[this.owner]!==this.teamOf[id]&&dist(p,this.players[this.owner])<1.0){this.owner=id}else return false;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];this.move(p,dt,4.8,5.7)}const b=this.ball;if(this.owner){const p=this.players[this.owner];b.x=p.x+p.fx*.48;b.z=p.z+p.fz*.48}else{b.x+=b.vx*dt;b.z+=b.vz*dt;b.vx*=Math.exp(-dt*.45);b.vz*=Math.exp(-dt*.45)}if(Math.abs(b.z)>=6&&Math.abs(b.x)<1.85){this.goals[b.z<0?0:1]++;this.owner=null;this.ball={x:0,z:0,vx:0,vz:0};this.lastKick=now;return}if(Math.abs(b.x)>6){b.x=clamp(b.x,-6,6);b.vx*=-.85}if(Math.abs(b.z)>6){b.z=clamp(b.z,-6,6);b.vz*=-.85}if(!this.owner&&now-this.lastKick>.25){this.owner=nearest(this.ids,id=>{const d=dist(this.players[id],b);if(d<.65)return d},this.random)??null}for(const id of this.ids)this.players[id].score=this.goals[this.teamOf[id]]}
 over(){return super.over()||(this.goalLimit>0&&this.goals.some(n=>n>=this.goalLimit))}
  details() {
    return teamResultText(this, s => {
      return `進 ${this.goals[s]} 球`
    })
  }
 scores(){return this.teamScores(this.goals)}
}
