import { nearest } from '@/sdk/nearest'
import {PartyRound,dist} from '@/sdk/round-216-base'
type Spark={x:number;z:number;vx:number;vz:number}
type Coin={x:number;z:number}
export class Logic extends PartyRound{
 towers=[{x:-3,z:-2},{x:3,z:2}];sparks:Spark[]=[];coins:Coin[]=[];stun:Record<string,number>={};next=.5;spawn=.15
 constructor(ids:string[],random:()=>number,duration:number,readonly coinIntervalMs=0.38){super(ids,random,duration);for(const id of ids)this.stun[id]=0}
 step(dt:number,now:number){super.step(dt,now);if(now>=this.next){for(let s=0;s<(now>=5?2:1);s++)for(let j=0;j<6;j++){const a=j*Math.PI/3+now*.9;this.sparks.push({...this.towers[s],vx:Math.sin(a)*4.5,vz:Math.cos(a)*4.5})}this.next=now+1.25}if(now>=this.spawn){for(let j=0;j<2;j++)this.coins.push({x:(this.random()-.5)*10,z:(this.random()-.5)*10});this.spawn=now+this.coinIntervalMs}for(const q of this.sparks){q.x+=q.vx*dt;q.z+=q.vz*dt}this.sparks=this.sparks.filter(q=>Math.abs(q.x)<6&&Math.abs(q.z)<6);for(const id of this.ids){const p=this.players[id];if(now<this.stun[id])continue;this.move(p,dt,5,5.5);if(this.sparks.some(q=>dist(p,q)<.56)){p.score=Math.max(0,p.score-3);p.hit=now;this.stun[id]=now+.75;continue}}
 const picked=new Set<string>()
 this.coins=this.coins.filter(q=>{
  const id=nearest(this.ids,id=>{
   if(picked.has(id)||now<this.stun[id])return
   const d=dist(this.players[id],q)
   if(d<.55)return d
  },this.random)
  if(id){picked.add(id);this.players[id].score++}
  return !id
 })
 if(this.coins.length>60)this.coins.splice(0,this.coins.length-60)}
}
