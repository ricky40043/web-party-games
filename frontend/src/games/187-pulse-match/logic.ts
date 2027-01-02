import {PartyRound} from '@/sdk/round-186-base'
export const patterns=[[.18,.65],[.35,.35],[.08,.08]]
export class Logic extends PartyRound {
 targets:number[];round=0;rank=0
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=3){super(ids,random,duration);this.targets=Array.from({length:this.rounds},()=>Math.floor(random()*3))}
 phase(now=this.now){return now-this.round*10}
 pattern(now=this.now){const t=this.phase(now);if(t<0||t>=5)return {source:-1,lit:false};const source=t<3?Math.floor(t):3,pattern=patterns[source===3?this.targets[this.round]:source],u=t<3?t%1:(t-3)%1;return {source,lit:u<pattern[0]||(u>=pattern[0]+pattern[1]&&u<2*pattern[0]+pattern[1])}}
 answer(id:string,choice:number,now:number){if(!this.can(id,now)||!Number.isInteger(choice)||choice<0||choice>2||this.phase(now)<5||this.phase(now)>=9)return false;const p=this.players[id];if(p.answered===this.round)return false;p.answered=this.round;p.cursor=choice;p.last=now;if(choice===this.targets[this.round])p.score+=[5,3,2,1][Math.min(3,this.rank++)];return true}
 press(id:string,now:number){return Object.prototype.hasOwnProperty.call(this.players,id)&&this.answer(id,this.players[id].cursor,now)}
 step(dt:number,now:number){super.step(dt,now);const n=Math.min(this.rounds-1,Math.floor(this.now/10));if(n!==this.round){this.round=n;this.rank=0}}
 over(){return super.over()||this.now>=this.rounds*10}
}
