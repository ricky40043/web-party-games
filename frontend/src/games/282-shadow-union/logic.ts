import { teamResultText } from '../team-result-text'
import {TeamsRound} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 shapes=[[0x0033,0x0066,0x00cc,0x0330,0x0660,0x0cc0,0x3300,0x6600],[0x1111,0x2222,0x4444,0x8888,0x1248,0x8421,0x0f00,0x00f0]];pairs:number[][]=[];choices=[[-1,-1],[-1,-1]];points=[0,0];round=0;settled=false;moveAt:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number, readonly winPoints = 3){super(ids,random,duration);for(let i=0;i<5;i++)this.pairs.push([Math.floor(random()*8),Math.floor(random()*8)]);for(const id of ids)this.moveAt[id]=0}
 role(id:string){const s=this.teamOf[id],m=this.members[s];return m.length===1?(this.choices[s][0]<0?0:1):m.indexOf(id)%2}
 target(){const q=this.pairs[this.round];return this.shapes[0][q[0]]|this.shapes[1][q[1]]}
 press(id:string,now:number){if(!this.can(id,now,.22)||this.settled)return false;const p=this.players[id],s=this.teamOf[id],r=this.role(id),a=this.choices[s];a[r]=p.cursor;p.last=now;if(a.every(n=>n>=0)){if((this.shapes[0][a[0]]|this.shapes[1][a[1]])===this.target()){this.points[s]++;this.settled=true;for(const j of this.members[s])this.players[j].score=this.points[s]}else this.choices[s]=[-1,-1]}return true}
 step(dt:number,now:number){super.step(dt,now);const n=Math.min(4,Math.floor(now/15));if(n!==this.round){this.round=n;this.settled=false;this.choices=[[-1,-1],[-1,-1]]}for(const id of this.ids){const p=this.players[id];if(Math.abs(p.dx)>.3&&now>=this.moveAt[id]){p.cursor=(p.cursor+Math.sign(p.dx)+8)%8;this.moveAt[id]=now+.18}}}
 over(){return super.over()||this.points.some(n=>n>=this.winPoints)}
  details() {
    return teamResultText(this, s => {
      return `${this.points[s]} 分`
    })
  }
 scores(){return this.teamScores(this.points)}
}
