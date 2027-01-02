import { teamResultText } from '../team-result-text'
import {TeamsRound,clamp} from '@/sdk/round-206-base'
type Team={stage:number;count:number;turn:number;angle:number;ride:boolean;crossed:string[];pipe:number;found:boolean;foot:number;finish:number}
export class Logic extends TeamsRound{
 teams:Team[]=[];pipeCursor:Record<string,number>={};moveAt:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly pumpGoal=12){super(ids,random,duration);for(let i=0;i<2;i++)this.teams.push({stage:0,count:0,turn:0,angle:0,ride:false,crossed:[],pipe:Math.floor(random()*5),found:false,foot:0,finish:-1});for(const id of ids){this.pipeCursor[id]=0;this.moveAt[id]=0}}
 active(side:number){return this.members[side][this.teams[side].turn%this.members[side].length]}
 advance(s:Team){s.stage++;s.count=0;s.turn=0}
 press(id:string,now:number){if(!this.can(id,now,.35))return false;const side=this.teamOf[id],s=this.teams[side],members=this.members[side],p=this.players[id];if(s.finish>=0)return false;if(s.stage===0){if(this.active(side)!==id)return false;s.count++;s.turn++;if(s.count>=4)this.advance(s)}else if(s.stage===1){const passenger=members.find(j=>!s.crossed.includes(j));if(passenger!==id||s.ride||Math.abs(s.angle)> .2)return false;s.ride=true}else if(s.stage===2){if(s.crossed.includes(id)||this.pipeCursor[id]!==s.pipe){p.last=now;return false}s.found=true;s.crossed.push(id);s.count=s.crossed.length;if(s.crossed.length===members.length){s.crossed=[];this.advance(s)}}else if(s.stage===3){if(this.active(side)!==id||Math.abs(p.dx)<.25||(p.dx<0?0:1)!==s.foot)return false;s.foot=1-s.foot;s.count++;s.turn++;if(s.count>=this.pumpGoal){s.stage=4;s.finish=now}}else return false;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const [side,s] of this.teams.entries()){const members=this.members[side];if(s.stage===1){const passenger=members.find(j=>!s.crossed.includes(j));const drivers=members.length===1?members:members.filter(j=>j!==passenger);const input=drivers.reduce((n,id)=>n+Math.max(0,this.players[id].dx),0)/Math.max(1,drivers.length);if(s.ride){s.angle=clamp(s.angle+input*dt*2.8,0,Math.PI);if(s.angle>=Math.PI){if(passenger)s.crossed.push(passenger);s.count=s.crossed.length;s.ride=false;s.angle=0;if(s.crossed.length===members.length){s.crossed=[];this.advance(s)}}}}else if(s.stage===2){for(const id of members){const p=this.players[id];if(Math.abs(p.dx)>.25&&now>=this.moveAt[id]){this.pipeCursor[id]=(this.pipeCursor[id]+(p.dx>0?1:4))%5;this.moveAt[id]=now+.22}}}for(const id of members)this.players[id].score=s.stage*20+s.count}}
 over(){return super.over()||this.teams.some(s=>s.finish>=0)}
  details() {
    return teamResultText(this, s => {
      const t = this.teams[s]
      return [
        `開門 ${t.count}/4`,
        `渡河 ${t.count}/${this.members[s].length} 人`,
        `找出口 ${t.count}/${this.members[s].length} 人`,
        `泵氣 ${t.count}/${this.pumpGoal}`,
        `${t.finish.toFixed(3)} 秒通關`,
      ][t.stage]
    })
  }
 scores(){return this.teamScores(this.teams.map((s,i)=>s.stage*20+(s.stage===1||s.stage===2?s.count/this.members[i].length*10:s.count)+(s.finish>=0?1-s.finish/this.duration:0)))}
}
