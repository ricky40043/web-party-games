import { spawnRing, StickState, steer, integrate, collideAll, type Body } from '../../sdk/physics'

export const BUILD_PRESSES=5
export const BUILD_GAP=.11
export const READY_DELAY=.35
export const MAX_GROWTH=1
export type Fighter=Body&{id:string;dirX:number;dirY:number;charge:number;growth:number;readyAt:number;lastPress:number;hitUntil:number;outAt:number|null}
export type Shot={owner:string;x:number;y:number;vx:number;vy:number;r:number;born:number}
type Snow={owner:string;x:number;y:number;r:number;shot?:Shot;fighter?:Fighter}
export const snowRadius=(p:Fighter)=>.24+.09*p.charge+p.growth

export class SnowArenaLogic {
 readonly radius:number
 readonly players:Record<string,Fighter>
 readonly sticks=new StickState()
 shots:Shot[]=[]
 constructor(readonly ids:string[],readonly duration=60, readonly buildPresses = BUILD_PRESSES){
  this.radius=Math.max(7.5,6.5+ids.length*.42)
  const sp=spawnRing(ids.length,0,0,this.radius*.54)
  this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,...sp[i],vx:0,vy:0,r:.48,m:1,dirX:-sp[i].x/(this.radius*.54),dirY:-sp[i].y/(this.radius*.54),charge:0,growth:0,readyAt:Infinity,lastPress:-Infinity,hitUntil:-Infinity,outAt:null}]))
 }
 get survivors(){return this.ids.filter(id=>this.players[id].outAt===null)}
 over(now:number){return now>=this.duration||this.survivors.length<=1}
 setStick(id:string,x:number,y:number){if(this.players[id]?.outAt===null&&Number.isFinite(x)&&Number.isFinite(y))this.sticks.set(id,x,y)}
 clear(id:string){this.sticks.clear(id)}
 private reset(p:Fighter){p.charge=0;p.growth=0;p.readyAt=Infinity}
 held(p:Fighter){const r=snowRadius(p),offset=p.r+r+.06;return {owner:p.id,x:p.x+p.dirX*offset,y:p.y+p.dirY*offset,r}}
 action(id:string,now:number):'build'|'throw'|null{
  const p=this.players[id]
  if(!p||p.outAt!==null||!Number.isFinite(now)||this.over(now)||now<p.hitUntil||now-p.lastPress<BUILD_GAP)return null
  if(p.charge<this.buildPresses){p.lastPress=now;p.charge++;if(p.charge===this.buildPresses)p.readyAt=now+READY_DELAY;return 'build'}
  if(now<p.readyAt)return null
  const b=this.held(p),speed=12-b.r*2
  this.shots.push({...b,vx:p.dirX*speed,vy:p.dirY*speed,born:now})
  p.lastPress=now;this.reset(p);return 'throw'
 }
 step(dt:number,now:number){
  const hits:{id:string;x:number;y:number}[]=[],falls:string[]=[]
  if(this.over(now)||!Number.isFinite(dt)||dt<=0)return {hits,falls}
  const elapsed=Math.min(.1,dt),n=Math.ceil(elapsed/.02),h=elapsed/n
  for(let k=0;k<n;k++){
   const active=this.survivors.map(id=>this.players[id])
   for(const p of active){
    const s=this.sticks.get(p.id),moving=Math.hypot(s.x,s.y)
    if(now<p.hitUntil){p.vx*=Math.exp(-1.4*h);p.vy*=Math.exp(-1.4*h)}
    else{
     if(moving>.12){p.dirX=s.x/moving;p.dirY=-s.y/moving}
     steer(p,s.x,s.y,h,24,p.charge===0?6.1:p.charge<this.buildPresses?2.2:5.1-snowRadius(p)*1.5,4)
    }
    integrate(p,h)
    if(p.charge===this.buildPresses&&now>=p.hitUntil&&moving>.12)p.growth=Math.min(MAX_GROWTH,p.growth+Math.hypot(p.vx,p.vy)*h*.072)
   }
   collideAll(active,.2)
   for(const s of this.shots){s.x+=s.vx*h;s.y+=s.vy*h}
   this.shots=this.shots.filter(s=>now-s.born<1.8&&Math.hypot(s.x,s.y)<this.radius+3)
   const snow:Snow[]=[...this.shots.map(s=>({...s,shot:s})),...active.filter(p=>p.charge>0).map(p=>({...this.held(p),fighter:p}))]
   const gone=new Set<Snow>()
   const remove=(s:Snow)=>{gone.add(s);if(s.fighter)this.reset(s.fighter)}
   for(let i=0;i<snow.length;i++)for(let j=i+1;j<snow.length;j++){
    const a=snow[i],b=snow[j]
    if(gone.has(a)||gone.has(b)||a.owner===b.owner)continue
    if(Math.hypot(a.x-b.x,a.y-b.y)<a.r+b.r){remove(a);remove(b)}
   }
   for(const s of snow){
    if(gone.has(s)||s.fighter&&s.fighter.charge<this.buildPresses)continue
    for(const p of active){
     if(p.id===s.owner||Math.hypot(p.x-s.x,p.y-s.y)>=p.r+s.r)continue
     let dx=p.x-s.x,dy=p.y-s.y
     if(Math.hypot(dx,dy)<.01){const owner=this.players[s.owner];dx=owner.dirX;dy=owner.dirY}
     // 小雪球先推離安全區，讓玩家有機會反推；滾大後才有遠距擊落的動量。
     const d=Math.hypot(dx,dy),impulse=1.7+s.r*4
     p.vx=dx/d*impulse;p.vy=dy/d*impulse;p.hitUntil=now+.18+s.r*.2
     this.reset(p);for(const other of snow)if(other.fighter===p)gone.add(other)
     remove(s);hits.push({id:p.id,x:p.x,y:p.y});break
    }
   }
   const spent=new Set([...gone].flatMap(s=>s.shot?[s.shot]:[]))
   this.shots=this.shots.filter(s=>!spent.has(s))
   for(const p of active)if(Math.hypot(p.x,p.y)>this.radius){p.outAt=now;this.reset(p);this.clear(p.id);falls.push(p.id)}
   if(this.survivors.length<=1)break
  }
  return {hits,falls}
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].outAt===null?1000:Math.round(this.players[id].outAt!*10)/10]))}
}
