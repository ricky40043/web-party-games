import {SoloRound,clamp,dist} from '@/sdk/round-216-base'
export class Logic extends SoloRound{
 shots:{x:number;z:number;start:number;at:number}[]=[];used=-1
 constructor(ids:string[],random:()=>number,duration:number,readonly warningMs=0.65){super(ids,random,duration);this.players[this.solo].x=0;this.players[this.solo].z=0;for(const [i,id] of this.crew.entries()){const p=this.players[id];p.x=(i-(this.crew.length-1)/2)*Math.min(1.6,8/this.crew.length);p.z=0}}
 available(now=this.now){const t=now%2.1;return t>=.55&&t<=1.4&&this.used!==Math.floor(now/2.1)}
 press(id:string,now:number){if(id!==this.solo||!this.can(id,now,.3)||!this.available(now))return false;const p=this.players[id];p.last=now;this.used=Math.floor(now/2.1);this.shots.push({x:p.x,z:p.z,start:now,at:now+this.warningMs});return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;for(const id of this.ids){const p=this.players[id];if(p.out)continue;this.move(p,dt,id===this.solo?6:4.25,4.9);p.z=clamp(p.z,-3,3)}for(const q of this.shots){if(now<q.at)continue;for(const id of this.crew){const p=this.players[id];if(!p.out&&dist(p,q)<.78){p.out=true;p.hit=now}}}this.shots=this.shots.filter(q=>q.at>now);if(this.crew.every(id=>this.players[id].out))this.win(0);else if(now>=this.duration)this.win(1)}
}
