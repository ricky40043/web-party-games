import {SoloRound,clamp,dist} from '@/sdk/round-206-base'
export class Logic extends SoloRound{
 boosts:number;boostUntil=0;tackle:Record<string,number>={};recover:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly boostCount=3){super(ids,random,duration);this.boosts=this.boostCount;const p=this.players[this.solo];p.x=0;p.z=5.5;for(const [i,id] of this.crew.entries()){const q=this.players[id];q.x=(i-(this.crew.length-1)/2)*Math.min(2,9/this.crew.length);q.z=-1.3+Math.floor(i/4)*2;this.tackle[id]=0;this.recover[id]=0}}
 press(id:string,now:number){if(!this.can(id,now,.55))return false;const p=this.players[id];if(id===this.solo){if(!this.boosts||now<this.boostUntil)return false;this.boosts--;this.boostUntil=now+.8}else{if(now<this.recover[id])return false;this.tackle[id]=now+.36;this.recover[id]=now+1.06;p.vx=p.fx*8.5;p.vz=p.fz*8.5}p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const p=this.players[this.solo];this.move(p,dt,now<this.boostUntil?7.7:4.7,5.9);for(const id of this.crew){const q=this.players[id];if(now<this.tackle[id]){q.x=clamp(q.x+q.vx*dt,-5.9,5.9);q.z=clamp(q.z+q.vz*dt,-5.9,5.9);if(dist(p,q)<.76){p.out=true;p.hit=now;this.win(1);return}}else if(now>=this.recover[id])this.move(q,dt,4.45,5.9)}if(p.z<=-5.6)this.win(0);else if(now>=this.duration)this.win(1)}
}
