import { nearest } from '@/sdk/nearest'
import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
type Drop={x:number;z:number;at:number;color:number}
export class Logic extends PartyRound{
 constructor(ids:string[],random:()=>number,duration:number,readonly spawnMs=0.42){super(ids,random,duration)}
 drops:Drop[]=[];next=.8
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id],speed=5/(1+p.score*.10),k=Math.min(1,dt*6/(1+p.score*.1));p.vx+=(p.dx*speed-p.vx)*k;p.vz+=(p.dz*speed-p.vz)*k;p.x=clamp(p.x+p.vx*dt,-5.7,5.7);p.z=clamp(p.z+p.vz*dt,-5.7,5.7)}if(now>=this.next){this.drops.push({x:(this.random()-.5)*10.2,z:(this.random()-.5)*10.2,at:now+.9,color:Math.floor(this.random()*6)});this.next=now+this.spawnMs}for(const q of this.drops)if(q.at<=now){const id=nearest(this.ids,id=>{
   const d=dist(this.players[id],q)
   if(d<.7) return d
 },this.random);if(id)this.players[id].score++}this.drops=this.drops.filter(q=>q.at>now)}
}
