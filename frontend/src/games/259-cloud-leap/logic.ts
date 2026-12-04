import {PartyRound,clamp} from '@/sdk/round-216-base'
type Platform={x:number;h:number;wing:boolean}
export class Logic extends PartyRound{
 platforms:Platform[]=[{x:0,h:0,wing:false}];height:Record<string,number>={};vertical:Record<string,number>={};grounded:Record<string,boolean>={}
 constructor(ids:string[],random:()=>number,duration:number){super(ids,random,duration);for(let i=1;i<=55;i++)this.platforms.push({x:Math.sin(i*1.65)*2.7,h:i*1.5,wing:i%4===0});for(const id of ids){this.players[id].x=0;this.height[id]=0;this.vertical[id]=0;this.grounded[id]=true}}
 press(id:string,now:number){if(!this.can(id,now,.28)||!this.grounded[id])return false;this.vertical[id]=7.8;this.grounded[id]=false;this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id],old=this.height[id];p.x=clamp(p.x+p.dx*dt*4.7,-3.9,3.9);if(this.grounded[id]){const q=this.platforms.find(q=>Math.abs(q.h-old)<.01&&Math.abs(q.x-p.x)<.95);if(!q||now-p.last>.28){this.grounded[id]=false;this.vertical[id]=q?5.4:0}else continue}this.vertical[id]-=dt*11;let h=old+this.vertical[id]*dt;const q=this.platforms.filter(q=>this.vertical[id]<=0&&old>=q.h&&h<=q.h&&Math.abs(p.x-q.x)<.95).sort((a,b)=>b.h-a.h)[0];if(q){h=q.h;this.grounded[id]=true;this.vertical[id]=q.wing?9:0;p.last=now-.1;if(q.wing)this.grounded[id]=false}else if(this.platforms.some(q=>q.wing&&Math.abs(h-q.h)<.4&&Math.abs(p.x-q.x)>.9&&Math.abs(p.x-q.x)<1.35)){this.vertical[id]=-3;p.hit=now}if(h<0){h=0;p.x=0;this.vertical[id]=0;this.grounded[id]=true}this.height[id]=h;p.score=h}}
}
