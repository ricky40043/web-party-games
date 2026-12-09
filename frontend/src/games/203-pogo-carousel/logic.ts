import {DuelRound} from '@/sdk/round-196-base'
export class Logic extends DuelRound{
 angle=0;holes:{x:number;z:number;r:number}[]=[{x:2.3,z:0,r:.8},{x:-2.3,z:0,r:1},{x:0,z:-3.7,r:1},{x:0,z:3.7,r:.85},{x:-3,z:2.4,r:.62},{x:3,z:-2.4,r:.7}];landing:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly bounceMs=0.9){super(ids,random,duration);this.players[this.solo].x=0;this.players[this.solo].z=7;for(const [i,id] of this.crew.entries()){const a=i*2*Math.PI/this.crew.length+.4;this.players[id].x=Math.cos(a)*4.5;this.players[id].z=Math.sin(a)*4.5;this.landing[id]=this.bounceMs+i*.03}}
 world(q:{x:number;z:number;r:number}){return {x:q.x*Math.cos(this.angle)-q.z*Math.sin(this.angle),z:q.x*Math.sin(this.angle)+q.z*Math.cos(this.angle),r:q.r}}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;this.angle+=this.players[this.solo].dx*dt*1.25;for(const id of this.crew){const p=this.players[id];if(p.out)continue;p.x+=p.dx*dt*4.1;p.z+=p.dz*dt*4.1;if(now>=this.landing[id]){this.landing[id]=now+this.bounceMs;if(Math.hypot(p.x,p.z)>5.85||this.holes.some(q=>{const w=this.world(q);return Math.hypot(p.x-w.x,p.z-w.z)<w.r*.88})){p.out=true;p.hit=now}}}if(this.crew.every(id=>this.players[id].out))this.win(0);else if(now>=this.duration)this.win(1)}
}
