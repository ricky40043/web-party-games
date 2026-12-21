import {PartyRound,dist} from '@/sdk/round-196-base'
// Integrate exponential drag over each tick so dropped frames cannot increase the push.
const DRAG = 4
const PUSH_SPEED = .95 * DRAG
export class Logic extends PartyRound{
 tiles:{count:number;openUntil:number}[]=[];nextTick=1
 constructor(ids:string[],random:()=>number,duration:number,readonly tickIntervalPercent=100){super(ids,random,duration);this.tiles=Array.from({length:9},()=>({count:2+Math.floor(random()*8),openUntil:0}));for(const id of ids){const p=this.players[id];p.score=duration;p.x*=1.15;p.z*=1.15}}
 tile(p:{x:number;z:number}){if(Math.abs(p.x)>=4.5||Math.abs(p.z)>=4.5)return -1;return Math.floor((p.z+4.5)/3)*3+Math.floor((p.x+4.5)/3)}
 press(id:string,now:number){if(!this.can(id,now,.6))return false;const p=this.players[id];p.last=now;let hit=false;for(const j of this.ids){const q=this.players[j],d=dist(p,q);if(j===id||q.out||d>1.55||d<.02)continue;const x=(q.x-p.x)/d,z=(q.z-p.z)/d;if(x*p.fx+z*p.fz<.05)continue;q.vx+=x*PUSH_SPEED;q.vz+=z*PUSH_SPEED;q.hit=now;hit=true}return hit}
 step(dt:number,now:number){super.step(dt,now);for(const q of this.tiles)if(q.openUntil&&q.openUntil<=now){q.openUntil=0;q.count=1+Math.floor(this.random()*9)}
 if(now>=this.nextTick){this.nextTick=now+Math.max(.38,1-now/45)*this.tickIntervalPercent/100;for(const q of this.tiles)if(!q.openUntil&&--q.count<=0){q.count=0;q.openUntil=now+.8}}

 const decay=Math.exp(-DRAG*dt)
 const travel=(1-decay)/DRAG
 for(const p of Object.values(this.players)){
  if(p.out)continue
  p.x+=p.dx*4.2*dt+p.vx*travel
  p.z+=p.dz*4.2*dt+p.vz*travel
  p.vx*=decay
  p.vz*=decay
  const i=this.tile(p);if(i<0||this.tiles[i].openUntil>now){p.out=true;p.score=now;p.hit=now}}}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
}
