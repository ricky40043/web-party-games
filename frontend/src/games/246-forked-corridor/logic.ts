import {PartyRound,clamp} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 bad:number[]=[];gap:Record<string,number>={};checked:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly forks=10){super(ids,random,duration);this.bad=Array.from({length:this.forks},()=>Math.floor(random()*2));for(const id of ids){this.players[id].x=0;this.players[id].z=0;this.gap[id]=8;this.checked[id]=-1}}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.out)continue;p.x=clamp(p.x+p.dx*dt*4.3,-3.2,3.2);const round=Math.min(this.forks-1,Math.floor(now/4));if(now-round*4>=2.4&&this.checked[id]<round){this.checked[id]=round;if((p.x<0?0:1)===this.bad[round]){this.gap[id]-=3.1;p.hit=now}else this.gap[id]=Math.min(9,this.gap[id]+.85)}this.gap[id]=Math.max(0,this.gap[id]-dt*.09);if(this.gap[id]<=0){p.out=true;p.hit=now;p.score=now}else p.score=this.duration+1}}
 over(){return super.over()||this.now>=this.forks*4||this.ids.filter(id=>!this.players[id].out).length<=1}
}
