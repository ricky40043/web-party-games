import {spawnRing,StickState,steer,integrate,collide,collideAll,type Body} from '../../sdk/physics'
export const W=8.8,H=5.5
export type Walker=Body&{id:string;outAt:number|null}
export type Penguin=Body&{id:number;speed:number;large:boolean;lane:number}
export class ParadeLogic{
 readonly players:Record<string,Walker>;readonly stick=new StickState()
 penguins:Penguin[]=[];nextWave=.6;private serial=0
 constructor(readonly ids:string[],private random:()=>number,readonly duration=30,readonly waveIntervalPercent=100){
  const sp=spawnRing(ids.length,2,0,2.9)
  this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,...sp[i],vx:0,vy:0,r:.46,m:1,outAt:null}]))
 }
 set(id:string,x:number,y:number){if(this.players[id]?.outAt===null&&Number.isFinite(x)&&Number.isFinite(y))this.stick.set(id,x,y)}
 clear(id:string){this.stick.clear(id)}
 get alive(){return this.ids.filter(id=>this.players[id].outAt===null)}
 over(now:number){return now>=this.duration||this.alive.length<=1}
 private wave(now:number){
  const lanes=[-4.25,-2.55,-.85,.85,2.55,4.25],gap=Math.floor(this.random()*5)
  for(let i=0;i<lanes.length;i++){
   if(i===gap||i===gap+1||this.random()<.13)continue
   const large=now>9&&this.random()<.28,r=large?.83:.49,speed=(large?2.7:3.4)+this.random()*1.4
   this.penguins.push({id:this.serial++,x:W+1.1,y:lanes[i],lane:lanes[i],r,m:large?8:5,vx:-speed,vy:0,speed,large})
  }
  this.nextWave=now+Math.max(.85,1.75-this.ids.length*.065-now*.012)*this.waveIntervalPercent/100
 }
 step(dt:number,now:number){
  const falls:string[]=[]
  if(this.over(now)||dt<=0)return falls
  if(now>=this.nextWave)this.wave(now)
  const n=Math.ceil(Math.min(.1,dt)/.025),h=Math.min(.1,dt)/n
  for(let i=0;i<n;i++){
   for(const q of this.penguins){q.vx=-q.speed*(q.x< -W+2?1.65:1);q.x+=q.vx*h}
   const ps=Object.values(this.players).filter(p=>p.outAt===null)
   for(const p of ps){const s=this.stick.get(p.id);steer(p,s.x,s.y,h,24,5.4,3.5);integrate(p,h)}
   collideAll(ps,.2)
   for(const p of ps){
    for(const q of this.penguins){const {x,y,vx,vy}=q;collide(q,p,.25);Object.assign(q,{x,y,vx,vy})}
    p.x=Math.min(W-p.r,p.x)
    if(p.x< -W||Math.abs(p.y)>H){p.outAt=now;this.clear(p.id);falls.push(p.id)}
   }
   if(this.alive.length<=1)break
  }
  this.penguins=this.penguins.filter(q=>q.x> -W-3)
  return falls
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].outAt===null?1000:Math.round(this.players[id].outAt!*10)/10]))}
}
