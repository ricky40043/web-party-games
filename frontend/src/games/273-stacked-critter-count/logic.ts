import {PartyRound} from '@/sdk/round-216-base'
/** 跑道兩端的 x；盤子從 -EDGE 走到 EDGE */
export const EDGE=8.6
/** 一疊生物連同搖擺的最大寬度 */
export const STACK_WIDTH=.85
type Stack={at:number;lane:number;kinds:number[];speed:number}
export class Logic extends PartyRound{
 stacks:Stack[]=[];count:Record<string,number>={};total=0
 constructor(ids:string[],random:()=>number,duration:number,readonly spawnSeconds=24){super(ids,random,duration);let at=.4;const last:Record<number,Stack>={};while(at<this.spawnSeconds){const kinds=Array.from({length:1+Math.floor(random()*3)},()=>random()<.27?0:1);const q:Stack={at,lane:Math.floor(random()*3),kinds,speed:4.8+random()*1.2},prev=last[q.lane]
  // 同一道前一疊還在場上時，後出的不能比它快，否則會追上而重疊、數不清
  if(prev&&(at-prev.at)*prev.speed<EDGE*2)q.speed=Math.min(q.speed,prev.speed)
  last[q.lane]=q;this.stacks.push(q);this.total+=kinds.reduce<number>((a,b)=>a+b,0);at+=.4+random()*.6}for(const id of ids)this.count[id]=0}
 press(id:string,now:number){if(!this.can(id,now,.08))return false;this.count[id]++;this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids)this.players[id].score=now>=this.duration?Math.max(0,100-Math.abs(this.count[id]-this.total)):this.count[id]}
}
