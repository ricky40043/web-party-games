import {PartyRound} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 odd:number[]=[];kinds:number[]=[];round=0;answers:Record<string,{choice:number;at:number}>={};moveAt:Record<string,number>={};revealed=false
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=5){super(ids,random,duration);for(let i=0;i<this.rounds;i++){this.odd.push(Math.floor(random()*(i<2?3:4)));this.kinds.push(Math.floor(random()*4))}for(const id of ids)this.moveAt[id]=0}
 size(){return this.round<2?3:4}
 phase(now=this.now){return now-this.round*15}
 lift(i:number,now=this.now){const t=this.phase(now);if(t>=12)return 1;const a=(t+i*1.1)%3.6;return a<1.1?Math.sin(a/1.1*Math.PI)*(i%2?.6:1):0}
 press(id:string,now:number){if(!this.can(id,now,.25)||this.phase(now)>=12||id in this.answers)return false;this.answers[id]={choice:this.players[id].cursor,at:now};this.players[id].last=now;return true}
 settle(){if(this.revealed)return;this.revealed=true;const correct=this.ids.filter(id=>this.answers[id]?.choice===this.odd[this.round]).sort((a,b)=>this.answers[a].at-this.answers[b].at);for(const id of correct)this.players[id].score+=[5,3,2][correct.filter(o=>this.answers[o].at<this.answers[id].at).length]??1}
 step(dt:number,now:number){super.step(dt,now);const r=Math.min(this.rounds-1,Math.floor(now/15));if(r!==this.round){this.settle();this.round=r;this.answers={};this.revealed=false}for(const id of this.ids){const p=this.players[id];if(Math.abs(p.dx)>.3&&now>=this.moveAt[id]&&!(id in this.answers)){p.cursor=(p.cursor+Math.sign(p.dx)+this.size())%this.size();this.moveAt[id]=now+.2}}if(this.phase(now)>=12)this.settle()}
 over(){return super.over()||this.now>=this.rounds*15}
}
