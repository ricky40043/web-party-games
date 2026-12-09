import {PartyRound,clamp} from '@/sdk/round-216-base'
type Ball={x:number;z:number;vx:number;vz:number;pierce:boolean}
type Brick={x:number;z:number;kind:number;gone:boolean}
export class Logic extends PartyRound{
 balls:Record<string,Ball[]>={};bricks:Record<string,Brick[]>={};spawn:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number, readonly respawnMs = .85){super(ids,random,duration);for(const id of ids){this.players[id].x=0;this.players[id].z=4.3;this.balls[id]=[this.newBall()];this.bricks[id]=this.make();this.spawn[id]=0}}
 newBall(){return {x:0,z:2,vx:2.1,vz:-4.7,pierce:false}}
 make(){return Array.from({length:35},(_,i)=>({x:(i%7-3)*.92,z:-3.8+Math.floor(i/7)*.6,kind:i%13===0?4:i%9===0?3:i%7===0?2:1,gone:false}))}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];p.x=clamp(p.x+p.dx*dt*6,-3.2,3.2);const bs=this.balls[id],br=this.bricks[id],extra:Ball[]=[];for(const q of bs){const old=q.z;q.x+=q.vx*dt;q.z+=q.vz*dt;if(Math.abs(q.x)>3.75){q.x=clamp(q.x,-3.75,3.75);q.vx*=-1}if(q.z<-4.7){q.z=-4.7;q.vz=Math.abs(q.vz)}if(old<=4.3&&q.z>=4.0&&q.vz>0&&Math.abs(p.x-q.x)<.9){q.z=3.99;q.vz=-Math.min(9,Math.abs(q.vz)*1.04);q.vx=clamp(q.vx+(q.x-p.x)*2,-5,5)}for(const b of br){if(b.gone||Math.abs(b.x-q.x)>.57||Math.abs(b.z-q.z)>.38)continue;b.gone=true;p.score+=b.kind===2?3:1;if(b.kind>=3&&bs.length+extra.length<5)extra.push({...q,vx:-q.vx,vz:Math.abs(q.vz),pierce:b.kind===4});if(!q.pierce){q.vz*=-1;break}}}this.balls[id]=[...bs.filter(q=>q.z<5.2),...extra];if(!this.balls[id].length){if(!this.spawn[id])this.spawn[id]=now+this.respawnMs;if(now>=this.spawn[id]){this.balls[id]=[this.newBall()];this.spawn[id]=0}}if(br.every(b=>b.gone))this.bricks[id]=this.make()}}
}
