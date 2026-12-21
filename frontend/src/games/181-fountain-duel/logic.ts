import { Round } from '@/sdk/round-176-base'
// Integrate exponential drag over each tick so dropped frames cannot increase the push.
const DRAG = 3
const PUSH_SPEED = 2.1 * DRAG
export class Logic extends Round {
 constructor(ids:string[],random:()=>number,duration:number,readonly ammoCapacity=5){super(ids,random,duration);for(const id of ids)this.players[id].ammo=this.ammoCapacity}
 streams:{x:number;z:number;fx:number;fz:number;start:number}[]=[]
 press(id:string,now:number){if(!this.ready(id,now,.45))return false;const p=this.players[id];p.last=now;if(!p.ammo){p.ammo=this.ammoCapacity;return true}p.ammo--;this.streams.push({x:p.x,z:p.z,fx:p.fx,fz:p.fz,start:now});for(const q of Object.values(this.players)){if(q===p||q.out)continue;const x=q.x-p.x,z=q.z-p.z,d=Math.hypot(x,z),forward=x*p.fx+z*p.fz,side=Math.abs(x*p.fz-z*p.fx);if(d<4.2&&forward>0&&side<.85){q.vx+=p.fx*PUSH_SPEED;q.vz+=p.fz*PUSH_SPEED;q.hit=now}}return true}
 step(dt:number,now:number){super.step(dt,now);this.streams=this.streams.filter(s=>now-s.start<.28);
 const decay=Math.exp(-DRAG*dt)
 const travel=(1-decay)/DRAG
 for(const p of Object.values(this.players)){
  if(p.out)continue
  p.x+=p.dx*4*dt+p.vx*travel
  p.z+=p.dz*4*dt+p.vz*travel
  p.vx*=decay
  p.vz*=decay
  if(Math.hypot(p.x,p.z)>6){p.out=true;p.score=now}else p.score=this.duration}}
 over(){return super.over()||Object.values(this.players).filter(p=>!p.out).length<=1}
}
