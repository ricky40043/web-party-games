import {SoloRound,clamp,dist} from '@/sdk/round-216-base'
export class Logic extends SoloRound{
 angle=0;charge=false
 constructor(ids:string[],random:()=>number,duration:number,readonly aimMs=1.2){super(ids,random,duration);const p=this.players[this.solo];p.x=p.z=0}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const p=this.players[this.solo],t=now%2.5;this.charge=t>=this.aimMs;const m=Math.hypot(p.dx,p.dz);if(m>.25){const target=Math.atan2(p.dx,p.dz),delta=Math.atan2(Math.sin(target-this.angle),Math.cos(target-this.angle));this.angle+=this.charge?clamp(delta,-dt*.7,dt*.7):clamp(delta,-dt*9,dt*9)}if(this.charge){p.x=clamp(p.x+Math.sin(this.angle)*dt*9,-5.4,5.4);p.z=clamp(p.z+Math.cos(this.angle)*dt*9,-5.4,5.4)}for(const id of this.crew){const q=this.players[id];if(q.out)continue;this.move(q,dt,4.3,5.6);if(this.charge&&dist(p,q)<.95){q.out=true;q.hit=now}}if(this.crew.every(id=>this.players[id].out))this.win(0);else if(now>=this.duration)this.win(1)}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.winner===this.side(id)?1/(id===this.solo?1:this.crew.length):0]))}
}
