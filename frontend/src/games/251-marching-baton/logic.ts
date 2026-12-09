import {PartyRound} from '@/sdk/round-216-base'
type Beat={at:number;dir:number}
export class Logic extends PartyRound{
 beats:Beat[]=[];used:Record<string,number[]>={}
 constructor(ids:string[],random:()=>number,duration:number,align?:(t:number[])=>number[],readonly timingMs=0.28){super(ids,random,duration);for(let r=0;r<7;r++)for(let i=0;i<4;i++)this.beats.push({at:r*4+.5+i*.85,dir:i%2});for(let i=0;i<12;i++)this.beats.push({at:28.4+i*.58,dir:2+i%2});if(align){const times=align(this.beats.map(b=>b.at));this.beats.forEach((b,i)=>b.at=times[i])}for(const id of ids)this.used[id]=[]}
 nearest(now=this.now){let best=0;for(let i=1;i<this.beats.length;i++)if(Math.abs(this.beats[i].at-now)<Math.abs(this.beats[best].at-now))best=i;return best}
 press(id:string,now:number){if(!this.can(id,now,.19))return false;const p=this.players[id],i=this.nearest(now),b=this.beats[i],e=Math.abs(b.at-now);if(e>this.timingMs||this.used[id].includes(i))return false;const dir=Math.abs(p.dx)>Math.abs(p.dz)?p.dx<0?2:3:p.dz<0?0:1;if(Math.hypot(p.dx,p.dz)<.35||dir!==b.dir)return false;this.used[id].push(i);p.last=now;p.score+=e<=.12?3:1;return true}
}
