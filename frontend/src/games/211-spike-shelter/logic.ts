import {SoloRound,direction} from '@/sdk/round-206-base'
export class Logic extends SoloRound{
 shields:{x:number;z:number}[]=[{x:-1.5,z:-1.5},{x:1.5,z:1.5},{x:1.5,z:-4.5},{x:-4.5,z:1.5}];attack:{dir:number;start:number;at:number;end:number}|null=null;lanes=[-4.5,-1.5,1.5,4.5]
 constructor(ids:string[],random:()=>number,duration:number,readonly telegraphMs=0.55){super(ids,random,duration);this.players[this.solo].x=0;this.players[this.solo].z=7.5
   // 八人局的對角出生點會落進掩體，沿原方向移到外側。
   for (const id of this.crew) {
     const p = this.players[id]
     if (this.blocked(p)) {
       p.x *= 1.35
       p.z *= 1.35
     }
   }
 }
 private blocked(p: {x:number; z:number}) {
   return this.shields.some(q => Math.abs(q.x-p.x)<.74 && Math.abs(q.z-p.z)<.74)
 }
 length(dir:number,lane:number){const horizontal=dir===1||dir===3,sign=dir===1||dir===2?1:-1;const blocks=this.shields.filter(q=>Math.abs((horizontal?q.z:q.x)-lane)<.7).map(q=>sign*(horizontal?q.x:q.z)+6-.75);return Math.min(12,...blocks)}
 press(id:string,now:number){if(id!==this.solo||!this.can(id,now,1.35)||this.attack&&now<this.attack.end)return false;const p=this.players[id],dir=direction(p.dx,p.dz);if(dir===4)return false;p.last=now;this.attack={dir,start:now,at:now+this.telegraphMs,end:now+this.telegraphMs+.6};return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;for(const id of this.crew){const p=this.players[id];if(p.out)continue;const old={x:p.x,z:p.z};this.move(p,dt,4.3,5.7);if(this.blocked(p)){p.x=old.x;p.z=old.z}const a=this.attack;if(!a||now<a.at||now>a.end)continue;const horizontal=a.dir===1||a.dir===3,sign=a.dir===1||a.dir===2?1:-1,laneCoord=horizontal?p.z:p.x,depth=sign*(horizontal?p.x:p.z)+6;for(const lane of this.lanes){const reach=this.length(a.dir,lane)*Math.min(1,(now-a.at)/.25);if(Math.abs(laneCoord-lane)<.51&&depth<=reach+.18){p.out=true;p.hit=now;break}}}if(this.crew.every(id=>this.players[id].out))this.win(0);else if(now>=this.duration)this.win(1)}
}
