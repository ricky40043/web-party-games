import { nearest } from '@/sdk/nearest'
import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
type Item={x:number;z:number;vx:number;vz:number;value:number}
export class Logic extends PartyRound{
 items:Item[]=[];opened:Record<string,boolean>={};stun:Record<string,number>={};next=.4
 constructor(ids:string[],random:()=>number,duration:number,readonly spawnMs=0.39){super(ids,random,duration);for(const [i,id] of ids.entries()){this.opened[id]=false;this.stun[id]=0;this.players[id].x=(i-(ids.length-1)/2)*.9;this.players[id].z=0}}
 press(id:string,now:number){if(!this.can(id,now,.25)||now<this.stun[id])return false;this.opened[id]=!this.opened[id];this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];p.x=clamp(p.x+p.dx*dt*4.6,-5.4,5.4);p.z=clamp(p.z+(this.opened[id]?-2.9:3.6)*dt,-3.8,3.8)}if(now>=this.next){const side=this.random()<.5?-1:1,v=this.random();this.items.push({x:side*6,z:(this.random()-.5)*6,vx:-side*(3.4+this.random()*1.8),vz:(this.random()-.5)*1.5,value:v<.2?0:v<.3?5:1});this.next=now+this.spawnMs}for(const q of this.items){q.x+=q.vx*dt;q.z+=q.vz*dt;const id=nearest(this.ids,id=>{
   if(!(now>=this.stun[id]&&(q.value===0||this.opened[id]))) return
   const d=dist(this.players[id],q)
   if(d<.68) return d
 },this.random);if(id){const p=this.players[id];if(q.value>0&&this.opened[id]){p.score+=q.value;q.x=99}else if(q.value===0){this.opened[id]=false;this.stun[id]=now+1.1;p.hit=now;q.x=99}}}this.items=this.items.filter(q=>Math.abs(q.x)<7&&Math.abs(q.z)<5)}
}
