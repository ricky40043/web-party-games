import {PartyRound,dist} from '@/sdk/round-216-base'
type Peel={x:number;z:number;used:boolean}
export class Logic extends PartyRound{
 peels:Record<string,Peel[]>={};stun:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly stunMs=1){super(ids,random,duration);const q=Array.from({length:28},(_,i)=>({x:(i%7-3)*1.35+(random()-.5)*.45,z:-3.9+Math.floor(i/7)*2+(random()-.5)*.65,used:false})).filter(q=>Math.hypot(q.x,q.z)>.85&&Math.hypot(q.x,q.z-4.5)>.8);for(const id of ids){this.peels[id]=q.map(v=>({...v}));this.stun[id]=0;this.players[id].x=0;this.players[id].z=4.5}}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.finish>0)continue;if(now>=this.stun[id]){this.move(p,dt,3.5,4.6);const q=this.peels[id].find(q=>!q.used&&dist(p,q)<.47);if(q){q.used=true;this.stun[id]=now+this.stunMs;p.hit=now}}const d=Math.hypot(p.x,p.z);p.score=Math.max(0,10-d);if(d<.5){p.finish=Math.max(.001,now);p.score=100+this.duration-now}}}
 over(){return super.over()||this.ids.some(id=>this.players[id].finish>0)}
}
