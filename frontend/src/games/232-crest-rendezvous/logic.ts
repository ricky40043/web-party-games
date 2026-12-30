import { teamResultText } from '../team-result-text'
import {TeamsRound,clamp,dist} from '@/sdk/round-216-base'
type Piece={x:number;z:number;color:number;half:number;ready:number}
export class Logic extends TeamsRound{
 pieces:Piece[]=[];carry:Record<string,number>={};half:Record<string,number>={};banks=[[[0,0,0],[0,0,0]],[[0,0,0],[0,0,0]]];points=[0,0];stun:Record<string,number>={};readyAt:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly stunMs=0.8){super(ids,random,duration);for(let h=0;h<2;h++)for(let c=0;c<3;c++)this.pieces.push({x:h===0?-4:4,z:(c-1)*2,color:c,half:h,ready:0});for(const id of ids){const s=this.teamOf[id],i=this.members[s].indexOf(id);this.half[id]=i%2;this.carry[id]=-1;this.stun[id]=0;this.readyAt[id]=0;this.players[id].x=this.half[id]===0?-3.2:3.2;const row=Math.floor(i/2),rows=Math.ceil((this.members[s].length-i%2)/2);/* 同側兩人前後拉開，開局才不會重疊成一個人 */this.players[id].z=rows>1?(row-(rows-1)/2)*2.8:i*.4}}
 hazard(half:number,now:number){return {x:half===0?-2.2:2.2,z:Math.sin(now*1.7+half)*3.5}}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id],s=this.teamOf[id],h=this.half[id],single=this.members[s].length===1;if(now<this.stun[id])continue;this.move(p,dt,4.4,5);if(!single)p.x=clamp(p.x,h===0?-5:0,h===0?0:5);if(this.carry[id]<0&&single&&Math.abs(p.x)>.7)this.half[id]=p.x<0?0:1;const hz=this.hazard(this.half[id],now);if(dist(p,hz)<.52){p.hit=now;this.stun[id]=now+this.stunMs;continue}if(now<this.readyAt[id])continue;if(this.carry[id]<0){const piece=this.pieces.find(q=>q.half===this.half[id]&&dist(q,p)<.65);if(piece)this.carry[id]=piece.color}else if(Math.abs(p.x)<.55&&Math.abs(p.z)<1.1){const c=this.carry[id],b=this.banks[s];b[this.half[id]][c]++;this.carry[id]=-1;this.readyAt[id]=now+.3;if(b[0][c]>0&&b[1][c]>0){b[0][c]--;b[1][c]--;this.points[s]++;for(const j of this.members[s])this.players[j].score=this.points[s]}}}}
  details() {
    return teamResultText(this, s => {
      return `${this.points[s]} 枚徽章`
    })
  }
 scores(){return this.teamScores(this.points)}
}
