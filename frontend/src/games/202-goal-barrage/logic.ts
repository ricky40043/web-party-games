import {DuelRound,clamp} from '@/sdk/round-196-base'
type Shot={x:number;from:number;start:number;land:number;high:boolean;owner:string;gone:boolean}
export class Logic extends DuelRound{
 goals=0;target:number;jumpUntil=-1;charge:Record<string,number>={};shots:Shot[]=[];blocked=0
 constructor(ids:string[],random:()=>number,duration:number,readonly goalPercent=100){super(ids,random,duration);this.target=Math.max(1,Math.round(Math.min(16,Math.max(5,this.crew.length*3+1))*this.goalPercent/100));this.players[this.solo].x=0;this.players[this.solo].z=-3.8;for(const id of this.crew){this.players[id].x=0;this.players[id].z=3.2;this.charge[id]=-1}}
 press(id:string,now:number){if(!this.can(id,now,id===this.solo?.75:.24))return false;const p=this.players[id];p.last=now;if(id===this.solo){this.jumpUntil=now+.55;return true}if(this.charge[id]<0){this.charge[id]=now;return true}const power=clamp((now-this.charge[id])/.8,0,1);this.charge[id]=-1;this.shots.push({x:p.x,from:(this.crew.indexOf(id)-(this.crew.length-1)/2)*1.1,start:now,land:now+1.05-power*.35,high:power>.65,owner:id,gone:false});return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const goalie=this.players[this.solo];goalie.x=clamp(goalie.x+goalie.dx*dt*6.5,-4.6,4.6);for(const id of this.crew){const p=this.players[id];p.x=clamp(p.x+p.dx*dt*5.5,-4.6,4.6)}
 for(let i=0;i<this.shots.length;i++)for(let j=i+1;j<this.shots.length;j++){const a=this.shots[i],b=this.shots[j];if(!a.gone&&!b.gone&&Math.abs(a.land-b.land)<.09&&Math.abs(a.x-b.x)<.45&&a.high===b.high)a.gone=b.gone=true}
 for(const q of this.shots){if(q.gone||now<q.land)continue;q.gone=true;const jumping=now<this.jumpUntil;const save=Math.abs(goalie.x-q.x)<1.08&&(q.high?jumping:!jumping);if(save)this.blocked++;else this.goals++}this.shots=this.shots.filter(q=>!q.gone);if(this.goals>=this.target)this.win(1);else if(now>=this.duration)this.win(0)}
}
