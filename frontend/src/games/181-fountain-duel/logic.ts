import { Round } from '@/sdk/round-176-base'
export class Logic extends Round {
 constructor(ids:string[],random:()=>number,duration:number,readonly ammoCapacity=5){super(ids,random,duration);for(const id of ids)this.players[id].ammo=this.ammoCapacity}
 streams:{x:number;z:number;fx:number;fz:number;start:number}[]=[]
 press(id:string,now:number){if(!this.ready(id,now,.45))return false;const p=this.players[id];p.last=now;if(!p.ammo){p.ammo=this.ammoCapacity;return true}p.ammo--;this.streams.push({x:p.x,z:p.z,fx:p.fx,fz:p.fz,start:now});for(const q of Object.values(this.players)){if(q===p||q.out)continue;const x=q.x-p.x,z=q.z-p.z,d=Math.hypot(x,z),forward=x*p.fx+z*p.fz,side=Math.abs(x*p.fz-z*p.fx);if(d<4.2&&forward>0&&side<.85){q.vx+=p.fx*9;q.vz+=p.fz*9;q.hit=now}}return true}
 step(dt:number,now:number){super.step(dt,now);this.streams=this.streams.filter(s=>now-s.start<.28);for(const p of Object.values(this.players)){if(p.out)continue;p.x+=(p.dx*4+p.vx)*dt;p.z+=(p.dz*4+p.vz)*dt;p.vx*=Math.exp(-3*dt);p.vz*=Math.exp(-3*dt);if(Math.hypot(p.x,p.z)>6){p.out=true;p.score=now}else p.score=this.duration}}
 over(){return super.over()||Object.values(this.players).filter(p=>!p.out).length<=1}
}
