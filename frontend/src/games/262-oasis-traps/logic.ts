import { teamResultText } from '../team-result-text'
import { nearest } from '@/sdk/nearest'
import {TeamsRound,dist} from '@/sdk/round-216-base'
type Item={x:number;z:number;at:number;value:number}
export class Logic extends TeamsRound{
 traps=[{x:-4.5,z:-4.5},{x:4.5,z:-4.5},{x:-4.5,z:4.5},{x:4.5,z:4.5}];items:Item[]=[];returnAt:Record<string,number>={};stun:Record<string,number>={};jump:Record<string,number>={};next=.8
 constructor(ids:string[],random:()=>number,duration:number,readonly spawnMs=0.28){super(ids,random,duration);for(const id of ids){this.returnAt[id]=0;this.stun[id]=0;this.jump[id]=-99}}
 press(id:string,now:number){if(!this.can(id,now,.85)||now<this.returnAt[id])return false;this.jump[id]=now;this.players[id].last=now;return true}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.65;return t>=0&&t<1?Math.sin(t*Math.PI):0}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(now<this.returnAt[id])continue;if(this.returnAt[id]>0){p.x=p.z=0;this.returnAt[id]=0}if(now>=this.stun[id])this.move(p,dt,4.6,5.6);if(this.traps.some(q=>dist(p,q)<1.1)){this.returnAt[id]=now+1.35;p.hit=now}}if(now>=this.next){const a=this.random()*Math.PI*2,r=2.5+this.random()*3.8;this.items.push({x:Math.sin(a)*r,z:Math.cos(a)*r,at:now+.7,value:this.random()<.22?0:1});this.next=now+this.spawnMs}for(const q of this.items){if(now<q.at)continue;const id=nearest(this.ids,id=>{
   if(now<this.returnAt[id] || now<this.stun[id]) return
   if(!q.value && this.height(id,now)>=.45) return
   const d=dist(this.players[id],q)
   if(d<.7) return d
 },this.random)
 if(id){if(q.value)this.players[id].score++;else{this.stun[id]=now+.9;this.players[id].hit=now}q.at=-99}}this.items=this.items.filter(q=>q.at>-98&&now-q.at<5)}
  details() {
    return teamResultText(this, s => {
      const mean = this.members[s].reduce((sum, id) => sum + this.players[id].score, 0) / this.members[s].length
      return `平均 ${Number(mean.toFixed(2))} 分`
    })
  }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score/this.members[this.teamOf[id]].length]))}
}
