import {PartyRound,clamp} from '@/sdk/round-216-base'
export class Logic extends PartyRound {
 targets:number[];focus:Record<string,number>={};stable:Record<string,number>={};round=0;rank=0
 constructor(ids:string[],random:()=>number,duration:number,readonly lockMs=0.4){super(ids,random,duration);this.targets=Array.from({length:3},()=>.2+random()*.6);for(const id of ids){this.focus[id]=.06;this.stable[id]=0}}
 step(dt:number,now:number){super.step(dt,now);const next=Math.min(2,Math.floor(now/10));if(next!==this.round){this.round=next;this.rank=0;for(const id of this.ids){this.focus[id]=.06;this.stable[id]=0}}/* 大家同時起跑，常在同一幀完成，名次以這一幀開始前為準才公平 */const rank=this.rank;for(const id of this.ids){const p=this.players[id];if(p.answered===this.round)continue;this.focus[id]=clamp(this.focus[id]-p.dz*dt*.46,0,1);const close=Math.abs(this.focus[id]-this.targets[this.round])<=.032;this.stable[id]=close?this.stable[id]+dt:0;if(this.stable[id]>=this.lockMs){p.answered=this.round;p.score+=[5,3,1][rank]??0;this.rank++}}}
 clarity(id:string){return Math.max(0,1-Math.abs(this.focus[id]-this.targets[this.round])*2.1)}
}
