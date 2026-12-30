import { nearest } from '@/sdk/nearest'
import {PartyRound,dist} from '@/sdk/round-216-base'
type Drop={x:number;z:number;at:number;value:number}
const KNOCKBACK_SPEED=5.4
export class Logic extends PartyRound{
 drops:Drop[]=[];next=.6;jump:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly spawnMs=0.45){super(ids,random,duration);for(const id of ids)this.jump[id]=-99}
 press(id:string,now:number){if(!this.can(id,now,.9))return false;this.jump[id]=now;this.players[id].last=now;return true}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.75;return t>=0&&t<1?Math.sin(t*Math.PI)*1.15:0}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.out)continue;this.move(p,dt,4.2,7);p.x+=p.vx*dt;p.z+=p.vz*dt;p.vx*=Math.exp(-dt*3);p.vz*=Math.exp(-dt*3);if(Math.hypot(p.x,p.z)>5.3){p.out=true;p.score=0;p.hit=now}}if(now>=this.next){const a=this.random()*Math.PI*2,r=Math.sqrt(this.random())*4.9,v=this.random();this.drops.push({x:Math.sin(a)*r,z:Math.cos(a)*r,at:now+1,value:v<.24?0:v<.34?5:1});this.next=now+this.spawnMs}for(const q of this.drops)if(q.at<=now){const nearby=this.ids.filter(id=>!this.players[id].out&&dist(this.players[id],q)<.8);if(q.value){const id=nearest(nearby,id=>dist(this.players[id],q),this.random);if(id)this.players[id].score+=q.value}else for(const id of nearby){const p=this.players[id];if(this.height(id,now)>.55)continue;const r=Math.max(.4,Math.hypot(p.x,p.z));p.vx=p.x/r*KNOCKBACK_SPEED;p.vz=p.z/r*KNOCKBACK_SPEED;p.hit=now}}this.drops=this.drops.filter(q=>q.at>now)}
 over(){return super.over()||this.ids.every(id=>this.players[id].out)}
}
