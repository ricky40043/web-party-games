export type Team = 'red' | 'blue'
export const HALF_X=15, HALF_Y=9, STUN=1.2, SPAWN_GUARD=2
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))
export const range=(p:number)=>3+15*p
export const reload=(p:number)=>.42+1.48*p
export interface Cover {x:number;y:number;r:number;h:number}
// Mirrored layout, clear central lane and unobstructed spawn rows.
export const COVERS:readonly Cover[]=[
 {x:-4.4,y:-3.7,r:1.25,h:3.3},{x:4.4,y:3.7,r:1.25,h:3.3},
 {x:-4.4,y:3.7,r:1.25,h:3.3},{x:4.4,y:-3.7,r:1.25,h:3.3},
 {x:0,y:-6.5,r:1.4,h:3.5},{x:0,y:6.5,r:1.4,h:3.5},
]
const BODY_R=.48, BALL_R=.24
// First entry into a circular obstacle along the swept segment.
function entry(ax:number,ay:number,bx:number,by:number,o:Cover,pad:number){
 const dx=bx-ax,dy=by-ay,px=ax-o.x,py=ay-o.y,r=o.r+pad
 const c=px*px+py*py-r*r
 if(c<=0)return 0
 const a=dx*dx+dy*dy,b=px*dx+py*dy,disc=b*b-a*c
 if(a<1e-12||disc<0)return Infinity
 const t=(-b-Math.sqrt(disc))/a
 return t>=0&&t<=1?t:Infinity
}
function clearPath(ax:number,ay:number,bx:number,by:number,pad:number){
 return COVERS.every(o=>entry(ax,ay,bx,by,o,pad)===Infinity)
}
export interface Fighter {id:string; team:Team; bot:boolean; x:number; y:number; hp:number; stunUntil:number; readyAt:number; lastAxis:number; vx:number; vy:number; face:number; thrownAt:number; thinkAt:number; hits:number}
export interface Shot {id:number; owner:string; team:Team; x:number; y:number; dx:number; dy:number; distance:number; traveled:number; speed:number; height:number}
export interface Hit {id:string;x:number;y:number;out:boolean}
export class SnowLogic {
 readonly fighters:Fighter[]=[]
 shots:Shot[]=[]
 coverHits:{x:number;y:number;height:number}[]=[]
 blockedShots=0
 now=0
 finished=false
 private serial=0
 constructor(ids:readonly string[],readonly duration:number,private random:()=>number,readonly size=10){
  const shuffled=[...ids]
  for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]]}
  for(const team of ['red','blue'] as const){
   const members=shuffled.filter((_,i)=>i%2===(team==='red'?0:1))
   for(let i=0;i<size;i++){
    const bot=i>=members.length
    let id=members[i]??'cpu-'+team+'-'+i
    while(bot&&(ids.includes(id)||this.fighters.some(f=>f.id===id)))id+='-'
    this.fighters.push({id,team,bot,x:(team==='red'?-1:1)*(8.5+Math.floor(i/5)*3),y:(i%5-2)*3.2,hp:3,stunUntil:0,readyAt:0,lastAxis:-99,vx:0,vy:0,face:team==='red'?Math.PI/2:-Math.PI/2,thrownAt:-99,thinkAt:.3+this.random()*1.3,hits:0})
   }
  }
 }
 fighter(id:string){return this.fighters.find(f=>f.id===id)}
 get spawnGuardLeft(){return Math.max(0,SPAWN_GUARD-this.now)}
 isInvulnerable(f:Fighter){return this.spawnGuardLeft>1e-7||this.now<f.stunUntil}
 counts(){return {red:this.fighters.filter(f=>f.team==='red'&&f.hp>0).length,blue:this.fighters.filter(f=>f.team==='blue'&&f.hp>0).length}}
 winner():Team|null{const c=this.counts();return c.red===c.blue?null:c.red>c.blue?'red':'blue'}
 clear(id:string){const f=this.fighter(id);if(f){f.vx=0;f.vy=0;f.lastAxis=-99}}
 axis(id:string,x:number,y:number){
  const f=this.fighter(id);if(!f||f.bot||!Number.isFinite(x)||!Number.isFinite(y))return
  if(this.finished||f.hp===0||this.now<f.stunUntil){this.clear(id);return}
  const n=Math.max(1,Math.hypot(x,y));f.vx=x/n;f.vy=y/n;f.lastAxis=this.now
  if(Math.hypot(x,y)>.1)f.face=Math.atan2(x,y)
 }
 throw(id:string,x:number,y:number,p:number){
  const f=this.fighter(id),len=Math.hypot(x,y)
  if(!f||this.finished||!f.hp||this.now<f.stunUntil||this.now<f.readyAt||!Number.isFinite(len)||len<.01||!Number.isFinite(p)||p<.08||p>1)return false
  const dx=x/len,dy=y/len
  f.face=Math.atan2(dx,dy);f.readyAt=this.now+reload(p);f.thrownAt=this.now
  this.shots.push({id:++this.serial,owner:id,team:f.team,x:f.x+dx*.65,y:f.y+dy*.65,dx,dy,distance:range(p),traveled:0,speed:11+10*p,height:1.1})
  return true
 }
 private ai(f:Fighter){
  const enemies=this.fighters.filter(e=>e.team!==f.team&&e.hp>0)
  const e=enemies.sort((a,b)=>Math.hypot(a.x-f.x,a.y-f.y)-Math.hypot(b.x-f.x,b.y-f.y))[0]
  if(!e){f.vx=f.vy=0;return}
  const dx=e.x-f.x,dy=e.y-f.y,d=Math.hypot(dx,dy)||1
  const strafe=Math.sin(this.now*1.1+f.thinkAt)*.55
  const approach=d>8?.82:d<3?-.75:.1
  f.vx=dx/d*approach-dy/d*strafe;f.vy=dy/d*approach+dx/d*strafe
  // Dodge nearby approaching enemy projectiles; no perfect aim or reaction.
  const danger=this.shots.find(s=>s.team!==f.team&&Math.hypot(s.x-f.x,s.y-f.y)<3&&(f.x-s.x)*s.dx+(f.y-s.y)*s.dy>0)
  if(danger){const side=(f.x-danger.x)*(-danger.dy)+(f.y-danger.y)*danger.dx>=0?1:-1;f.vx=-danger.dy*side;f.vy=danger.dx*side}
  // Choose a nearby open movement direction instead of getting stuck against a rock.
  if(!clearPath(f.x,f.y,f.x+f.vx*1.4,f.y+f.vy*1.4,BODY_R)){
   const heading=Math.atan2(f.vy,f.vx)
   const side=f.id.endsWith('0')||f.id.endsWith('2')||f.id.endsWith('4')||f.id.endsWith('6')||f.id.endsWith('8')?1:-1
   for(const turn of [side*.8,-side*.8,side*1.6,-side*1.6,Math.PI]){
    const vx=Math.cos(heading+turn),vy=Math.sin(heading+turn)
    if(clearPath(f.x,f.y,f.x+vx*1.4,f.y+vy*1.4,BODY_R)){f.vx=vx;f.vy=vy;break}
   }
  }
  if(this.now>=f.thinkAt){
   f.thinkAt=this.now+.35+this.random()*.75
   if(d<17&&!this.isInvulnerable(e)&&this.now>=f.readyAt&&clearPath(f.x,f.y,e.x,e.y,BALL_R)){
    const a=Math.atan2(dy,dx)+(this.random()-.5)*.38,p=clamp((d-2.8)/15+.07,.12,1)
    this.throw(f.id,Math.cos(a),Math.sin(a),p)
   }
  }
 }
 advance(until:number):Hit[]{
  const hits:Hit[]=[]
  this.coverHits=[]
  if(!Number.isFinite(until))return hits
  const end=Math.min(this.duration,Math.max(this.now,until))
  while(!this.finished&&this.now+1e-7<end){
   const dt=Math.min(1/60,end-this.now);this.now+=dt
   for(const f of this.fighters){
    if(!f.hp||this.now<f.stunUntil)continue
    if(f.bot)this.ai(f);else if(this.now-f.lastAxis>.55)this.clear(f.id)
    const n=Math.max(1,Math.hypot(f.vx,f.vy))
    const nx=clamp(f.x+f.vx/n*4.8*dt,-HALF_X+.5,HALF_X-.5)
    const ny=clamp(f.y+f.vy/n*4.8*dt,-HALF_Y+.5,HALF_Y-.5)
    // Resolve each axis independently so diagonal movement can slide around cover.
    if(COVERS.every(o=>Math.hypot(nx-o.x,f.y-o.y)>=o.r+BODY_R))f.x=nx
    if(COVERS.every(o=>Math.hypot(f.x-o.x,ny-o.y)>=o.r+BODY_R))f.y=ny
   }
   this.shots=this.shots.filter(s=>{
    const travel=Math.min(s.distance-s.traveled,s.speed*dt)
    const ox=s.x,oy=s.y;s.x+=s.dx*travel;s.y+=s.dy*travel;s.traveled+=travel
    const progress=s.traveled/s.distance;s.height=1.1*(1-progress)+Math.sin(Math.PI*progress)*Math.min(2.5,s.distance*.13)
    const coverT=Math.min(...COVERS.map(o=>entry(ox,oy,s.x,s.y,o,BALL_R)))
    if(s.height<=1.85){
     let victim:Fighter|undefined,first=coverT
     for(const f of this.fighters){
      if(f.team===s.team||!f.hp)continue
      const t=clamp(((f.x-ox)*s.dx+(f.y-oy)*s.dy)/Math.max(travel,1e-9),0,1)
      if(Math.hypot(f.x-(ox+s.dx*travel*t),f.y-(oy+s.dy*travel*t))<.62&&t<first){victim=f;first=t}
     }
     if(victim){
      if(!this.isInvulnerable(victim)){
       victim.hp--;victim.stunUntil=this.now+STUN;this.clear(victim.id)
       const owner=this.fighter(s.owner);if(owner)owner.hits++
       hits.push({id:victim.id,x:victim.x,y:victim.y,out:victim.hp===0})
      }
      return false
     }
    }
    if(coverT!==Infinity){
     this.coverHits.push({x:ox+s.dx*travel*coverT,y:oy+s.dy*travel*coverT,height:s.height})
     this.blockedShots++
     return false
    }
    return s.traveled<s.distance-1e-7&&Math.abs(s.x)<=HALF_X+1&&Math.abs(s.y)<=HALF_Y+1
   })
   const c=this.counts();if(!c.red||!c.blue)this.finished=true
  }
  if(this.now>=this.duration-1e-7)this.finished=true
  return hits
 }
 // Team totals in the platform are sums of human scores. Normalize by humans per
 // team (LCM 1..4 = 12) so AI survivors and odd human rosters count correctly.
 scores(){const c=this.counts(),out:Record<string,number>={};for(const team of ['red','blue'] as const){const humans=this.fighters.filter(f=>!f.bot&&f.team===team);for(const f of humans)out[f.id]=c[team]*12/humans.length}return out}
 teams(){return Object.fromEntries(this.fighters.filter(f=>!f.bot).map(f=>[f.id,f.team]))}
}
