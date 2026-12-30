import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
/** warnAt 起顯示預警但不傷人；at 起開始滾動 */
type Spike={x:number;z:number;vx:number;vz:number;warnAt:number;at:number;placed:boolean;spared:Set<string>}
/** 第一顆在中央停這麼久才滾；玩家離中央 3 公尺，不動也約 2.9 秒後才可能被碰到 */
export const FIRST_ROLL=2.4
/** 後兩顆出現前的預警秒數 */
export const WARN=2
export const TOUCH=.85
const SPOTS=[-4,0,4].flatMap(x=>[-4,0,4].map(z=>({x,z})))
export class Logic extends PartyRound{
 spikes:Spike[]
 jump:Record<string,number>={};stun:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly jumpCooldownMs=0.95){super(ids,random,duration)
  const roll=(warnAt:number,at:number,speed:number,angle:number):Spike=>({x:0,z:0,vx:Math.sin(angle)*speed,vz:Math.cos(angle)*speed,warnAt,at,placed:at===FIRST_ROLL,spared:new Set()})
  // 第一顆任何方向機率相同，不針對座位；後兩顆避開貼著牆來回的角度
  const slant=()=>(Math.floor(random()*4)+(1+random())/3)*Math.PI/2
  this.spikes=[roll(0,FIRST_ROLL,4.05,random()*Math.PI*2),roll(10-WARN,10,4.88,slant()),roll(20-WARN,20,4.83,slant())]
  for(const id of ids){this.jump[id]=-99;this.stun[id]=0}}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.75;return t>=0&&t<=1?Math.sin(t*Math.PI)*1.2:0}
 press(id:string,now:number){if(!this.can(id,now,this.jumpCooldownMs)||now<this.stun[id])return false;this.jump[id]=now;this.players[id].last=now;return true}
 step(dt:number,now:number){const old=this.now;super.step(dt,now);for(const q of this.spikes){
  if(now>=q.warnAt&&!q.placed){q.placed=true;const alive=this.ids.map(id=>this.players[id]).filter(p=>!p.out),room=(s:{x:number;z:number})=>Math.min(9,...alive.map(p=>dist(p,s)))
   Object.assign(q,SPOTS.reduce((a,b)=>room(b)>room(a)?b:a))}
  if(now<q.at)continue
  // 開始滾動的瞬間剛好站在上面的人先放過，離開後再碰到才淘汰
  if(old<q.at)for(const id of this.ids)if(dist(this.players[id],q)<TOUCH)q.spared.add(id)
  q.x+=q.vx*dt;q.z+=q.vz*dt;for(const k of ['x','z']){if(Math.abs(k==='x'?q.x:q.z)>5.25){if(k==='x'){q.x=clamp(q.x,-5.25,5.25);q.vx*=-1.035}else{q.z=clamp(q.z,-5.25,5.25);q.vz*=-1.035}}}const s=Math.hypot(q.vx,q.vz);if(s>9){q.vx*=9/s;q.vz*=9/s}}for(const id of this.ids){const p=this.players[id];if(p.out)continue;const k=Math.min(1,dt*2.4);p.vx+=((now<this.stun[id]?0:p.dx*5)-p.vx)*k;p.vz+=((now<this.stun[id]?0:p.dz*5)-p.vz)*k;p.x=clamp(p.x+p.vx*dt,-5.4,5.4);p.z=clamp(p.z+p.vz*dt,-5.4,5.4);if(old<this.jump[id]+.75&&now>=this.jump[id]+.75)for(const j of this.ids)if(j!==id&&!this.players[j].out&&dist(p,this.players[j])<.7){this.stun[j]=now+.8;this.players[j].hit=now}let touched=false;for(const q of this.spikes)if(now>=q.at){if(dist(p,q)>=TOUCH)q.spared.delete(id);else if(!q.spared.has(id))touched=true}if(touched){p.out=true;p.hit=now;p.score=now}else p.score=this.duration+1}}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
}
