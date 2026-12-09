import {PartyRound} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 result:Record<string,number>={};round=0
 constructor(ids:string[],random:()=>number,duration:number,private readonly atBeat?:(t:number)=>number,readonly timingMs=0.28){super(ids,random,duration);for(const id of ids)this.result[id]=-1}
 target(round:number){return this.atBeat?.(round*3+1.5)??round*3+1.5}
 press(id:string,now:number){if(!this.can(id,now,.2))return false;const p=this.players[id],r=Math.floor(now/3);if(p.answered===r)return false;p.answered=r;p.last=now;const e=Math.abs(now-this.target(r)),v=e<=.11?3:e<=this.timingMs?1:0;this.result[id]=v;p.score+=v;return true}
 step(dt:number,now:number){super.step(dt,now);this.round=Math.min(11,Math.floor(now/3));for(const id of this.ids){const p=this.players[id];if(p.answered!==this.round)this.result[id]=-1}}
}
