import {PartyRound,shuffle,gridMove} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 initial:number[]=[];middle:number[]=[];final:number[]=[];swaps:number[][]=[];target:Record<string,number>={};choices:Record<string,number>={};moveAt:Record<string,number>={};round=0;good=0;bad=0;settled=false
 constructor(ids:string[],random:()=>number,duration:number,readonly requiredResults=4){super(ids,random,duration);this.reset();for(const id of ids)this.moveAt[id]=0}
 reset(){this.initial=shuffle(6,this.random);this.middle=[...this.initial];this.final=[];this.swaps=[];let a=this.middle;for(let j=0;j<2;j++){const x=Math.floor(this.random()*6),y=(x+1+Math.floor(this.random()*5))%6;this.swaps.push([x,y]);[a[x],a[y]]=[a[y],a[x]];if(j===0){this.final=[...a];a=this.final}}this.choices={};this.settled=false;for(const [i,id] of this.ids.entries()){this.target[id]=(i+this.round)%4;this.players[id].cursor=0}}
 phase(now=this.now){return now-this.round*10}
 press(id:string,now:number){if(!this.can(id,now,.2)||this.phase(now)<5||this.phase(now)>=9||id in this.choices)return false;this.choices[id]=this.players[id].cursor;this.players[id].last=now;return true}
 settle(){if(this.settled)return;this.settled=true;const correct=this.ids.every(id=>this.final[this.choices[id]]===this.target[id]);if(correct)this.good++;else this.bad++;for(const id of this.ids)this.players[id].score=this.good/this.ids.length}
 step(dt:number,now:number){super.step(dt,now);if(this.good>=this.requiredResults||this.bad>=this.requiredResults)return;const next=Math.min(6,Math.floor(now/10));if(next!==this.round){this.settle();if(this.good>=this.requiredResults||this.bad>=this.requiredResults)return;this.round=next;this.reset()}const t=this.phase(now);if(t>=5&&t<9){for(const id of this.ids){const p=this.players[id];if(!(id in this.choices)&&Math.max(Math.abs(p.dx),Math.abs(p.dz))>.25&&now>=this.moveAt[id]){p.cursor=gridMove(p.cursor,p.dx,p.dz,3,2);this.moveAt[id]=now+.18}}}if(t>=9)this.settle()}
 over(){return super.over()||this.good>=this.requiredResults||this.bad>=this.requiredResults}
}
