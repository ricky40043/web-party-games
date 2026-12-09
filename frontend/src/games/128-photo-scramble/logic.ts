import {spawnRing,StickState,steer,integrate,collideAll,type Body} from '../../sdk/physics'
export const RADIUS=7.6,CAMERA_R=12,ROUNDS=7,ROUND_SEC=6,SHOT=4.7
export type Model=Body&{id:string;score:number;photo:number;dirX:number;dirY:number;lastPunch:number;hitAt:number}
export function cameraPosition(k:number){const a=k*Math.PI*2/5;return {x:CAMERA_R*Math.sin(a),y:CAMERA_R*Math.cos(a)}}
export function photoScores(ps:Model[],camera:number){
 const c=cameraPosition(camera),fx=-c.x/CAMERA_R,fy=-c.y/CAMERA_R,rx=fy,ry=-fx
 const rows=ps.map(p=>{const dx=p.x-c.x,dy=p.y-c.y,depth=dx*fx+dy*fy;return {p,depth,u:(dx*rx+dy*ry)/Math.max(.1,depth)}}).sort((a,b)=>a.depth-b.depth)
 const scores:Record<string,number>={}
 for(let i=0;i<rows.length;i++){
  const q=rows[i],a=Math.abs(q.u)
  const hidden=rows.slice(0,i).some(v=>Math.abs(v.u-q.u)<.07&&q.depth-v.depth>.65)
  scores[q.p.id]=hidden||a>.7?0:a<=.14&&q.depth<=13?3:a<=.34?2:1
 }
 return scores
}
export class PhotoLogic{
 readonly players:Record<string,Model>;readonly stick=new StickState()
 round=0;startedAt=0;camera=0;phase:'move'|'photo'|'over'='move';lastCamera=-1
 constructor(readonly ids:string[],private random:()=>number, readonly roundCount = ROUNDS){
  const sp=spawnRing(ids.length,0,0,3)
  this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,...sp[i],vx:0,vy:0,r:.48,score:0,photo:0,dirX:0,dirY:-1,lastPunch:-Infinity,hitAt:-Infinity}]))
  this.next(0)
 }
 private next(now:number){this.round++;this.startedAt=now;this.phase='move';const choices=[0,1,2,3,4].filter(k=>k!==this.lastCamera);this.camera=choices[Math.min(choices.length-1,Math.floor(this.random()*choices.length))];this.lastCamera=this.camera}
 set(id:string,x:number,y:number){if(this.players[id]&&this.phase==='move'&&Number.isFinite(x)&&Number.isFinite(y))this.stick.set(id,x,y)}
 clear(id:string){this.stick.clear(id)}
 punch(id:string,now:number){
  const p=this.players[id];if(!p||this.phase!=='move'||now-this.startedAt>=SHOT||now-p.lastPunch<.9)return []
  p.lastPunch=now;const hits:string[]=[]
  for(const q of Object.values(this.players)){if(q===p)continue;const dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);if(d<.01||d>1.9||(dx*p.dirX+dy*p.dirY)/d<.1)continue;q.vx+=dx/d*8;q.vy+=dy/d*8;q.hitAt=now;hits.push(q.id)}
  return hits
 }
 step(dt:number,now:number){
  if(this.phase==='over')return false
  if(this.phase==='photo'){if(now-this.startedAt>=ROUND_SEC){if(this.round>=this.roundCount)this.phase='over';else this.next(now);return true}return false}
  const ps=Object.values(this.players)
  for(const p of ps){const s=this.stick.get(p.id);if(Math.hypot(s.x,s.y)>.1){const d=Math.hypot(s.x,s.y);p.dirX=s.x/d;p.dirY=-s.y/d}steer(p,s.x,s.y,dt,25,Math.max(5.8,Math.hypot(p.vx,p.vy)*Math.exp(-4*dt)),4);integrate(p,dt)}
  collideAll(ps,.45)
  for(const p of ps){const d=Math.hypot(p.x,p.y);if(d>RADIUS-p.r){p.x*= (RADIUS-p.r)/d;p.y*=(RADIUS-p.r)/d;p.vx*=.25;p.vy*=.25}}
  if(now-this.startedAt>=SHOT){const scores=photoScores(ps,this.camera);for(const p of ps){p.photo=scores[p.id];p.score+=p.photo;p.vx=p.vy=0;this.clear(p.id)}this.phase='photo';return true}
  return false
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score]))}
}
