import { nearest } from '@/sdk/nearest'
import {TeamsRound,dist} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 balloon:Record<string,boolean>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly carrierCount=2){super(ids,random,duration);for(const id of ids)this.balloon[id]=this.members[this.teamOf[id]].indexOf(id)<this.carrierCount}
 remaining(side:number){return this.members[side].filter(id=>this.balloon[id]).length}
 press(id:string,now:number){if(!this.can(id,now,.45))return false;const p=this.players[id],tip={x:p.x+p.fx*.8,z:p.z+p.fz*.8};p.last=now;const q=nearest(this.ids,j=>{
   if(this.teamOf[j]===this.teamOf[id]||!this.balloon[j])return
   const d=dist(tip,this.players[j])
   if(d<.75)return d
  },this.random);if(q){this.balloon[q]=false;this.players[q].hit=now}return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];this.move(p,dt,4.5,5.6);p.score=this.balloon[id]?1:0}}
 over(){return super.over()||this.remaining(0)===0||this.remaining(1)===0}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,(this.balloon[id]?1:0)/Math.min(this.carrierCount,this.members[this.teamOf[id]].length)]))}
}
