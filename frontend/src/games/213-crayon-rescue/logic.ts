import { teamResultText } from '../team-result-text'
import {TeamsRound,dist} from '@/sdk/round-206-base'
type Mark={at:number;id:string}|null
type Team={target:{x:number;z:number};marks:Mark[];score:number;phase:number;lastRescue:number}
export class Logic extends TeamsRound{
 teams:Team[]=[0,1].map(()=>({target:{x:0,z:0},marks:Array(16).fill(null),score:0,phase:0,lastRescue:-99}));trail:Record<string,{x:number;z:number;at:number}[]>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly goal=5){super(ids,random,duration);for(const id of ids){const i=this.members[this.teamOf[id]].indexOf(id),a=i*2*Math.PI/this.members[this.teamOf[id]].length;this.players[id].x=Math.cos(a)*1.7;this.players[id].z=Math.sin(a)*1.7;this.trail[id]=[]}}
 step(dt:number,now:number){super.step(dt,now);for(const [side,s] of this.teams.entries()){if(dt>0){s.target.x=1.15*Math.sin(now*.65+s.phase);s.target.z=.85*Math.cos(now*.73+s.phase)}for(let i=0;i<16;i++){const mark=s.marks[i];if(mark&&now-mark.at>2.8)s.marks[i]=null;}for(const id of this.members[side]){const p=this.players[id],old={x:p.x,z:p.z};this.move(p,dt,5.2,3.8);const trail=this.trail[id];while(trail.length&&now-trail[0].at>2.8)trail.shift();if(dist(p,old)>.015){const last=trail.at(-1);if(!last||dist(last,p)>=.17)trail.push({x:p.x,z:p.z,at:now});const r=dist(p,s.target);if(r>=1&&r<=2.3){const angle=Math.atan2(p.z-s.target.z,p.x-s.target.x);const idx=Math.floor((angle+Math.PI)*16/(Math.PI*2))%16;s.marks[idx]={at:now,id}}}}
 const owners=new Set(s.marks.flatMap(q=>q?[q.id]:[]));if(s.marks.every(q=>q!==null)&&owners.size>=Math.min(2,this.members[side].length)){s.score++;s.phase+=1.8;s.lastRescue=now;s.marks=Array(16).fill(null);for(const id of this.members[side])this.trail[id]=[]}
 for(const id of this.members[side])this.players[id].score=s.score}}
 over(){return super.over()||this.teams.some(s=>s.score>=this.goal)}
  details() {
    return teamResultText(this, s => {
      return `救出 ${this.teams[s].score} 枚印章`
    })
  }
 scores(){return this.teamScores(this.teams.map(s=>s.score))}
}
