import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
type Spike={x:number;z:number;vx:number;vz:number;at:number}
export class Logic extends PartyRound{
 spikes:Spike[]=[{x:0,z:0,vx:3.1,vz:2.6,at:0},{x:-4,z:1,vx:4,vz:-2.8,at:10},{x:4,z:-1,vx:-4,vz:2.7,at:20}]
 jump:Record<string,number>={};stun:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly jumpCooldownMs=0.95){super(ids,random,duration);for(const id of ids){this.jump[id]=-99;this.stun[id]=0}}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.75;return t>=0&&t<=1?Math.sin(t*Math.PI)*1.2:0}
 press(id:string,now:number){if(!this.can(id,now,this.jumpCooldownMs)||now<this.stun[id])return false;this.jump[id]=now;this.players[id].last=now;return true}
 step(dt:number,now:number){const old=this.now;super.step(dt,now);for(const q of this.spikes){if(now<q.at)continue;q.x+=q.vx*dt;q.z+=q.vz*dt;for(const k of ['x','z']){if(Math.abs(k==='x'?q.x:q.z)>5.25){if(k==='x'){q.x=clamp(q.x,-5.25,5.25);q.vx*=-1.035}else{q.z=clamp(q.z,-5.25,5.25);q.vz*=-1.035}}}const s=Math.hypot(q.vx,q.vz);if(s>9){q.vx*=9/s;q.vz*=9/s}}for(const id of this.ids){const p=this.players[id];if(p.out)continue;const k=Math.min(1,dt*2.4);p.vx+=((now<this.stun[id]?0:p.dx*5)-p.vx)*k;p.vz+=((now<this.stun[id]?0:p.dz*5)-p.vz)*k;p.x=clamp(p.x+p.vx*dt,-5.4,5.4);p.z=clamp(p.z+p.vz*dt,-5.4,5.4);if(old<this.jump[id]+.75&&now>=this.jump[id]+.75)for(const j of this.ids)if(j!==id&&!this.players[j].out&&dist(p,this.players[j])<.7){this.stun[j]=now+.8;this.players[j].hit=now}if(this.spikes.some(q=>now>=q.at&&dist(p,q)<.85)){p.out=true;p.hit=now;p.score=now}else p.score=this.duration+1}}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
}
