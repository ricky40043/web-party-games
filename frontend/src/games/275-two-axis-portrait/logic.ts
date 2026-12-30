import { teamResultText } from '../team-result-text'
import {TeamsRound,clamp,dist} from '@/sdk/round-216-base'
type Point={x:number;z:number}
export class Logic extends TeamsRound{
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=3){super(ids,random,duration)}
 targets:Point[]=[{x:-1.1,z:-.65},{x:1.1,z:-.65},{x:0,z:1.0}];parts:Point[]=[{x:0,z:0},{x:0,z:0}];placed:Point[][]=[[],[]];points=[0,0];round=0
 role(id:string){const m=this.members[this.teamOf[id]];return m.length===1?2:m.indexOf(id)%2}
 step(dt:number,now:number){super.step(dt,now);for(let s=0;s<2;s++){const m=this.members[s],q=this.parts[s],x=m.filter(id=>this.role(id)!==1),z=m.filter(id=>this.role(id)!==0);q.x=clamp(q.x+x.reduce((n,id)=>n+this.players[id].dx,0)/Math.max(1,x.length)*dt*2,-2.5,2.5);q.z=clamp(q.z+z.reduce((n,id)=>n+this.players[id].dz,0)/Math.max(1,z.length)*dt*2,-2.2,2.2)}while(this.round<this.rounds&&now>=(this.round+1)*10){for(let s=0;s<2;s++){this.placed[s].push({...this.parts[s]});this.points[s]+=Math.max(0,Math.round(100-dist(this.parts[s],this.targets[this.round])*40));this.parts[s]={x:0,z:0};for(const id of this.members[s])this.players[id].score=this.points[s]}this.round++}}
  details() {
    return teamResultText(this, s => {
      return `精度 ${this.points[s]} 分`
    })
  }
 scores(){return this.teamScores(this.points)}
 over(){return super.over()||this.now>=this.rounds*10}
}
