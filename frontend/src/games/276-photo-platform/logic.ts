import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 jump:Record<string,number>={};stun:Record<string,number>={};slam:Record<string,number>={};round=0
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=3){super(ids,random,duration);for(const id of ids){this.jump[id]=-99;this.slam[id]=-99;this.stun[id]=0}}
 height(id:string,now=this.now){const t=now-this.jump[id];return t>=0&&t<.7&&this.slam[id]<this.jump[id]?Math.sin(t/.7*Math.PI)*1.35:0}
 press(id:string,now:number){if(!this.can(id,now,.18)||now<this.stun[id])return false;const p=this.players[id];if(now-this.jump[id]<.7&&this.slam[id]<this.jump[id]){this.slam[id]=now;for(const j of this.ids){const q=this.players[j],d=dist(p,q);if(j!==id&&d<1.5){this.stun[j]=now+1;q.hit=now;const m=Math.max(.1,d);q.vx+=(q.x-p.x)/m*5;q.vz+=(q.z-p.z)/m*5}}}else if(now-this.jump[id]>=.85)this.jump[id]=now;else return false;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(now>=this.stun[id])this.move(p,dt,4.5,5.6);p.x=clamp(p.x+p.vx*dt,-5.6,5.6);p.z=clamp(p.z+p.vz*dt,-5.6,5.6);p.vx*=Math.exp(-dt*4);p.vz*=Math.exp(-dt*4);for(const j of this.ids){const q=this.players[j],d=dist(p,q);if(j!==id&&d>.01&&d<.65){p.vx+=(p.x-q.x)/d*dt*8;p.vz+=(p.z-q.z)/d*dt*8}}}while(this.round<this.rounds&&now>=(this.round+1)*10){for(const id of this.ids){const p=this.players[id],r=Math.hypot(p.x,p.z);p.score+=r<=2.35?Math.max(1,Math.round(10-r*3)):0;if(this.round<this.rounds-1){const a=this.ids.indexOf(id)*Math.PI*2/this.ids.length;p.x=Math.sin(a)*4;p.z=Math.cos(a)*4}}this.round++}}
 over(){return super.over()||this.now>=this.rounds*10}
}
