import { teamResultText } from '../team-result-text'
import {TeamsRound,clamp} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 round=0;settled=false;offsets:number[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=3){super(ids,random,duration);this.offsets=Array.from({length:this.rounds},()=>Math.floor(random()*4))}
 danger(now=this.now){const r=Math.min(this.rounds-1,Math.floor(now/12)),t=Math.min(11,now-r*12),q=(this.offsets[r]+Math.floor(t*1.8))%4;return r===this.rounds-1?[q,(q+2)%4]:[q]}
 quadrant(x:number,z:number){return Math.floor((Math.atan2(x,z)+Math.PI*2)%(Math.PI*2)/(Math.PI/2))}
 step(dt:number,now:number){super.step(dt,now);const n=Math.min(this.rounds-1,Math.floor(now/12));if(n!==this.round){this.round=n;this.settled=false}const t=now-this.round*12;for(const id of this.ids){const p=this.players[id];if(p.out||this.settled)continue;this.move(p,dt,4.4,5.3);const r=Math.hypot(p.x,p.z);if(r<1.15){if(r<.001){p.x=1.15;p.z=0}else{p.x*=1.15/r;p.z*=1.15/r}}else if(r>5.5){p.x*=5.5/r;p.z*=5.5/r}p.x=clamp(p.x,-5.5,5.5)}if(t>=11&&!this.settled){this.settled=true;const danger=this.danger(now);for(const id of this.ids){const p=this.players[id];if(!p.out&&danger.includes(this.quadrant(p.x,p.z))){p.out=true;p.hit=now}}}for(const id of this.ids)this.players[id].score=this.players[id].out?0:1}
 over(){return super.over()||this.now>=this.rounds*12||this.members.some(m=>m.every(id=>this.players[id].out))}
  details() {
    return teamResultText(this, s => {
      const team = this.members[s]
      const alive = team.filter(id => !this.players[id].out).length
      return `存活 ${alive}/${team.length} 人`
    })
  }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,(this.players[id].out?0:1)/this.members[this.teamOf[id]].length]))}
}
