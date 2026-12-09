import {spawnRing} from '../../sdk/physics'
export type Turret={id:string;x:number;y:number;angle:number;hp:number;lastFire:number;stopUntil:number;outAt:number|null}
export type Bolt={id:number;owner:string;x:number;y:number;dx:number;dy:number;born:number}
export const RELOAD=1.5,STOP=.38,SPEED=15
export class BlasterLogic{
 readonly turrets:Record<string,Turret>;bolts:Bolt[]=[];private serial=0;readonly radius:number
 constructor(readonly ids:string[],readonly duration=60, readonly reloadMs = RELOAD){this.radius=6.4+ids.length*.44;const a=spawnRing(ids.length,0,0,this.radius);this.turrets=Object.fromEntries(ids.map((id,i)=>[id,{id,...a[i],angle:Math.atan2(-a[i].x,-a[i].y)+.8,hp:3,lastFire:-Infinity,stopUntil:0,outAt:null}]))}
 get alive(){return this.ids.filter(id=>this.turrets[id].hp>0)}
 over(now:number){return now>=this.duration||this.alive.length<=1}
 fire(id:string,now:number){const p=this.turrets[id];if(!p||p.hp<=0||!Number.isFinite(now)||this.over(now)||now-p.lastFire<this.reloadMs)return false;p.lastFire=now;p.stopUntil=now+STOP;const dx=Math.sin(p.angle),dy=Math.cos(p.angle);this.bolts.push({id:this.serial++,owner:id,x:p.x+dx*1.15,y:p.y+dy*1.15,dx,dy,born:now});return true}
 step(dt:number,now:number){const hits:string[]=[],blocked:number[]=[],clashes:{x:number;y:number}[]=[];if(this.over(now))return {hits,blocked,clashes}
 const t=Math.max(0,Math.min(.08,dt)),steps=Math.max(1,Math.ceil(t/.012)),h=t/steps
 for(let k=0;k<steps;k++){
 for(const id of this.alive){const p=this.turrets[id];if(now>=p.stopUntil)p.angle+=(.48+p.hp*.43)*h}
 for(const b of this.bolts){b.x+=b.dx*SPEED*h;b.y+=b.dy*SPEED*h}
 const dead=new Set<number>();for(let i=0;i<this.bolts.length;i++)for(let j=i+1;j<this.bolts.length;j++){const a=this.bolts[i],b=this.bolts[j];if(!dead.has(a.id)&&!dead.has(b.id)&&a.owner!==b.owner&&Math.hypot(a.x-b.x,a.y-b.y)<.48){dead.add(a.id);dead.add(b.id);clashes.push({x:(a.x+b.x)/2,y:(a.y+b.y)/2})}}
 for(const b of this.bolts){if(dead.has(b.id))continue;if(Math.hypot(b.x,b.y)>this.radius+3||now-b.born>3){dead.add(b.id);continue}
 for(const id of this.alive){if(id===b.owner)continue;const p=this.turrets[id],cx=p.x+Math.sin(p.angle)*.82,cy=p.y+Math.cos(p.angle)*.82
 if(Math.hypot(b.x-cx,b.y-cy)<.51){dead.add(b.id);blocked.push(b.id);break}
 if(Math.hypot(b.x-p.x,b.y-p.y)<.61){dead.add(b.id);p.hp--;hits.push(id);if(!p.hp)p.outAt=now;break}}}
 this.bolts=this.bolts.filter(b=>!dead.has(b.id));if(this.alive.length<=1)break
 }return {hits,blocked,clashes}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.turrets[id].hp>0?1000:Math.round(this.turrets[id].outAt!*100)/100]))}
}
