import {spawnRing,StickState,steer,integrate,collideAll,keepInRect,type Body} from '../../sdk/physics'
export type Gardener=Body&{id:string;water:number;stunUntil:number}
export type Hazard={id:number;x:number;y:number;at:number;until:number}
export class GardenLogic{
 readonly players:Record<string,Gardener>;readonly sticks=new StickState();readonly cloud={x:0,y:0};readonly rainRadius:number;readonly w:number;readonly h=6.4;hazards:Hazard[]=[];private phase:number;private next=10;private serial=0
 constructor(readonly ids:string[],readonly random:()=>number,readonly duration=30,readonly cloudIntervalMs=2.5){this.w=7+ids.length*.34;this.rainRadius=1.5+ids.length*.14;this.phase=random()*Math.PI*2;const a=spawnRing(ids.length,0,0,3.5);this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,...a[i],vx:0,vy:0,r:.43,water:0,stunUntil:0}]))}
 set(id:string,x:number,y:number){if(this.players[id]&&Number.isFinite(x)&&Number.isFinite(y))this.sticks.set(id,x,y)}
 clear(id:string){this.sticks.clear(id)}
 step(dt:number,now:number){const hits:string[]=[];if(now>=this.duration)return hits;const h=Math.max(0,Math.min(.1,dt)),t=now+this.phase;this.cloud.x=Math.sin(t*.67)*(this.w-this.rainRadius-.6);this.cloud.y=Math.sin(t*.93+1.6)*(this.h-this.rainRadius-.6)
 if(now>=this.next){const count=this.ids.length>5?2:1;for(let k=0;k<count;k++)this.hazards.push({id:this.serial++,x:(this.random()*2-1)*(this.w-1),y:(this.random()*2-1)*(this.h-1),at:now+.8,until:now+1.8});this.next=now+this.cloudIntervalMs}
 this.hazards=this.hazards.filter(v=>now<v.until);const ps=Object.values(this.players)
 for(const p of ps){const s=this.sticks.get(p.id);if(now<p.stunUntil){p.vx=0;p.vy=0}else steer(p,s.x,s.y,h,34,6.5,5);integrate(p,h)}
 collideAll(ps,.15);for(const p of ps){keepInRect(p,-this.w,-this.h,this.w,this.h,.12);if(now>=p.stunUntil&&this.hazards.some(v=>now>=v.at&&Math.hypot(v.x-p.x,v.y-p.y)<.95)){p.stunUntil=now+1.15;hits.push(p.id)}if(now>=p.stunUntil&&Math.hypot(p.x-this.cloud.x,p.y-this.cloud.y)<=this.rainRadius)p.water+=h*10}
 return hits}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,Math.round(this.players[id].water*100)/100]))}
}
