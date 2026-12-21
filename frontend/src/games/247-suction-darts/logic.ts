import {SoloRound,dist,clamp} from '@/sdk/round-216-base'
type Dart={x:number;z:number;at:number;owner:string}
export const HIT_GUARD=.4
export class Logic extends SoloRound{
 darts:Dart[]=[];stuck:{x:number;z:number}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly ammoCapacity=5){super(ids,random,duration);for(const id of ids){const p=this.players[id];p.ammo=this.ammoCapacity;p.x=0;p.z=0}}
 press(id:string,now:number){if(id===this.solo||!this.can(id,now,.5))return false;const p=this.players[id];if(p.ammo<=0)return false;p.ammo--;p.last=now;this.darts.push({x:p.x,z:p.z,at:now+.6,owner:id});return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const p=this.players[this.solo],x=p.x,z=p.z;this.move(p,dt,4.7,4.7);if(this.stuck.some(q=>dist(p,q)<.63)){p.x=x;p.z=z}for(const id of this.crew){const q=this.players[id];this.move(q,dt,5.4,4.7);q.x=clamp(q.x,-4.7,4.7)}
 for(const q of this.darts){
  if(now<q.at)continue
  if(dist(p,q)>=.8)this.stuck.push({x:q.x,z:q.z})
  else if(p.hp>0&&q.at-p.hit>=HIT_GUARD){
   // Use impact time rather than frame time for simultaneous and delayed packets.
   p.hp--
   p.hit=q.at
  }
 }
 this.darts=this.darts.filter(q=>q.at>now);if(p.hp<=0)this.win(1);else if(now>=this.duration||(!this.darts.length&&this.crew.every(id=>this.players[id].ammo===0)))this.win(0)}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.winner===this.side(id)?1/(id===this.solo?1:this.crew.length):0]))}
}
