import { teamResultText } from '../team-result-text'
import {TeamsRound,gridMove} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 round=0;points=[0,0];board:number[][]=[];patterns:number[][]=[];locks:(number|null)[][]=[[null,null],[null,null]];settled=false;moveAt:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly winPoints=3){super(ids,random,duration);for(let r=0;r<5;r++){const a=Array.from({length:30},()=>Math.floor(random()*4)),p=[4,...Array.from({length:3},()=>Math.floor(random()*4))];const x=r%4,y=(r+1)%3;for(const at of [y*6+x, (y===0?3:0)*6+(x>=3?0:4)]){[a[at],a[at+1],a[at+6],a[at+7]]=p}this.board.push(a);this.patterns.push(p)}for(const id of ids)this.moveAt[id]=0}
 matches(round=this.round){const a=this.board[round],p=this.patterns[round],result:number[]=[];for(let y=0;y<4;y++)for(let x=0;x<5;x++){const at=y*6+x;if([a[at],a[at+1],a[at+6],a[at+7]].every((v,i)=>v===p[i]))result.push(at)}return result}
 role(id:string){const s=this.teamOf[id],m=this.members[s],l=this.locks[s];if(m.length===1)return l[0]===null?0:1;const i=m.indexOf(id),r=this.round%m.length;return i===r?0:i===(r+1)%m.length?1:-1}
 press(id:string,now:number){if(!this.can(id,now,.25)||this.settled)return false;const p=this.players[id],s=this.teamOf[id],r=this.role(id);if(r<0)return false;this.locks[s][r]=p.cursor;p.last=now;const [a,b]=this.locks[s];if(a!==null&&b!==null){if(b===a+7&&this.matches().includes(a)){this.points[s]++;this.settled=true;for(const j of this.members[s])this.players[j].score=this.points[s]}else this.locks[s]=[null,null]}return true}
 step(dt:number,now:number){super.step(dt,now);const n=Math.min(4,Math.floor(now/9));if(n!==this.round){this.round=n;this.settled=false;this.locks=[[null,null],[null,null]];for(const id of this.ids)this.players[id].cursor=0}if(this.settled)return;for(const id of this.ids){const p=this.players[id];if(Math.max(Math.abs(p.dx),Math.abs(p.dz))>.25&&now>=this.moveAt[id]){p.cursor=gridMove(p.cursor,p.dx,p.dz,6,5);this.moveAt[id]=now+.15}}}
 over(){return super.over()||this.points.includes(this.winPoints)}
  details() {
    return teamResultText(this, s => {
      return `${this.points[s]} 分`
    })
  }
 scores(){return this.teamScores(this.points)}
}
