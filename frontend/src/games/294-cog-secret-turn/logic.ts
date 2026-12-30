import { teamResultText } from '../team-result-text'
import {TeamsRound} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 prizes=[1,2,3,-1];previousPrizes:number[]=[];points=[0,0];choices:Record<string,number>={};round=0;turn=0
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=7){super(ids,random,duration);for(const id of ids)this.choices[id]=0;this.prizes=this.make()}
 make(){return Array.from({length:4},()=>[-1,1,3,5][Math.floor(this.random()*4)])}
 press(id:string,now:number){if(this.over()||!this.can(id,now,.25))return false;const p=this.players[id],m=this.members[this.teamOf[id]];this.choices[id]=(this.choices[id]+1)%(m.length===1?3:2);p.last=now;return true}
 settle(){let turns=0;for(let s=0;s<2;s++){const m=this.members[s];if(m.length===1)turns+=this.choices[m[0]];else for(let k=0;k<2;k++){const a=m.filter((_,i)=>i%2===k);turns+=a.reduce((n,id)=>n+this.choices[id],0)*2>=a.length?1:0}}this.previousPrizes=[...this.prizes];this.turn=turns%4;const values=this.prizes.map((_,i)=>this.prizes[(i-this.turn+4)%4]);for(let s=0;s<2;s++){this.points[s]=Math.max(0,this.points[s]+values[s*2]+values[s*2+1]);for(const id of this.members[s]){this.players[id].score=this.points[s];this.choices[id]=0}}this.round++;if(this.round<this.rounds)this.prizes=this.make()}
 step(dt:number,now:number){super.step(dt,now);while(this.round<this.rounds&&now>=(this.round+1)*10)this.settle()}
 over(){return super.over()||this.round>=this.rounds}
  details() {
    return teamResultText(this, s => {
      return `${this.points[s]} 分`
    })
  }
 scores(){return this.teamScores(this.points)}
}
