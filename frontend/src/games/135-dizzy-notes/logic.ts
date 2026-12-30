import { nearest } from '@/sdk/nearest'
import {spawnRing,StickState,steer,integrate,collideAll,type Body} from '../../sdk/physics'
export const JUMP=.68
export type Dancer=Body&{id:string;score:number;jumpAt:number|null;slam:boolean;stun:number}
export type Note={x:number;y:number;id:number}
export class DizzyLogic{
 readonly players:Record<string,Dancer>;readonly sticks=new StickState();readonly radius:number;notes:Note[]=[];private serial=0
 constructor(readonly ids:string[],readonly random:()=>number,readonly duration=30, readonly jumpMs = JUMP){this.radius=6.8+ids.length*.3;const s=spawnRing(ids.length,0,0,this.radius*.5);this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,...s[i],vx:0,vy:0,r:.46,score:0,jumpAt:null,slam:false,stun:0}]));for(let i=0;i<Math.ceil(ids.length/2);i++)this.spawn()}
 angle(now:number){return .8+now*.87}
 private spawn(){const a=this.random()*Math.PI*2,r=Math.sqrt(this.random())*(this.radius-1.4);this.notes.push({id:this.serial++,x:Math.cos(a)*r,y:Math.sin(a)*r})}
 set(id:string,x:number,y:number){if(this.players[id]&&Number.isFinite(x)&&Number.isFinite(y))this.sticks.set(id,x,y)}
 clear(id:string){this.sticks.clear(id)}
 action(id:string,now:number){const p=this.players[id];if(!p||now>=this.duration||now<p.stun)return false;if(p.jumpAt===null){p.jumpAt=now;p.slam=false;return true}if(!p.slam&&now-p.jumpAt>.12&&now-p.jumpAt<this.jumpMs){p.slam=true;p.jumpAt=now-this.jumpMs+.14;return true}return false}
 height(p:Dancer,now:number){return p.jumpAt===null?0:Math.sin(Math.PI*Math.max(0,Math.min(1,(now-p.jumpAt)/this.jumpMs)))*1.6}
 step(dt:number,now:number){const collected:string[]=[],stuns:string[]=[];if(now>this.duration)return {collected,stuns};const h=Math.max(0,Math.min(.06,dt)),a=this.angle(now),c=Math.cos(a),s=Math.sin(a),ps=Object.values(this.players)
 for(const p of ps){const v=this.sticks.get(p.id),x=v.x*c+v.y*s,y=-v.x*s+v.y*c;if(now<p.stun){p.vx=0;p.vy=0}else steer(p,x,y,h,35,6.5,5);integrate(p,h);const r=Math.hypot(p.x,p.y);if(r>this.radius-p.r){p.x*= (this.radius-p.r)/r;p.y*=(this.radius-p.r)/r;p.vx=0;p.vy=0}
 if(p.jumpAt!==null&&now>=p.jumpAt+this.jumpMs){if(p.slam)for(const q of ps)if(q!==p&&q.jumpAt===null&&Math.hypot(p.x-q.x,p.y-q.y)<1.6){q.stun=now+.8;stuns.push(q.id)}p.jumpAt=null;p.slam=false}}
 collideAll(ps.filter(p=>p.jumpAt===null),.1)
 for(const note of [...this.notes]){const p=nearest(ps,p=>{
   if (this.height(p,now)<=.65||now<p.stun) return
   const d=Math.hypot(p.x-note.x,p.y-note.y)
   if(d<.95) return d
 },this.random);if(p){p.score++;collected.push(p.id);this.notes=this.notes.filter(n=>n.id!==note.id);this.spawn()}}
 return {collected,stuns}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score]))}
}
