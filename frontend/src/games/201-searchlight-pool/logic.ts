import {DuelRound,dist} from '@/sdk/round-196-base'
export class Logic extends DuelRound{
 diveUntil=-1;breathUntil=-1;overlap=0
 constructor(ids:string[],random:()=>number,duration:number,readonly diveMs=2.2){super(ids,random,duration);this.players[this.solo].x=0;this.players[this.solo].z=0}
 get required(){return Math.min(3,this.crew.length)}
 get radius(){return this.crew.length===1?1.25:1.55}
 press(id:string,now:number){if(id!==this.solo||!this.can(id,now,3.5))return false;this.players[id].last=now;this.diveUntil=now+this.diveMs;this.breathUntil=this.diveUntil+.65;this.overlap=0;return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const p=this.players[this.solo],diving=now<this.diveUntil;for(const id of this.crew)this.move(this.players[id],dt,4.6,5.7);if(diving||now>=this.breathUntil)this.move(p,dt,diving?4.8:3.9,5.7);const hits=this.crew.filter(id=>dist(p,this.players[id])<=this.radius).length;this.overlap=!diving&&hits>=this.required?this.overlap+dt:0;if(this.overlap>=.35)this.win(1);else if(now>=this.duration)this.win(0)}
}
