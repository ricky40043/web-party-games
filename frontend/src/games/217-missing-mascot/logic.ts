import {PartyRound,shuffle,gridMove} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 sequences:number[][]=[];missing:number[]=[];moveAt:Record<string,number>={};round=0;rank=0
 constructor(ids:string[],random:()=>number,duration:number){super(ids,random,duration);for(let i=0;i<3;i++){const a=shuffle(8,random);this.missing.push(a[a.length-1]);a.pop();this.sequences.push(a)}for(const id of ids)this.moveAt[id]=0}
 phase(now=this.now){return now-this.round*12}
 press(id:string,now:number){if(!this.can(id,now,.25)||this.phase(now)<5||this.phase(now)>=11)return false;const p=this.players[id];if(p.answered===this.round)return false;p.answered=this.round;p.last=now;if(p.cursor===this.missing[this.round])p.score+=[5,3,2,1][Math.min(3,this.rank++)];return true}
 step(dt:number,now:number){super.step(dt,now);const next=Math.min(2,Math.floor(now/12));if(next!==this.round){this.round=next;this.rank=0;for(const id of this.ids)this.players[id].cursor=0}if(this.phase(now)<5||this.phase(now)>=11)return;for(const id of this.ids){const p=this.players[id];if(p.answered!==this.round&&Math.max(Math.abs(p.dx),Math.abs(p.dz))>.25&&now>=this.moveAt[id]){p.cursor=gridMove(p.cursor,p.dx,p.dz,4,2);this.moveAt[id]=now+.18}}}
}
