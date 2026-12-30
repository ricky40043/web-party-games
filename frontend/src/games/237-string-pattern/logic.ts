import { teamResultText } from '../team-result-text'
import {TeamsRound,gridMove} from '@/sdk/round-216-base'
type Team={score:number;path:number[];ends:number[]}
export class Logic extends TeamsRound{
 patterns=[[0,1,4,7],[2,5,4,3],[6,3,4,5],[8,7,4,1],[0,3,6,7]];teams:Team[]=[{score:0,path:[],ends:[0,8]},{score:0,path:[],ends:[0,8]}];round=0;settled=false;moveAt:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly goal=3){super(ids,random,duration);for(const id of ids)this.moveAt[id]=0}
 active(side:number){const m=this.members[side];return m[this.teams[side].path.length%m.length]}
 press(id:string,now:number){if(!this.can(id,now,.22)||this.settled)return false;const s=this.teamOf[id],t=this.teams[s],p=this.players[id];if(this.active(s)!==id)return false;p.last=now;if(p.cursor!==this.patterns[this.round][t.path.length]){t.path=[];return false}t.ends[t.path.length%2]=p.cursor;t.path.push(p.cursor);if(t.path.length===this.patterns[this.round].length){t.score++;this.settled=true;for(const j of this.members[s])this.players[j].score=t.score}return true}
 step(dt:number,now:number){super.step(dt,now);const n=Math.min(4,Math.floor(now/15));if(n!==this.round){this.round=n;this.settled=false;for(const t of this.teams){t.path=[];t.ends=[0,8]}}for(const id of this.ids){const p=this.players[id];if(Math.max(Math.abs(p.dx),Math.abs(p.dz))>.25&&now>=this.moveAt[id]){p.cursor=gridMove(p.cursor,p.dx,p.dz,3,3);this.moveAt[id]=now+.17}}}
 over(){return super.over()||this.teams.some(t=>t.score>=this.goal)}
  details() {
    return teamResultText(this, s => {
      return `完成 ${this.teams[s].score} 個造型`
    })
  }
 scores(){return this.teamScores(this.teams.map(t=>t.score))}
}
