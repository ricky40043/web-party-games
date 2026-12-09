import {StickState,steer,integrate,collideAll,type Body} from '../../sdk/physics'
export const R=3.0
const D=Math.sqrt(3)*R
export const TILES=[{x:0,y:0},...Array.from({length:6},(_,i)=>({x:Math.cos(i*Math.PI/3)*D,y:Math.sin(i*Math.PI/3)*D}))]
export const SINK=.95
export const JUMP=.62
export type IslandPlayer=Body&{id:string;outAt:number|null;stunUntil:number;jumpAt:number|null;slam:boolean;faceX:number;faceY:number}
export function tileAt(x:number,y:number){
 return TILES.findIndex(t=>{const dx=Math.abs(x-t.x),dy=Math.abs(y-t.y);return dx<=Math.sqrt(3)*R/2+1e-6&&dy+dx/Math.sqrt(3)<=R+1e-6})
}
export class IslandLogic{
 readonly players:Record<string,IslandPlayer>
 readonly sticks=new StickState()
 target=0
 round=0
 phase:'travel'|'sink'='travel'
 phaseAt=0
 deadline=4.5
 constructor(readonly ids:string[],readonly random:()=>number,readonly duration=60, readonly sinkMs = SINK){
  this.players=Object.fromEntries(ids.map((id,i)=>{const a=i*2*Math.PI/ids.length;return [id,{id,x:Math.cos(a)*1.8,y:Math.sin(a)*1.8,vx:0,vy:0,r:.43,m:1,outAt:null,stunUntil:0,jumpAt:null,slam:false,faceX:0,faceY:1}]}))
  this.next(0)
 }
 get survivors(){return this.ids.filter(id=>this.players[id].outAt===null)}
 over(now:number){return now>=this.duration||this.survivors.length<=1}
 private next(now:number){
  const old=this.target;this.target=(old+1+Math.min(5,Math.floor(this.random()*6)))%7
  this.round++;this.phase='travel';this.phaseAt=now;this.deadline=now+Math.max(2.35,4.5-(this.round-1)*.26)
 }
 setStick(id:string,x:number,y:number){if(this.players[id]?.outAt===null&&Number.isFinite(x)&&Number.isFinite(y))this.sticks.set(id,x,y)}
 clear(id:string){this.sticks.clear(id)}
 action(id:string,now:number){
  const p=this.players[id];if(!p||p.outAt!==null||now<p.stunUntil||this.over(now))return false
  if(p.jumpAt===null){p.jumpAt=now;p.slam=false;return true}
  if(!p.slam&&now-p.jumpAt>.12&&now-p.jumpAt<JUMP){p.slam=true;p.jumpAt=now-(JUMP-.13);return true}
  return false
 }
 height(p:IslandPlayer,now:number){if(p.jumpAt===null)return 0;const u=Math.max(0,Math.min(1,(now-p.jumpAt)/JUMP));return Math.sin(Math.PI*u)*(p.slam?.68:1.25)}
 step(dt:number,now:number){
  const falls:string[]=[],stuns:string[]=[];let changed=false
  if(this.over(now))return {falls,stuns,changed}
  if(this.phase==='travel'&&now>=this.deadline){this.phase='sink';this.phaseAt=now;this.deadline=now+this.sinkMs;changed=true}
  const active=this.survivors.map(id=>this.players[id]),h=Math.max(0,Math.min(.06,dt))
  for(const p of active){
   const s=this.sticks.get(p.id)
   if(now<p.stunUntil){p.vx=0;p.vy=0}else{steer(p,s.x,s.y,h,48,8.7,4.5);if(Math.hypot(s.x,s.y)>.1){p.faceX=s.x;p.faceY=-s.y}}
   integrate(p,h)
   if(p.jumpAt!==null&&now>=p.jumpAt+JUMP){
    if(p.slam)for(const q of active)if(q!==p&&q.jumpAt===null&&Math.hypot(q.x-p.x,q.y-p.y)<1.3){q.stunUntil=now+.7;stuns.push(q.id)}
    p.jumpAt=null;p.slam=false
   }
  }
  collideAll(active.filter(p=>p.jumpAt===null),.12)
  for(const p of active){
   if(p.jumpAt!==null)continue
   const tile=tileAt(p.x,p.y)
   if(tile<0||(this.phase==='sink'&&now-this.phaseAt>=.43&&tile!==this.target)){
    p.outAt=now;this.clear(p.id);falls.push(p.id)
   }
  }
  if(this.phase==='sink'&&now>=this.deadline&&this.survivors.length>1){this.next(now);changed=true}
  return {falls,stuns,changed}
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].outAt===null?1000:Math.round(this.players[id].outAt!*100)/100]))}
}
