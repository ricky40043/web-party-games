import {spawnRing,StickState,steer,integrate,collideAll,keepInRect,type Body} from '../../sdk/physics'
export const W=8,H=5.6
export type Hole={x:number;y:number;r:number}
export type Reader=Body&{id:string;outAt:number|null;pages:number}
export class BookLogic{
 readonly players:Record<string,Reader>;readonly stick=new StickState()
 holes:Hole[]=[];page=0;startedAt=0;landAt=0;phase:'open'|'landed'|'over'='open';nextAt=0
 constructor(readonly ids:string[],private random:()=>number,readonly duration=45,readonly restMs=0.75){
  const sp=spawnRing(ids.length,0,0,2.8)
  this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,...sp[i],vx:0,vy:0,r:.43,outAt:null,pages:0}]))
  this.next(0)
 }
 get alive(){return this.ids.filter(id=>this.players[id].outAt===null)}
 private next(now:number){
  this.page++;this.startedAt=now;this.landAt=now+Math.max(2.25,4.8-(this.page-1)*.28);this.phase='open'
  const spots=[[-5,-3.2],[0,-3.2],[5,-3.2],[-5,2.9],[0,2.9],[5,2.9]]
  const count=Math.min(5,Math.max(2,Math.ceil(this.alive.length/2)+1))
  this.holes=Array.from({length:count},()=>{const [x,y]=spots.splice(Math.min(spots.length-1,Math.floor(this.random()*spots.length)),1)[0];return {x,y,r:Math.max(1.3,1.75-this.page*.035)}})
 }
 set(id:string,x:number,y:number){if(this.players[id]?.outAt===null&&Number.isFinite(x)&&Number.isFinite(y))this.stick.set(id,x,y)}
 clear(id:string){this.stick.clear(id)}
 safe(p:Reader){return this.holes.some(h=>Math.hypot(p.x-h.x,p.y-h.y)+p.r<=h.r)}
 angle(now:number){return -Math.PI/2*Math.max(0,Math.min(1,(now-this.landAt+.85)/.85))**2}
 step(dt:number,now:number){
  const falls:string[]=[]
  if(this.phase==='over')return falls
  if(now>=this.duration){this.phase='over';return falls}
  if(this.phase==='landed'){
   if(now>=this.nextAt){if(this.alive.length<=1)this.phase='over';else this.next(now)}
   return falls
  }
  const ps=Object.values(this.players).filter(p=>p.outAt===null)
  for(const p of ps){const s=this.stick.get(p.id);steer(p,s.x,s.y,dt,30,6.7,4);integrate(p,dt)}
  collideAll(ps,.05);for(const p of ps)keepInRect(p,-W,-H,W,H,.1)
  if(now>=this.landAt){
   for(const p of ps){if(this.safe(p))p.pages++;else{p.outAt=now;this.clear(p.id);falls.push(p.id)}p.vx=p.vy=0}
   this.phase='landed';this.nextAt=now+this.restMs
  }
  return falls
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].outAt===null?1000:this.players[id].pages]))}
}
