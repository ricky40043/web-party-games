import {spawnRing,StickState,steer,integrate,collideAll,type Body} from '../../sdk/physics'
export const BALL_RADIUS=.95
export const ACCEL=19, MAX_SPEED=7.2, FRICTION=1.35, RESTITUTION=1.12
export type Rider=Body&{id:string;outAt:number|null;lastHit:number}
export type Bump={a:string;b:string;impact:number;x:number;y:number}
export class BallArenaLogic{
 readonly riders:Record<string,Rider>
 readonly stick=new StickState()
 readonly radius:number
 constructor(readonly ids:string[],readonly duration=60, readonly maxSpeed = MAX_SPEED){
  this.radius=Math.max(6,Math.min(9,5.2+ids.length*.46))
  const sp=spawnRing(ids.length,0,0,this.radius*.53)
  this.riders=Object.fromEntries(ids.map((id,i)=>[id,{id,...sp[i],vx:0,vy:0,r:BALL_RADIUS,m:1,outAt:null,lastHit:-Infinity}]))
 }
 setStick(id:string,x:number,y:number){if(this.riders[id]?.outAt===null&&Number.isFinite(x)&&Number.isFinite(y))this.stick.set(id,x,y)}
 clear(id:string){this.stick.clear(id)}
 get survivors(){return this.ids.filter(id=>this.riders[id].outAt===null)}
 over(now:number){return now>=this.duration||this.survivors.length<=1}
 step(dt:number,now:number):{bumps:Bump[];falls:string[]}{
  const bumps:Bump[]=[],falls:string[]=[]
  if(this.over(now)||dt<=0)return {bumps,falls}
  // Smaller substeps prevent high-speed overlap tunneling; collision primitives shared with 059/071.
  const n=Math.ceil(Math.min(.1,dt)/.025),h=Math.min(.1,dt)/n
  for(let k=0;k<n;k++){
   const bodies=Object.values(this.riders).filter(p=>p.outAt===null)
   for(const p of bodies){const s=this.stick.get(p.id);steer(p,s.x,s.y,h,ACCEL,this.maxSpeed,FRICTION);integrate(p,h)}
   collideAll(bodies,RESTITUTION,(a,b,impact)=>{if(impact>.8){const p=bodies[a],q=bodies[b];p.lastHit=q.lastHit=now;bumps.push({a:p.id,b:q.id,impact,x:(p.x+q.x)/2,y:(p.y+q.y)/2})}})
   for(const p of bodies)if(Math.hypot(p.x,p.y)>this.radius){p.outAt=now;this.clear(p.id);falls.push(p.id)}
   if(this.survivors.length<=1)break
  }
  return {bumps,falls}
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.riders[id].outAt===null?1000:Math.round(this.riders[id].outAt!*10)/10]))}
}
