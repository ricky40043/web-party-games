import { teamResultText } from '../team-result-text'
import {TeamsRound,clamp} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 round=0;health=[50,50];locks:Record<string,number[]>={};settled=false;lastDamage=[0,0]
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=5){super(ids,random,duration);for(const id of ids)this.locks[id]=[]}
 value(id:string,now=this.now){return 1+(Math.floor((now-this.round*8)*7+this.ids.indexOf(id)*2)%6+6)%6}
 press(id:string,now:number){if(this.over()||!this.can(id,now,.2)||this.settled||now-this.round*8>=6)return false;const max=this.members[this.teamOf[id]].length===1?2:1;if(this.locks[id].length>=max)return false;this.locks[id].push(this.value(id,now));this.players[id].last=now;return true}
 damage(side:number){const m=this.members[side];if(m.length===1)return (this.locks[m[0]][0]??1)*(this.locks[m[0]][1]??1);const a=m.filter((_,i)=>i%2===0),b=m.filter((_,i)=>i%2===1),avg=(g:string[])=>g.reduce((n,id)=>n+(this.locks[id][0]??1),0)/g.length;return Math.round(avg(a)*avg(b))}
 settle(){if(this.settled)return;this.settled=true;this.lastDamage=[this.damage(0),this.damage(1)];this.health=[clamp(this.health[0]-this.lastDamage[1],0,50),clamp(this.health[1]-this.lastDamage[0],0,50)];for(const id of this.ids)this.players[id].score=this.health[this.teamOf[id]]}
 step(dt:number,now:number){super.step(dt,now);while(this.round<this.rounds-1&&now>=(this.round+1)*8){this.settle();if(this.health.includes(0))return;this.round++;this.settled=false;for(const id of this.ids)this.locks[id]=[]}if(now>=this.round*8+6)this.settle()}

 over(){return super.over()||this.now>=this.rounds*8||this.health.includes(0)}
  details() {
    return teamResultText(this, s => {
      return `城堡剩 ${this.health[s]} 點`
    })
  }
 scores(){return this.teamScores(this.health)}
}
