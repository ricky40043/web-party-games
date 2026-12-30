import { nearest } from '@/sdk/nearest'
import {spawnRing,StickState,steer,integrate,collideAll,keepInRect,type Body} from '../../sdk/physics'
export type Letter={id:number;x:number;y:number;value:1|3;landAt:number}
export type Courier=Body&{id:string;score:number;held:1|3|0}
export class MailLogic{
 readonly players:Record<string,Courier>;readonly sticks=new StickState();letters:Letter[]=[];readonly carrier={x:0,y:0};private serial=0;private next=0;private special=0
 readonly halfW:number;readonly halfH=6
 constructor(readonly ids:string[],readonly random:()=>number,readonly duration=30,readonly mailIntervalPercent=100){this.halfW=7+ids.length*.35;const sp=spawnRing(ids.length,0,0,3.5);this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,...sp[i],vx:0,vy:0,r:.46,score:0,held:0}]));for(let i=0;i<ids.length+2;i++)this.spawn(1,0)}
 spawn(value:1|3,now:number){if(this.letters.length>=24&&value===1)return;this.letters.push({id:this.serial++,value,x:(this.random()*2-1)*(this.halfW-.8),y:(this.random()*2-1)*(this.halfH-.8),landAt:now+.65})}
 set(id:string,x:number,y:number){if(this.players[id]&&Number.isFinite(x)&&Number.isFinite(y))this.sticks.set(id,x,y)}
 clear(id:string){this.sticks.clear(id)}
 step(dt:number,now:number){const delivered:{id:string;value:number}[]=[],picked:string[]=[];if(now>=this.duration)return {delivered,picked}
 const h=Math.max(0,Math.min(dt,.08));this.carrier.x=Math.sin(now*.63)*this.halfW*.62;this.carrier.y=Math.sin(now*.91+.8)*4.1
 if(now>=this.next){this.spawn(1,now);this.next=now+Math.max(.32,1.1-this.ids.length*.08)*this.mailIntervalPercent/100}
 if(this.special<2&&now>=(this.special===0?8:20)){this.spawn(3,now);this.special++}
 const ps=Object.values(this.players)
 for(const p of ps){const s=this.sticks.get(p.id);steer(p,s.x,s.y,h,35,6.6,5);integrate(p,h);keepInRect(p,-this.halfW,-this.halfH,this.halfW,this.halfH,.1)}
 collideAll(ps,.12)
 for(const p of ps){if(p.held&&Math.hypot(p.x-this.carrier.x,p.y-this.carrier.y)<1.05){const v=p.held;p.score+=v;p.held=0;delivered.push({id:p.id,value:v})}}
 for(const letter of [...this.letters]){if(now<letter.landAt)continue;const p=nearest(ps,p=>{
   if (p.held) return
   const d=Math.hypot(p.x-letter.x,p.y-letter.y)
   if(d<.83) return d
 },this.random);if(p){p.held=letter.value;this.letters=this.letters.filter(l=>l.id!==letter.id);picked.push(p.id)}}
 return {delivered,picked}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score]))}
}
