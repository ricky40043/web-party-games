import {RivalRound,clamp} from '@/sdk/round-186-base'
export class Logic extends RivalRound {
 crabX=0;winner:number|null=null;pending:{x:number;at:number;side:number;owner:string}[]=[];last=[-1e9,-1e9]
 constructor(ids:string[],random:()=>number,duration:number,readonly windupMs=0.55){super(ids,random,duration);this.players[this.solo].x=0;this.players[this.solo].z=2;this.seatCrew()}
 private seatCrew() {
   this.crew.forEach((id,i) => {
     const p = this.players[id]
     p.x = this.crabX + (i%3-1)*.9
     p.z = -1 - Math.floor(i/3)*.8
   })
 }
 hammer(id:string){const i=this.crew.indexOf(id);if(i<0)return -1;if(i===0)return this.crew.length<=2?(this.crew.length===1&&this.players[id].dx>.25?1:0):-1;return (i-1+(this.crew.length===2?1:0))%2}
 press(id:string,now:number){if(!this.can(id,now,1)||id===this.solo)return false;const side=this.hammer(id);if(side<0||now-this.last[side]<1)return false;this.last[side]=now;this.players[id].last=now;this.pending.push({x:clamp(this.crabX+(side===0?-1.3:1.3),-5.2,5.2),at:now+this.windupMs,side,owner:id});return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const runner=this.players[this.solo],driver=this.players[this.crew[0]];runner.x=clamp(runner.x+runner.dx*dt*6,-5.2,5.2);this.crabX=clamp(this.crabX+driver.dx*dt*5,-4.5,4.5);this.seatCrew();for(const hit of this.pending.filter(q=>q.at<=this.now)){if(Math.abs(runner.x-hit.x)<=.85){this.winner=1;this.players[hit.owner].score=1;runner.out=true;runner.hit=this.now;break}}this.pending=this.pending.filter(q=>q.at>this.now);if(this.winner===null&&this.now>=this.duration){this.winner=0;runner.score=1}}
 over(){return this.winner!==null||super.over()}
}
