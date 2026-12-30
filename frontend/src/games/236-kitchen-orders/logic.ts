import { teamResultText } from '../team-result-text'
import {TeamsRound,dist,clamp} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 stations=[{x:-4,z:-3},{x:0,z:-3},{x:4,z:-3}];orders=[0,1];carry:Record<string,number>={};stun:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly cartStunMs=0.65){super(ids,random,duration);for(const id of ids){this.carry[id]=-1;this.stun[id]=0;const p=this.players[id];const m=this.members[this.teamOf[id]],side=this.teamOf[id]===0?-1:1;p.x=side*(4+(m.indexOf(id)-(m.length-1)/2)*.8);p.z=3}}
 counter(side:number){return {x:side===0?-5:5,z:4}}
 cart(now:number){return {x:Math.sin(now*1.25)*4.5,z:.4}}
 press(id:string,now:number){if(!this.can(id,now,.25)||now<this.stun[id])return false;const p=this.players[id],s=this.teamOf[id],c=this.carry[id],k=this.stations.findIndex(q=>dist(p,q)<1);if(c<0&&k>=0)this.carry[id]=k;else if(c>=0&&dist(p,this.counter(s))<1.25&&c===this.orders[s]){p.score++;this.carry[id]=-1;this.orders[s]=(c+1+Math.floor(this.random()*2))%3}else if(c>=0&&k===c)this.carry[id]=-1;else return false;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(now<this.stun[id])continue;this.move(p,dt,4.5,5.7);p.z=clamp(p.z,-4.8,5.2);if(dist(p,this.cart(now))<.65&&now-p.hit>1.1){p.hit=now;this.stun[id]=now+this.cartStunMs}}}
  details() {
    return teamResultText(this, s => {
      const mean = this.members[s].reduce((sum, id) => sum + this.players[id].score, 0) / this.members[s].length
      return `平均交付 ${Number(mean.toFixed(2))} 單`
    })
  }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score/this.members[this.teamOf[id]].length]))}
}
