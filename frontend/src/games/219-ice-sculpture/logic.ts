import { teamResultText } from '../team-result-text'
import {TeamsRound} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 stock:Record<string,number>={};bowls=[0,0];caught:{id:string;at:number;good:boolean}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly stockPerPlayer=20){super(ids,random,duration);for(const id of ids)this.stock[id]=this.stockPerPlayer}
 nozzle(id:string){const m=this.members[this.teamOf[id]],i=m.indexOf(id);return m.length===1?0:(i-(m.length-1)/2)*5.2/(m.length-1)}
 press(id:string,now:number){if(!this.can(id,now,.28)||this.stock[id]<=0)return false;const p=this.players[id],s=this.teamOf[id];this.stock[id]--;p.last=now;const good=Math.abs(this.bowls[s]-this.nozzle(id))<.77;if(good)p.score++;this.caught.push({id,at:now,good});return true}
 step(dt:number,now:number){super.step(dt,now);const x=2.75*Math.sin(now*1.28);this.bowls=[x,x];this.caught=this.caught.filter(q=>now-q.at<.6)}
 height(side:number){return this.members[side].reduce((n,id)=>n+this.players[id].score,0)/this.members[side].length}
  details() {
    return teamResultText(this, s => {
      const mean = this.height(s)
      return `塔高 ${Number(mean.toFixed(2))} 層`
    })
  }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score/this.members[this.teamOf[id]].length]))}
 over(){return super.over()||this.ids.every(id=>this.stock[id]===0)}
}
