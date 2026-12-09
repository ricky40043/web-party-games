import {spawnRing,StickState,collideAll,type Body} from '../../sdk/physics'
export type Car=Body&{id:string;angle:number;stun:number;outAt:number|null}
export const FRONT=1.07,REAR=1.25
export const point=(p:Car,d:number)=>({x:p.x+Math.sin(p.angle)*d,y:p.y+Math.cos(p.angle)*d})
export class BuggyLogic{
 readonly cars:Record<string,Car>;readonly sticks=new StickState();readonly radius:number
 constructor(readonly ids:string[],readonly duration=30,readonly collisionMs=0.35){this.radius=6.8+ids.length*.45;const s=spawnRing(ids.length,0,0,this.radius*.62);this.cars=Object.fromEntries(ids.map((id,i)=>[id,{id,...s[i],r:.85,m:1,vx:0,vy:0,angle:Math.atan2(-s[i].x,-s[i].y),stun:0,outAt:null}]))}
 get alive(){return this.ids.filter(id=>this.cars[id].outAt===null)}
 over(now:number){return now>=this.duration||this.alive.length<=1}
 set(id:string,x:number,y:number){if(this.cars[id]?.outAt===null&&Number.isFinite(x)&&Number.isFinite(y))this.sticks.set(id,x,y)}
 clear(id:string){this.sticks.clear(id)}
 step(dt:number,now:number){const popped:string[]=[],bumps:string[]=[];if(this.over(now))return {popped,bumps}
 const d=Math.max(0,Math.min(.08,dt)),n=Math.max(1,Math.ceil(d/.02)),h=d/n
 for(let k=0;k<n;k++){const a=this.alive.map(id=>this.cars[id])
 for(const p of a){const s=this.sticks.get(p.id);if(now>=p.stun){p.angle+=s.x*2.8*h;const v=s.y*5.6;p.vx=Math.sin(p.angle)*v;p.vy=Math.cos(p.angle)*v}else{p.vx=0;p.vy=0}p.x+=p.vx*h;p.y+=p.vy*h;const l=Math.hypot(p.x,p.y),limit=this.radius-p.r;if(l>limit){p.x*=limit/l;p.y*=limit/l;p.stun=now+.32;bumps.push(p.id)}}
 const victims=new Set<Car>()
 for(const p of a){if(now<p.stun||this.sticks.get(p.id).y<.15)continue;const f=point(p,FRONT);for(const q of a){if(p===q)continue;const b=point(q,-REAR);if(Math.hypot(f.x-b.x,f.y-b.y)<.68)victims.add(q)}}
 for(const q of victims){q.outAt=now;this.clear(q.id);popped.push(q.id)}
 const live=a.filter(p=>p.outAt===null);collideAll(live,.15,(i,j,impact)=>{if(impact>.6){for(const p of [live[i],live[j]]){p.stun=now+this.collisionMs;bumps.push(p.id)}}})
 if(this.alive.length<=1)break
 }return {popped,bumps}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.cars[id].outAt===null?1000:Math.round(this.cars[id].outAt!*100)/100]))}
}
