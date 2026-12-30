import { nearest } from '@/sdk/nearest'
import {spawnRing,StickState,steer,integrate,collideAll,type Body} from '../../sdk/physics'
export const RADIUS=8.3, WARNING=1.25, STUN=1
export type Drop={id:number;x:number;y:number;land:number;rock:boolean}
export type Catcher=Body&{id:string;score:number;stunUntil:number;lastCatch:number;lastRock:number}
export type CatchEvent={id:string;rock:boolean;drop:Drop}
export class PopcornLogic{
 readonly players:Record<string,Catcher>
 readonly stick=new StickState()
 readonly schedule:Drop[]=[]
 active:Drop[]=[];private cursor=0
 constructor(readonly ids:string[],private readonly random:()=>number,readonly duration=30, readonly stunMs = STUN){
  const sp=spawnRing(ids.length,0,0,3.4)
  this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,...sp[i],vx:0,vy:0,r:.52,score:0,stunUntil:0,lastCatch:-Infinity,lastRock:-Infinity}]))
  let t=1.65
  while(t<duration-.05){
   const a=random()*Math.PI*2,r=Math.sqrt(random())*(RADIUS-.9)
   this.schedule.push({id:this.schedule.length,x:Math.cos(a)*r,y:Math.sin(a)*r,land:t,rock:this.schedule.length>3&&random()<.19})
   t+=(.30+random()*.19)*Math.max(.53,1-(ids.length-2)*.065)
  }
 }
 setStick(id:string,x:number,y:number){if(this.players[id]&&Number.isFinite(x)&&Number.isFinite(y))this.stick.set(id,x,y)}
 clear(id:string){this.stick.clear(id)}
 step(dt:number,now:number):CatchEvent[]{
  const events:CatchEvent[]=[]
  for(const p of Object.values(this.players)){
   const s=this.stick.get(p.id)
   if(now>=p.stunUntil)steer(p,s.x,s.y,dt,21,5.2,4)
   else {p.vx=0;p.vy=0}
   integrate(p,dt)
  }
  collideAll(Object.values(this.players),.12)
  for(const p of Object.values(this.players)){
   const d=Math.hypot(p.x,p.y),limit=RADIUS-p.r
   if(d>limit){p.x*=limit/d;p.y*=limit/d;p.vx*=.35;p.vy*=.35}
  }
  while(this.cursor<this.schedule.length&&this.schedule[this.cursor].land-now<=WARNING)this.active.push(this.schedule[this.cursor++])
  const landed=this.active.filter(d=>d.land<=now)
  this.active=this.active.filter(d=>d.land>now)
  for(const d of landed){
   const candidates=Object.values(this.players).map(p=>({id:p.id,p,dist:Math.hypot(p.x-d.x,p.y-d.y)})).sort((a,b)=>a.dist-b.dist)
   if(d.rock){
    for(const {p,dist} of candidates)if(dist<=1.1){p.score=Math.floor(p.score/2);p.stunUntil=now+this.stunMs;p.lastRock=now;events.push({id:p.id,rock:true,drop:d})}
   }else{
    const winner=nearest(candidates,c=>c.dist<=1.05&&now>=c.p.stunUntil?c.dist:undefined,this.random)
    if(winner){winner.p.score++;winner.p.lastCatch=now;events.push({id:winner.p.id,rock:false,drop:d})}
   }
  }
  return events
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score]))}
}
